// Assembles the browser page in _site/: the static files in site/, the
// browser-safe runner modules from dist/src (run `npm run build` first),
// the packs, csv-parse's self-contained browser build, and data/compat.json.
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { siteData } from "./site-data.mjs";

const out = "_site";
rmSync(out, { recursive: true, force: true });
cpSync("site", out, { recursive: true });
mkdirSync(`${out}/lib`, { recursive: true });
for (const name of ["adapter", "csv", "normalization", "runner", "search"]) {
  const code = readFileSync(`dist/src/${name}.js`, "utf8").replace('from "csv-parse/sync"', 'from "../vendor/csv-parse-sync.js"');
  if (/from "node:/.test(code)) throw new Error(`dist/src/${name}.js imports a Node.js built-in`);
  writeFileSync(`${out}/lib/${name}.js`, code);
}
mkdirSync(`${out}/vendor`, { recursive: true });
cpSync("node_modules/csv-parse/dist/esm/sync.js", `${out}/vendor/csv-parse-sync.js`);
cpSync("node_modules/csv-parse/LICENSE", `${out}/vendor/csv-parse-LICENSE`);
cpSync("packs", `${out}/packs`, { recursive: true });
mkdirSync(`${out}/data`, { recursive: true });
writeFileSync(`${out}/data/compat.json`, `${JSON.stringify(siteData())}\n`);
console.log(`${out}/ assembled`);
