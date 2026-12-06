function searchKey(value: string, locale: string) {
  return value.normalize("NFC").toLocaleLowerCase(locale).normalize("NFC");
}

export function includesTurkish(text: string, query: string): boolean {
  return searchKey(text, "tr-TR").includes(searchKey(query, "tr-TR"));
}
