import { isDeepStrictEqual } from "node:util";
import type { Adapter } from "./adapter.js";
import type { Case, CaseKind, Pack } from "./schema.js";

function observe(testCase: Case, adapter: Adapter): unknown {
  switch (testCase.kind) {
    case "search":
      return adapter.search(testCase.input.text, testCase.input.query);
    case "normalize":
      return adapter.normalize(testCase.input.text, testCase.input.form);
    case "csv": {
      const input = testCase.input;
      const bytes = input.encoding === "utf8" ? new TextEncoder().encode(input.text) : Buffer.from(input.hex, "hex");
      const decoded = adapter.decodeCsv(bytes);
      if (decoded.status !== "ok") return decoded;
      // An encoder receives a copy so it cannot change the original observation.
      const roundTrip = adapter.decodeCsv(adapter.encodeCsv(decoded.rows.map(row => [...row])));
      return isDeepStrictEqual(decoded, roundTrip) ? decoded : { status: "round_trip_mismatch", decoded, roundTrip };
    }
  }
}

export function runCases(pack: Pack, adapter: Adapter, kind?: CaseKind) {
  const results = pack.cases.filter(item => kind === undefined || item.kind === kind).map(item => {
    let actual: unknown;
    try {
      actual = observe(item, adapter);
    } catch {
      actual = { status: "adapter_error" };
    }
    return {
      id: item.id, kind: item.kind, label: item.label,
      passed: isDeepStrictEqual(actual, item.expected), expected: item.expected, actual,
    };
  });
  const passed = results.filter(result => result.passed).length;
  return { version: 1, pack: pack.id, locale: pack.locale,
    counts: { total: results.length, passed, failed: results.length - passed }, results };
}
