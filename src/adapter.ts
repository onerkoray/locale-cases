import { decodeCsv, encodeCsv } from "./csv.js";
import { normalize } from "./normalization.js";
import { includesTurkish } from "./search.js";
import type { CsvOutcome, NormalizationForm } from "./schema.js";

export interface Adapter {
  search(text: string, query: string): boolean;
  normalize(text: string, form: NormalizationForm): string;
  decodeCsv(bytes: Uint8Array): CsvOutcome;
  encodeCsv(rows: readonly (readonly string[])[]): Uint8Array;
}

export const referenceAdapter: Adapter = {
  search: includesTurkish,
  normalize,
  decodeCsv,
  encodeCsv,
};
