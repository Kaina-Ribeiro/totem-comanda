# Auditoria de espaçamento e bugs — 10 dez 2026 (COM-211)

Pedido do Gabriel: "os paddings são meio ruins, as letras encostam nas bordas" (sem dizer a tela),
mais os bugs (a)–(h) achados nos testes do itodev do mesmo dia. Linha `release/v0.12`.

## Resumo

- **Totem no tamanho real (1080 × 1920): nenhum texto encostando.** O caminho inteiro (abertura →
  onde comer → cardápio → item com adicionais → carrinho → pagamento → Pix → aprovado) passou no
  medidor. Achado só o alvo de toque pequeno de "Editar"/"Remover" no carrinho.
- **Onde encostava:** cartão da cozinha ("Atrasado, 35 min" cortado na borda em colunas estreitas),
  seletor de ritmo do admin no celular ("Movimentado" com 0 px de folga) e os chips do admin
  (1–2 px acima e abaixo do texto).
- **Bug novo e grave na cozinha:** com mais pedidos do que cabem na coluna, rolar fora da coluna
  levava a página inteira para uma tela bege vazia (1280 × 800, o tamanho da cozinha).
- **Bugs do itodev:** (a), (b), (c) e (d) consertados com teste; (e) não é bug; (f), (g) e (h) são do
  ambiente / da Core, com a evidência abaixo.

## Como foi medido

- App local como o README manda: mock da Core (`npm run mock`) + `npm run dev`, aparelhos pareados
  pelos botões "Totem" e "Cozinha", admin com o login do seed do mock. Pedidos de teste com
  `npm run mock:orders -- 3`, `-- 2 --table 7` e `-- 1 --take-out`.
- Playwright (Chromium) percorrendo o caminho real em 375, 768, 1024 e 1440 px (admin e totem),
  1280 × 800 (cozinha) e 1080 × 1920 (totem). Em cada tela um medidor no navegador lista: texto a
  menos de 8 px da borda lateral (3 px em cima/embaixo) da caixa com fundo ou borda que o contém,
  texto que passa da caixa, rolagem lateral e alvo de toque menor que 48 px no totem.
- Os scripts ficaram fora do repositório (não há suíte e2e no projeto e Playwright seria uma
  dependência nova). As capturas escolhidas estão em `docs/audits/2026-12-10/`.

## Espaçamento

| # | Tela | Largura | O que era | Antes / depois | Estado |
|:--|:--|:--|:--|:--|:--|
| 1 | Cozinha, cartão do pedido (faixa colorida) | 1024 (e 1280 com "Novo" + atraso longo) | "Atrasado, 35 m" cortado e colado na borda direita do cartão | `01-cozinha-faixa-1024-antes.png` / `-depois.png`; 1280 sem mudança visual: `01-cozinha-faixa-1280-*` | ✅ Consertado: a faixa quebra a linha ("Atrasado, / 39 min") com 16 px de folga, nunca dentro de "39 min"; altura mínima continua 68 px |
| 2 | Cozinha, página inteira | 1280 × 800 com 7 pedidos | A página rolava até uma tela bege vazia (um `sr-only` absoluto do cartão escapava da coluna) | `02-cozinha-rolagem-1280-antes.png` (rolado) / `-depois.png` (rolar não sai do quadro) | ✅ Consertado: cartão `relative`; altura da página 1696 → 800 px |
| 3 | Admin → Início, "Ritmo da cozinha" | 375 | "Movimentado" com 0 px até a borda do botão selecionado | `03-admin-ritmo-375-antes.png` / `-depois.png` | ✅ Consertado: no celular o botão do meio tem a largura do texto; 8 px de cada lado. Em ≥ 640 px os três continuam iguais |
| 4 | Admin, chips (Categorias, lista de links) | 375–1440 | 1–2 px de folga acima e abaixo do texto | `04-admin-chips-categorias-375-*`, `04-admin-chips-categorias-1440-*` | ✅ Consertado: `py-1`, `px-2.5` |
| 5 | Admin, selos `Badge` (Aparelhos, Cardápios, item, grupo, cupons) | 375–1440 | Mesmo aperto (1–2 px) | `05-admin-badges-aparelhos-375-*` | ✅ Consertado no componente (`components/admin/ui.tsx`); reconferidas todas as telas que usam |
| 6 | Totem, carrinho, "Editar" / "Remover" | 1080 × 1920 | Alvo de toque com 44 px de altura | `06-totem-carrinho-1080-*` (visual igual) | ✅ Consertado: 84 px de altura medidos, sem mexer no desenho |
| 7 | Cozinha, topo | 1024 | Atualizar e relógio saem da tela (topo ~1205 px) | `01-cozinha-faixa-1024-*` | ⏳ Ficou: o alvo da cozinha é 1280 × 800 (`kitchen.md`); no backlog |
| 8 | Cozinha, diálogo "Ligar o som" | 375 | "Campainha" passa do botão | — | ⏳ Ficou: a cozinha não roda em celular; em 768+ está certo |
| 9 | Cozinha, quadro | 375 e 768 | Colunas estreitas demais | — | ⏳ Ficou: fora do alvo (1280 × 800) |
| 10 | Admin, menu do topo no celular | 375–768 | Último item cortado na borda | — | ⏳ Ficou: é uma faixa que rola de lado, de propósito |
| 11 | Admin, chip "dentro de Hambúrgueres" | 375 | O chip quebra em duas linhas | `04-admin-chips-categorias-375-depois.png` | ⏳ Ficou: com a folga nova lê bem; mudar a forma é desenho |
| 12 | Cozinha, "Repetir até alguém tocar na tela" | todas | O texto diz "Desligado, toca uma vez por pedido." com a chave ligada | — | ⏳ Ficou: é o texto do protótipo K5; pergunta para o Kai, não é espaçamento |

