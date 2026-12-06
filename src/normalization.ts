import type { NormalizationForm } from "./schema.js";

export function normalize(text: string, form: NormalizationForm): string {
  return text.normalize(form);
}
