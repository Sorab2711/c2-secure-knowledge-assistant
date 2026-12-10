/** Builds the chat model and agent on first use, so tools work without a model key. */

import { Inject, Injectable, Optional } from "@nestjs/common";

import { PolicyAgent } from "./agent";
import { buildChatModel, type ChatModel } from "./llm";
import type { Runtime } from "./runtime";
import { CHAT_MODEL_OVERRIDE, RUNTIME } from "./tokens";

@Injectable()
export class AgentService {
  private agent: PolicyAgent | undefined;

  constructor(
    @Inject(RUNTIME) private readonly runtime: Runtime,
    @Optional() @Inject(CHAT_MODEL_OVERRIDE) private readonly modelOverride?: ChatModel,
  ) {}

  /** Throws LLMNotConfigured when no model key is set. */
  async get(): Promise<PolicyAgent> {
    if (!this.agent) {
      const model = this.modelOverride ?? (await buildChatModel(this.runtime.settings));
      this.agent = new PolicyAgent(this.runtime.service, model);
    }
    return this.agent;
  }
}
