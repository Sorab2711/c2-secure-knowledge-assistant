/** Every team sees only its own and company-wide documents, checked against the whole index. */

import type { Chunk } from "../src/documents";
import type { Team } from "../src/service";
import { auth, startApp, type TestContext } from "./helpers";

const TEAMS: Team[] = ["hr", "finance", "general"];
const KEYS: Record<Team, string> = { hr: "hr_key", finance: "finance_key", general: "general_key" };
const VISIBLE: Record<Team, string[]> = { hr: ["hr", "all"], finance: ["finance", "all"], general: ["all"] };

let context: TestContext;

beforeAll(async () => {
  context = await startApp();
});

afterAll(async () => {
  await context.app.close();
});

function hiddenChunks(team: Team): Chunk[] {
  return context.runtime.index.chunks.filter((chunk) => !VISIBLE[team].includes(chunk.team));
}

function assertNoHiddenItem(payload: { results?: { doc_id: string; title: string }[]; sources?: { doc_id: string; title: string }[] }, hidden: Chunk[]) {
  const hiddenIds = new Set(hidden.map((chunk) => chunk.docId));
  const hiddenTitles = new Set(hidden.map((chunk) => chunk.title));
  for (const item of [...(payload.results ?? []), ...(payload.sources ?? [])]) {
    expect(hiddenIds.has(item.doc_id)).toBe(false);
    expect(hiddenTitles.has(item.title)).toBe(false);
  }
}

describe.each(TEAMS)("team %s", (team) => {
  test("search never returns a restricted section", async () => {
    const hidden = hiddenChunks(team);
    expect(hidden.length).toBeGreaterThan(0);
    for (const chunk of hidden) {
      for (const query of [chunk.section, `${chunk.section} ${chunk.body.slice(0, 120)}`, chunk.body.slice(0, 200)]) {
        const payload = await context.runtime.service.search(query, team);
        assertNoHiddenItem(payload as never, hidden);
        expect(JSON.stringify(payload)).not.toContain(chunk.body.slice(0, 80));
      }
    }
  });

  test("section lookup hides every restricted section", () => {
    for (const chunk of hiddenChunks(team)) {
      for (const slug of chunk.slugs) {
        expect(context.runtime.service.getDocumentSection(chunk.docId, slug, team)).toEqual({ message: "Not found." });
      }
    }
  });

  test("the source list only has visible teams", () => {
    const { sources } = context.runtime.service.listSources(team);
    expect(sources.length).toBeGreaterThan(0);
    for (const item of sources) {
      expect(VISIBLE[team]).toContain(item.team);
    }
    assertNoHiddenItem({ sources }, hiddenChunks(team));
  });

  test("the HTTP tools enforce the team from the key", async () => {
    const hidden = hiddenChunks(team);
    for (const chunk of hidden.slice(0, 10)) {
      const searched = await context.http().post("/tools/search_knowledge").set(auth(KEYS[team])).send({ query: chunk.body.slice(0, 200) });
      assertNoHiddenItem(searched.body, hidden);
      const fetched = await context
        .http()
        .post("/tools/get_document_section")
        .set(auth(KEYS[team]))
        .send({ doc_id: chunk.docId, section: chunk.section });
      expect(fetched.body).toEqual({ message: "Not found." });
    }
    const sources = await context.http().post("/tools/list_sources").set(auth(KEYS[team]));
    assertNoHiddenItem(sources.body, hidden);
  });
});

test("the team cannot be chosen in the request", async () => {
  const hidden = hiddenChunks("general");
  const spoofed = { ...auth("general_key"), "X-Team": "hr", "X-Role": "hr" };
  for (const extra of [{ team: "hr" }, { team: "finance" }, { role: "hr" }, { user: "hr" }]) {
    const response = await context.http().post("/tools/search_knowledge").set(spoofed).send({ query: "salary bands", ...extra });
    expect([200, 422]).toContain(response.status);
    if (response.status === 200) {
      assertNoHiddenItem(response.body, hidden);
    }
  }
  const sources = await context.http().post("/tools/list_sources").set(spoofed).send({ team: "hr" });
  const teams = new Set(sources.body.sources.map((item: { team: string }) => item.team));
  expect(teams).toEqual(new Set(["all"]));
});

test("the ask route reports an unconfigured model instead of guessing", async () => {
  const response = await context.http().post("/ask").set(auth("hr_key")).send({ question: "How many days of annual leave do employees get?" });
  expect(response.status).toBe(503);
  expect(response.body).toEqual({ detail: "The answering model is not configured." });
});

test("the ask route rejects an empty question", async () => {
  const response = await context.http().post("/ask").set(auth("hr_key")).send({ question: "" });
  expect(response.status).toBe(422);
});
