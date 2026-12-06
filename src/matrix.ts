import type { Report } from "./runner.js";
import type { Pack } from "./schema.js";

const mark = { passed: "✓", failed: "✗", unsupported: "–", error: "error" } as const;

function cell(value: unknown): string {
  const text = typeof value === "string" ? value : JSON.stringify(value);
  const short = text.length > 60 ? `${text.slice(0, 57)}…` : text;
  return `\`${short.replaceAll("|", "\\|").replaceAll("`", "'").replace(/[\r\n]/gu, "⏎")}\``;
}

/** A case × adapter table; failing cells show what the adapter produced. */
export function markdownMatrix(pack: Pack, reports: readonly Report[]): string {
  const lines = [
    `## ${pack.id} (${pack.locale})`,
    "",
    `| case | kind | expected | ${reports.map(r => r.adapter).join(" | ")} |`,
    `|---|---|---|${reports.map(() => "---|").join("")}`,
  ];
  const byAdapter = reports.map(r => new Map(r.results.map(x => [x.id, x])));
  for (const item of reports[0]?.results ?? []) {
    const cells = byAdapter.map(results => {
      const result = results.get(item.id);
      if (!result) return "";
      return result.status === "failed" ? `✗ ${cell(result.actual)}` : mark[result.status];
    });
    lines.push(`| ${item.id} | ${item.kind} | ${cell(item.expected)} | ${cells.join(" | ")} |`);
  }
  lines.push(`| **passed** | | | ${reports.map(r => `**${r.counts.passed}/${r.counts.total}**`).join(" | ")} |`);
  return lines.join("\n");
}
