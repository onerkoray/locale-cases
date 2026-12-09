// The browser page's data: every case of every pack has a result in every
// column of the committed matrices, and the modules the page loads stay free
// of Node.js built-ins.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { parseMatrix, siteData } from "./site-data.mjs";

const packs = ["tr-core", "de-core"].map(id => JSON.parse(readFileSync(`packs/${id}.v1.json`, "utf8")));

test("every committed column covers every case", () => {
  const data = siteData();
  assert.equal(data.columns.length, 10);
  for (const pack of packs) {
    for (const column of data.columns) {
      const results = data.results[pack.id][column.id];
      assert.deepEqual(Object.keys(results).sort(), pack.cases.map(c => c.id).sort(), `${pack.id} / ${column.id}`);
    }
  }
  // Pinned against the README: PostgreSQL's ICU collation passes all 18 Turkish database cases.
  assert.equal(Object.values(data.results["tr-core"]["pg-icu"]).filter(r => r.status === "passed").length, 18);
});

test("a failed cell keeps the value the adapter produced", () => {
  const parsed = parseMatrix("## tr-core (tr-TR)\n\n| case | kind | expected | a |\n|---|---|---|---|\n| case.x | case | `İ` | ✗ `I` |\n| case.y | case | `i` | – |\n");
  assert.deepEqual(parsed["tr-core"].a, { "case.x": { status: "failed", actual: "I" }, "case.y": { status: "unsupported" } });
});

test("the page's modules import no Node.js built-ins", () => {
  for (const name of ["adapter", "csv", "normalization", "runner", "search"]) {
    assert.doesNotMatch(readFileSync(`dist/src/${name}.js`, "utf8"), /from "node:/, name);
  }
});
