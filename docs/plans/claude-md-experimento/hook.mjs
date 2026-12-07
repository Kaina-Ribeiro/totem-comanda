// InstructionsLoaded hook: logs every instruction file a run loads, with its load_reason.
import fs from 'node:fs';
const j = JSON.parse(fs.readFileSync(0, 'utf8'));
fs.appendFileSync(`C:/Users/gabri/Documents/projects/_exp-comanda/notas/${process.env.EXP_PASTA}.regras.jsonl`, JSON.stringify(j) + '\n');
