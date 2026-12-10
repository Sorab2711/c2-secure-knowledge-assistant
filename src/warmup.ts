/** Download the embedding and reranker models. Run once at image build time. */

import { EMBED_MODEL, RERANK_MODEL, TransformersEmbedder, TransformersReranker } from "./embeddings";

async function main(): Promise<void> {
  await TransformersEmbedder.create();
  await TransformersReranker.create();
  console.log(`Models ready: ${EMBED_MODEL}, ${RERANK_MODEL}`);
}

void main();
