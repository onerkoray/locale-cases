#!/usr/bin/env python3
"""locale-cases adapter for the Python standard library (protocol locale-cases.exec/1).

It does what a typical Python application does without extra packages:
str.lower()/str.upper() (locale-independent), unicodedata.normalize,
sorted() (code point order) and the csv module with strict=True. Running a
pack against it shows which expectations the standard library alone meets.

    locale-cases --pack packs/tr-core.v1.json --exec "python=python3 adapters/python/stdlib.py"
"""
import csv, io, json, sys, unicodedata


def search(text, query, locale):
    norm = lambda s: unicodedata.normalize("NFC", unicodedata.normalize("NFC", s).lower())
    return norm(query) in norm(text)


def csv_decode(hex):
    try:
        text = bytes.fromhex(hex).decode("utf-8-sig")
    except UnicodeDecodeError:
        return {"status": "invalid_utf8"}
    try:
        rows = list(csv.reader(io.StringIO(text, newline=""), strict=True))
    except csv.Error:
        return {"status": "invalid_csv"}
    return {"status": "ok", "rows": rows}


def csv_encode(rows):
    out = io.StringIO(newline="")
    csv.writer(out, lineterminator="\r\n").writerows(rows)
    return out.getvalue().encode("utf-8").hex()


OPS = {
    "search": lambda a: search(a["text"], a["query"], a["locale"]),
    "normalize": lambda a: unicodedata.normalize(a["form"], a["text"]),
    "case": lambda a: a["text"].upper() if a["to"] == "upper" else a["text"].lower(),
    "sort": lambda a: sorted(a["items"]),
    "csv_decode": lambda a: csv_decode(a["hex"]),
    "csv_encode": lambda a: csv_encode(a["rows"]),
}


def main():
    stdin = io.TextIOWrapper(sys.stdin.buffer, encoding="utf-8")
    for line in stdin:
        request = json.loads(line)
        op = OPS.get(request["op"])
        try:
            reply = {"id": request["id"], "ok": op(request["args"])} if op else {"id": request["id"], "error": "unsupported"}
        except Exception as error:  # report, do not die: one bad case must not end the run
            reply = {"id": request["id"], "error": f"{type(error).__name__}: {error}"}
        sys.stdout.write(json.dumps(reply, ensure_ascii=False) + "\n")
        sys.stdout.flush()


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    main()
