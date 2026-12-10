# Changelog

## Unreleased

### Changed

- The page follows the korayoner.dev site kit (scripts/kit/): one head with canonical address, theme colours, a favicon set (SVG, ICO, 96 px PNG, touch icon) and a social card (og.png); the family logo tile; a footer with the licence, the source and the other projects. CI checks that the page still matches the kit.

- **Browser page** (`site/`, `npm run site`, deployed by `.github/workflows/pages.yml`): both packs run live in the visitor's browser through the package's own runner, as locale-aware JavaScript, with no locale given (the device's language) and locale-blind JavaScript, beside the committed Python, PostgreSQL, MySQL and MariaDB results parsed from `docs/`. A case view shows input, expected value, what every stack produced and the locale-aware idiom; a playground runs the three approaches on any text.
- The runner no longer imports Node.js built-ins (`sameValue` and `hexBytes` replace `node:util` and `Buffer`), so it runs unchanged in browsers.
- MySQL and MariaDB adapter (`adapters/mysql/adapter.py`): search as
  `LIKE '%query%'`, `UPPER()`/`LOWER()` and `ORDER BY` under the pack
  locale's language collation (accent-insensitive or -sensitive) or the
  server default. [docs/mysql.md](docs/mysql.md), from `mysql:8.4` and
  `mariadb:11.4`: Turkish passes 8/25 on MySQL and 11/25 on MariaDB with
  the language collation, 5/25 with either default. MySQL's Turkish
  collation does not change `UPPER()`/`LOWER()`; `LOCATE()` misses
  `istanbul` in `İSTANBUL` even where `LIKE` finds it. CI runs the
  adapter against both servers.
- PostgreSQL adapter: runs search, case mapping, sorting and normalization
  as SQL through `psql`, with the ICU collation of the pack's locale or the
  database default. [docs/postgresql.md](docs/postgresql.md): ICU passes
  every database case; the default `en_US.utf8` of the official images
  passes 10/18 Turkish cases on Debian (glibc) and 9/18 on Alpine (musl).
- CI runs the adapter against a `postgres:17` service.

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
