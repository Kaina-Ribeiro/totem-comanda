# Backlog pendente

O backlog do projeto (sem Linear desde 13 nov 2026; regra em CLAUDE.md § Task tracking).
Tire a entrada quando a correção entrar.

## Bug: deploy automático no itodev falha em todo rc (DEPLOY_TOKEN vazio)

O job `release / deploy-test / deploy` para com "no deploy adapter is configured": o secret
`DEPLOY_TOKEN` chega vazio. Visto em 8 dez 2026 (v0.10.9-rc a v0.10.11-rc) e de novo em 9 dez
(v0.10.18-rc e v0.10.19-rc); os rcs subiram à mão pela Cubeship. O repositório só tem o secret
antigo `CUBESHIP_TOKEN`. Precisa do Kai: nova API key da Cubeship no secret `DEPLOY_TOKEN`. Não corrigido.

## Tech Debt: atualizar o Next.js (aviso de segurança no build)

`next build` na 16.4.3 parou uma vez com `SecurityFatalError` ("affected by a known security
vulnerability") e passou na segunda tentativa; o comando sugerido é `next upgrade`. Visto em
28 nov 2026, na COM-177. Conferir se o build do Cubeship é afetado. Não corrigido.

## Bug: cozinha mostra "Reconectando…" o tempo todo sem o stream

Com a Core API do primeiro corte (sem `GET /v2/kitchen/stream`) a tela da cozinha funciona por
polling de 2 s, mas o topo fica em "Reconectando… atualiza a cada 2 s". Visto no itodev em
28 nov 2026, na COM-177. Caminho provável: um nome novo em `CORE_UNSERVED`. Não corrigido.

## Bug: em dev, o navegador pareado como "Cozinha" volta a ser totem

Em `npm run dev` com o mock, depois de "Cozinha" em `/` o quadro abre, mas em segundos a polling
`/api/kitchen/orders` responde 502 `DEVICE_UNAVAILABLE` e a página vai para `/kiosk` (o navegador
virou totem de novo); uma ação ("Começar") faz o mesmo. Visto em 10 dez 2026, na COM-208, num
navegador que antes fez um pedido como totem. Só dev; não investigado. Não corrigido.

## Story: fotos dos 9 itens sem foto no itodev

Na Core API do itodev, 7 dos 16 itens têm foto (as de `mock/media/casa-do-pastel`). Faltam:
Pastel de Camarão, Carne Seca, Banana com Canela, Chocolate, Doce de Leite, Romeu e Julieta,
Água Mineral, Refrigerante Lata e Suco de Laranja Natural. Dependem de fotos da pastelaria.
Relacionado: COM-176, COM-177. Não corrigido.

## Perf: foto das subcategorias não é pré-carregada no totem

Os blocos de subcategoria (COM-202) mostram a foto da categoria, mas `menuPhotos` em
`src/lib/kiosk/photos.ts` só aquece as fotos dos produtos. A foto do bloco baixa na primeira vez
que ele aparece, o que pesa na placa ARM. Relacionado: COM-202. Não corrigido.

## Tech Debt: telas do admin sem teste de componente

Na COM-177 a chave `CORE_UNSERVED` tem teste na função e na tela da cozinha; no Início, na Loja e
em Cardápios o sumiço dos controles foi conferido só no navegador, num build de produção, com a
chave ligada e desligada. Não corrigido.

## Achados da auditoria de 9 dez 2026 (lote 1 corrigido na COM-201)

Detalhe de cada um (onde, cenário, correção) no PR da COM-201. Nenhum corrigido ainda.

### Perf: cozinha sem stream consulta demais (lote 2)

A consulta de 2 s não espera a anterior nem recua em erro; cada uma faz 4 chamadas à Core (2× a
checagem do aparelho, lista aberta e "Retirados" inteira) e reordena tudo, mesmo sem mudança.
`kitchen-board.tsx:272`, `board.ts:56`. O ritmo é lido a cada 10 s mesmo onde a Core não serve.

### Bug: cozinha congelada parece normal (lote 2)

Consulta falhando (Core fora, aparelho desativado) mantém o último quadro sem aviso; só o F5 leva
ao `/setup`. Aba aberta durante um deploy não move pedidos até um F5 (ids das Server Actions mudam).

### Perf: checagem do aparelho antes de cada chamada (lote 2)

`GET /v2/devices/me/config` antes de quase toda chamada do totem e da cozinha (`requireDeviceKind`,
`notKiosk`). Reusar a config revalidada há menos de ~30 s.

### Bug: salvar item ou grupo põe o esgotado de volta à venda (lote 3)

O formulário reenvia o `available` de quando a página abriu (`catalogue-form.ts:291`, `:358`) e a
Core troca a entidade inteira, apagando o "esgotado" que a cozinha marcou depois.

### Bug: tamanho sem preço é salvo a R$ 0,00 (lote 3)

Tamanhos usam o leitor das opções, onde preço vazio é grátis (`catalogue-form.ts:357`).

### Perf: admin monta tudo de novo a cada salvar (lote 3)

Cada "Salvar" e cada ↑↓ chamam `revalidatePath("/admin", "layout")`: ~20 chamadas à Core por toque,
nada em cache. Início faz 4 passos em fila e chama `/store` 3 vezes. Relatório recarrega a página
no filtro. Next 16.5.1 (6 avisos moderados no `npm audit` da 16.4.3) entra junto.

### Bug: totem, casos menores

Troca por combo com escolha e "Voltar" deixa linha que não paga (`kiosk-journey.tsx:229`); cada toque
redesenha a grade do cardápio (`:263`); Pix sem teto com a Core fora; erro de rede aparece como
"item indisponível"; toques rápidos criam carrinhos órfãos.

### Bug: cozinha, casos menores

Dois cartões tocados seguidos mostram "já mudou em outro aparelho"; som repete para pedido que já
saiu de Novos e pode ficar mudo com o ícone ligado; "Ritmo" sem dado abre sozinho depois; com a Core
fora no boot, a cozinha mostra o texto do totem.

### Bug: admin, casos menores

Criar com a conexão caindo duplica; foto sobe antes da validação (fica órfã); Cupons, Selos e
Aparelhos mostram controles que a Core responde com 501; lista da categoria mostra o preço base, não
o "comer aqui"; Início compara com o dia errado entre 00:00 e 04:00; sessão vencida num "Salvar" perde
o digitado; grupo e Loja saem sem avisar de edição não salva.

### Tech Debt: plataforma

Páginas do admin ficam 24 h no cache do celular após "Sair" (`others`, `pages-rsc` do
`defaultCache`); aquecimento de fotos não roda de novo após 24 h; fontes do admin pré-carregadas no
totem; sem cabeçalhos de segurança e `/media` repassa o tipo do arquivo; sem `error.tsx`; o CI não
roda `npm test` (variável `CHECKS_SCRIPTS`).

## Story: confirmar antes de apagar no back office

"Apagar item", "Apagar categoria" e os outros apagam no primeiro toque, sem perguntar. O que está em
uso o servidor recusa; o que está solto some na hora. Visto em 2 dez 2026, na COM-184. Não corrigido.

## Tech Debt: totem na Orange Pi ainda sem teste de pedido, cozinha e offline

O kit de `infra/kiosk` rodou na Orange Pi 4 Pro em 9 dez 2026 (boot, toque, rolagem, GPU e reboot
conferidos). Faltam os itens da seção 7 do `infra/kiosk/README.md`: um pedido completo, ele na tela
da cozinha, a tela offline, o FPS da rolagem e a memória depois de 1 h. Relacionado: COM-11, COM-200.
Não corrigido.
