import { createApp } from "./app";

async function main(): Promise<void> {
  const host = process.env.HOST ?? "127.0.0.1";
  const port = Number.parseInt(process.env.PORT ?? "8000", 10);
  const app = await createApp();
  await app.listen(port, host);
  console.log(`Secure Knowledge Assistant listening on http://${host}:${port}`);
}

void main();
