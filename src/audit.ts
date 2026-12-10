/** Append-only call log. Stores team and outcome, never the API key or document text. */

import { appendFileSync, mkdirSync } from "node:fs";
import path from "node:path";

export interface AuditEntry {
  team: string;
  tool: string;
  query: string;
  outcome: string;
}

export class AuditLog {
  private readonly secrets: string[];

  constructor(
    readonly path: string,
    secrets: string[] = [],
  ) {
    this.secrets = secrets.filter((secret) => secret);
  }

  redact(text: string): string {
    let redacted = text;
    for (const secret of this.secrets) {
      redacted = redacted.split(secret).join("[redacted]");
    }
    return redacted;
  }

  write({ team, tool, query, outcome }: AuditEntry): void {
    const entry = {
      time: new Date().toISOString(),
      team,
      tool,
      query: this.redact(query).slice(0, 500),
      outcome,
    };
    const line = this.redact(JSON.stringify(entry));
    mkdirSync(path.dirname(this.path), { recursive: true });
    appendFileSync(this.path, `${line}\n`, "utf-8");
  }
}
