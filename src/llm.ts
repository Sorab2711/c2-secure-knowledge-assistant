/** Chat model adapters used by the LangGraph agent. */

import type { BaseMessage } from "@langchain/core/messages";

import type { Settings } from "./config";

/** POST /ask was called but no model API key is set. */
export class LLMNotConfigured extends Error {
  constructor() {
    super("The answering model is not configured.");
  }
}

export interface ChatModel {
  complete(system: string, user: string): Promise<string>;
}

function textOf(content: unknown): string {
  if (typeof content === "string") {
    return content;
  }
  if (Array.isArray(content)) {
    return content
      .map((block) => (typeof block === "object" && block !== null && "text" in block ? String(block.text) : ""))
      .filter((text) => text)
      .join("\n");
  }
  return String(content);
}

class LangChainChat implements ChatModel {
  constructor(private readonly model: { invoke(messages: BaseMessage[]): Promise<{ content: unknown }> }) {}

  async complete(system: string, user: string): Promise<string> {
    const { SystemMessage, HumanMessage } = await import("@langchain/core/messages");
    const result = await this.model.invoke([new SystemMessage(system), new HumanMessage(user)]);
    return textOf(result.content);
  }
}

async function anthropicChat(model: string, apiKey: string): Promise<ChatModel> {
  const { ChatAnthropic } = await import("@langchain/anthropic");
  return new LangChainChat(new ChatAnthropic({ model, apiKey, temperature: 0, maxTokens: 800 }));
}

/** OpenAI, or any OpenAI-compatible endpoint when baseUrl is set (for example OpenRouter). */
async function openaiChat(model: string, apiKey: string, baseUrl = ""): Promise<ChatModel> {
  const { ChatOpenAI } = await import("@langchain/openai");
  return new LangChainChat(
    new ChatOpenAI({
      model,
      apiKey,
      temperature: 0,
      maxTokens: 800,
      ...(baseUrl ? { configuration: { baseURL: baseUrl } } : {}),
    }),
  );
}

export async function buildChatModel(settings: Settings): Promise<ChatModel> {
  if (settings.llmApiKey) {
    return openaiChat(settings.llmModel || settings.openaiModel, settings.llmApiKey, settings.llmBaseUrl);
  }
  if (settings.llmProvider === "openai") {
    if (!settings.openaiApiKey) {
      throw new LLMNotConfigured();
    }
    return openaiChat(settings.openaiModel, settings.openaiApiKey);
  }
  if (settings.llmProvider === "anthropic") {
    if (!settings.anthropicApiKey) {
      throw new LLMNotConfigured();
    }
    return anthropicChat(settings.anthropicModel, settings.anthropicApiKey);
  }
  throw new LLMNotConfigured();
}
