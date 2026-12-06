import { decodeCsv, encodeCsv } from "./csv.js";
import { normalize } from "./normalization.js";
import { includesLocale } from "./search.js";
import type { CaseTarget, CsvOutcome, NormalizationForm } from "./schema.js";

type MaybePromise<T> = T | Promise<T>;

/**
 * The application behaviors a pack exercises. Every method is optional: a
 * case whose method is missing is reported as `unsupported`, not failed.
 * Methods may return promises, so an adapter can call out to another process.
 */
export interface Adapter {
  search?(text: string, query: string, locale: string): MaybePromise<boolean>;
  normalize?(text: string, form: NormalizationForm): MaybePromise<string>;
  decodeCsv?(bytes: Uint8Array): MaybePromise<CsvOutcome>;
  encodeCsv?(rows: readonly (readonly string[])[]): MaybePromise<Uint8Array>;
  changeCase?(text: string, to: CaseTarget, locale: string): MaybePromise<string>;
  sort?(items: readonly string[], locale: string): MaybePromise<string[]>;
}

/** ICU-backed reference behavior of the JavaScript runtime. */
export const referenceAdapter = {
  search: includesLocale,
  normalize,
  decodeCsv,
  encodeCsv,
  changeCase: (text: string, to: CaseTarget, locale: string) =>
    to === "upper" ? text.toLocaleUpperCase(locale) : text.toLocaleLowerCase(locale),
  sort: (items: readonly string[], locale: string) => [...items].sort(new Intl.Collator(locale).compare),
} satisfies Required<Adapter>;
