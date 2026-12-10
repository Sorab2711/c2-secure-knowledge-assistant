/** Build the index, service, and audit log used by the API and MCP tools. */

import { AuditLog } from "./audit";
import { getSettings, type Settings } from "./config";
import { buildChunks, loadDocuments, type ChunkMode } from "./documents";
import { buildEmbedder } from "./embeddings";
import { KnowledgeIndex } from "./index";
import { KnowledgeService } from "./service";

export interface Runtime {
  settings: Settings;
  index: KnowledgeIndex;
  service: KnowledgeService;
  audit: AuditLog;
}

export async function buildRuntime(settings: Settings = getSettings(), chunkMode: ChunkMode = "subsection"): Promise<Runtime> {
  const documents = loadDocuments(settings.docsPath);
  const chunks = buildChunks(documents, chunkMode);
  const { embedder, reranker } = await buildEmbedder(settings.embeddings);
  const index = await KnowledgeIndex.create(chunks, embedder, reranker);
  return {
    settings,
    index,
    service: new KnowledgeService(index),
    audit: new AuditLog(settings.auditPath, settings.secrets),
  };
}
