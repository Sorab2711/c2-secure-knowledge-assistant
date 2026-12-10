import { DynamicModule, Module } from "@nestjs/common";

import { AgentService } from "./agent.service";
import { ApiController } from "./api.controller";
import { ApiKeyGuard } from "./api-key.guard";
import type { ChatModel } from "./llm";
import { McpController } from "./mcp.controller";
import type { Runtime } from "./runtime";
import { CHAT_MODEL_OVERRIDE, RUNTIME } from "./tokens";

export interface AppOptions {
  /** Replaces the configured chat model. Used by tests. */
  model?: ChatModel;
  logger?: false;
}

@Module({})
export class AppModule {
  static register(runtime: Runtime, options: AppOptions = {}): DynamicModule {
    return {
      module: AppModule,
      controllers: runtime.settings.enableMcp ? [ApiController, McpController] : [ApiController],
      providers: [
        { provide: RUNTIME, useValue: runtime },
        { provide: CHAT_MODEL_OVERRIDE, useValue: options.model },
        ApiKeyGuard,
        AgentService,
      ],
    };
  }
}
