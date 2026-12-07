import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmdirSync, unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { referenceAdapter } from "../src/adapter.js";
import { ExecAdapter } from "../src/exec.js";
import { markdownMatrix } from "../src/matrix.js";
import { runCases } from "../src/runner.js";
import { packSchema } from "../src/schema.js";

const fixture = new URL("../../packs/tr-core.v1.json", import.meta.url);
const pack = packSchema.parse(JSON.parse(readFileSync(fixture, "utf8")) as unknown);
const german = packSchema.parse(JSON.parse(readFileSync(new URL("../../packs/de-core.v1.json", import.meta.url), "utf8")) as unknown);
const pythonAdapter = fileURLToPath(new URL("../../adapters/python/stdlib.py", import.meta.url));
const python = process.platform === "win32" ? "python" : "python3";
const hasPython = spawnSync(python, ["--version"]).status === 0;

test("the reference adapter satisfies every portable case", async () => {
  for (const [item, total] of [[pack, 25], [german, 8]] as const) {
    const result = await runCases(item, referenceAdapter);
    assert.deepEqual(result.counts, { total, passed: total, failed: 0, unsupported: 0, error: 0 }, JSON.stringify(result));
  }
});

test("locale-neutral lowercasing causes observable Turkish search regressions", async () => {
  const incorrect = { ...referenceAdapter, search: (text: string, query: string) =>
    text.normalize("NFC").toLowerCase().includes(query.normalize("NFC").toLowerCase()) };
  const mismatches = (await runCases(pack, incorrect, { kind: "search" })).results.filter(item => !item.passed);
  assert.ok(mismatches.some(item => item.id === "search.dotless-i"));
  assert.ok(mismatches.some(item => item.id === "search.dotted-i"));
});

test("root-locale case mapping and code point sorting fail the Turkish pack", async () => {
  const incorrect = { ...referenceAdapter,
    changeCase: (text: string, to: string) => to === "upper" ? text.toUpperCase() : text.toLowerCase(),
    sort: (items: readonly string[]) => [...items].sort() };
  const result = await runCases(pack, incorrect);
  const failed = new Set(result.results.filter(item => item.status === "failed").map(item => item.id));
  for (const id of ["case.upper-dotted-i", "case.lower-capital-i", "case.lower-dotted-capital-i", "sort.alphabet", "sort.case-is-secondary"]) {
    assert.ok(failed.has(id), id);
  }
  assert.ok(!failed.has("case.upper-mixed") || failed.has("case.upper-dotted-i"));
});

test("a missing behavior is reported as unsupported, not as a failure", async () => {
  const { sort: _sort, changeCase: _case, ...partial } = referenceAdapter;
  const result = await runCases(pack, partial);
  assert.equal(result.counts.unsupported, 9);
  assert.equal(result.counts.failed, 0);
  const throwing = { ...referenceAdapter, sort: () => { throw new Error("boom"); } };
  assert.equal((await runCases(pack, throwing, { kind: "sort" })).counts.error, 3);
});

test("sort expectations must be a permutation of the items", () => {
  const first = german.cases.find(item => item.kind === "sort");
  assert.ok(first && first.kind === "sort");
  const broken = { ...first, expected: [...first.expected.slice(1), "Extra"] };
  assert.equal(packSchema.safeParse({ ...german, cases: [broken] }).success, false);
  assert.equal(packSchema.safeParse({ ...german, locale: "de_DE" }).success, false);
});

test("an external adapter speaks the exec protocol", { skip: !hasPython && "Python is not installed" }, async () => {
  const adapter = new ExecAdapter([python, pythonAdapter]);
  try {
    const result = await runCases(pack, adapter, { name: "python" });
    const status = new Map(result.results.map(item => [item.id, item.status]));
    assert.equal(result.counts.total, 25);
    assert.equal(result.counts.error, 0, JSON.stringify(result.results.filter(r => r.status === "error")));
    // Python's str.lower()/upper() and sorted() ignore the locale.
    assert.equal(status.get("case.upper-dotted-i"), "failed");
    assert.equal(status.get("sort.alphabet"), "failed");
    assert.equal(status.get("search.dotted-i"), "failed");
    // Its csv module accepts rows of different widths.
    assert.equal(status.get("csv.ragged-rows"), "failed");
    assert.equal(status.get("normalize.compose-cedilla"), "passed");
    assert.equal(status.get("csv.quoted-comma-and-newline"), "passed");
    const matrix = markdownMatrix(pack, [await runCases(pack, referenceAdapter), result]);
    assert.match(matrix, /\| case\.upper-dotted-i \| case \| `İSTANBUL` \| ✓ \| ✗ `ISTANBUL` \|/u);
  } finally {
    await adapter.close();
  }
});

