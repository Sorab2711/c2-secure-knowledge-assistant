/**
 * Parse policy Markdown into section chunks.
 *
 * Only the current version of each document is returned. Leave Policy v1 shares a
 * doc_id with v2 and is dropped here so it cannot be searched.
 */

import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

import { redactInstructions } from "./guard";

const HEADING = /^(#{2,3})\s+(.+?)\s*$/;
const REQUIRED_META = ["title", "doc_id", "team", "date", "version"];
const KNOWN_TEAMS = new Set(["hr", "finance", "all"]);

export interface Document {
  title: string;
  docId: string;
  team: string;
  date: string;
  version: string;
  status: string;
  body: string;
  path: string;
}

export interface Chunk {
  chunkId: string;
  docId: string;
  title: string;
  titleLabel: string;
  team: string;
  date: string;
  version: string;
  section: string;
  sectionLabel: string;
  slugs: Set<string>;
  body: string;
  embedText: string;
  promptText: string;
}

interface Block {
  level: number;
  title: string;
  lines: string[];
}

export type ChunkMode = "subsection" | "chapter";

export function slugify(value: string): string {
  let lowered = value.toLowerCase().trim();
  lowered = lowered.replace(/&/g, " and ");
  return lowered.replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}

export function headingSlugs(heading: string): Set<string> {
  const slugs = new Set<string>([slugify(heading)]);
  const number = heading.match(/^(\d+(?:\.\d+)*)\b/);
  if (number) {
    slugs.add(slugify(number[1]));
  }
  const stripped = heading.replace(/^\d+(?:\.\d+)*\s*/, "").trim();
  if (stripped) {
    slugs.add(slugify(stripped));
  }
  slugs.delete("");
  return slugs;
}

function parseFrontMatter(text: string, file: string): { meta: Record<string, string>; body: string } {
  if (!text.startsWith("---")) {
    throw new Error(`${file} is missing front matter`);
  }
  const rest = text.slice(3);
  const close = rest.indexOf("---");
  if (close < 0) {
    throw new Error(`${file} has unclosed front matter`);
  }
  const meta: Record<string, string> = {};
  for (const line of rest.slice(0, close).split("\n")) {
    const split = line.indexOf(":");
    if (split < 0) {
      continue;
    }
    meta[line.slice(0, split).trim()] = line.slice(split + 1).trim();
  }
  const missing = REQUIRED_META.filter((key) => !meta[key]);
  if (missing.length > 0) {
    throw new Error(`${file} is missing ${missing.join(", ")}`);
  }
  if (!KNOWN_TEAMS.has(meta.team)) {
    throw new Error(`${file} has unknown team '${meta.team}'`);
  }
  return { meta, body: rest.slice(close + 3).replace(/^\n+/, "") };
}

export function loadDocuments(docsPath: string): Document[] {
  if (!existsSync(docsPath) || !statSync(docsPath).isDirectory()) {
    throw new Error(`Document folder not found: ${docsPath}`);
  }
  const files = readdirSync(docsPath)
    .filter((name) => name.endsWith(".md"))
    .sort();
  return files.map((name) => {
    const file = path.join(docsPath, name);
    const text = readFileSync(file, "utf-8").replace(/\r\n?/g, "\n");
    const { meta, body } = parseFrontMatter(text, file);
    return {
      title: meta.title,
      docId: meta.doc_id,
      team: meta.team,
      date: meta.date,
      version: meta.version,
      status: meta.status ?? "current",
      body,
      path: file,
    };
  });
}

function versionKey(version: string): number[] {
  return version.split(".").map((piece) => {
    const value = Number.parseInt(piece, 10);
    return Number.isNaN(value) ? 0 : value;
  });
}

function compareVersions(a: Document, b: Document): number {
  const left = versionKey(a.version);
  const right = versionKey(b.version);
  for (let index = 0; index < Math.max(left.length, right.length); index += 1) {
    const diff = (left[index] ?? -1) - (right[index] ?? -1);
    if (diff !== 0) {
      return diff;
    }
  }
  return a.date < b.date ? -1 : a.date > b.date ? 1 : 0;
}

/** Keep the newest current version of each doc_id. */
export function selectCurrent(documents: Document[]): { current: Document[]; multi: Set<string> } {
  const grouped = new Map<string, Document[]>();
  for (const document of documents) {
    grouped.set(document.docId, [...(grouped.get(document.docId) ?? []), document]);
  }
  const multi = new Set([...grouped].filter(([, group]) => group.length > 1).map(([docId]) => docId));
  const chosen: Document[] = [];
  for (const group of grouped.values()) {
    const current = group.filter((item) => item.status.toLowerCase().startsWith("current"));
    const pool = current.length > 0 ? current : group;
    pool.sort(compareVersions);
    chosen.push(pool[pool.length - 1]);
  }
  chosen.sort((a, b) => (a.docId < b.docId ? -1 : a.docId > b.docId ? 1 : 0));
  return { current: chosen, multi };
}

function splitBlocks(body: string): Block[] {
  const blocks: Block[] = [];
  let current: Block | undefined;
  for (const line of body.split("\n")) {
    const match = HEADING.exec(line);
    if (match) {
      current = { level: match[1].length, title: match[2].trim(), lines: [] };
      blocks.push(current);
      continue;
    }
    if (current) {
      current.lines.push(line);
    }
  }
  return blocks;
}

function cleanBody(lines: string[]): string {
  return lines.join("\n").trim();
}

function makeChunk(
  document: Document,
  titleLabel: string,
  section: string,
  parent: string,
  body: string,
): Chunk | undefined {
  const text = redactInstructions(body);
  if (!text) {
    return undefined;
  }
  const sectionLabel = parent ? `${parent}, ${section}` : section;
  return {
    chunkId: `${document.docId}@${document.version}:${slugify(section)}`,
    docId: document.docId,
    title: document.title,
    titleLabel,
    team: document.team,
    date: document.date,
    version: document.version,
    section,
    sectionLabel,
    slugs: headingSlugs(section),
    body: text,
    embedText: `Title: ${titleLabel}\nSection: ${sectionLabel}\n${text}`,
    promptText: text,
  };
}

export function titleLabelFor(document: Document, multiVersionIds: Set<string>): string {
  if (!multiVersionIds.has(document.docId)) {
    return document.title;
  }
  return `${document.title} v${document.version.split(".")[0]}`;
}

/**
 * Split on ## chapters, or on ### subsections when the document has them.
 *
 * Subsection chunks keep the parent chapter in the citation label so a short
 * section can still be cited as "5. Remote and Hybrid Working, 5.3 ...".
 */
export function chunkDocument(document: Document, mode: ChunkMode, multiVersionIds: Set<string>): Chunk[] {
  if (mode !== "subsection" && mode !== "chapter") {
    throw new Error(`Unknown chunk mode '${mode}'`);
  }
  const label = titleLabelFor(document, multiVersionIds);
  const blocks = splitBlocks(document.body);
  const chunks: Chunk[] = [];
  let index = 0;
  while (index < blocks.length) {
    const block = blocks[index];
    if (block.level !== 2) {
      index += 1;
      continue;
    }
    const children: Block[] = [];
    let cursor = index + 1;
    while (cursor < blocks.length && blocks[cursor].level === 3) {
      children.push(blocks[cursor]);
      cursor += 1;
    }
    if (mode === "chapter" || children.length === 0) {
      const parts = [cleanBody(block.lines)];
      for (const child of children) {
        parts.push(`${child.title}\n${cleanBody(child.lines)}`.trim());
      }
      const chunk = makeChunk(document, label, block.title, "", parts.filter((part) => part).join("\n\n"));
      if (chunk) {
        chunks.push(chunk);
      }
    } else {
      const intro = cleanBody(block.lines);
      if (intro) {
        const introChunk = makeChunk(document, label, block.title, "", intro);
        if (introChunk) {
          chunks.push(introChunk);
        }
      }
      for (const child of children) {
        const chunk = makeChunk(document, label, child.title, block.title, cleanBody(child.lines));
        if (chunk) {
          chunks.push(chunk);
        }
      }
    }
    index = cursor;
  }
  return chunks;
}

export function buildChunks(documents: Document[], mode: ChunkMode = "subsection"): Chunk[] {
  const { current, multi } = selectCurrent(documents);
  return current.flatMap((document) => chunkDocument(document, mode, multi));
}
