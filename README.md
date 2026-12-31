# Locale Cases

<!-- project-logo -->
<img src="brand/logo.svg" alt="Locale Cases logo" width="72">

[![CI](https://github.com/onerkoray/locale-cases/actions/workflows/ci.yml/badge.svg)](https://github.com/onerkoray/locale-cases/actions/workflows/ci.yml) [![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![locale-cases on npm](https://img.shields.io/npm/v/locale-cases)](https://www.npmjs.com/package/locale-cases)

[Cite v0.1.0](CITATION.cff) · [DOI 10.5281/zenodo.25832343](https://doi.org/10.5281/zenodo.25832343)

Portable, policy-explicit test cases for the locale behavior users see:
search, case mapping, sorting, Unicode normalization and CSV round trips.
A pack states what the product should do in a locale; adapters connect it to
the code that actually does it, in any language.

```text
$ locale-cases --pack packs/tr-core.v1.json --exec "python=python3 adapters/python/stdlib.py" --format markdown
| case                     | expected     | reference | python               |
| case.upper-dotted-i      | İSTANBUL     | ✓         | ✗ ISTANBUL           |
| case.lower-dotted-capital-i | izmir     | ✓         | ✗ i̇zmi̇r (i + U+0307) |
| sort.alphabet            | cam, çay, …  | ✓         | ✗ cam, gazete, …, çay |
| csv.ragged-rows          | invalid_csv  | ✓         | ✗ ok                 |
| passed                   |              | 25/25     | 13/25                |
```

Full tables: [docs/compatibility.md](docs/compatibility.md).

**In the browser:** [locale-cases.korayoner.dev](https://locale-cases.korayoner.dev/) runs both packs live in your browser three ways (locale-aware, no locale given, locale-blind), sets the results beside the committed Python, PostgreSQL, MySQL and MariaDB runs, and lets you try your own text. Build it with `npm run site` (output in `_site/`).

The database is often where locale behavior breaks. Against PostgreSQL 17
([docs/postgresql.md](docs/postgresql.md)), the ICU collation of the
pack's locale (`COLLATE "tr-TR-x-icu"`) passes every database case, while
the default `en_US.utf8` collation of the official images passes 10 of 18
Turkish cases on Debian and 9 on Alpine: `upper('istanbul')` is
`ISTANBUL`, and `ORDER BY` puts `Ilık` before `ılık`, on Alpine `çay` after
`uçak`.

MySQL 8.4 and MariaDB 11.4 ([docs/mysql.md](docs/mysql.md)) split on the
same pack. With the Turkish collation both keep `i` and `ı` apart in
`LIKE` and sort the alphabet correctly, but only MariaDB's
`utf8mb4_uca1400_turkish_ai_ci` also maps case the Turkish way: MySQL's
`UPPER('istanbul' COLLATE utf8mb4_tr_0900_ai_ci)` is `ISTANBUL`. The server
defaults pass 5 of the 14 database cases on both, and neither server can
normalize Unicode, so a decomposed `İ` never matches. The German
collations are phonebook order (`Äpfel` before `Apfel`), not the
dictionary order the German pack asks for.

## Why another test suite

| | what it checks | expected outcomes | locale policy | runs against your app |
|---|---|---|---|---|
| [Unicode conformance](https://github.com/unicode-org/conformance) | i18n libraries (ICU4C/J/X, ECMA-402) against CLDR | yes | CLDR only | no: libraries |
| [csv-spectrum](https://github.com/maxogden/csv-spectrum) | CSV parsers | yes | none | JavaScript tests |
| [Big List of Naughty Strings](https://github.com/minimaxir/big-list-of-naughty-strings) | input robustness | no | none | inputs only |
| `NormalizationTest.txt`, ICU test data | one Unicode algorithm each | yes | none | library level |
| **locale-cases** | application behavior across search, case, sort, normalization, CSV | yes | **written in the pack**, per product | **any language**, via `--exec` |

Library conformance says ICU sorts Turkish correctly. It does not say that
your search box, your database collation, or your CSV export uses it. A pack
records the product decision ("accents are significant", "ı and i are
distinct letters") as data, and the same cases run against the JavaScript
front end, the Python back end and the export job.

## Run

Use Node.js 22 or later. Install [Locale Cases from npm](https://www.npmjs.com/package/locale-cases) in your project and run the bundled packs:

```sh
npm install --save-dev locale-cases@0.2.0
npm exec --offline -- locale-cases --pack node_modules/locale-cases/packs/tr-core.v1.json
npm exec --offline -- locale-cases --pack node_modules/locale-cases/packs/de-core.v1.json
```

To run the tests from a source checkout:

```sh
npm ci --ignore-scripts --no-audit --no-fund
npm test
npm run demo
node dist/src/cli.js --pack packs/tr-core.v1.json --kind csv --format json
node dist/src/cli.js --pack packs/de-core.v1.json --exec "python=python3 adapters/python/stdlib.py"
```

The CLI runs the built-in reference adapter (the runtime's ICU) and every
`--exec` adapter. It exits 0 when all selected cases pass, 1 when an
expectation fails or an adapter errors and 2 for invalid usage or input.
Cases an adapter does not implement are reported as unsupported; `--strict`
fails them.
The CLI reads a local pack and makes no runtime network calls.

For a local archive install, use the `locale-cases-0.2.0.tgz` produced by
`npm pack`. Install it in a consuming project and pass the path to a case pack:

```sh
npm install --save-dev --ignore-scripts /path/to/locale-cases-0.2.0.tgz
npm exec --offline -- locale-cases --pack node_modules/locale-cases/packs/tr-core.v1.json
```

Installation needs the npm dependencies or a populated local npm cache.

## Packs

| pack | locale | cases | covers |
|---|---|---:|---|
| [tr-core](packs/tr-core.v1.json) | `tr-TR` | 25 | dotted/dotless I in search, case mapping and order; ç ğ ö ş ü ordering; NFC/NFKC; UTF-8 CSV |
| [de-core](packs/de-core.v1.json) | `de-DE` | 8 | ß ↔ SS and ẞ; umlauts sorting with their base letters; umlauts significant in search |

## Policy in the Turkish pack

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
- **Case mapping** follows Turkish rules: `i` ↔ `İ`, `ı` ↔ `I`, and `İ`
  lowercases to a single `i`, not `i` + U+0307.
- **Sorting** follows CLDR `tr`: `c < ç`, `g < ğ`, `ı < i`, `o < ö`, `s < ş`,
  `u < ü`; letter case is a secondary difference.

## Architecture and integration

`packs/` contains versioned JSON expectations. `src/schema.ts` validates a
pack, `src/runner.ts` evaluates the cases, and the adapters provide the
application behaviors. The search, normalization and CSV reference
implementations are independent modules. `src/cli.ts` handles local input,
reporting and the CI exit code.

A version 1 pack has an `id`, a canonical BCP 47 `locale`, an optional
`policy` statement and a `cases` array.
Each case has a unique `id`, a `kind`, a short `label`, `input` and
`expected`. Kinds are `search`, `normalize`, `csv`, `case` and `sort`; a
sort expectation must be a permutation of its items. CSV input supports
UTF-8 text or hex bytes for malformed encoding cases. See [the reusable Turkish pack](packs/tr-core.v1.json).

To test a JavaScript application, import `packSchema` and `runCases` from
`locale-cases`, validate the pack and `await runCases(pack, adapter)` in a
test. The typed [adapter contract](src/adapter.ts) has optional, possibly
asynchronous methods for search, normalization, CSV, case mapping and
sorting. For any other language, write a small program that speaks the
[exec protocol](adapters/README.md) and pass it with `--exec`. Keep expected outcomes in the pack so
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
