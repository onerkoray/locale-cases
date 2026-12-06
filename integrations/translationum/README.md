# Translationum catalogue replay

This check uses the explorer in a trusted Translationum checkout.
It reads `web/examples/bnf-camus.json` and `web/examples/bnf-kafka.json` from
that checkout. The Locale Cases package includes the selectors and expected
values, and the source reports stay in Translationum.

Source metadata comes from the Bibliothèque nationale de France, Catalogue
général. The selected SRU reports were retrieved on 2026-12-05 and carry
their source URLs and provenance identifiers. The metadata is available under
Licence Ouverte 2.0. See the [BnF source documentation](https://api.bnf.fr/fr/BnF-Catalogue-general)
and the [report attribution in Translationum](https://github.com/onerkoray/translationum/tree/main/web/examples).

Exit 0 means all cases match, 1 means application behavior differs, and
2 means the report, recorded provenance, or invocation could not be used.
