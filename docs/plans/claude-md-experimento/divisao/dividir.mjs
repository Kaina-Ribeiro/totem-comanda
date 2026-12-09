// Splits CLAUDE.md (commit 420fafc, master after v0.9) into .claude/rules/<area>.md. Text is moved, never rewritten.
// Usage: node dividir.mjs <repo>   (copied from npac-corporation docs/plans/claude-md-experimento/divisao)
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const wt = process.argv[2];
const original = execFileSync('git', ['-C', wt, 'show', '420fafc:CLAUDE.md'], { encoding: 'utf8', maxBuffer: 1e8 });
const L = original.split('\n');
const W = 'apps/web/src';

// [first line, last line, expected start of the first line]: the start is checked so no block slips
const AREAS = {
  kiosk: {
    titulo: 'Kiosk: performance, photos and look',
    indice: 'prototype sizes, ARM board performance, menu photos and caches, kiosk colours and fonts',
    paths: [`${W}/app/kiosk/**`, `${W}/components/kiosk/**`, `${W}/lib/kiosk/**`, `${W}/app/sw.ts`, `${W}/app/globals.css`, 'apps/web/next.config.ts', 'apps/web/public/kiosk/**', 'docs/prototype/**', 'docs/pastelaria/**'],
    faixas: [[179, 182, 'The prototype (12 screens)'], [184, 192, 'The prototype rules the kiosk'], [155, 175, '## Kiosk performance rules']],
  },
  kitchen: {
    titulo: 'Kitchen screen: large-type look and table orders',
    indice: 'dark large-type look, card states, sizes, table orders on the board',
    paths: [`${W}/app/kitchen/**`, `${W}/components/kitchen/**`, `${W}/lib/kitchen/**`, `${W}/app/globals.css`],
    faixas: [[194, 206, 'The kitchen has a large-type']],
  },
  admin: {
    titulo: 'Back office: forms, menu editor, tables, groups and loading',
    indice: 'prices in forms, `<Select>` and photos, menu editor readers, "Mesas", groups, skeletons',
    paths: [`${W}/app/admin/**`, `${W}/components/admin/**`, `${W}/lib/admin/**`],
    faixas: [[269, 283, '- Back office forms'], [292, 310, '- Back office "Mesas"']],
  },
  'core-unserved': {
    titulo: 'The Core API today and what it does not serve yet (`CORE_UNSERVED`)',
    indice: 'what the Core API serves today on itodev, and hiding the controls it lacks (`isServed()`)',
    paths: [`${W}/lib/core/**`, `${W}/app/admin/**`, `${W}/components/admin/**`, `${W}/app/kitchen/**`, `${W}/components/kitchen/**`, `${W}/app/kiosk/**`, `${W}/components/kiosk/**`],
    faixas: [[40, 46, '**Core API (28 Nov 2026):**'], [284, 291, '- What the Core API does not serve yet']],
  },
  roadmap: {
    titulo: 'Roadmap',
    indice: 'project phases, hardware last, payment in the pilot, `x-phase` in the contract',
    paths: ['docs/plans/**', 'docs/pilot-v2/**', 'docs/plan.md', 'infra/**', 'contract/**', 'apps/web/mock/v2/payments.ts'],
    faixas: [[116, 136, '## Phases']],
  },
  'release-and-deploy': {
    titulo: 'Where it stands and the release flow: how this repo applies it, deploy, setup',
    indice: 'where it stands (what is in prod), master, release kit, rulesets and token, auto-merge, Cubeship prod and itodev, deploy gate',
    paths: ['RELEASING.md', '.github/**', 'deploy/**'],
    faixas: [[33, 38, '**Where it stands'], [347, 391, '**How this repo applies it**'], [423, 430, '### Deploy'], [440, 455, "### If this repo doesn't have"]],
  },
};

const usado = new Set();
const dir = path.join(wt, '.claude/rules');
fs.mkdirSync(dir, { recursive: true });
const novos = [];
for (const [nome, a] of Object.entries(AREAS)) {
  const partes = [];
  for (const [i, f, comeco] of a.faixas) {
    if (!L[i - 1].startsWith(comeco)) throw new Error(`${nome}: line ${i} starts with "${L[i - 1].slice(0, 60)}"`);
    for (let n = i; n <= f; n++) { if (usado.has(n)) throw new Error('line used twice ' + n); usado.add(n); }
    partes.push(L.slice(i - 1, f).join('\n').replace(/^\n+|\n+$/g, ''));
  }
  const txt = `---\npaths:\n${a.paths.map((p) => `  - '${p}'`).join('\n')}\n---\n\n# ${a.titulo}\n\n${partes.join('\n\n')}\n`;
  fs.writeFileSync(path.join(dir, nome + '.md'), txt);
  novos.push([nome, txt, partes]);
}

const resto = L.filter((_, i) => !usado.has(i + 1)).join('\n');
const indice = ['## Rules by area', '', 'Each file in `.claude/rules/` loads by itself when the session opens a file of its area (the `paths:` at its top).', 'A question or a plan that opens no code: read the area\'s file before answering.', '', ...Object.entries(AREAS).map(([n, a]) => `- \`${n}.md\`: ${a.indice}`), ''].join('\n');
let core = resto.replace('## Architecture', indice + '\n## Architecture');
core = core.replace(/\n{3,}/g, '\n\n');
fs.writeFileSync(path.join(wt, 'CLAUDE.md'), core);

// check: every non-empty line of the original appears the same number of times in the new files
const conta = (t) => { const m = new Map(); for (const l of t.split('\n')) if (l.trim()) m.set(l, (m.get(l) || 0) + 1); return m; };
const antes = conta(original);
const depois = conta([core.replace(indice, ''), ...novos.map(([, , p]) => p.join('\n'))].join('\n'));
const falta = [...antes].filter(([l, n]) => (depois.get(l) || 0) !== n).map(([l]) => l);
const sobra = [...depois].filter(([l, n]) => (antes.get(l) || 0) !== n).map(([l]) => l);
console.log('original non-empty lines', [...antes.values()].reduce((a, b) => a + b, 0), '| missing or repeated:', falta, '| extra:', sobra);

// sizes
for (const [n, t] of novos) console.log(n.padEnd(20), [...t].length, 'characters', [...t].length > 40000 ? 'OVER THE LIMIT' : '');
console.log('CLAUDE.md'.padEnd(20), Buffer.byteLength(core), 'bytes', core.split('\n').length, 'lines | before', Buffer.byteLength(original), L.length);

// coverage: a file named in a rule that exists in the repo must match that rule's paths
const repo = execFileSync('git', ['-C', wt, 'ls-files'], { encoding: 'utf8', maxBuffer: 1e8 }).split('\n').filter(Boolean);
console.log('\nfiles named in a rule that do not load it:');
for (const [n, , p] of novos) {
  const gl = AREAS[n].paths;
  const cit = new Set([...p.join('\n').matchAll(/([\w.-]+\.(?:tsx|ts|css|mts|js|md|jpg))\b/g)].map((m) => m[1]));
  const fora = [];
  for (const c of cit) {
    const alvo = repo.filter((f) => path.posix.basename(f) === c);
    if (alvo.length && !alvo.some((f) => gl.some((g) => path.posix.matchesGlob(f, g)))) fora.push(`${c} (${alvo[0]})`);
  }
  console.log(' ', n + ':', fora.join(', ') || 'none');
  for (const g of gl) if (!repo.some((f) => path.posix.matchesGlob(f, g))) console.log('    pattern with no file:', g);
}
