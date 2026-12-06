import { parse } from "csv-parse/sync";
import type { CsvOutcome } from "./schema.js";

export function decodeCsv(bytes: Uint8Array): CsvOutcome {
  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return { status: "invalid_utf8" };
  }
  try {
    const rows = parse(text, {
      record_delimiter: ["\r\n", "\n"],
      max_record_size: 8192,
    }) as string[][];
    return { status: "ok", rows };
  } catch {
    return { status: "invalid_csv" };
  }
}

export function encodeCsv(rows: readonly (readonly string[])[]): Uint8Array {
  const lines = rows.map(row => row.map(field => `"${field.replaceAll('"', '""')}"`).join(","));
  return new TextEncoder().encode(lines.length ? lines.join("\r\n") + "\r\n" : "");
}
