# Locale Cases

[![CI](https://github.com/onerkoray/locale-cases/actions/workflows/ci.yml/badge.svg)](https://github.com/onerkoray/locale-cases/actions/workflows/ci.yml) [![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

A portable test pack for user-facing locale behavior. The first pack covers
Turkish search, Unicode normalization and UTF-8 CSV round trips.

## Run the MVP

Use Node.js 22 or later. From the project root:

```sh
npm ci --ignore-scripts --no-audit --no-fund
npm test
npm run demo
node dist/src/cli.js --pack packs/tr-core.v1.json --kind csv --format json
```

The local CLI uses a reference adapter. It exits 0 when all selected
cases pass, 1 when an expectation fails and 2 for invalid usage or input.
The CLI reads a local pack and makes no runtime network calls.

For a local archive install, use the `locale-cases-0.1.0.tgz` produced by
`npm pack`. Install it in a consuming project and pass the path to a case pack:

```sh
npm install --save-dev --ignore-scripts /path/to/locale-cases-0.1.0.tgz
npm exec --offline -- locale-cases --pack node_modules/locale-cases/packs/tr-core.v1.json
```

Installation needs the npm dependencies or a populated local npm cache.

## Policy in the first pack

- **Turkish search** applies NFC and Turkish case conversion before substring
  matching. In this policy, dotted and dotless I are distinct and accents are
  significant. The pack does not model stemming or fuzzy search.
- **Normalization** checks the exact resulting Unicode text in the requested
  normalization form. Cases cover canonical composition, compatibility
  handling and preserving an emoji sequence.
- **CSV** reads strict UTF-8, consumes an optional leading BOM and checks comma
  separation, quoted fields, LF and CRLF records, and consistent row width.
  Successful cases assert decoded cells and a decode/encode/decode round trip.
  Encoding uses CRLF and UTF-8 without a BOM. Whitespace and Unicode in cell
  values are preserved. The CSV adapter is meant for data interchange. Review
  values before opening generated CSV in a spreadsheet.

## Architecture and integration

`packs/` contains versioned JSON expectations. `src/schema.ts` validates a
pack, `src/runner.ts` evaluates the cases, and the adapters provide the
application behaviors. The search, normalization and CSV reference
implementations are independent modules. `src/cli.ts` handles local input,
reporting and the CI exit code.

A version 1 pack has an `id`, `locale`, and a `cases` array.
Each case has a unique `id`, a `kind`, a short `label`, `input` and
`expected`. CSV input supports UTF-8 text or hex bytes for malformed
encoding cases. See [the reusable Turkish pack](packs/tr-core.v1.json).

To test an application, import `packSchema` and `runCases` from
`locale-cases`. Validate the pack and call `runCases(pack, adapter)`
from a test. Implement the typed
[adapter contract](src/adapter.ts) with your application's search,
normalization and CSV functions. Keep expected outcomes in the pack so
other implementations can reuse the same cases.

## Translationum integration

Run `npm run test:translationum -- ../translationum` to use the actual
Translationum explorer and the two local BnF reports already in its repository.
The integration selects published records by ID and checks the reports'
observation export identifiers. It covers a Turkish edition of *L’Étranger*
and a French edition of *La Métamorphose*. The scope and attribution of the
catalogue metadata are documented beside Translationum's reports.

Translationum uses accent-insensitive, dotless-I-folded catalogue search.
Its integration tests use that product policy. The independent Turkish
reference pack keeps accents and the `i`/`ı` distinction significant.
The catalogue check loads the existing explorer's matcher from a trusted
Translationum checkout and examines
normalized evidence in memory. It does not rewrite the source reports.

After editing the integration, run
`node integrations/translationum/stage.mjs ../translationum` to refresh
the three files checked by Translationum CI. Its check requires only Node.

See [security](SECURITY.md) before sharing reports or processing private data.
