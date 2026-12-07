// Pointers that named a section now in another file. Usage: node ajustes.mjs <repo> (after dividir.mjs)
import fs from 'node:fs';
const wt = process.argv[2];
const troca = (f, pares) => { let t = fs.readFileSync(`${wt}/${f}`, 'utf8'); for (const [a, b] of pares) { if (t.split(a).length !== 2) throw new Error(f + ' -> ' + a); t = t.replace(a, () => b); } fs.writeFileSync(`${wt}/${f}`, t); };
troca('CLAUDE.md', [['(see Deploy), then PR', '(see Deploy in `.claude/rules/release-and-deploy.md`), then PR']]);
troca('.claude/rules/core-unserved.md', [['names them (below, "Working agreements").', 'names them (below).']]);
