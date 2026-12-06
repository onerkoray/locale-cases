import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmdirSync, unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { referenceAdapter } from "../src/adapter.js";
import { runCases } from "../src/runner.js";
import { packSchema } from "../src/schema.js";

const fixture = new URL("../../packs/tr-core.v1.json", import.meta.url);
const pack = packSchema.parse(JSON.parse(readFileSync(fixture, "utf8")) as unknown);

test("the reference adapter satisfies every portable case", () => {
  const result = runCases(pack, referenceAdapter);
  assert.deepEqual(result.counts, { total: 16, passed: 16, failed: 0 }, JSON.stringify(result));
});

test("locale-neutral lowercasing causes observable Turkish search regressions", () => {
  const incorrect = { ...referenceAdapter, search: (text: string, query: string) =>
    text.normalize("NFC").toLowerCase().includes(query.normalize("NFC").toLowerCase()) };
  const mismatches = runCases(pack, incorrect, "search").results.filter(item => !item.passed);
  assert.ok(mismatches.some(item => item.id === "search.dotless-i"));
  assert.ok(mismatches.some(item => item.id === "search.dotted-i"));
});

test("CSV encoder drift fails even when the decoder first produces correct cells", () => {
  const incorrect = { ...referenceAdapter, encodeCsv: (rows: readonly (readonly string[])[]) =>
    new TextEncoder().encode(rows.map(row => row.join(",")).join("\n")) };
  const result = runCases(pack, incorrect, "csv");
  const regression = result.results.find(item => item.id === "csv.quoted-comma-and-newline");
  assert.equal(regression?.passed, false);
  assert.equal((regression?.actual as { status: string }).status, "round_trip_mismatch");
});

test("the pack rejects duplicate IDs, invalid scalar text, and extra fields", () => {
  assert.equal(packSchema.safeParse({ ...pack, cases: [pack.cases[0], pack.cases[0]] }).success, false);
  const first = pack.cases[0];
  assert.ok(first);
  assert.equal(packSchema.safeParse({ ...pack, cases: [{ ...first, extra: 1 }] }).success, false);
  assert.equal(packSchema.safeParse({ ...pack, cases: [{
    kind: "normalize", id: "invalid", label: "Lone surrogate", input: { text: "\ud800", form: "NFC" }, expected: "",
  }] }).success, false);
});

test("CLI emits a machine-readable report and rejects invalid selection", () => {
  const cli = fileURLToPath(new URL("../src/cli.js", import.meta.url));
  const file = fileURLToPath(fixture);
  const result = spawnSync(process.execPath, [cli, "--pack", file, "--kind", "csv", "--format", "json"], { encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(JSON.parse(result.stdout).counts, { total: 7, passed: 7, failed: 0 });
  const invalid = spawnSync(process.execPath, [cli, "--pack", file, "--kind", "unknown"], { encoding: "utf8" });
  assert.equal(invalid.status, 2);
  assert.equal(invalid.stdout, "");
});

test("CLI returns exit 1 with a report for a well-formed case that fails", t => {
  const directory = mkdtempSync(join(tmpdir(), "locale-cases-"));
  const path = join(directory, "case.json");
  t.after(() => {
    unlinkSync(path);
    rmdirSync(directory);
  });
  const testCase = pack.cases.find(item => item.kind === "search");
  assert.ok(testCase);
  writeFileSync(path, JSON.stringify({ ...pack, cases: [{ ...testCase, expected: !testCase.expected }] }));
  const cli = fileURLToPath(new URL("../src/cli.js", import.meta.url));
  const result = spawnSync(process.execPath, [cli, "--pack", path, "--format", "json"], { encoding: "utf8" });
  assert.equal(result.status, 1, result.stderr);
  assert.deepEqual(JSON.parse(result.stdout).counts, { total: 1, passed: 0, failed: 1 });
});
