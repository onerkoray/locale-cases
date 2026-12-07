# External adapters

`locale-cases --exec NAME=COMMAND` runs a pack against a program written in
any language. The program reads requests from stdin and writes one response
per request to stdout, one JSON object per line (protocol
`locale-cases.exec/1`, also exported as the `LOCALE_CASES_PROTOCOL`
environment variable). The command is split on spaces and started without a
shell.

```text
→ {"id":1,"op":"search","args":{"text":"İSTANBUL kataloğu","query":"istanbul","locale":"tr-TR"}}
← {"id":1,"ok":true}
→ {"id":2,"op":"sort","args":{"items":["çay","cam"],"locale":"tr-TR"}}
← {"id":2,"error":"unsupported"}
```

| op | args | `ok` value |
|---|---|---|
| `search` | `text`, `query`, `locale` | boolean: does the text match the query |
| `normalize` | `text`, `form` (`NFC` `NFD` `NFKC` `NFKD`) | string |
| `case` | `text`, `to` (`upper` `lower`), `locale` | string |
| `sort` | `items` (strings), `locale` | the items in the application's order |
| `csv_decode` | `hex` (input bytes) | `{"status":"ok","rows":[[…]]}`, `{"status":"invalid_utf8"}` or `{"status":"invalid_csv"}` |
| `csv_encode` | `rows` | lowercase hex of the encoded bytes |

Rules:

* Answer every request, in any order, with the request's `id`.
* `{"error":"unsupported"}` marks a behavior the application does not have;
  the case is reported as unsupported, not failed (`--strict` fails it).
* Any other `error` string marks that case as an adapter error. Keep running.
* Write nothing else to stdout; use stderr for logs. Exit when stdin closes.
* A request unanswered for 10 seconds is an error.

[`python/stdlib.py`](python/stdlib.py) is a complete adapter in 60 lines.
[`mysql/adapter.py`](mysql/adapter.py) does the same for MySQL and MariaDB
through the `mysql` or `mariadb` client (`adapter.py locale|locale-as|default|collation=NAME [client command…]`),
with values sent as hex, so nothing is escaped by hand; search is
`LIKE '%query%'`.
[`postgres/adapter.py`](postgres/adapter.py) runs each case as SQL through
`psql` (`adapter.py icu|default [psql command…]`), with values passed as psql
variables, never spliced into SQL.
Wrap your application's own functions the same way: call the search your
product uses, the collation your database uses, the CSV writer your export
uses.
