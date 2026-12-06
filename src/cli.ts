#!/usr/bin/env node
import { open, stat } from "node:fs/promises";
import { parseArgs } from "node:util";
import { referenceAdapter, type Adapter } from "./adapter.js";
import { ExecAdapter } from "./exec.js";
import { markdownMatrix } from "./matrix.js";
import { runCases, type Report } from "./runner.js";
import { caseKinds, packSchema, type CaseKind } from "./schema.js";

const limit = 512 * 1024;
const usage = `Usage: locale-cases --pack cases.json [options]

  --kind KIND          only run search, normalize, csv, case or sort cases
  --exec NAME=COMMAND  also run an external adapter (repeatable); COMMAND is
                       split on spaces and started without a shell
  --skip-reference     do not run the built-in reference adapter
  --strict             count unsupported cases as failures
  --format FORMAT      text (default), json or markdown (a case x adapter matrix)

Exit status: 0 all selected cases pass, 1 a case fails, 2 invalid usage or input.`;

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

function parseExec(spec: string): { name: string; argv: string[] } {
  const match = /^([a-z][a-z0-9._-]{0,39})=(.+)$/u.exec(spec);
  const argv = match?.[2]?.trim().split(/\s+/u) ?? [];
  if (!match?.[1] || argv.length === 0) throw new Error(`Invalid --exec ${JSON.stringify(spec)}; expected NAME=COMMAND.`);
  return { name: match[1], argv };
}

async function main() {
  const { values } = parseArgs({
    options: {
      pack: { type: "string" }, kind: { type: "string" }, format: { type: "string" },
      exec: { type: "string", multiple: true }, "skip-reference": { type: "boolean" },
      strict: { type: "boolean" }, help: { type: "boolean", short: "h" },
    },
  });
  if (values.help) {
    console.log(usage);
    return 0;
  }
  const { pack, format = "text" } = values;
  const kind = values.kind as CaseKind | undefined;
  if (!pack || !["text", "json", "markdown"].includes(format) || (kind !== undefined && !caseKinds.includes(kind))) {
    throw new Error("Invalid options. Use --help.");
  }
  const execs = (values.exec ?? []).map(parseExec);
  const names = [...(values["skip-reference"] ? [] : ["reference"]), ...execs.map(e => e.name)];
  if (names.length === 0) throw new Error("No adapter to run.");
  if (new Set(names).size !== names.length) throw new Error("Adapter names must be unique.");
  const validated = packSchema.safeParse(await readPack(pack));
  if (!validated.success) {
    const issues = validated.error.issues.slice(0, 8).map(issue => issue.path.join(".") || "(root)");
    throw new Error(`Invalid case pack at ${issues.join(", ")}.`);
  }
  const adapters: { name: string; adapter: Adapter; close?: () => Promise<void> }[] = [];
  if (!values["skip-reference"]) adapters.push({ name: "reference", adapter: referenceAdapter });
  const reports: Report[] = [];
  try {
    for (const { name, argv } of execs) {
      const adapter = new ExecAdapter(argv);
      adapters.push({ name, adapter, close: () => adapter.close() });
    }
    for (const { name, adapter } of adapters) {
      reports.push(await runCases(validated.data, adapter, { kind, name }));
    }
  } finally {
    await Promise.all(adapters.map(a => a.close?.()));
  }
  if (!reports[0]?.counts.total) throw new Error("The pack has no cases for this kind.");
  if (format === "json") {
    console.log(JSON.stringify({ version: 2, pack: validated.data.id, locale: validated.data.locale, reports }, null, 2));
  } else if (format === "markdown") {
    console.log(markdownMatrix(validated.data, reports));
  } else {
    for (const report of reports) {
      if (reports.length > 1) console.log(`# ${report.adapter}`);
      for (const item of report.results) {
        console.log(`${{ passed: "PASS", failed: "FAIL", unsupported: "SKIP", error: "ERROR" }[item.status]} ${item.id}`);
        if (item.status === "failed" || item.status === "error") {
          console.log(`  expected ${JSON.stringify(item.expected)}; got ${JSON.stringify(item.actual)}`);
        }
      }
      const { passed, total, unsupported } = report.counts;
      console.log(`${passed}/${total} cases passed${unsupported ? `, ${unsupported} unsupported` : ""}.`);
    }
  }
  const failing = reports.some(r => r.counts.failed + r.counts.error + (values.strict ? r.counts.unsupported : 0) > 0);
  return failing ? 1 : 0;
}

try {
  process.exitCode = await main();
} catch (error) {
  console.error(`locale-cases: ${error instanceof SyntaxError ? "Invalid pack JSON." : (error instanceof Error ? error.message : "Unknown error.")}`);
  process.exitCode = 2;
}
