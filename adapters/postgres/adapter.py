#!/usr/bin/env python3
"""locale-cases adapter for PostgreSQL (protocol locale-cases.exec/1).

Runs each case as SQL through psql, so the result is what the database
does: lower()/upper(), ORDER BY, normalize(). Values travel as psql
variables (:'name'), never spliced into SQL.

    adapter.py icu|default [PSQL COMMAND...]

icu      qualify every expression with the ICU collation of the pack's
         locale, e.g. COLLATE "tr-TR-x-icu"
default  the database's own collation: what an unqualified query gets
PSQL COMMAND defaults to "psql" (connection from the usual PG* variables),
e.g. "docker exec -i pg psql -U postgres".

    locale-cases --pack packs/tr-core.v1.json \\
      --exec "pg=python3 adapters/postgres/adapter.py icu psql -h localhost -U postgres"
"""
import io, json, re, subprocess, sys

MODE = sys.argv[1] if len(sys.argv) > 1 else "icu"
PSQL = sys.argv[2:] or ["psql"]
if MODE not in ("icu", "default"):
    sys.exit("usage: adapter.py icu|default [psql command...]")


def collate(locale):
    if MODE == "default":
        return ""
    if not re.fullmatch(r"[A-Za-z]{2,3}(-[A-Za-z0-9]{2,8})*", locale):
        raise ValueError("bad locale")
    return f' COLLATE "{locale}-x-icu"'


def query(sql, **variables):
    args = [*PSQL, "-X", "-q", "-At", "-v", "ON_ERROR_STOP=1"]
    for name, value in variables.items():
        args += ["-v", f"{name}={value}"]
    run = subprocess.run(args, input=sql, capture_output=True, text=True, encoding="utf-8")
    if run.returncode != 0:
        raise RuntimeError(run.stderr.strip().splitlines()[-1] if run.stderr.strip() else "psql failed")
    return json.loads(run.stdout.strip())


def search(a):
    c = collate(a["locale"])
    return query(
        f"SELECT to_json(strpos(lower(normalize(:'t', NFC){c}), lower(normalize(:'q', NFC){c})) > 0);\n",
        t=a["text"], q=a["query"])


def change_case(a):
    fn = {"upper": "upper", "lower": "lower"}[a["to"]]
    return query(f"SELECT to_json({fn}(:'t'{collate(a['locale'])}));\n", t=a["text"])


def sort(a):
    return query(
        f"SELECT json_agg(v ORDER BY v{collate(a['locale'])}) FROM json_array_elements_text(:'j'::json) AS v;\n",
        j=json.dumps(a["items"], ensure_ascii=False))


def normalize(a):
    form = {"NFC": "NFC", "NFD": "NFD", "NFKC": "NFKC", "NFKD": "NFKD"}[a["form"]]
    return query(f"SELECT to_json(normalize(:'t', {form}));\n", t=a["text"])


OPS = {"search": search, "case": change_case, "sort": sort, "normalize": normalize}


def main():
    for line in io.TextIOWrapper(sys.stdin.buffer, encoding="utf-8"):
        request = json.loads(line)
        op = OPS.get(request["op"])
        try:
            reply = {"id": request["id"], "ok": op(request["args"])} if op else {"id": request["id"], "error": "unsupported"}
        except Exception as error:
            reply = {"id": request["id"], "error": f"{type(error).__name__}: {error}"}
        sys.stdout.write(json.dumps(reply, ensure_ascii=False) + "\n")
        sys.stdout.flush()


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    main()
