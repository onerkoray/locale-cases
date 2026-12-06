import { copyFileSync, mkdirSync } from "node:fs";
import { join, resolve } from "node:path";

const [directory, ...extra] = process.argv.slice(2);
if (!directory || extra.length) throw new Error("Usage: node stage.mjs <translationum-root>");
const destination = resolve(directory, "web/locale-cases");
mkdirSync(destination, { recursive: true });
for (const file of ["catalogue.mjs", "cases.json", "check.mjs"]) {
  copyFileSync(new URL(file, import.meta.url), join(destination, file));
}
