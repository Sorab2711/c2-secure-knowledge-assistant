import "reflect-metadata";

import type { INestApplication } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

import { AppModule, type AppOptions } from "./app.module";
import { buildRuntime, type Runtime } from "./runtime";

export async function createApp(runtime?: Runtime, options: AppOptions = {}): Promise<INestApplication> {
  const app = await NestFactory.create(AppModule.register(runtime ?? (await buildRuntime()), options), {
    logger: options.logger === false ? false : ["log", "warn", "error"],
  });
  await app.init();
  return app;
}
