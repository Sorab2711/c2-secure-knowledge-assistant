/** Runtime settings. Process environment wins over the local .env file. */

import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

export const ROOT = path.resolve(__dirname, "..");

function loadDotenv(file: string): void {
  if (!existsSync(file)) {
    return;
  }
  for (const line of readFileSync(file, "utf-8").split(/\r?\n/)) {
    const stripped = line.trim();
    if (!stripped || stripped.startsWith("#") || !stripped.includes("=")) {
      continue;
    }
    const split = stripped.indexOf("=");
    const key = stripped.slice(0, split).trim();
    const value = stripped
      .slice(split + 1)
      .trim()
      .replace(/^["']|["']$/g, "");
    if (!(key in process.env)) {
      process.env[key] = value;
    }
  }
}

/** Fill unset variables from .env, then from .env.example. */
export function loadLocalEnv(): void {
  loadDotenv(path.join(ROOT, ".env"));
  loadDotenv(path.join(ROOT, ".env.example"));
}

export interface Settings {
  docsPath: string;
  auditPath: string;
  embeddings: string;
  hrKey: string;
  financeKey: string;
  generalKey: string;
  revokedKey: string;
  llmProvider: string;
  anthropicApiKey: string;
  anthropicModel: string;
  openaiApiKey: string;
  openaiModel: string;
  llmApiKey: string;
  llmBaseUrl: string;
  llmModel: string;
  enableMcp: boolean;
  /** Every secret the audit log must redact. */
  secrets: string[];
}

function env(name: string, fallback: string): string {
  const value = process.env[name];
  return value === undefined ? fallback : value;
}

export function getSettings(): Settings {
  loadLocalEnv();
  const settings = {
    docsPath: env("ASSISTANT_DOCS_PATH", path.join(ROOT, "sample_docs")),
    auditPath: env("AUDIT_LOG_PATH", path.join(ROOT, "data", "audit.log")),
    embeddings: env("ASSISTANT_EMBEDDINGS", "transformers").trim().toLowerCase(),
    hrKey: env("HR_API_KEY", "hr_key"),
    financeKey: env("FINANCE_API_KEY", "finance_key"),
    generalKey: env("GENERAL_API_KEY", "general_key"),
    revokedKey: env("REVOKED_API_KEY", "revoked_key"),
    llmProvider: env("LLM_PROVIDER", "anthropic").trim().toLowerCase(),
    anthropicApiKey: env("ANTHROPIC_API_KEY", "").trim(),
    anthropicModel: env("ANTHROPIC_MODEL", "claude-sonnet-4-5").trim(),
    openaiApiKey: env("OPENAI_API_KEY", "").trim(),
    openaiModel: env("OPENAI_MODEL", "gpt-4.1-mini").trim(),
    llmApiKey: env("SKA_LLM_API_KEY", "").trim(),
    llmBaseUrl: env("SKA_LLM_BASE_URL", "").trim(),
    llmModel: env("SKA_LLM_MODEL", "").trim(),
    enableMcp: !["0", "false", "False"].includes(env("ASSISTANT_ENABLE_MCP", "1").trim()),
  };
  const secrets = [
    settings.hrKey,
    settings.financeKey,
    settings.generalKey,
    settings.revokedKey,
    settings.llmApiKey,
  ].filter((secret) => secret);
  return { ...settings, secrets };
}
