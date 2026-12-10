import { auth, MCP_TEST_PATH, startApp, type TestContext } from "./helpers";

const MCP_HEADERS = { Accept: "application/json, text/event-stream", "Content-Type": "application/json" };

let context: TestContext;

beforeAll(async () => {
  context = await startApp();
});

afterAll(async () => {
  await context.app.close();
});

async function rpc(key: string, method: string, params: object = {}) {
  const response = await context
    .http()
    .post(MCP_TEST_PATH)
    .set({ ...MCP_HEADERS, ...auth(key) })
    .send({ jsonrpc: "2.0", id: 1, method, params });
  expect(response.status).toBe(200);
  return response.body.result;
}

async function callTool(key: string, name: string, args: object) {
  const result = await rpc(key, "tools/call", { name, arguments: args });
  return JSON.parse(result.content[0].text);
}

test("MCP lists the three tools without a team argument", async () => {
  const result = await rpc("general_key", "tools/list");
  const names = result.tools.map((tool: { name: string }) => tool.name).sort();
  expect(names).toEqual(["get_document_section", "list_sources", "search_knowledge"]);
  for (const tool of result.tools) {
    const properties = Object.keys(tool.inputSchema.properties ?? {});
    expect(properties.filter((name) => ["team", "api_key", "key"].includes(name))).toEqual([]);
  }
});

test("the MCP team comes from the key", async () => {
  const leave = "How many days of annual leave do employees get?";
  expect(JSON.stringify(await callTool("hr_key", "search_knowledge", { query: leave }))).toContain("24 days");
  expect(await callTool("general_key", "search_knowledge", { query: leave })).toEqual({ message: "Not found." });
  expect(await callTool("finance_key", "search_knowledge", { query: "salary bands" })).toEqual({ message: "Not found." });

  const sources = await callTool("general_key", "list_sources", {});
  const titles = sources.sources.map((item: { title: string }) => item.title);
  expect(titles).not.toContain("Salary Bands");
  expect(titles).not.toContain("Leave Policy");
});

test("an MCP hidden section matches a missing section", async () => {
  const hidden = await callTool("finance_key", "get_document_section", { doc_id: "hr-salary-bands", section: "band-structure" });
  const missing = await callTool("finance_key", "get_document_section", { doc_id: "no-such-doc", section: "no-such-section" });
  expect(hidden).toEqual({ message: "Not found." });
  expect(missing).toEqual(hidden);
  const visible = await callTool("hr_key", "get_document_section", { doc_id: "hr-salary-bands", section: "band-structure" });
  expect(visible.text).toContain("90,000 to 130,000");
});

test("MCP rejects bad and revoked keys", async () => {
  for (const key of ["not-a-key", "revoked_key"]) {
    const response = await context
      .http()
      .post(MCP_TEST_PATH)
      .set({ ...MCP_HEADERS, ...auth(key) })
      .send({ jsonrpc: "2.0", id: 1, method: "tools/list", params: {} });
    expect(response.status).toBe(401);
    expect(response.body).toEqual({ detail: "Unauthorized" });
  }
});
