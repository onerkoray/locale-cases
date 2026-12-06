function searchKey(value: string, locale: string) {
  return value.normalize("NFC").toLocaleLowerCase(locale).normalize("NFC");
}

/** Substring match after NFC and locale-aware lowercasing; accents significant. */
export function includesLocale(text: string, query: string, locale: string): boolean {
  return searchKey(text, locale).includes(searchKey(query, locale));
}

export function includesTurkish(text: string, query: string): boolean {
  return includesLocale(text, query, "tr-TR");
}
