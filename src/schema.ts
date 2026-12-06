import { z } from "zod";

const id = z.string().regex(/^[a-z][a-z0-9._-]{0,79}(?![\s\S])/u);
const label = z.string().min(1).max(180);
const text = z.string().max(8192).refine(value => !/[\uD800-\uDFFF]/u.test(value), "Expected Unicode scalar text");
const locale = z.string().min(2).max(35).refine(value => {
  try {
    return Intl.getCanonicalLocales(value)[0] === value;
  } catch {
    return false;
  }
}, "Expected a canonical BCP 47 language tag");
const common = { id, label };
const search = z.strictObject({
  kind: z.literal("search"),
  ...common,
  input: z.strictObject({ text, query: text.min(1) }),
  expected: z.boolean(),
});
const normalization = z.strictObject({
  kind: z.literal("normalize"),
  ...common,
  input: z.strictObject({ text, form: z.enum(["NFC", "NFD", "NFKC", "NFKD"]) }),
  expected: text,
});
const csv = z.strictObject({
  kind: z.literal("csv"),
  ...common,
  input: z.discriminatedUnion("encoding", [
    z.strictObject({ encoding: z.literal("utf8"), text }),
    z.strictObject({ encoding: z.literal("hex"), hex: z.string().max(16384).regex(/^(?:[a-fA-F0-9]{2})*(?![\s\S])/u) }),
  ]),
  expected: z.discriminatedUnion("status", [
    z.strictObject({ status: z.literal("ok"), rows: z.array(z.array(text).min(1).max(100)).max(100) }),
    z.strictObject({ status: z.literal("invalid_utf8") }),
    z.strictObject({ status: z.literal("invalid_csv") }),
  ]),
});
const caseMapping = z.strictObject({
  kind: z.literal("case"),
  ...common,
  input: z.strictObject({ text, to: z.enum(["upper", "lower"]) }),
  expected: text,
});
const sort = z.strictObject({
  kind: z.literal("sort"),
  ...common,
  input: z.strictObject({ items: z.array(text.max(256)).min(2).max(100) }),
  expected: z.array(text.max(256)).min(2).max(100),
}).superRefine((item, ctx) => {
  const key = (values: string[]) => [...values].sort().join("\u0000");
  if (key(item.input.items) !== key(item.expected)) {
    ctx.addIssue({ code: "custom", path: ["expected"], message: "Expected order must be a permutation of the items" });
  }
});

export const caseKinds = ["search", "normalize", "csv", "case", "sort"] as const;
export const caseSchema = z.discriminatedUnion("kind", [search, normalization, csv, caseMapping, sort]);
export const packSchema = z.strictObject({
  version: z.literal(1),
  id,
  /** Locale under which search, case mapping and sorting are evaluated. */
  locale,
  /** Optional free-text statement of the product policy the pack encodes. */
  policy: z.string().min(1).max(2000).optional(),
  cases: z.array(caseSchema).min(1).max(500),
}).superRefine((pack, ctx) => {
  const seen = new Set<string>();
  for (const [index, item] of pack.cases.entries()) {
    if (seen.has(item.id)) ctx.addIssue({ code: "custom", path: ["cases", index, "id"], message: "Duplicate case ID" });
    seen.add(item.id);
  }
});

export type Case = z.infer<typeof caseSchema>;
export type Pack = z.infer<typeof packSchema>;
export type CaseKind = Case["kind"];
export type CsvOutcome = Extract<Case, { kind: "csv" }>["expected"];
export type NormalizationForm = Extract<Case, { kind: "normalize" }>["input"]["form"];
export type CaseTarget = Extract<Case, { kind: "case" }>["input"]["to"];
