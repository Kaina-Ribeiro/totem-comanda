# Backlog pendente

O backlog do projeto (sem Linear desde 13 nov 2026; regra em CLAUDE.md § Task tracking).
Tire a entrada quando a correção entrar.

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

## Story: aproveitar opções que já existem ao montar um grupo

No editor, cada opção de um grupo (ex.: os pastéis de "Escolha o pastel") é digitada de novo, sem
puxar uma opção que já existe em outro grupo. Um item do cardápio não serve direto, porque o preço
dele somaria ao do combo. Visto no itodev em 2 dez 2026, na COM-183. Não corrigido.

## Bug: erro ao criar mostra o código no lugar do nome

Criar um grupo sem opção ou um combo sem partes mostra "Grupo “grp-f64406”: precisa de pelo menos
uma opção.", porque o nome ainda não está salvo no catálogo. Visto no itodev em 2 dez 2026, na
COM-183. Não corrigido.
