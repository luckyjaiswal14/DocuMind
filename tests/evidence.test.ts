import { expect, it } from "vitest";
import { applicable, resolve, policies, calculate } from "../src/evidence";
import { parseTextDocument } from "../server/document-parser";
it("switches at midnight on the effective date", () => {
  expect(applicable("2026-03-31")).toEqual([policies[0]]);
  expect(applicable("2026-04-01")).toEqual([policies[1]]);
  expect(
    applicable(
      "2026-04-01",
      policies.map((p) => ({ ...p, until: "" })),
    ),
  ).toHaveLength(2);
});
it("verifies both operands of a dated answer and rejects mismatches", () => {
  for (const p of policies)
    for (const a of [p.rule, p.effective]) {
      expect(resolve(policies, a)?.join("")).toBe(p.text);
      for (const patch of [
        { start: a.start + 1 },
        { end: a.end + 1 },
        { version: "other" },
        { quote: "wrong" },
        { page: 2 },
      ])
        expect(resolve(policies, { ...a, ...patch })).toBeUndefined();
      expect(resolve([], a)).toBeUndefined();
    }
});
it("requires a compatible positive case quantity", () => {
  expect(calculate(3, "case")).toBe(75);
  expect(calculate(3, "day")).toBeUndefined();
  expect(calculate(0, "case")).toBeUndefined();
});
it("rejects malformed UTF-8", async () => {
  await expect(
    parseTextDocument(Buffer.from([255]), "bad.txt"),
  ).rejects.toThrow();
});

import { chunkDocument } from "../server/chunking";
import { extractCitations } from "../server/verification";
it("keeps repeated passages distinct through extraction and citation", async () => {
  const parsed = await parseTextDocument(
    Buffer.from("😀  repeated\nrule\n\n😀  repeated\nrule"),
    "sample.txt",
  );
  const chunks = chunkDocument(parsed, "doc", {
    maxWordsPerChunk: 3,
    overlapWords: 0,
  });
  expect(chunks).toHaveLength(2);
  expect(chunks[0].content).toBe(chunks[1].content);
  const { citations } = extractCitations("Answer [S1]", [
    {
      tag: "S1",
      chunk: chunks[1],
      score: 1,
      semanticScore: 1,
      keywordScore: 1,
      citationId: "S1",
    },
  ]);
  const anchor = citations[0].anchor!;
  expect(anchor.start).toBe(chunks[0].content.length + 2);
  expect(
    resolve(
      [{ version: "doc", page: 1, text: parsed.pages[0].content }],
      anchor,
    )?.[2],
  ).toBe("");
});
