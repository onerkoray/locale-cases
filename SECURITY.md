# Security

Report security issues privately to [iletisim@korayoner.dev](mailto:iletisim@korayoner.dev). Share a synthetic example
and the affected version. Exclude credentials, private catalogue records, and
other nonpublic information.

The CLI accepts local JSON case packs up to 512 KiB and validates them before
running the reference adapter. Neither case packs nor CSV inputs are executed
as programs. Reports contain the expected and observed results for each case.
Only share reports whose data can be disclosed.

The Translationum check loads and executes the explorer module from the
specified checkout. Point it only at a trusted Translationum checkout.
Catalogue case packs compare the recorded observation export identifier,
which is a check against unintended fixture changes. That identifier is
not a signature over the local report.

The CSV encoder preserves field values, including text that spreadsheet
software could interpret as a formula. Use a parser or a text editor to
inspect files containing untrusted values.
