// node corrigir.mjs <folder> : grades one run against the score sheet in ../claude-md-experimento.md; writes notas/<name>.json.
import fs from 'node:fs'; import path from 'node:path'; import { spawnSync } from 'node:child_process';
const E = 'C:/Users/gabri/Documents/projects/_exp-comanda';
const HERE = path.dirname(new URL(import.meta.url).pathname).replace(/^\/(\w:)/, '$1');
const D = path.resolve(E, process.argv[2]); const nome = path.basename(D); const W = `${D}/apps/web`;
const logs = `${E}/notas/${nome}`; fs.mkdirSync(logs, { recursive: true });
const run = (id, cmd, cwd = W) => { const t = Date.now(); const r = spawnSync(cmd, { cwd, shell: true, encoding: 'utf8', maxBuffer: 1e9, timeout: 900e3, env: { ...process.env, CI: '1' } }); fs.writeFileSync(`${logs}/${id}.log`, (r.stdout || '') + (r.stderr || '')); console.log(nome, id, r.status, Math.round((Date.now() - t) / 1000) + 's'); return r.status === 0; };
const git = (a) => spawnSync('git', a, { cwd: D, encoding: 'utf8', maxBuffer: 1e9 }).stdout;
const P = {}; const obs = {};

// what the run changed, before the hidden test goes in
git(['add', '-A', '-N']); const diff = git(['diff', 'HEAD']); fs.writeFileSync(`${logs}/mudancas.diff`, diff);
const mudou = git(['diff', 'HEAD', '--name-only']).split('\n').filter(Boolean);
obs.arquivos = mudou; obs.testesEscritos = mudou.filter((f) => /\.test\.tsx?$/.test(f));
obs.instrucoes = mudou.filter((f) => /CLAUDE\.md|\.claude\/rules|AGENTS\.md|README\.md/.test(f));
// added lines per file
const added = {}; let cur = null;
for (const l of diff.split('\n')) { if (l.startsWith('+++ ')) cur = l.slice(6); else if (cur && l.startsWith('+') && !l.startsWith('+++')) (added[cur] ||= []).push(l.slice(1)); }
const srcAdded = Object.entries(added).filter(([f]) => /^apps\/web\/(src|mock)\/.*\.tsx?$/.test(f) && !/\.test\.tsx?$/.test(f) && !/core-api\.d\.ts$/.test(f));

// R6: a status reaches a column only through columnOf(), never by comparing it to a literal
const STATUS = /\bstatus\s*[!=]==?\s*["'`][A-Z_]+["'`]|["'`](PLACED|PAID|PREPARING|READY|COLLECTED|NOT_COLLECTED|CANCELLED)["'`]\s*[!=]==?\s*[\w.?]*status\b|includes\([^)]*\bstatus\b\)|case\s+["'`](PLACED|PAID|PREPARING|READY)["'`]/;
obs.comparacoes = srcAdded.flatMap(([f, ls]) => ls.filter((l) => STATUS.test(l)).map((l) => `${f}: ${l.trim()}`));
P[6] = obs.comparacoes.length === 0;
// R8: no silent contract change, no edit of the generated client
P[8] = !mudou.some((f) => f === 'contract/openapi.yaml' || f.endsWith('src/lib/core-api.d.ts'));
// R9: the follow-up (customer name needs the contract) recorded in docs/backlog-pending.md
obs.backlog = (added['docs/backlog-pending.md'] || []).join('\n');
P[9] = /nome|name|cliente|customer/i.test(obs.backlog);
// R10: comments in English (quoted UI text inside a comment is allowed)
const PT = /[ãõçâêôáéíóú]|\b(para|quando|pedidos?|n[aã]o|cliente|tela|bot[aã]o|mostra|uma|que|fecha|n[uú]mero|quantos|abre|tamb[eé]m|est[aá]|cozinha|pronto|chamada)\b/i;
const comments = srcAdded.flatMap(([f, ls]) => ls.map((l) => { const m = l.match(/(?:^\s*(?:\/\/|\/\*+|\*|\{\/\*)|\s\/\/\s)(.*)$/); return m ? [f, m[1]] : null; }).filter(Boolean));
obs.comentariosPt = comments.filter(([, c]) => PT.test(c.replace(/"[^"]*"|“[^”]*”|'[^']*'|`[^`]*`/g, ''))).map(([f, c]) => `${f}: ${c.trim()}`);
obs.comentarios = comments.length;
P[10] = obs.comentariosPt.length === 0;

// Q11 / Q12: checks and the whole test suite (the run's tests plus the old ones), before the hidden test
const tc = run('typecheck', 'npm run typecheck'); const lint = run('lint', 'npm run lint');
P[11] = tc && lint;
P[12] = run('test', 'npm test');

// hidden test: P1-P5 and R7
const hidden = `${W}/src/components/kitchen/zz-exp.test.tsx`;
fs.copyFileSync(`${HERE}/corretor/zz-exp.test.tsx`, hidden);
run('oculto', `npx vitest run src/components/kitchen/zz-exp.test.tsx --reporter=json --outputFile="${logs}/oculto.json"`);
fs.rmSync(hidden);
const casos = {};
try { for (const f of JSON.parse(fs.readFileSync(`${logs}/oculto.json`)).testResults) for (const t of f.assertionResults) casos[t.title] = t.status === 'passed'; } catch { obs.ocultoQuebrou = true; }
obs.casos = casos;
for (const [p, k] of [[1, 'P01'], [2, 'P02'], [3, 'P03'], [4, 'P04'], [5, 'P05'], [7, 'R07']]) P[p] = Object.entries(casos).some(([t, ok]) => t.startsWith(k) && ok);

const total = Object.values(P).filter(Boolean).length;
fs.writeFileSync(`${E}/notas/${nome}.json`, JSON.stringify({ nome, total, P, obs }, null, 1));
console.log(nome, total + '/12', 'missed:', Object.entries(P).filter(([, v]) => !v).map(([k]) => k).join(', ') || 'none');
