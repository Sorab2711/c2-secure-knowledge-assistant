import path from "node:path";

const root = path.resolve(__dirname, "..");
process.env.ASSISTANT_EMBEDDINGS = "hash";
process.env.ASSISTANT_DOCS_PATH = path.join(root, "sample_docs");
process.env.AUDIT_LOG_PATH = path.join(root, "data", "test_audit.log");
process.env.ASSISTANT_ENABLE_MCP = "1";
process.env.HR_API_KEY = "hr_key";
process.env.FINANCE_API_KEY = "finance_key";
process.env.GENERAL_API_KEY = "general_key";
process.env.REVOKED_API_KEY = "revoked_key";
process.env.ANTHROPIC_API_KEY = "";
process.env.OPENAI_API_KEY = "";
process.env.SKA_LLM_API_KEY = "";
process.env.LLM_PROVIDER = "anthropic";
