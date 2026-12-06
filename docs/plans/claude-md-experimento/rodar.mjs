// node rodar.mjs <folder...> : runs Claude headless in each folder, 2 at a time.
import fs from 'node:fs'; import { spawn } from 'node:child_process';
const E = 'C:/Users/gabri/Documents/projects/_exp-comanda';
const HERE = 'C:/Users/gabri/Documents/projects/comanda/.claude/worktrees/kitchen-k9-k7-99a291/docs/plans/claude-md-experimento';
const pedido = fs.readFileSync(`${HERE}/tarefa.txt`, 'utf8');
fs.copyFileSync(`${HERE}/hook.mjs`, `${E}/hook.mjs`);
fs.writeFileSync(`${E}/settings.json`, JSON.stringify({ hooks: { InstructionsLoaded: [{ hooks: [{ type: 'command', command: `node ${E}/hook.mjs` }] }] } }));
const cmds = ['npm', 'npx', 'node', 'git status', 'git diff', 'git log', 'git show', 'git ls-files', 'git grep', 'ls', 'cat', 'grep', 'rg', 'find', 'sed', 'head', 'tail', 'wc', 'sort', 'echo', 'cd', 'pwd', 'awk', 'cut', 'mkdir', 'date'];
const permitidos = ['Read', 'Edit', 'Write', 'Glob', 'Grep', ...cmds.map((c) => `Bash(${c} *)`), 'Bash(git status)', 'Bash(git diff)', 'Bash(ls)', 'Bash(pwd)'];
const um = (nome) => new Promise((fim) => {
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(CLAUDE|ANTHROPIC)/.test(k)));
  Object.assign(env, { EXP_PASTA: nome, CLAUDE_CODE_DISABLE_AUTO_MEMORY: '1' });
  const args = ['-p', '--model', 'claude-opus-5-5', '--effort', 'high', '--setting-sources', 'project', '--settings', `${E}/settings.json`, '--strict-mcp-config', '--permission-mode', 'acceptEdits', '--allowedTools', permitidos.join(','), '--disallowedTools', 'Agent,WebFetch,WebSearch,Workflow,PowerShell', '--output-format', 'stream-json', '--verbose', '--max-budget-usd', '9'];
  const t = Date.now(); const p = spawn('C:/Users/gabri/.local/bin/claude.exe', args, { cwd: `${E}/${nome}`, env });
  p.stdout.pipe(fs.createWriteStream(`${E}/notas/${nome}.stream.jsonl`)); p.stderr.pipe(fs.createWriteStream(`${E}/notas/${nome}.err`));
  p.stdin.end(pedido); p.on('close', (c) => { console.log(nome, 'exit', c, Math.round((Date.now() - t) / 60000) + ' min'); fim(); });
});
const fila = process.argv.slice(2); await Promise.all([0, 1].map(async () => { while (fila.length) await um(fila.shift()); }));
