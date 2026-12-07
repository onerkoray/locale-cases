#!/usr/bin/env python3
"""locale-cases adapter for MySQL and MariaDB (protocol locale-cases.exec/1).

Runs each case as SQL through the mysql or mariadb client, so the result is
what the server does: UPPER()/LOWER(), LOCATE() and ORDER BY under a
collation; search is `LIKE '%query%'`. Values travel hex-encoded (UNHEX('…')), never spliced into SQL.

    adapter.py MODE [CLIENT COMMAND...]

MODE     locale     the accent-insensitive collation of the pack's locale
                    (MySQL utf8mb4_tr_0900_ai_ci, MariaDB
                    utf8mb4_uca1400_turkish_ai_ci): what a schema created
                    "for Turkish" usually gets
         locale-as  the same, accent-sensitive: MariaDB …_as_ci; MySQL has
                    only …_0900_as_cs, which is case-sensitive too
         default    no COLLATE: the connection's utf8mb4 default
                    (utf8mb4_0900_ai_ci on MySQL 8.4,
                    utf8mb4_uca1400_ai_ci on MariaDB 11.4)
         collation=NAME   exactly that collation
CLIENT COMMAND defaults to "mysql", e.g. "docker exec -i db mariadb -uroot -px".

The server has no Unicode normalization function, so `normalize` is
unsupported; CSV is not a database behavior.
"""
import io, json, re, subprocess, sys

MODE = sys.argv[1] if len(sys.argv) > 1 else "locale"
CLIENT = sys.argv[2:] or ["mysql"]
if not (MODE in ("locale", "locale-as", "default") or re.fullmatch(r"collation=[A-Za-z0-9_]+", MODE)):
    sys.exit("usage: adapter.py locale|locale-as|default|collation=NAME [client command...]")

# language subtag -> (MySQL 8 name, MariaDB UCA 14.0 name)
LANGUAGES = {"tr": ("tr", "turkish"), "de": ("de_pb", "german2")}
_server = None


def run(sql):
    args = [*CLIENT, "--default-character-set=utf8mb4", "--batch", "--raw", "--skip-column-names"]
    done = subprocess.run(args, input=sql, capture_output=True, text=True, encoding="utf-8")
    if done.returncode != 0:
        lines = [l for l in done.stderr.strip().splitlines() if "Warning" not in l]
        raise RuntimeError(lines[-1] if lines else "client failed")
    return done.stdout.rstrip("\n")


def mariadb():
    global _server
    if _server is None:
        _server = "mariadb" if "mariadb" in run("SELECT VERSION();").lower() else "mysql"
    return _server == "mariadb"


def collate(locale):
    if MODE == "default":
        return ""
    if MODE.startswith("collation="):
        return " COLLATE " + MODE.split("=", 1)[1]
    language = locale.split("-")[0].lower()
    if language not in LANGUAGES:
        raise ValueError(f"no collation known for {locale}")
    mysql_name, mariadb_name = LANGUAGES[language]
    if mariadb():
        accents = "as" if MODE == "locale-as" else "ai"
        return f" COLLATE utf8mb4_uca1400_{mariadb_name}_{accents}_ci"
    # MySQL has no accent-sensitive, case-insensitive language collation.
    return f" COLLATE utf8mb4_{mysql_name}_0900_{'as_cs' if MODE == 'locale-as' else 'ai_ci'}"


def text(value):
    """A utf8mb4 string literal built from hex: nothing to escape."""
    return f"CONVERT(UNHEX('{value.encode('utf-8').hex()}') USING utf8mb4)"


def search(a):
    # LIKE '%query%' is how applications search a column; LOCATE() disagrees
    # with it when a case pair differs in byte length (İ/i).
    c = collate(a["locale"])
    query = a["query"].replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
    pattern = text("%" + query + "%")
    return run(f"SELECT {text(a['text'])}{c} LIKE {pattern}{c};") == "1"


def change_case(a):
    fn = {"upper": "UPPER", "lower": "LOWER"}[a["to"]]
    out = run(f"SELECT HEX({fn}({text(a['text'])}{collate(a['locale'])}));")
    return bytes.fromhex(out).decode("utf-8")


def sort(a):
    if not a["items"]:
        return []
    rows = " UNION ALL ".join(f"SELECT {text(item)} AS v" for item in a["items"])
    # Under a case-insensitive collation `ılık` and `Ilık` tie and the server
    # may return them in either order; a binary tie-break keeps the result
    # reproducible without changing what the collation decides.
    out = run(f"SELECT HEX(v) FROM ({rows}) AS s ORDER BY v{collate(a['locale'])}, v COLLATE utf8mb4_bin;")
    return [bytes.fromhex(h).decode("utf-8") for h in out.splitlines()]


OPS = {"search": search, "case": change_case, "sort": sort}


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
