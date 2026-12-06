import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { runCatalogueCases } from "./catalogue.mjs";

const suite = JSON.parse(readFileSync(new URL("./cases.json", import.meta.url), "utf8"));
const require = createRequire(import.meta.url);

try {
  const [directory, ...extra] = process.argv.slice(2);
  if (!directory || extra.length) throw new Error("Usage: node check.mjs <translationum-root>");
  const root = resolve(directory);
  const explorer = require(resolve(root, "web/explorer.js"));
  const reports = new Map(["bnf-camus", "bnf-kafka"].map(name =>
    [name, JSON.parse(readFileSync(resolve(root, "web/examples", `${name}.json`), "utf8"))]));
  const results = runCatalogueCases(suite, reports, explorer);
  for (const item of results) {
    console.log(`${item.passed ? "PASS" : "FAIL"} ${item.id} (${item.record})`);
    if (!item.passed) console.log(`  expected ${JSON.stringify(item.expected)}; got ${JSON.stringify(item.actual)}`);
  }
  const passed = results.filter(item => item.passed).length;
  console.log(`${passed}/${results.length} Translationum catalogue cases passed.`);
  process.exitCode = passed === results.length ? 0 : 1;
} catch (error) {
  console.error(error instanceof Error ? error.message : "Catalogue replay failed.");
  process.exitCode = 2;
}