Tudo o mais (totem inteiro em 1080 × 1920, admin em 1024/1440, cozinha em 1280) passou no medidor sem
texto colado, sem corte e sem rolagem lateral.

Nada de cor, fonte, texto do cardápio ou fluxo mudou. Rolagem leve: nenhuma mudança cria blur,
fundo fixo ou animação infinita (`rolagem-leve.md`); não medi GPU, porque nada aqui mexe com o que
redesenha ao rolar.

## Bugs do itodev

| | O quê | De quem | Evidência | Estado |
|:--|:--|:--|:--|:--|
| (a) | Cozinha em "Reconectando… atualiza a cada 2 s" o dia todo; `/api/kitchen/stream` 502 | Core (não serve `GET /v2/kitchen/stream`) + app (tentava de novo e assustava) | A rota do BFF responde 502 quando a Core não responde 200 (`app/api/kitchen/stream/route.ts`); o primeiro corte da Core não tem o stream (backlog desde 28 nov) | ✅ App: nome novo `stream` em `CORE_UNSERVED`. Com ele a cozinha não abre o stream, faz polling de 2 s e diz "Atualiza a cada 2 s" num chip calmo. Teste: `kitchen-board.test.tsx`. Ambiente: `stream` acrescentado no `CORE_UNSERVED` do `web` do itodev |
| (b) | Aparelhos mostra "versão 0.1.0+9b00f90" (commit de 7 dez, v0.10.x) | App | O app lia só `GIT_SHA`, um argumento de build que não é renovado a cada deploy; o kit grava `APP_VERSION` com a tag a cada deploy (no itodev: `v0.12.0-rc`) e o app ignorava | ✅ O heartbeat manda `APP_VERSION` (a tag) quando existe; sem ela, `versão+commit`. Teste: `lib/app-version.test.ts`. ⚠️ Aparelhos mostra o que o aparelho mandou no último sinal: só muda depois que o totem e a cozinha mandarem sinal com o rc novo |
| (c) | "Acabou" num item que saiu do cardápio dizia "Verifique a conexão" | App | A Core respondeu `NOT_FOUND` e o app tratava todo erro como conexão (`kitchen-board.tsx`) | ✅ `NOT_FOUND` diz "Esse item não está mais no cardápio. Não há o que marcar." (texto novo, a confirmar com o Kai). Testes: `board.test.ts`, `kitchen-board.test.tsx` |
| (d) | React #418 na primeira abertura da cozinha | App | O relógio e os minutos de espera usavam a hora do navegador já na hidratação; se o minuto virava entre o servidor e o navegador, o texto diferia. Reproduzido em teste: hidratar 15 s depois de 10:04:50 dá erro | ✅ O primeiro desenho usa a hora do servidor (`renderedAt`) e o navegador assume logo depois. Teste de hidratação em `kitchen-board.test.tsx` (com e sem a correção) |
| (e) | Botões "sem nome" no totem | Ninguém (falso alarme) | A árvore de acessibilidade do Chromium dá nome a todos ("Comer aqui", "Para levar", "Adicionar ao pedido R$ 16,00"): 0 botões sem nome em cada passo. Os testes já buscam esses botões pelo nome (`order-type-screen.test.tsx`, `item-screen.test.tsx`). A ferramenta que achou lê só texto direto do botão | — Sem mudança |
| (f) | Cozinha mostra "Sem: – Presunto" e "Obs.: sem Presunto" | Ambiente (transição combinada) | "Sem:" só aparece quando a Core manda `removed` (`lib/kitchen/order.ts`); a Core do itodev já manda. Com `option-kinds` em `CORE_UNSERVED` o totem também escreve "sem X" na observação, de propósito até o app do garçom mandar os ingredientes mantidos (`core-unserved.md`) | ⏳ Backlog. Some ao tirar `option-kinds` do itodev |
| (g) | Pedidos de teste com número repetido em Novos | Dado de teste + Core | O número recomeça a cada dia (contrato) e a lista da cozinha traz todos os pedidos abertos; a Core do itodev não serve "Encerrar o dia" (`close-day`), então pedidos de dias anteriores ficam abertos | ⏳ Backlog. Não mexi nos dados |
| (h) | QR do Pix em branco, só o copia e cola | Core (pagamento simulado) | O totem desenha o `qrCode` que vier (`checkout-flow.tsx`). Local, o mock manda de propósito um PNG 1 × 1 branco (`07-totem-pix-mock-1080.png`); no itodev a Core está em pagamento simulado (`reason: OUTCOME` no log). Não abri o itodev logado para ver o corpo da resposta | ⏳ Backlog, lado do Bruno |

Achados de passagem: a variável `CORE_API_V2_URL` no `web` do itodev não é lida pelo app (backlog).

## Checagens

```text
apps/web> npm run typecheck && npm run lint && npm test
 Test Files  81 passed (81)
      Tests  816 passed (816)
```

Telas mexidas, refeitas no navegador depois do conserto: cozinha 375/768/1024/1280/1440 (quadro,
detalhe, Produção, Retirados), admin 375/768/1024/1440 (as 15 páginas do menu + edição de item e de
grupo) e totem 1080 × 1920 do começo ao aprovado.
