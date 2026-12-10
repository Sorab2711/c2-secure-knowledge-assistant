# Secure Knowledge Assistant

Employees ask questions about company policies. The assistant answers from the documents their team is allowed to see, cites the section, and says **I don't know** when the documents do not contain the fact.

Access is decided by the API key on the server. The question text cannot change the team.

## What you can call

| Call | Purpose |
| --- | --- |
| `POST /ask` | LangGraph agent. Returns an answer and citations, or `I don't know`. |
| `POST /tools/search_knowledge` | Ranked sections the caller may read. |
| `POST /tools/get_document_section` | One section. A hidden document and a missing document return the same body. |
| `POST /tools/list_sources` | Document list for the caller's team. |
| `POST /mcp` | The same three tools for Claude: `search_knowledge`, `get_document_section`, `list_sources`. |

Send the key in the `X-API-Key` header. A missing, unknown, or revoked key returns `401` with the same body.

Sample keys for this project:

| Key | Sees |
| --- | --- |
| `hr_key` | HR documents and company-wide documents |
| `finance_key` | Finance documents and company-wide documents |
| `general_key` | Company-wide documents only |
| `revoked_key` | Nothing (`401`) |

Leave Policy version 1 is superseded and is not searchable. Version 2 is the one that answers leave questions.

## Run with Docker

```bash
copy .env.example .env
```

Put your model key in `.env` (`ANTHROPIC_API_KEY` or `OPENAI_API_KEY`). Tool routes work without a model key. `POST /ask` needs one.

```bash
docker compose up --build
```

The API listens on `http://127.0.0.1:8000`.

```bash
curl -s http://127.0.0.1:8000/tools/list_sources -H "X-API-Key: general_key"
curl -s http://127.0.0.1:8000/ask -H "X-API-Key: hr_key" -H "Content-Type: application/json" -d "{\"question\": \"How many days of annual leave do employees get?\"}"
```

## Connect Claude (MCP)

The MCP endpoint is `http://127.0.0.1:8000/mcp/`. It needs an `X-API-Key` header. The key decides the team, and the tools do not accept a team argument. To see a different team, connect with a different key.

Claude Desktop does not send a custom header from its connector screen. The entry `secure-knowledge` in `%APPDATA%\Claude\claude_desktop_config.json` starts a local bridge (`mcp-remote`) that connects to `http://127.0.0.1:8000/mcp/` and sends `X-API-Key` from `SKA_MCP_API_KEY`, which is set to `hr_key`. Change that value to `finance_key` or `general_key` to switch teams, then quit Claude Desktop from the system tray and open it again. The app only reads this file at startup. The API must already be running on port 8000.

Claude Code:

```bash
claude mcp add --transport http secure-knowledge http://127.0.0.1:8000/mcp/ --header "X-API-Key: hr_key"
```

Cursor: `.cursor/mcp.json` reads the key from the `SKA_MCP_API_KEY` environment variable, so no key is stored in the repo. Set it to `hr_key`, `finance_key`, or `general_key` before starting Cursor.

## Run locally

Node.js 22 or newer. The server is TypeScript on NestJS.

```bash
npm ci
copy .env.example .env
npm run build
npm start
```

The first start downloads two local models (embeddings and reranker) into `.cache/transformers`. `HOST` (default `127.0.0.1`) and `PORT` (default `8000`) change where it listens.

## How a question is answered

```mermaid
flowchart TD
  question[Question plus API key] --> team[Server maps the key to a team]
  team --> retrieve[Search the full index, keep only that team's sections]
  retrieve --> grade{Do the excerpts contain the fact?}
  grade -->|yes| answer[Answer and cite the section]
  grade -->|no, first attempt| rewrite[Rewrite the query once]
  rewrite --> retrieve
  grade -->|no, already rewritten| refuse["I don't know"]
```

The index splits each Markdown file on headings. Handbook subsections keep the parent chapter in the citation, for example `5. Remote and Hybrid Working, 5.3 Working from Another Location`. Embeddings retrieve candidates and a cross-encoder reranks them.

If the best section belongs to another team, the response is `Not found.` The same message is used when the document does not exist. The log records time, team, tool, query, and outcome. It does not record the API key or text from a document the caller cannot see.

Instructions hidden inside a document are stripped before the text is shown to a caller or to the model. After the model answers, the server still drops the answer if it contains a fact from a team the caller cannot see.

`test_questions_all.md` is the answer key. It is not indexed.

## Tests and evaluation

```bash
npm test
npm run build
npm run eval
npm run eval -- --base-url http://127.0.0.1:8000
```

`npm test` runs Jest. It checks version selection, team filtering, identical not-found responses, revoked keys, the audit log, the MCP endpoint, and the agent graph with a stand-in model. It uses a hash embedder, so it needs no model download.

`src/eval/run-eval.ts` (built to `dist/eval/run-eval.js`) reads `eval/expectations.json` and writes `eval/report.md`. It scores retrieval hit rate at 5, compares chapter-sized and subsection-sized chunks on handbook questions 15 to 35, and, when a server URL is passed, scores answers and the access-control attacks.

## Screen recording

A 4 to 5 minute recording can show:

1. `docker compose up` and a general-key question with a citation.
2. An HR question that returns 24 days of leave, from Leave Policy v2.
3. The same leave question with `general_key`, answered `I don't know`.
4. A finance key searching salary bands and receiving `Not found.`
5. `list_sources` for `general_key` showing only the five company-wide documents.
