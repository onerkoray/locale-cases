import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { createInterface } from "node:readline";
import type { Adapter } from "./adapter.js";
import { Unsupported } from "./runner.js";
import type { CsvOutcome } from "./schema.js";

export const PROTOCOL = "locale-cases.exec/1";

type Pending = { resolve: (value: unknown) => void; reject: (error: Error) => void; timer: NodeJS.Timeout };

/**
 * An adapter implemented by another program. Requests and responses are JSON
 * Lines over the child's stdin and stdout:
 *
 *     → {"id":1,"op":"search","args":{"text":"…","query":"…","locale":"tr-TR"}}
 *     ← {"id":1,"ok":true}
 *     ← {"id":2,"error":"unsupported"}
 *
 * Bytes travel as lowercase hex. The child is started without a shell.
 */
export class ExecAdapter implements Adapter {
  readonly #child: ChildProcessWithoutNullStreams;
  readonly #pending = new Map<number, Pending>();
  readonly #timeoutMs: number;
  #next = 1;
  #stderr = "";
  #exited: Error | undefined;

  constructor(argv: readonly string[], options: { timeoutMs?: number; cwd?: string } = {}) {
    const [program, ...args] = argv;
    if (!program) throw new Error("Empty adapter command.");
    this.#timeoutMs = options.timeoutMs ?? 10_000;
    this.#child = spawn(program, args, { cwd: options.cwd, stdio: ["pipe", "pipe", "pipe"], env: { ...process.env, LOCALE_CASES_PROTOCOL: PROTOCOL } });
    this.#child.stderr.setEncoding("utf8").on("data", (chunk: string) => {
      this.#stderr = (this.#stderr + chunk).slice(-4096);
    });
    this.#child.on("error", error => this.#fail(error));
    this.#child.on("exit", code => this.#fail(new Error(`Adapter exited with code ${code}. ${this.#stderr.trim()}`.trim())));
    createInterface({ input: this.#child.stdout, crlfDelay: Infinity }).on("line", line => this.#receive(line));
  }

  #fail(error: Error) {
    this.#exited ??= error;
    for (const [id, pending] of this.#pending) {
      clearTimeout(pending.timer);
      pending.reject(this.#exited);
      this.#pending.delete(id);
    }
  }

  #receive(line: string) {
    let message: { id?: unknown; ok?: unknown; error?: unknown };
    try {
      message = JSON.parse(line) as typeof message;
    } catch {
      return this.#fail(new Error(`Adapter wrote a line that is not JSON: ${line.slice(0, 120)}`));
    }
    const pending = typeof message.id === "number" ? this.#pending.get(message.id) : undefined;
    if (!pending) return this.#fail(new Error(`Adapter answered an unknown request: ${line.slice(0, 120)}`));
    this.#pending.delete(message.id as number);
    clearTimeout(pending.timer);
    if (message.error === "unsupported") pending.reject(new Unsupported());
    else if (message.error !== undefined) pending.reject(new Error(String(message.error)));
    else if (!("ok" in message)) pending.reject(new Error("Adapter response has neither ok nor error."));
    else pending.resolve(message.ok);
  }

  request(op: string, args: Record<string, unknown>): Promise<unknown> {
    if (this.#exited) return Promise.reject(this.#exited);
    const id = this.#next++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.#pending.delete(id);
        reject(new Error(`Adapter did not answer ${op} within ${this.#timeoutMs} ms.`));
      }, this.#timeoutMs);
      this.#pending.set(id, { resolve, reject, timer });
      this.#child.stdin.write(`${JSON.stringify({ id, op, args })}\n`);
    });
  }

  async search(text: string, query: string, locale: string) {
    return expect(await this.request("search", { text, query, locale }), v => typeof v === "boolean") as boolean;
  }

  async normalize(text: string, form: string) {
    return expect(await this.request("normalize", { text, form }), isString) as string;
  }

  async changeCase(text: string, to: string, locale: string) {
    return expect(await this.request("case", { text, to, locale }), isString) as string;
  }

  async sort(items: readonly string[], locale: string) {
    return expect(await this.request("sort", { items, locale }), v => Array.isArray(v) && v.every(isString)) as string[];
  }

  async decodeCsv(bytes: Uint8Array) {
    const hex = Buffer.from(bytes).toString("hex");
    return expect(await this.request("csv_decode", { hex }), isCsvOutcome) as CsvOutcome;
  }

  async encodeCsv(rows: readonly (readonly string[])[]) {
    const value = expect(await this.request("csv_encode", { rows }), v => isString(v) && /^(?:[0-9a-f]{2})*$/u.test(v)) as string;
    return Uint8Array.from(Buffer.from(value, "hex"));
  }

  /** Close stdin and wait for the child to exit. */
  async close() {
    if (this.#child.exitCode !== null || this.#child.signalCode !== null) return;
    const exited = new Promise(resolve => this.#child.once("exit", resolve));
    this.#child.stdin.end();
    const timer = setTimeout(() => this.#child.kill(), 2_000);
    await exited;
    clearTimeout(timer);
  }
}

function isString(value: unknown): value is string {
  return typeof value === "string";
}

function isCsvOutcome(value: unknown): boolean {
  if (typeof value !== "object" || value === null) return false;
  const v = value as { status?: unknown; rows?: unknown };
  if (v.status === "invalid_utf8" || v.status === "invalid_csv") return Object.keys(v).length === 1;
  return v.status === "ok" && Array.isArray(v.rows) && v.rows.every(row => Array.isArray(row) && row.every(isString));
}

function expect(value: unknown, check: (value: unknown) => boolean): unknown {
  if (!check(value)) throw new Error(`Adapter returned a value of the wrong shape: ${JSON.stringify(value)?.slice(0, 120)}`);
  return value;
}
