const normalizationForms = new Set(["NFC", "NFD", "NFKC", "NFKD"]);
const caseId = /^[a-z][a-z0-9._-]{0,79}(?![\s\S])/u;
const sha256 = /^[0-9a-f]{64}(?![\s\S])/u;

function fail(message) {
  throw new Error(message);
}

function validatedCases(suite) {
  if (suite?.version !== 1 || typeof suite.id !== "string" || !caseId.test(suite.id)
    || !suite.reports || typeof suite.reports !== "object" || Array.isArray(suite.reports)
    || !Array.isArray(suite.cases) || suite.cases.length < 1 || suite.cases.length > 100) {
    fail("Invalid catalogue suite");
  }
  const ids = new Set();
  for (const item of suite.cases) {
    if (!item || typeof item.id !== "string" || !caseId.test(item.id) || ids.has(item.id)
      || typeof item.record !== "string" || !item.record || typeof item.report !== "string"
      || !Object.hasOwn(suite.reports, item.report)
      || typeof suite.reports[item.report] !== "string" || !sha256.test(suite.reports[item.report])) {
      fail("Invalid or duplicate catalogue case");
    }
    ids.add(item.id);
    switch (item.kind) {
      case "record_search":
        if (typeof item.query !== "string" || !item.query.trim() || typeof item.expected !== "boolean") fail("Invalid search case");
        break;
      case "evidence_normalize":
        if (typeof item.evidence !== "string" || !normalizationForms.has(item.form) || typeof item.expected !== "string") fail("Invalid normalization case");
        break;
      default:
        fail("Unsupported catalogue case");
    }
  }
  return suite.cases;
}

export function runCatalogueCases(suite, reports, explorer) {
  const indices = new Map();
  const cases = validatedCases(suite);
  for (const key of new Set(cases.map(item => item.report))) {
    const report = explorer.validateReport(reports.get(key));
    const actual = report.provenance.observation_export_sha256;
    if (actual !== suite.reports[key]) fail(`Catalogue provenance changed for ${key}`);
    indices.set(key, explorer.reviewItems(report));
  }
  return cases.map(item => {
    const entry = indices.get(item.report).get(item.record);
    if (!entry) fail(`Missing catalogue record for ${item.id}`);
    let actual;
    if (item.kind === "record_search") {
      actual = explorer.recordMatches(entry.record, item.query, entry.group?.authority.value ?? "");
    } else {
      const values = entry.record.evidence.filter(field => field.kind === item.evidence);
      if (values.length !== 1) fail(`Expected one evidence field for ${item.id}`);
      actual = values[0].value.normalize(item.form);
    }
    return { id: item.id, record: item.record, expected: item.expected, actual, passed: actual === item.expected };
  });
}
