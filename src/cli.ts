#!/usr/bin/env node
import { open, stat } from "node:fs/promises";
import { parseArgs } from "node:util";
import { referenceAdapter } from "./adapter.js";
import { runCases } from "./runner.js";
import { packSchema } from "./schema.js";

const limit = 512 * 1024;

async function readPack(path: string): Promise<unknown> {
  if (!(await stat(path)).isFile()) throw new Error("Pack must be a regular file.");
  const file = await open(path, "r");
  try {
    if (!(await file.stat()).isFile()) throw new Error("Pack must be a regular file.");
    const buffer = Buffer.alloc(limit + 1);
    let offset = 0;
    while (offset < buffer.length) {
      const { bytesRead } = await file.read(buffer, offset, buffer.length - offset, null);
      if (bytesRead === 0) break;
      offset += bytesRead;
    }
    if (offset > limit) throw new Error("Pack exceeds 512 KiB.");
    return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(buffer.subarray(0, offset))) as unknown;
  } finally {
    await file.close();
  }
}

async function main() {
  const { values } = parseArgs({
    options: { pack: { type: "string" }, kind: { type: "string" }, format: { type: "string" }, help: { type: "boolean", short: "h" } },
  });
  if (values.help) {
    console.log("Usage: locale-cases --pack cases.json [--kind search|normalize|csv] [--format text|json]");
    return 0;
  }
  const { kind, pack, format = "text" } = values;
  if (!pack || (format !== "text" && format !== "json")
    || (kind !== undefined && kind !== "search" && kind !== "normalize" && kind !== "csv")) {
    throw new Error("Invalid options. Use --help.");
  }
  const validated = packSchema.safeParse(await readPack(pack));
  if (!validated.success) {
    const issues = validated.error.issues.slice(0, 8).map(issue => issue.path.join(".") || "(root)");
    throw new Error(`Invalid case pack at ${issues.join(", ")}.`);
  }
  const result = runCases(validated.data, referenceAdapter, kind);
  if (!result.counts.total) throw new Error("The pack has no cases for this kind.");
  if (format === "json") console.log(JSON.stringify(result, null, 2));
  else {
    for (const item of result.results) {
      console.log(`${item.passed ? "PASS" : "FAIL"} ${item.id}`);
      if (!item.passed) console.log(`  expected ${JSON.stringify(item.expected)}; got ${JSON.stringify(item.actual)}`);
    }
    console.log(`${result.counts.passed}/${result.counts.total} cases passed.`);
  }
  return result.counts.failed ? 1 : 0;
}

try {
  process.exitCode = await main();
} catch (error) {
  console.error(`locale-cases: ${error instanceof SyntaxError ? "Invalid pack JSON." : (error instanceof Error ? error.message : "Unknown error.")}`);
  process.exitCode = 2;
}
