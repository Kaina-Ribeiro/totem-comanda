// Cost, tokens, calls and rules loaded per run (copied from npac-corporation).
import fs from 'node:fs'; const E = 'C:/Users/gabri/Documents/projects/_exp-comanda';
const mapa = JSON.parse(fs.readFileSync(E + '/mapa.json')); const out = [];
for (const [n, g] of Object.entries(mapa)) {
  if (!fs.existsSync(`${E}/notas/${n}.stream.jsonl`)) continue;
  const L = fs.readFileSync(`${E}/notas/${n}.stream.jsonl`, 'utf8').split('\n').filter(Boolean).flatMap((l) => { try { return [JSON.parse(l)]; } catch { return []; } });
  const R = L.filter((x) => x.type === 'result'); const vistos = new Map();
  for (const x of L) if (x.type === 'assistant' && x.message.usage) vistos.set(x.message.id, x.message.usage);
  const U = [...vistos.values()]; const ctx = U.map((u) => (u.input_tokens || 0) + (u.cache_read_input_tokens || 0) + (u.cache_creation_input_tokens || 0));
  const nota = fs.existsSync(`${E}/notas/${n}.json`) ? JSON.parse(fs.readFileSync(`${E}/notas/${n}.json`)) : null;
  const regras = fs.existsSync(`${E}/notas/${n}.regras.jsonl`) ? [...new Set(fs.readFileSync(`${E}/notas/${n}.regras.jsonl`, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)).filter((j) => j.load_reason === 'path_glob_match').map((j) => j.file_path.split(/[\/]/).pop().replace('.md', '')))].filter((r) => r !== 'rolagem-leve') : [];
  const saida = R.at(-1)?.modelUsage ? Object.values(R.at(-1).modelUsage).reduce((s, m) => s + m.outputTokens, 0) : 0;
  out.push({ n, g, results: R.length, usd: R.at(-1)?.total_cost_usd, usdTodos: R.map((r) => +r.total_cost_usd.toFixed(2)), chamadas: U.length, inicio: ctx[0], fim: ctx.at(-1), pico: Math.max(...ctx), lidos: ctx.reduce((a, b) => a + b, 0), saida, compactou: L.filter((x) => x.subtype === 'compact_boundary').length, nota: nota?.total, erros: nota && Object.entries(nota.P).filter(([, v]) => !v).map(([k]) => k).join(), regras });
}
if (process.argv[2] === 'json') console.log(JSON.stringify(out)); else for (const o of out.sort((a, b) => a.g.localeCompare(b.g))) console.log(o.g.padEnd(7), o.n, 'nota', o.nota, 'erros', o.erros || '-', 'US$', o.usd?.toFixed(2), o.usdTodos.join('/'), 'chamadas', o.chamadas, 'início', o.inicio, 'pico', o.pico, 'lidos(M)', (o.lidos / 1e6).toFixed(1), 'saída', o.saida, 'compact', o.compactou, '\n        ', o.regras.join(', '));
