# Backlog pendente

O backlog do projeto (sem Linear desde 13 nov 2026; regra em CLAUDE.md § Task tracking).
Tire a entrada quando a correção entrar.

## Bug: deploy automático no itodev falha em todo rc (DEPLOY_TOKEN vazio)

O job `release / deploy-test / deploy` para com "no deploy adapter is configured": o secret
`DEPLOY_TOKEN` chega vazio. Visto em 8 dez 2026 (v0.10.9-rc a v0.10.11-rc); os rcs subiram à mão
pela Cubeship. Precisa do Kai: nova API key da Cubeship no secret do repositório. Não corrigido.

## Tech Debt: atualizar o Next.js (aviso de segurança no build)

`next build` na 16.4.3 parou uma vez com `SecurityFatalError` ("affected by a known security
vulnerability") e passou na segunda tentativa; o comando sugerido é `next upgrade`. Visto em
28 nov 2026, na COM-177. Conferir se o build do Cubeship é afetado. Não corrigido.

## Bug: cozinha mostra "Reconectando…" o tempo todo sem o stream

Com a Core API do primeiro corte (sem `GET /v2/kitchen/stream`) a tela da cozinha funciona por
polling de 2 s, mas o topo fica em "Reconectando… atualiza a cada 2 s". Visto no itodev em
28 nov 2026, na COM-177. Caminho provável: um nome novo em `CORE_UNSERVED`. Não corrigido.

## Story: fotos dos 9 itens sem foto no itodev

Na Core API do itodev, 7 dos 16 itens têm foto (as de `mock/media/casa-do-pastel`). Faltam:
Pastel de Camarão, Carne Seca, Banana com Canela, Chocolate, Doce de Leite, Romeu e Julieta,
Água Mineral, Refrigerante Lata e Suco de Laranja Natural. Dependem de fotos da pastelaria.
Relacionado: COM-176, COM-177. Não corrigido.

## Tech Debt: telas do admin sem teste de componente

Na COM-177 a chave `CORE_UNSERVED` tem teste na função e na tela da cozinha; no Início, na Loja e
em Cardápios o sumiço dos controles foi conferido só no navegador, num build de produção, com a
chave ligada e desligada. Não corrigido.

## Story: confirmar antes de apagar no back office

"Apagar item", "Apagar categoria" e os outros apagam no primeiro toque, sem perguntar. O que está em
uso o servidor recusa; o que está solto some na hora. Visto em 2 dez 2026, na COM-184. Não corrigido.

## Tech Debt: kit da placa do totem nunca rodou numa placa de verdade

`infra/kiosk` (scripts e guia passo a passo) só passou em `bash -n`, ShellCheck e na conferência
dos pacotes em contêiner Debian arm64. Falta a primeira instalação no Orange Pi: preencher as
seções 6 e 8 do `infra/kiosk/README.md` e corrigir o que quebrar (dúvidas abertas: driver de vídeo
da imagem, toque girado junto com `ROTATE`). Relacionado: COM-11, COM-200. Não corrigido.
