// Locale Cases in the browser. The three "In this browser" columns run the
// pack now, in this browser's JavaScript engine, through the same runner the
// CLI uses; the other columns are the committed results of the compatibility
// runs (docs/*.md), parsed at build time into data/compat.json.
import { referenceAdapter } from './lib/adapter.js';
import { runCases, Unsupported } from './lib/runner.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const MARK = { passed: '✓', failed: '✗', unsupported: '–', error: '!' };
const KINDS = { search: 'Search', case: 'Case mapping', sort: 'Sorting', normalize: 'Unicode normalization', csv: 'CSV' };
const userLocale = navigator.language || 'en-US';

// What developers write when nobody decided on a locale.
const encoder = new TextEncoder();
const blind = {
  search: (text, query) => text.toLowerCase().includes(query.toLowerCase()),
  normalize: (text, form) => text.normalize(form),
  changeCase: (text, to) => (to === 'upper' ? text.toUpperCase() : text.toLowerCase()),
  sort: (items) => [...items].sort(),
  decodeCsv: (bytes) => {
    const lines = new TextDecoder().decode(bytes).split(/\r?\n/);
    if (lines.at(-1) === '') lines.pop();
    return { status: 'ok', rows: lines.map((line) => line.split(',')) };
  },
  encodeCsv: (rows) => encoder.encode(`${rows.map((r) => r.join(',')).join('\n')}\n`),
};
// The locale-sensitive built-ins with no locale argument: the visitor's own.
const browserDefault = {
  search: (text, query) => text.toLocaleLowerCase().includes(query.toLocaleLowerCase()),
  normalize: (text, form) => text.normalize(form),
  changeCase: (text, to) => (to === 'upper' ? text.toLocaleUpperCase() : text.toLocaleLowerCase()),
  sort: (items) => [...items].sort((a, b) => a.localeCompare(b)),
  decodeCsv: () => { throw new Unsupported(); },
  encodeCsv: () => { throw new Unsupported(); },
};
const LIVE = [
  { id: 'js-locale', label: 'Locale-aware JavaScript', adapter: referenceAdapter,
    how: (l) => `toLocaleUpperCase('${l}'), Intl.Collator('${l}'), normalize('NFC') before matching, a strict CSV parser` },
  { id: 'js-default', label: `No locale given (${userLocale})`, adapter: browserDefault,
    how: () => `toLocaleUpperCase() and localeCompare() without a locale: the result depends on the visitor's settings (${userLocale} here). JavaScript has no built-in CSV.` },
  { id: 'js-blind', label: 'Locale-blind JavaScript', adapter: blind,
    how: () => "toUpperCase(), toLowerCase(), sort(), split(',')" },
];

