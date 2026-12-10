/**
 * Local embeddings and a reranker.
 *
 * The default models run on this machine through ONNX. Tests use the hashing
 * embedder so they do not download models.
 */

import { createHash } from "node:crypto";
import path from "node:path";

import { ROOT } from "./config";

const TOKEN = /[a-z0-9]+/g;
const STOPWORDS = new Set(
  `a an the of to for and or in on at by with from into over
   is are was were be been being do does did can could should must
   how what when where who why which
   i me my we our you your it this that these those
   many much more most`
    .split(/\s+/)
    .filter(Boolean),
);
export const EMBED_MODEL = "Xenova/bge-small-en-v1.5";
export const RERANK_MODEL = "Xenova/ms-marco-MiniLM-L-6-v2";
const EMBED_DIMENSIONS = 384;
const BATCH_SIZE = 16;

export interface Embedder {
  embedDocuments(texts: string[]): Promise<Float32Array[]>;
  embedQuery(text: string): Promise<Float32Array>;
}

export interface Reranker {
  /** True when the reranker is cheap enough to score the whole index. */
  readonly rerankAll: boolean;
  score(query: string, passages: string[]): Promise<number[]>;
}

export function tokenize(text: string): string[] {
  const tokens = text.toLowerCase().match(TOKEN) ?? [];
  return tokens.filter((token) => !STOPWORDS.has(token) && token.length > 1);
}

/** Small suffix fold so 'acknowledged' matches 'acknowledge'. */
export function tokenForms(token: string): Set<string> {
  const forms = new Set<string>([token]);
  if (token.length > 4 && token.endsWith("s") && !token.endsWith("ss")) {
    forms.add(token.slice(0, -1));
  }
  if (token.length > 5 && token.endsWith("ed")) {
    forms.add(token.slice(0, -1));
    forms.add(token.slice(0, -2));
  }
  if (token.length > 5 && token.endsWith("ing")) {
    forms.add(token.slice(0, -3));
    forms.add(`${token.slice(0, -3)}e`);
  }
  return forms;
}

function l2Normalize(vector: Float32Array): Float32Array {
  let sum = 0;
  for (const value of vector) {
    sum += value * value;
  }
  const norm = Math.sqrt(sum) || 1;
  return vector.map((value) => value / norm);
}

/** Bag-of-tokens hashing trick. Deterministic and offline. */
export class HashEmbedder implements Embedder {
  constructor(private readonly dimensions = EMBED_DIMENSIONS) {}

  private embed(text: string): Float32Array {
    const vector = new Float32Array(this.dimensions);
    for (const token of tokenize(text)) {
      const digest = createHash("sha256").update(token, "utf-8").digest();
      const index = digest.readUInt32LE(0) % this.dimensions;
      vector[index] += digest[4] % 2 === 0 ? 1 : -1;
    }
    return l2Normalize(vector);
  }

  async embedDocuments(texts: string[]): Promise<Float32Array[]> {
    return texts.map((text) => this.embed(text));
  }

  async embedQuery(text: string): Promise<Float32Array> {
    return this.embed(text);
  }
}

function formsOf(text: string): Set<string> {
  const forms = new Set<string>();
  for (const token of tokenize(text)) {
    for (const form of tokenForms(token)) {
      forms.add(form);
    }
  }
  return forms;
}

/** Share of query tokens found in the passage, with extra weight on the heading. */
export class OverlapReranker implements Reranker {
  readonly rerankAll = true;

  async score(query: string, passages: string[]): Promise<number[]> {
    const queryForms = tokenize(query).map((token) => tokenForms(token));
    if (queryForms.length === 0) {
      return passages.map(() => 0);
    }
    return passages.map((passage) => {
      const headingForms = formsOf(passage.split("\n").slice(0, 2).join("\n"));
      const bodyForms = formsOf(passage);
      const found = queryForms.filter((forms) => [...forms].some((form) => bodyForms.has(form))).length;
      const inHeading = queryForms.filter((forms) => [...forms].some((form) => headingForms.has(form))).length;
      return (found + inHeading) / queryForms.length;
    });
  }
}

async function loadTransformers() {
  const transformers = await import("@huggingface/transformers");
  transformers.env.cacheDir = process.env.TRANSFORMERS_CACHE_DIR ?? path.join(ROOT, ".cache", "transformers");
  return transformers;
}

/** bge-small-en-v1.5 through transformers.js. CLS pooling and L2 normalised. */
export class TransformersEmbedder implements Embedder {
  private constructor(private readonly extractor: (texts: string[], options: object) => Promise<{ data: Float32Array }>) {}

  static async create(modelName = EMBED_MODEL): Promise<TransformersEmbedder> {
    const { pipeline } = await loadTransformers();
    const extractor = await pipeline("feature-extraction", modelName);
    return new TransformersEmbedder(extractor as unknown as TransformersEmbedder["extractor"]);
  }

  async embedDocuments(texts: string[]): Promise<Float32Array[]> {
    const vectors: Float32Array[] = [];
    for (let start = 0; start < texts.length; start += BATCH_SIZE) {
      const batch = texts.slice(start, start + BATCH_SIZE);
      const output = await this.extractor(batch, { pooling: "cls", normalize: true });
      for (let row = 0; row < batch.length; row += 1) {
        vectors.push(l2Normalize(Float32Array.from(output.data.subarray(row * EMBED_DIMENSIONS, (row + 1) * EMBED_DIMENSIONS))));
      }
    }
    return vectors;
  }

  async embedQuery(text: string): Promise<Float32Array> {
    return (await this.embedDocuments([text]))[0];
  }
}

/** ms-marco MiniLM cross-encoder. Scores each (query, passage) pair. */
export class TransformersReranker implements Reranker {
  readonly rerankAll = false;

  private constructor(
    private readonly tokenizer: (queries: string[], options: object) => object,
    private readonly model: (inputs: object) => Promise<{ logits: { data: Float32Array } }>,
  ) {}

  static async create(modelName = RERANK_MODEL): Promise<TransformersReranker> {
    const { AutoTokenizer, AutoModelForSequenceClassification } = await loadTransformers();
    const tokenizer = await AutoTokenizer.from_pretrained(modelName);
    const model = await AutoModelForSequenceClassification.from_pretrained(modelName);
    return new TransformersReranker(
      tokenizer as unknown as TransformersReranker["tokenizer"],
      model as unknown as TransformersReranker["model"],
    );
  }

  async score(query: string, passages: string[]): Promise<number[]> {
    const scores: number[] = [];
    for (let start = 0; start < passages.length; start += BATCH_SIZE) {
      const batch = passages.slice(start, start + BATCH_SIZE);
      const inputs = this.tokenizer(
        batch.map(() => query),
        { text_pair: batch, padding: true, truncation: true, max_length: 512 },
      );
      const { logits } = await this.model(inputs);
      for (let row = 0; row < batch.length; row += 1) {
        scores.push(logits.data[row]);
      }
    }
    return scores;
  }
}

export async function buildEmbedder(kind: string): Promise<{ embedder: Embedder; reranker: Reranker }> {
  if (kind === "hash") {
    return { embedder: new HashEmbedder(), reranker: new OverlapReranker() };
  }
  if (kind === "transformers") {
    return { embedder: await TransformersEmbedder.create(), reranker: await TransformersReranker.create() };
  }
  throw new Error(`Unknown ASSISTANT_EMBEDDINGS value '${kind}'`);
}
