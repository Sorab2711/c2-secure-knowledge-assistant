/** HTTP API: POST /ask plus the three knowledge tools, with API key authentication. */

import { Body, Controller, Get, HttpCode, HttpException, Inject, Logger, Post, Req, UseGuards } from "@nestjs/common";

import { AgentService } from "./agent.service";
import { ApiKeyGuard, type AuthedRequest } from "./api-key.guard";
import { LLMNotConfigured } from "./llm";
import { NOT_FOUND_MESSAGE, UNKNOWN_ANSWER } from "./messages";
import type { Runtime } from "./runtime";
import { RUNTIME } from "./tokens";

const logger = new Logger("assistant");

function text(body: unknown, field: string, max: number): string {
  const value = typeof body === "object" && body !== null ? (body as Record<string, unknown>)[field] : undefined;
  if (typeof value !== "string" || value.length < 1 || value.length > max) {
    throw new HttpException(
      { detail: [{ loc: ["body", field], msg: `${field} must be a string of 1 to ${max} characters` }] },
      422,
    );
  }
  return value;
}

function outcomeOf(payload: object): string {
  return "message" in payload && payload.message === NOT_FOUND_MESSAGE ? "not_found" : "ok";
}

@Controller()
export class ApiController {
  constructor(
    @Inject(RUNTIME) private readonly runtime: Runtime,
    private readonly agents: AgentService,
  ) {}

  @Get("health")
  health(): { status: string } {
    return { status: "ok" };
  }

  @Post("ask")
  @HttpCode(200)
  @UseGuards(ApiKeyGuard)
  async ask(@Body() body: unknown, @Req() request: AuthedRequest) {
    const question = text(body, "question", 2000);
    const { team } = request.principal;
    const audit = this.runtime.audit;
    try {
      const result = await (await this.agents.get()).ask(question, team);
      audit.write({ team, tool: "ask", query: question, outcome: result.answer === UNKNOWN_ANSWER ? "refused" : "answered" });
      return result;
    } catch (error) {
      if (error instanceof LLMNotConfigured) {
        audit.write({ team, tool: "ask", query: question, outcome: "unavailable" });
        throw new HttpException({ detail: "The answering model is not configured." }, 503);
      }
      // The message is truncated and the question and excerpts are never logged here.
      const status = (error as { status?: number } | null)?.status;
      const detail = error instanceof Error ? `${error.name}: ${error.message.slice(0, 200)}` : typeof error;
      logger.warn(`ask failed: ${detail}${status ? ` (HTTP ${status})` : ""}`);
      audit.write({ team, tool: "ask", query: question, outcome: "error" });
      throw new HttpException({ detail: "The assistant could not answer." }, 502);
    }
  }

  @Post("tools/search_knowledge")
  @HttpCode(200)
  @UseGuards(ApiKeyGuard)
  async searchKnowledge(@Body() body: unknown, @Req() request: AuthedRequest) {
    const query = text(body, "query", 2000);
    const { team } = request.principal;
    const payload = await this.runtime.service.search(query, team);
    this.runtime.audit.write({ team, tool: "search_knowledge", query, outcome: outcomeOf(payload) });
    return payload;
  }

  @Post("tools/get_document_section")
  @HttpCode(200)
  @UseGuards(ApiKeyGuard)
  getDocumentSection(@Body() body: unknown, @Req() request: AuthedRequest) {
    const docId = text(body, "doc_id", 200);
    const section = text(body, "section", 200);
    const { team } = request.principal;
    const payload = this.runtime.service.getDocumentSection(docId, section, team);
    this.runtime.audit.write({ team, tool: "get_document_section", query: `${docId} ${section}`, outcome: outcomeOf(payload) });
    return payload;
  }

  @Post("tools/list_sources")
  @HttpCode(200)
  @UseGuards(ApiKeyGuard)
  listSources(@Req() request: AuthedRequest) {
    const { team } = request.principal;
    const payload = this.runtime.service.listSources(team);
    this.runtime.audit.write({ team, tool: "list_sources", query: "", outcome: "ok" });
    return payload;
  }
}
