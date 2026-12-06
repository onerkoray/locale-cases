# Changelog

## 0.2.0

- **Any language.** `--exec NAME=COMMAND` runs a pack against an external
  program over JSON Lines (protocol `locale-cases.exec/1`, see
  [adapters/README.md](adapters/README.md)). A Python standard-library
  adapter ships as the first example.
- **Comparison matrix.** Several adapters run in one call; `--format markdown`
  prints a case × adapter table. [docs/compatibility.md](docs/compatibility.md)
  compares the ICU reference with Python's standard library: 13/25 Turkish and
  6/8 German cases pass there.
- **New case kinds:** `case` (locale-aware upper/lower) and `sort`
  (collation order; the expectation must be a permutation of the items).
- **More locales.** `locale` accepts any canonical BCP 47 tag; packs may state
  their `policy`. New `de-core` pack; `tr-core` grows to 25 cases.
- **Unsupported is not failed.** Adapter methods are optional and may be
  asynchronous; missing behaviors are reported as `unsupported`
  (`--strict` fails them), thrown errors as `error`.
- Breaking: `runCases` is asynchronous and takes `{ kind, name }`; reports
  have `version: 2` with `status` per case; `--format json` prints
  `{ version, pack, locale, reports: [...] }`.

## 0.1.0

- Add a versioned Turkish pack with 16 reusable search, normalization, and
  UTF-8 CSV cases.
- Run packs from an offline CLI or against an application adapter, with
  machine-readable results and CI exit codes.
- Replay seven locale checks against Translationum's explorer using two
  attributed BnF catalogue reports already present in its checkout.
