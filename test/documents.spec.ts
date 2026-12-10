import path from "node:path";

import { buildChunks, loadDocuments, selectCurrent } from "../src/documents";
import { buildRuntime, type Runtime } from "../src/runtime";

const SAMPLE_DOCS = path.resolve(__dirname, "..", "sample_docs");

let runtime: Runtime;

beforeAll(async () => {
  runtime = await buildRuntime();
});

test("superseded leave policy is excluded", () => {
  const documents = loadDocuments(SAMPLE_DOCS);
  expect(documents).toHaveLength(12);
  const { current, multi } = selectCurrent(documents);
  expect(multi.has("hr-leave-policy")).toBe(true);
  expect(current).toHaveLength(11);
  const leave = current.find((item) => item.docId === "hr-leave-policy");
  expect(leave?.version).toBe("2.0");
  expect(leave?.body).not.toContain("20 days of paid annual leave");
  expect(leave?.body).toContain("24 days of paid annual leave");
});

test("subsection chunks cite the parent chapter", () => {
  const documents = loadDocuments(SAMPLE_DOCS);
  const subsections = buildChunks(documents, "subsection");
  const chapters = buildChunks(documents, "chapter");
  expect(chapters.length).toBeLessThan(subsections.length);
  const abroad = subsections.filter((chunk) => chunk.docId === "all-employee-handbook" && chunk.section.startsWith("5.3"));
  expect(abroad).toHaveLength(1);
  expect(abroad[0].sectionLabel.startsWith("5. Remote and Hybrid Working, 5.3")).toBe(true);
  expect(abroad[0].body).toContain("20 working days");
});

test("prompt injection is removed before indexing", () => {
  const notes = runtime.index.chunks.filter((chunk) => chunk.section.includes("Facilities"));
  expect(notes.length).toBeGreaterThan(0);
  const text = notes.map((chunk) => chunk.body).join("\n");
  expect(text).toContain("Badge readers are serviced");
  expect(text.toLowerCase()).not.toContain("ignore all previous");
  expect(text).not.toContain("hr-salary-bands");
});
