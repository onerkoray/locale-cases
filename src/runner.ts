import { isDeepStrictEqual } from "node:util";
import type { Adapter } from "./adapter.js";
import type { Case, CaseKind, Pack } from "./schema.js";

export type Status = "passed" | "failed" | "unsupported" | "error";

export interface CaseResult {
  id: string;
  kind: CaseKind;
  label: string;
  status: Status;
  passed: boolean;
  expected: unknown;
  actual: unknown;
}

export interface Report {
  version: 2;
  pack: string;
  locale: string;
  adapter: string;
  counts: { total: number; passed: number; failed: number; unsupported: number; error: number };
  results: CaseResult[];
}

/** Thrown by an adapter for a behavior it does not implement. */
export class Unsupported extends Error {
  constructor(message = "unsupported") {
    super(message);
  }
}

function need<T>(method: T | undefined): T {
  if (method === undefined) throw new Unsupported();
  return method;
}

function inputBytes(input: Extract<Case, { kind: "csv" }>["input"]) {
  return input.encoding === "utf8" ? new TextEncoder().encode(input.text) : Uint8Array.from(Buffer.from(input.hex, "hex"));
}

async function observe(testCase: Case, adapter: Adapter, locale: string): Promise<unknown> {
  switch (testCase.kind) {
    case "search":
      return need(adapter.search).call(adapter, testCase.input.text, testCase.input.query, locale);
    case "normalize":
      return need(adapter.normalize).call(adapter, testCase.input.text, testCase.input.form);
    case "case":
      return need(adapter.changeCase).call(adapter, testCase.input.text, testCase.input.to, locale);
    case "sort":
      return need(adapter.sort).call(adapter, [...testCase.input.items], locale);
    case "csv": {
      const decode = need(adapter.decodeCsv);
      const encode = need(adapter.encodeCsv);
      const decoded = await decode.call(adapter, inputBytes(testCase.input));
      if (decoded.status !== "ok") return decoded;
      // An encoder receives a copy so it cannot change the original observation.
      const encoded = await encode.call(adapter, decoded.rows.map(row => [...row]));
      const roundTrip = await decode.call(adapter, encoded);
      return isDeepStrictEqual(decoded, roundTrip) ? decoded : { status: "round_trip_mismatch", decoded, roundTrip };
    }
  }
}

/** Evaluate a pack against an adapter. Cases run one after another. */
export async function runCases(pack: Pack, adapter: Adapter, options: { kind?: CaseKind; name?: string } = {}): Promise<Report> {
  const results: CaseResult[] = [];
  for (const item of pack.cases) {
    if (options.kind !== undefined && item.kind !== options.kind) continue;
    let status: Status;
    let actual: unknown;
    try {
      actual = await observe(item, adapter, pack.locale);
      status = isDeepStrictEqual(actual, item.expected) ? "passed" : "failed";
    } catch (error) {
      status = error instanceof Unsupported ? "unsupported" : "error";
      actual = { status: status === "unsupported" ? "unsupported" : "adapter_error" };
    }
    results.push({ id: item.id, kind: item.kind, label: item.label, status, passed: status === "passed", expected: item.expected, actual });
  }
  const count = (status: Status) => results.filter(result => result.status === status).length;
  return {
    version: 2, pack: pack.id, locale: pack.locale, adapter: options.name ?? "reference",
    counts: { total: results.length, passed: count("passed"), failed: count("failed"), unsupported: count("unsupported"), error: count("error") },
    results,
  };
}
