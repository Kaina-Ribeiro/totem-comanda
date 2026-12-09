// Creates ref/ (code with no instructions) and 3 run folders with blind names; mapa.json holds each folder's arm
// and is opened only after grading. Usage: node preparar.mjs
import fs from 'node:fs'; import { execSync } from 'node:child_process'; import { randomBytes } from 'node:crypto';
const E = 'C:/Users/gabri/Documents/projects/_exp-comanda'; const REPO = 'C:/Users/gabri/Documents/projects/comanda';
const CODE = '420fafc'; // master after v0.9: same code in every arm
const INSTR = { antigo: ['420fafc', 'CLAUDE.md'], novo: ['docs/COM-186-claude-md-por-area', 'CLAUDE.md .claude/rules'] };
const sh = (c, cwd) => execSync(c, { cwd, shell: 'C:/Program Files/Git/bin/bash.exe', encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 1e9 });
const arms = process.argv[2] === 'ref' ? ['ref'] : ['antigo', 'novo', 'sem'].sort(() => Math.random() - 0.5);
const mapa = fs.existsSync(`${E}/mapa.json`) ? JSON.parse(fs.readFileSync(`${E}/mapa.json`)) : {};
for (const g of arms) {
  const nome = g === 'ref' ? 'ref' : 'tot-' + randomBytes(2).toString('hex'); const D = `${E}/${nome}`; fs.mkdirSync(D);
  sh(`git -C "${REPO}" archive ${CODE} | tar -x -C "${D}"`, E);
  sh('rm -rf CLAUDE.md .claude/rules .claude/skills docs/plans/claude-md-experimento*', D);
  if (INSTR[g]) sh(`git -C "${REPO}" archive ${INSTR[g][0]} ${INSTR[g][1]} | tar -x -C "${D}"`, E);
  sh('git init -q && git add -A -f . && git -c user.name=tot -c user.email=tot@example.com commit -qm "base"', D);
  sh('npm ci --no-audit --no-fund --loglevel=error', `${D}/apps/web`);
  if (g !== 'ref') mapa[nome] = g;
  console.log(nome, 'ready');
}
fs.writeFileSync(`${E}/mapa.json`, JSON.stringify(mapa, null, 1));
