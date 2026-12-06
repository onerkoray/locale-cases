import { z } from "zod";

const id = z.string().regex(/^[a-z][a-z0-9._-]{0,79}(?![\s\S])/u);
const label = z.string().min(1).max(180);
const text = z.string().max(8192).refine(value => !/[\uD800-\uDFFF]/u.test(value), "Expected Unicode scalar text");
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

export const caseSchema = z.discriminatedUnion("kind", [search, normalization, csv]);
export const packSchema = z.strictObject({
  version: z.literal(1),
  id,
  locale: z.literal("tr-TR"),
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
