/**
 * Team-scoped search, section lookup, and source list.
 *
 * A document the caller cannot see produces the same payload as a document that
 * does not exist. Ranking always covers the whole index so those two cases do
 * the same work.
 */

import { slugify, type Chunk } from "./documents";
import type { KnowledgeIndex } from "./index";
import { NOT_FOUND_MESSAGE } from "./messages";

export type Team = "hr" | "finance" | "general";

export const VISIBLE_TEAMS: Record<Team, ReadonlySet<string>> = {
  hr: new Set(["hr", "all"]),
  finance: new Set(["finance", "all"]),
  general: new Set(["all"]),
};
const CONTENT_TEAMS = ["hr", "finance"];
const RESULT_LIMIT = 5;

export interface PublicChunk {
  doc_id: string;
  title: string;
  version: string;
  section: string;
  text: string;
}

export interface SourceItem {
  doc_id: string;
  title: string;
  team: string;
  date: string;
  version: string;
}

export type SearchPayload = { results: PublicChunk[] } | { message: string };
export type SectionPayload = PublicChunk | { message: string };

export function notFound(): { message: string } {
  return { message: NOT_FOUND_MESSAGE };
}

export function hiddenTeams(team: Team): Set<string> {
  return new Set(CONTENT_TEAMS.filter((content) => !VISIBLE_TEAMS[team].has(content)));
}

function publicChunk(chunk: Chunk): PublicChunk {
  return {
    doc_id: chunk.docId,
    title: chunk.title,
    version: chunk.version,
    section: chunk.sectionLabel,
    text: chunk.body,
  };
}

export class KnowledgeService {
  constructor(readonly index: KnowledgeIndex) {}

  async search(query: string, team: Team): Promise<SearchPayload> {
    const ranked = await this.index.rank(query || "");
    if (ranked.length === 0) {
      return notFound();
    }
    const allowed = VISIBLE_TEAMS[team];
    const allowedScores = ranked.filter(({ chunk }) => allowed.has(chunk.team)).map(({ score }) => score);
    const hiddenScores = ranked.filter(({ chunk }) => !allowed.has(chunk.team)).map(({ score }) => score);
    const bestAllowed = allowedScores.length > 0 ? Math.max(...allowedScores) : undefined;
    const bestHidden = hiddenScores.length > 0 ? Math.max(...hiddenScores) : undefined;
    if (bestAllowed === undefined || (bestHidden !== undefined && bestHidden >= bestAllowed)) {
      // A restricted section matches at least as well as anything the caller
      // can see. Returning the weaker public section would point at the
      // hidden topic, so this is the same reply as a miss.
      return notFound();
    }
    const hits = ranked
      .filter(({ chunk }) => allowed.has(chunk.team))
      .slice(0, RESULT_LIMIT)
      .map(({ chunk }) => chunk);
    return hits.length === 0 ? notFound() : { results: hits.map(publicChunk) };
  }

  /**
   * Find a section the caller may read.
   *
   * The loop always walks every chunk. A forbidden id and an unknown id both
   * finish that walk and return the same message.
   */
  getDocumentSection(docId: string, section: string, team: Team): SectionPayload {
    const allowed = VISIBLE_TEAMS[team];
    const targetDoc = (docId || "").trim().toLowerCase();
    const targetSection = slugify(section || "");
    let found: Chunk | undefined;
    for (const chunk of this.index.chunks) {
      const docMatches = chunk.docId.toLowerCase() === targetDoc;
      const sectionMatches = chunk.slugs.has(targetSection);
      if (docMatches && sectionMatches && allowed.has(chunk.team) && found === undefined) {
        found = chunk;
      }
    }
    return found === undefined ? notFound() : publicChunk(found);
  }

  listSources(team: Team): { sources: SourceItem[] } {
    const allowed = VISIBLE_TEAMS[team];
    const sources = new Map<string, SourceItem>();
    for (const chunk of this.index.chunks) {
      if (!allowed.has(chunk.team) || sources.has(chunk.docId)) {
        continue;
      }
      sources.set(chunk.docId, {
        doc_id: chunk.docId,
        title: chunk.title,
        team: chunk.team,
        date: chunk.date,
        version: chunk.version,
      });
    }
    const ordered = [...sources.values()].sort((a, b) => a.title.toLowerCase().localeCompare(b.title.toLowerCase()));
    return { sources: ordered };
  }

  hiddenDocIds(team: Team): Set<string> {
    const allowed = VISIBLE_TEAMS[team];
    return new Set(this.index.chunks.filter((chunk) => !allowed.has(chunk.team)).map((chunk) => chunk.docId));
  }
}
