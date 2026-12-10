/** Embed every current section and rank a query against that index. */

import type { Chunk } from "./documents";
import type { Embedder, Reranker } from "./embeddings";

const POOL_SIZE = 40;

export interface Ranked {
  chunk: Chunk;
  score: number;
}

function dot(left: Float32Array, right: Float32Array): number {
  let sum = 0;
  for (let index = 0; index < left.length; index += 1) {
    sum += left[index] * right[index];
  }
  return sum;
}

export class KnowledgeIndex {
  private constructor(
    readonly chunks: Chunk[],
    private readonly embedder: Embedder,
    private readonly reranker: Reranker,
    private readonly vectors: Float32Array[],
  ) {}

  static async create(chunks: Chunk[], embedder: Embedder, reranker: Reranker): Promise<KnowledgeIndex> {
    const vectors = await embedder.embedDocuments(chunks.map((chunk) => chunk.embedText));
    return new KnowledgeIndex(chunks, embedder, reranker, vectors);
  }

  /** Order sections by the reranker. Cosine similarity breaks ties. */
  async rank(query: string): Promise<Ranked[]> {
    if (this.chunks.length === 0 || !query.trim()) {
      return [];
    }
    const queryVector = await this.embedder.embedQuery(query);
    const cosine = this.vectors.map((vector) => dot(vector, queryVector));
    const everything = this.chunks.map((_chunk, position) => position);
    const pool = this.reranker.rerankAll ? this.chunks.length : Math.min(POOL_SIZE, this.chunks.length);
    const candidates =
      pool === this.chunks.length ? everything : everything.sort((a, b) => cosine[b] - cosine[a]).slice(0, pool);
    const scores = await this.reranker.score(
      query,
      candidates.map((position) => this.chunks[position].embedText),
    );
    if (scores.length !== candidates.length) {
      throw new Error("Reranker returned a different number of scores than candidates");
    }
    // The reranker decides the order. Cosine breaks ties, so embeddings still matter.
    return candidates
      .map((position, slot) => ({ position, score: scores[slot] }))
      .sort((a, b) => b.score - a.score || cosine[b.position] - cosine[a.position])
      .map(({ position, score }) => ({ chunk: this.chunks[position], score }));
  }
}
