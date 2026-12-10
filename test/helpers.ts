import { createServer } from "http";
import type { INestApplication } from "@nestjs/common";
import request from "supertest";

import { createApp } from "../src/app";
import { buildRuntime, type Runtime } from "../src/runtime";

/**
 * Requests in tests use this path for the MCP endpoint. It is rewritten to /mcp before it reaches
 * the app, so no test depends on a network layer that rewrites responses for paths ending in /mcp.
 */
export const MCP_TEST_PATH = "/rpc";

export interface TestContext {
  runtime: Runtime;
  app: INestApplication;
  http: () => ReturnType<typeof request>;
}

export async function startApp(): Promise<TestContext> {
  const runtime = await buildRuntime();
  const app = await createApp(runtime, { logger: false });
  const inner = app.getHttpServer();
  const http = () =>
    request(
      createServer((req, res) => {
        if (req.url === MCP_TEST_PATH) {
          req.url = "/mcp";
        }
        inner.emit("request", req, res);
      }),
    );
  return { runtime, app, http };
}

export function auth(key: string): Record<string, string> {
  return { "X-API-Key": key };
}
