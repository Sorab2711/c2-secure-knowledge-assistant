/** MCP endpoint at /mcp. Stateless: each request gets a server bound to the caller's team. */

import { All, Controller, Inject, Req, Res, UseGuards } from "@nestjs/common";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import type { Response } from "express";

import { ApiKeyGuard, type AuthedRequest } from "./api-key.guard";
import { buildMcpServer } from "./mcp-tools";
import type { Runtime } from "./runtime";
import { RUNTIME } from "./tokens";

// DNS rebinding protection: only local Host headers are served.
const LOCAL_HOST = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i;

// Length and framing headers belong to the connection, so Express computes them while streaming.
const CONNECTION_HEADERS = new Set(["content-length", "transfer-encoding", "connection", "keep-alive"]);

function rpcError(res: Response, status: number, message: string): void {
  res.status(status).json({ jsonrpc: "2.0", error: { code: -32000, message }, id: null });
}

function toWebRequest(request: AuthedRequest): Request {
  const headers = new Headers();
  for (const [name, value] of Object.entries(request.headers)) {
    if (value !== undefined) {
      headers.set(name, Array.isArray(value) ? value.join(", ") : value);
    }
  }
  return new Request(`http://${request.headers.host}${request.originalUrl}`, {
    method: "POST",
    headers,
    body: JSON.stringify(request.body ?? null),
  });
}

@Controller("mcp")
@UseGuards(ApiKeyGuard)
export class McpController {
  constructor(@Inject(RUNTIME) private readonly runtime: Runtime) {}

  @All()
  async handle(@Req() request: AuthedRequest, @Res() response: Response): Promise<void> {
    if (!LOCAL_HOST.test(request.headers.host ?? "")) {
      rpcError(response, 421, "Invalid Host header");
      return;
    }
    if (request.method !== "POST") {
      response.setHeader("Allow", "POST");
      rpcError(response, 405, "Method not allowed.");
      return;
    }
    const server = buildMcpServer(this.runtime, request.principal);
    const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
    response.on("close", () => {
      void transport.close();
      void server.close();
    });
    await server.connect(transport);
    const reply = await transport.handleRequest(toWebRequest(request), { parsedBody: request.body });

    // Stream the reply without a Content-Length, so it always goes out chunked.
    response.status(reply.status);
    reply.headers.forEach((value, name) => {
      if (!CONNECTION_HEADERS.has(name.toLowerCase())) {
        response.setHeader(name, value);
      }
    });
    if (reply.body === null) {
      response.end();
      return;
    }
    const reader = reply.body.getReader();
    for (let chunk = await reader.read(); !chunk.done; chunk = await reader.read()) {
      response.write(chunk.value);
    }
    response.end();
  }
}
