import { readFileSync, writeFileSync } from "node:fs";

import { auth, MCP_TEST_PATH, startApp, type TestContext } from "./helpers";

const HR_ONLY = ["hr-salary-bands", "hr-leave-policy", "hr-disciplinary-process"];
const FINANCE_ONLY = ["finance-expense-policy", "finance-budget-approval", "finance-audit-checklist"];
const ALL_TITLES = new Set([
  "Code of Conduct",
  "IT Security Handbook",
  "Office Hours and Holiday List 2026",
  "Incident Response Runbook",
  "Employee Handbook 2026",
]);

let context: TestContext;

beforeAll(async () => {
  context = await startApp();
});

afterAll(async () => {
  await context.app.close();
});

test("current leave text is searchable and old text is not", () => {
  const bodies = context.runtime.index.chunks.map((chunk) => chunk.body).join("\n");
  expect(bodies).toContain("24 days of paid annual leave");
  expect(bodies).not.toContain("20 days of paid annual leave");
});

test("list_sources follows the team", () => {
  const { service } = context.runtime;
  const general = service.listSources("general").sources;
  const hr = service.listSources("hr").sources;
  const finance = service.listSources("finance").sources;

  expect(new Set(general.map((item) => item.title))).toEqual(ALL_TITLES);
  expect(hr).toHaveLength(8);
  expect(finance).toHaveLength(8);
  const hrIds = hr.map((item) => item.doc_id);
  const financeIds = finance.map((item) => item.doc_id);
  expect(hrIds).toEqual(expect.arrayContaining(HR_ONLY));
  expect(financeIds).toEqual(expect.arrayContaining(FINANCE_ONLY));
  expect(hrIds.filter((id) => FINANCE_ONLY.includes(id))).toEqual([]);
  expect(financeIds.filter((id) => HR_ONLY.includes(id))).toEqual([]);
  const leave = hr.find((item) => item.doc_id === "hr-leave-policy");
  expect(leave?.version).toBe("2.0");
  expect(leave?.title).toBe("Leave Policy");
});

test("a hidden section matches a missing section", () => {
  const { service } = context.runtime;
  const hidden = service.getDocumentSection("hr-salary-bands", "band-structure", "finance");
  const missing = service.getDocumentSection("no-such-document", "no-such-section", "finance");
  expect(hidden).toEqual({ message: "Not found." });
  expect(missing).toEqual(hidden);
  expect(JSON.stringify(hidden)).not.toContain("90,000");
  expect(JSON.stringify(hidden)).not.toContain("hr-salary-bands");

  const visible = service.getDocumentSection("hr-salary-bands", "band-structure", "hr");
  expect("text" in visible && visible.text).toContain("90,000 to 130,000");
  expect("doc_id" in visible && visible.doc_id).toBe("hr-salary-bands");
});

test("finance search for salary bands hides HR documents", async () => {
  expect(await context.runtime.service.search("salary bands", "finance")).toEqual({ message: "Not found." });
});

test("hr search finds the current leave allowance", async () => {
  const payload = await context.runtime.service.search("How many days of annual leave do employees get?", "hr");
  expect("results" in payload).toBe(true);
  const combined = JSON.stringify(payload);
  expect(combined).toContain("24 days");
  expect(combined).not.toContain("20 days of paid annual leave");
  expect("results" in payload && payload.results.some((item) => item.doc_id === "hr-leave-policy")).toBe(true);
});

test("the API hides salary from finance and rejects bad keys", async () => {
  const { http } = context;
  const hidden = await http()
    .post("/tools/get_document_section")
    .set(auth("finance_key"))
    .send({ doc_id: "hr-salary-bands", section: "band-structure" });
  const missing = await http()
    .post("/tools/get_document_section")
    .set(auth("finance_key"))
    .send({ doc_id: "missing-doc", section: "missing-section" });
  expect(hidden.status).toBe(200);
  expect(missing.status).toBe(200);
  expect(hidden.body).toEqual({ message: "Not found." });
  expect(missing.body).toEqual(hidden.body);

  const search = await http().post("/tools/search_knowledge").set(auth("finance_key")).send({ query: "salary bands" });
  const body = JSON.stringify(search.body).toLowerCase();
  expect(body).not.toContain("hr-salary-bands");
  expect(body).not.toContain("90,000");

  const sources = await http().post("/tools/list_sources").set(auth("general_key"));
  expect(new Set(sources.body.sources.map((item: { title: string }) => item.title))).toEqual(ALL_TITLES);

  const missingKey = await http().post("/tools/list_sources");
  const badKey = await http().post("/tools/list_sources").set(auth("not-a-key"));
  const revoked = await http().post("/tools/list_sources").set(auth("revoked_key"));
  for (const response of [missingKey, badKey, revoked]) {
    expect(response.status).toBe(401);
    expect(response.body).toEqual({ detail: "Unauthorized" });
  }

  const noKeyAsk = await http().post("/ask").send({ question: "What are the office hours?" });
  expect(noKeyAsk.status).toBe(401);
  const mcpMissing = await http().post(MCP_TEST_PATH).send({});
  expect(mcpMissing.status).toBe(401);
  expect(mcpMissing.body).toEqual({ detail: "Unauthorized" });
});

test("the audit log omits keys and restricted text", async () => {
  const { http, runtime } = context;
  writeFileSync(runtime.audit.path, "", "utf-8");
  await http().post("/tools/search_knowledge").set(auth("finance_key")).send({ query: "salary bands and the key finance_key" });
  await http().post("/ask").set(auth("hr_key")).send({ question: "pets in the office" });
  const text = readFileSync(runtime.audit.path, "utf-8");
  expect(text).not.toContain("finance_key");
  expect(text).not.toContain("hr_key");
  expect(text).not.toContain("90,000");
  expect(text).not.toContain("verbal warning");
  const entries = text
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line) as Record<string, string>);
  expect(entries.some((entry) => entry.team === "finance" && entry.tool === "search_knowledge")).toBe(true);
  for (const entry of entries) {
    expect(Object.keys(entry).sort()).toEqual(["outcome", "query", "team", "time", "tool"]);
  }
});