test("an adapter that dies or answers garbage produces errors, not a hang", async () => {
  const dead = new ExecAdapter([process.execPath, "-e", "process.exit(3)"]);
  const result = await runCases(pack, dead, { kind: "search" });
  assert.equal(result.counts.error, result.counts.total);
  await dead.close();
  const garbage = new ExecAdapter([process.execPath, "-e", "process.stdin.on('data', () => process.stdout.write('nope\\n'))"]);
  assert.equal((await runCases(pack, garbage, { kind: "normalize" })).counts.error, 4);
  await garbage.close();
});

test("CSV encoder drift fails even when the decoder first produces correct cells", async () => {
  const incorrect = { ...referenceAdapter, encodeCsv: (rows: readonly (readonly string[])[]) =>
    new TextEncoder().encode(rows.map(row => row.join(",")).join("\n")) };
  const result = await runCases(pack, incorrect, { kind: "csv" });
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
  assert.deepEqual(JSON.parse(result.stdout).reports[0].counts, { total: 7, passed: 7, failed: 0, unsupported: 0, error: 0 });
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
  assert.deepEqual(JSON.parse(result.stdout).reports[0].counts, { total: 1, passed: 0, failed: 1, unsupported: 0, error: 0 });
});

const psql = process.env.LOCALE_CASES_TEST_PSQL?.split(" ").filter(Boolean);
test("PostgreSQL with the ICU collation meets every database case; the default does not",
  { skip: (!psql || !hasPython) && "set LOCALE_CASES_TEST_PSQL to a psql command" }, async () => {
    const adapter = fileURLToPath(new URL("../../adapters/postgres/adapter.py", import.meta.url));
    const icu = new ExecAdapter([python, adapter, "icu", ...(psql ?? [])]);
    const plain = new ExecAdapter([python, adapter, "default", ...(psql ?? [])]);
    try {
      const withIcu = await runCases(pack, icu, { name: "pg-icu" });
      assert.equal(withIcu.counts.failed + withIcu.counts.error, 0, JSON.stringify(withIcu.results.filter(r => !r.passed && r.status !== "unsupported")));
      assert.equal(withIcu.counts.unsupported, 7, "CSV is not a database behavior");
      const withDefault = await runCases(pack, plain, { name: "pg-default" });
      const status = new Map(withDefault.results.map(item => [item.id, item.status]));
      assert.equal(status.get("case.upper-dotted-i"), "failed");
      assert.equal(status.get("sort.dotless-before-dotted"), "failed");
    } finally {
      await icu.close();
      await plain.close();
    }
  });

const mysql = process.env.LOCALE_CASES_TEST_MYSQL?.split(" ").filter(Boolean);
test("MySQL/MariaDB: the language collation keeps i and ı apart, the server default does not",
  { skip: (!mysql || !hasPython) && "set LOCALE_CASES_TEST_MYSQL to a mysql client command" }, async () => {
    const adapter = fileURLToPath(new URL("../../adapters/mysql/adapter.py", import.meta.url));
    const modes = ["locale", "locale-as", "default"].map(mode => new ExecAdapter([python, adapter, mode, ...(mysql ?? [])]));
    try {
      const statuses: Map<string, string>[] = [];
      for (const [i, adapterForMode] of modes.entries()) {
        const report = await runCases(pack, adapterForMode, { name: `mysql-${i}` });
        assert.equal(report.counts.error, 0, JSON.stringify(report.results.filter(r => r.status === "error")));
        assert.equal(report.counts.unsupported, 11, "normalization and CSV are not database behaviors");
        statuses.push(new Map(report.results.map(item => [item.id, item.status])));
      }
      const [withLocale, , withDefault] = statuses;
      assert.ok(withLocale && withDefault);
      assert.equal(withLocale.get("search.dotted-i"), "passed");
      assert.equal(withLocale.get("search.dotless-is-distinct"), "passed");
      assert.equal(withLocale.get("sort.alphabet"), "passed");
      assert.equal(withDefault.get("search.dotless-is-distinct"), "failed");
      assert.equal(withDefault.get("sort.alphabet"), "failed");
    } finally {
      for (const adapterForMode of modes) await adapterForMode.close();
    }
  });