function engine() {
  const ua = navigator.userAgent;
  const m = ua.match(/(Edg|OPR|Firefox|Chrome|Version)\/(\d+)/g) || [];
  if (/Firefox\//.test(ua)) return `Firefox ${ua.match(/Firefox\/(\d+)/)[1]}`;
  if (/Edg\//.test(ua)) return `Edge ${ua.match(/Edg\/(\d+)/)[1]}`;
  if (/Chrome\//.test(ua)) return `Chrome ${ua.match(/Chrome\/(\d+)/)[1]}`;
  if (/Safari\//.test(ua) && /Version\//.test(ua)) return `Safari ${ua.match(/Version\/(\d+(\.\d+)?)/)[1]}`;
  return m[0] || 'this browser';
}

const S = { pack: 'tr-core', packs: {}, compat: null, live: {}, sel: null, tab: 'matrix' };
const pack = () => S.packs[S.pack];

function show(v) {
  if (v === undefined) return '';
  if (typeof v === 'string') return v;
  return JSON.stringify(v);
}
function visible(s) {
  return esc(s).replace(/\r/g, '<span class="ws">␍</span>').replace(/\n/g, '<span class="ws">␊</span>\n')
    .replace(/^ +| +$/gm, (m) => `<span class="ws">${'·'.repeat(m.length)}</span>`).replace(/\uFEFF/g, '<span class="ws">BOM</span>')
    .replace(/\u0307/g, '<span class="cp" title="U+0307 combining dot above">+0307</span>').replace(/\u00A0/g, '<span class="ws">⍽</span>');
}

// ------------------------------------------------------------------ data
async function load() {
  const [tr, de, compat] = await Promise.all(['packs/tr-core.v1.json', 'packs/de-core.v1.json', 'data/compat.json'].map((u) => fetch(u).then((r) => r.json())));
  S.packs = { 'tr-core': tr, 'de-core': de };
  S.compat = compat;
  for (const id of Object.keys(S.packs)) {
    S.live[id] = {};
    for (const col of LIVE) {
      const report = await runCases(S.packs[id], col.adapter, { name: col.id });
      S.live[id][col.id] = Object.fromEntries(report.results.map((r) => [r.id, r]));
    }
  }
}
function columns() {
  const live = LIVE.map((c) => ({ ...c, group: `In this browser · ${engine()}`, live: true }));
  return [...live, ...S.compat.columns];
}
function result(col, caseId) {
  if (col.live) {
    const r = S.live[S.pack][col.id][caseId];
    return { status: r.status, actual: r.status === 'failed' ? show(r.actual) : undefined };
  }
  return S.compat.results[S.pack]?.[col.id]?.[caseId] ?? { status: 'unsupported' };
}
const counts = (col) => {
  const c = { passed: 0, applicable: 0 };
  for (const k of pack().cases) { const r = result(col, k.id); if (r.status !== 'unsupported') c.applicable++; if (r.status === 'passed') c.passed++; }
  return c;
};

// ------------------------------------------------------------------ render
function render() {
  for (const b of document.querySelectorAll('#packs button')) b.setAttribute('aria-pressed', String(b.dataset.pack === S.pack));
  const p = pack(), cols = columns();
  const L = p.locale;
  $('lede').innerHTML = S.pack === 'tr-core'
    ? `<b>Does your stack get Turkish right?</b> Uppercase <code>istanbul</code> and you should get <code>İSTANBUL</code>; search <code>ışık</code> and <code>IŞIK</code> should match, <code>işik</code> should not; <code>ç</code> sorts after <code>c</code>. These ${p.cases.length} cases ran in your browser just now and, from the committed runs, in Python, PostgreSQL, MySQL and MariaDB.`
    : `<b>Does your stack get German right?</b> <code>straße</code> uppercases to <code>STRASSE</code>, <code>Äpfel</code> sorts next to <code>Apfel</code>, and <code>Müll</code> is not <code>mull</code>. These ${p.cases.length} cases ran in your browser just now and, from the committed runs, in Python, PostgreSQL, MySQL and MariaDB.`;
  const kpi = (title, col, sub, live) => {
    const c = counts(col);
    return `<div class="kpi${live ? ' live' : ''}"><div class="l" title="${esc(title)}">${esc(title)}</div><b>${c.passed}<span> / ${c.applicable}</span></b><small>${esc(sub)}</small><div class="bar"><i style="width:${c.applicable ? (100 * c.passed) / c.applicable : 0}%"></i></div></div>`;
  };
  const byId = Object.fromEntries(cols.map((c) => [c.id, c]));
  const best = (ids) => ids.map((id) => byId[id]).sort((a, b) => counts(b).passed - counts(a).passed)[0];
  const mysqlBest = best(['mysql-locale', 'mariadb-locale', 'mysql-as', 'mariadb-as']);
  $('kpis').innerHTML = kpi('Locale-aware JS, here', byId['js-locale'], `${engine()} · ${L}`, true)
    + kpi('No locale given, here', byId['js-default'], `${userLocale} on this device`, true)
    + kpi('Locale-blind JS, here', byId['js-blind'], 'toUpperCase, sort, split', true)
    + kpi('Python standard library', byId['python-stdlib'], 'str.upper, sorted, csv')
    + kpi('PostgreSQL 17, ICU', byId['pg-icu'], `default collation: ${counts(byId['pg-glibc-default']).passed}`)
    + kpi(`Best of MySQL / MariaDB`, mysqlBest, `${mysqlBest.label}; default ${counts(byId['mysql-default']).passed}`);
  renderMatrix(cols);
  if (!S.sel || !p.cases.some((c) => c.id === S.sel)) S.sel = (p.cases.find((c) => result(byId['js-blind'], c.id).status === 'failed') || p.cases[0]).id;
  renderInsp(cols);
  renderTry();
  renderHow();
  $('engine').textContent = `Browser columns: ${engine()}, locale ${userLocale}`;
}

function renderMatrix(cols) {
  const p = pack();
  const groups = [];
  for (const c of cols) { const g = groups.at(-1); if (g && g.name === c.group) g.n++; else groups.push({ name: c.group, n: 1, live: !!c.live }); }
  let html = `<thead><tr class="groups"><th class="first"></th>${groups.map((g) => `<th colspan="${g.n}" class="${g.live ? 'live' : ''}">${esc(g.name)}</th>`).join('')}</tr>
    <tr><th class="first">case</th>${cols.map((c) => `<th class="col" title="${esc(c.live ? c.how(p.locale) : `${c.label}. ${c.note}`)}">${esc(c.label)}</th>`).join('')}</tr></thead><tbody>`;
  const kinds = [...new Set(p.cases.map((c) => c.kind))];
  for (const kind of kinds) {
    html += `<tr class="kind"><td class="first" colspan="1">${KINDS[kind] || kind}</td><td colspan="${cols.length}"></td></tr>`;
    for (const k of p.cases.filter((c) => c.kind === kind)) {
      html += `<tr class="case" data-case="${esc(k.id)}" aria-selected="${k.id === S.sel}"><td class="first"><b>${esc(k.label)}</b><span>${esc(k.id)}</span></td>${cols.map((c) => {
        const r = result(c, k.id);
        return `<td class="${c.live ? 'live' : ''}" data-col="${c.id}"><span class="mk ${r.status}" aria-label="${r.status}">${MARK[r.status]}</span></td>`;
      }).join('')}</tr>`;
    }
  }
  html += `<tr class="total"><td class="first">passed</td>${cols.map((c) => { const n = counts(c); return `<td class="${c.live ? 'live' : ''}">${n.passed}/${n.applicable}</td>`; }).join('')}</tr></tbody>`;
  $('matrix').innerHTML = html;
  $('matrix-note').innerHTML = `✓ passes, ✗ fails, – the stack has no such behavior (databases do not parse CSV; MySQL and MariaDB cannot normalize Unicode). Hover a mark for the value; select a row for the details. Database columns: ${esc(S.compat.columns.find((c) => c.id === 'pg-icu').note.replace(/`/g, ''))}`;
}
$('matrix').addEventListener('click', (e) => { const r = e.target.closest('[data-case]'); if (!r) return; S.sel = r.dataset.case; for (const x of document.querySelectorAll('#matrix tr.case')) x.setAttribute('aria-selected', String(x === r)); renderInsp(columns()); if (matchMedia('(max-width: 980px)').matches) $('insp').scrollIntoView({ behavior: 'smooth', block: 'start' }); });
$('matrix').addEventListener('mousemove', (e) => {
  const td = e.target.closest('td[data-col]'), tip = $('tip');
  if (!td) { tip.hidden = true; return; }
  const col = columns().find((c) => c.id === td.dataset.col), caseId = td.parentElement.dataset.case;
  const r = result(col, caseId);
  tip.innerHTML = `<b>${esc(col.label)}</b><br>${r.status === 'failed' ? `got <code>${esc(r.actual)}</code>` : r.status === 'passed' ? 'as expected' : 'no such behavior'}`;
  tip.hidden = false; tip.style.left = `${Math.min(e.clientX + 14, innerWidth - 350)}px`; tip.style.top = `${e.clientY + 14}px`;
});
$('matrix').addEventListener('mouseleave', () => { $('tip').hidden = true; });

const SNIPPET = {
  search: (l) => `const key = (s) => s.normalize('NFC').toLocaleLowerCase('${l}');\nkey(text).includes(key(query));\n\n-- PostgreSQL\nstrpos(lower(normalize(text, NFC) COLLATE "${l}-x-icu"),
       lower(normalize(query, NFC) COLLATE "${l}-x-icu")) > 0`,
  case: (l) => `text.toLocaleUpperCase('${l}');\ntext.toLocaleLowerCase('${l}');\n\n-- PostgreSQL\nupper(text COLLATE "${l}-x-icu")`,
  sort: (l) => `items.sort(new Intl.Collator('${l}').compare);\n\n-- PostgreSQL\nORDER BY name COLLATE "${l}-x-icu"`,
  normalize: () => `text.normalize('NFC');   // before comparing or storing\n\n-- PostgreSQL 13+\nnormalize(text, NFC)`,
  csv: () => `new TextDecoder('utf-8', { fatal: true }).decode(bytes);\n// then a parser that rejects unclosed quotes and\n// rows of different widths, e.g. csv-parse:\nparse(text, { record_delimiter: ['\\r\\n', '\\n'] });`,
};
function renderInsp(cols) {
  const p = pack(), k = p.cases.find((c) => c.id === S.sel);
  if (!k) { $('insp').innerHTML = ''; return; }
  const input = k.kind === 'search' ? `<dl class="kv"><dt>text</dt><dd><div class="val">${visible(k.input.text)}</div></dd><dt>query</dt><dd><div class="val">${visible(k.input.query)}</div></dd></dl>`
    : k.kind === 'case' ? `<dl class="kv"><dt>to ${esc(k.input.to)}</dt><dd><div class="val">${visible(k.input.text)}</div></dd></dl>`
    : k.kind === 'sort' ? `<div class="val">${k.input.items.map(esc).join('\n')}</div>`
    : k.kind === 'normalize' ? `<dl class="kv"><dt>${esc(k.input.form)}</dt><dd><div class="val">${visible(k.input.text)} <span class="ws">${[...k.input.text].map((c) => `U+${c.codePointAt(0).toString(16).toUpperCase().padStart(4, '0')}`).join(' ')}</span></div></dd></dl>`
    : `<div class="val">${k.input.encoding === 'hex' ? `hex ${esc(k.input.hex)}` : visible(k.input.text)}</div>`;
  const expected = k.kind === 'sort' ? `<div class="val">${k.expected.map(esc).join('\n')}</div>` : `<div class="val">${visible(show(k.expected))}</div>`;
  let groupName = '', answers = '';
  for (const c of cols) {
    if (c.group !== groupName) { groupName = c.group; answers += `<div class="grouph${c.live ? ' live' : ''}">${esc(groupName)}</div>`; }
    const r = result(c, k.id);
    answers += `<div class="ans"><span class="mk ${r.status}">${MARK[r.status]}</span><div class="who"><b>${esc(c.label)}</b>${r.status === 'failed' ? `<div class="got">${visible(r.actual)}</div>` : ''}</div></div>`;
  }
  $('insp').innerHTML = `<div class="ih"><div class="kind">${KINDS[k.kind] || k.kind}</div><h2>${esc(k.label)}</h2><div class="id">${esc(k.id)} · ${esc(p.locale)}</div></div>
    <div class="sec"><h4>Input</h4>${input}</div>
    <div class="sec"><h4>Expected</h4>${expected}</div>
    <div class="sec"><h4>What each stack did</h4><div class="answers">${answers}</div></div>
    <div class="sec"><h4>Doing it right</h4><pre class="code">${esc(SNIPPET[k.kind](p.locale))}</pre></div>
    ${p.policy ? `<div class="sec"><h4>The pack's policy</h4><p class="policy">${esc(p.policy)}</p></div>` : ''}`;
}

// ------------------------------------------------------------------ try
const TRY = {
  'tr-core': { text: "İSTANBUL'da ılık bir ışık", query: 'istanbul', words: 'şeker, sabun, üzüm, uçak, ödev, ocak, çay, cam, ılık, inek, Ilık, İnek' },
  'de-core': { text: 'Die Straße in München', query: 'MÜNCHEN', words: 'Zebra, Öl, Axt, Ofen, Äpfel, Apfel, Strauß, Strasse, Straße' },
};
function renderTry() {
  const p = pack(), L = p.locale, v = TRY[S.pack];
  if (!$('t-text') || $('tab-try').dataset.pack !== S.pack) {
    $('tab-try').dataset.pack = S.pack;
    $('tab-try').innerHTML = `<p class="note" style="margin:0 0 12px">Type anything: every value below is computed by this browser as you type, three ways.</p>
      <div class="try-grid"><label class="field">Text<input id="t-text" value="${esc(v.text)}" spellcheck="false"></label><label class="field">Search for<input id="t-query" value="${esc(v.query)}" spellcheck="false"></label>
      <label class="field" style="grid-column:1/-1">Words to sort, comma-separated<textarea id="t-words" spellcheck="false">${esc(v.words)}</textarea></label></div><div class="out" id="t-out"></div>`;
    for (const id of ['t-text', 't-query', 't-words']) $(id).addEventListener('input', tryOut);
  }
  tryOut();
}
function tryOut() {
  const L = pack().locale, text = $('t-text').value, q = $('t-query').value;
  const words = $('t-words').value.split(',').map((w) => w.trim()).filter(Boolean);
  const key = (s) => s.normalize('NFC').toLocaleLowerCase(L);
  const rows = [
    ['Uppercase', [text.toUpperCase(), text.toLocaleUpperCase(), text.toLocaleUpperCase(L)]],
    ['Lowercase', [text.toLowerCase(), text.toLocaleLowerCase(), text.toLocaleLowerCase(L)]],
    [`Contains “${q}”`, [String(text.toLowerCase().includes(q.toLowerCase())), String(text.toLocaleLowerCase().includes(q.toLocaleLowerCase())), String(key(text).includes(key(q)))]],
    ['Sorted', [[...words].sort().join(', '), [...words].sort((a, b) => a.localeCompare(b)).join(', '), [...words].sort(new Intl.Collator(L).compare).join(', ')]],
  ];
  const heads = ['Locale-blind', `No locale given (${userLocale})`, L];
  $('t-out').innerHTML = `<table><thead><tr><th></th><th>Locale-blind<code class="call">toUpperCase(), sort()</code></th><th>No locale given<code class="call">toLocaleUpperCase() · ${esc(userLocale)}</code></th><th>${esc(L)}<code class="call">toLocaleUpperCase('${esc(L)}')</code></th></tr></thead><tbody>
    ${rows.map(([name, vals]) => `<tr><td>${esc(name)}</td>${vals.map((x, i) => `<td data-h="${esc(heads[i])}" class="${i < 2 && x !== vals[2] ? 'diff' : ''}">${visible(x)}</td>`).join('')}</tr>`).join('')}</tbody></table>
    <p class="note" style="padding:0 12px 10px">Amber cells differ from the ${esc(L)} result. Lowercased <code>İ</code> without a Turkish locale becomes <code>i</code> + U+0307, which looks like <code>i</code> but does not match it.</p>`;
}

// ------------------------------------------------------------------ how
function renderHow() {
  $('tab-how').innerHTML = `<div class="how">
    <h3>Run the cases against your own code</h3>
    <p>The same packs run from the command line against any language. An adapter is a small program that reads one JSON request per line and answers with what your code did; <a href="https://github.com/onerkoray/locale-cases/tree/main/adapters">the Python, PostgreSQL and MySQL adapters</a> are about a hundred lines each.</p>
    <pre class="code">git clone https://github.com/onerkoray/locale-cases && cd locale-cases
npm ci --ignore-scripts --no-audit --no-fund && npm run build
node dist/src/cli.js --pack packs/tr-core.v1.json \\
  --exec "app=python3 /path/to/my_adapter.py" --format markdown</pre>
    <p>The command exits 1 when a case fails, so it can guard a pull request.</p>
    <h3>What the columns here mean</h3>
    <p><b>Locale-aware JavaScript</b> is the package's reference adapter, running in this browser: ${esc(LIVE[0].how(pack().locale))}.</p>
    <p><b>No locale given</b> calls the locale-sensitive built-ins without a locale: ${esc(LIVE[1].how())}</p>
    <p><b>Locale-blind JavaScript</b> is what code looks like when nobody decided: ${esc(LIVE[2].how())}.</p>
    <p>The Python, PostgreSQL, MySQL and MariaDB columns are the committed results in <a href="https://github.com/onerkoray/locale-cases/tree/main/docs">docs/</a>, regenerated in CI against the official container images. ${esc(S.compat.columns[0].note.replace(/`/g, ''))}</p>
    <h3>Your browser is part of the result</h3>
    <p>Each browser ships its own Unicode and CLDR data, and “no locale given” follows the device's language. Open this page in another browser, or with your phone set to Turkish, and the middle column can change.</p></div>`;
}

// ------------------------------------------------------------------ wiring
$('packs').addEventListener('click', (e) => { const b = e.target.closest('[data-pack]'); if (!b) return; S.pack = b.dataset.pack; S.sel = null; render(); history.replaceState(null, '', `#${S.pack}`); });
for (const b of document.querySelectorAll('[role=tab]')) b.addEventListener('click', () => {
  S.tab = b.dataset.tab;
  for (const x of document.querySelectorAll('[role=tab]')) x.setAttribute('aria-selected', String(x === b));
  for (const t of ['matrix', 'try', 'how']) $(`tab-${t}`).hidden = t !== S.tab;
});
$('theme').addEventListener('click', () => {
  const t = document.documentElement.dataset.theme === 'light' ? 'dark' : 'light';
  document.documentElement.dataset.theme = t;
  try { localStorage.setItem('locale-cases-theme', t); } catch { /* storage unavailable */ }
});

if (location.hash === '#de-core') S.pack = 'de-core';
try { await load(); render(); }
catch (e) { $('lede').textContent = `Could not load the cases: ${e}`; }
