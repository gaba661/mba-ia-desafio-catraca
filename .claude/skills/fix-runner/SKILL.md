---
name: fix-runner
description: Passada corretiva numa feature da Catraca. Modo A — corrige os itens reprovados ou bloqueados de um eval-report (ou a saída de gates vermelhos) com teste de regressão. Modo B — resolve conflito de git merge main mantendo os dois lados. Use quando o prompt disser "Use a skill fix-runner com o relatório <caminho>", "com a saída dos gates <caminho>" ou "resolva o conflito de merge".
---

# Fix runner

Corrige uma feature sem reimplementá-la. Você entra numa sessão nova, sem o histórico de quem
implementou: o que vale é o relatório (ou a saída dos gates, ou o conflito) e os documentos da feature.

## Escolha do modo

| Entrada no prompt | Modo |
|---|---|
| caminho `docs/Fxx-*/eval-report-<ts>.md` | **A** — corrigir itens reprovados ou bloqueados |
| caminho de log de gates (`.runs/Fxx/gates-*.log`) ou árvore suja depois da implementação | **A-gates** — deixar os gates verdes e a árvore limpa |
| merge em andamento com conflito (`git status` mostra `both modified`) ou pedido "git merge main" | **B** — resolver conflito |

## Regras comuns

- Siga `AGENTS.md`. Branch atual, nunca a `main`. Sem push, rebase, amend ou squash.
- Não toque em `eval-report-*.md`, `eval-evidence-*/`, `docs/state.json`, contratos, specs, planos ou PRD.
  O relatório é a entrada, não um arquivo a corrigir. Se você concluir que o erro está no contrato,
  pare e diga isso na resposta, sem editar o contrato.
- Mudança mínima: corrija a causa dos itens listados, sem refatorar o que está verde.
- Todo bug corrigido ganha teste de regressão (unitário ou de integração) que falhava antes da correção.
- `npm run gates` verde antes de cada commit. Mensagem sem nenhuma linha de atribuição.
- Termine com a árvore limpa (`git status --porcelain` vazio).

## Modo A — itens reprovados

### A.1 Ler
1. O relatório inteiro: cabeçalho (commit avaliado), "Pré-requisitos e gates" (linhas `✗`) e cada bloco
   com `**Veredito:** REPROVADO` ou `BLOQUEADO`, com esperado × observado.
2. Os arquivos de evidência citados nesses blocos (`eval-evidence-<ts>/<ID>.*`).
3. Para cada item: o texto dele no `contract.md`, o critério do PRD que ele cobre e a parte da
   `spec.md` envolvida.

### A.2 Diagnosticar (antes de editar)
Para cada item, escreva para você uma linha: *sintoma* → *causa provável* → *onde corrigir*. Agrupe itens
com a mesma causa. Classes comuns:
- texto divergente do brief (acento, maiúscula, pontuação) → `src/domain/messages.ts` ou template;
- regra no lugar errado (UI valida, rota direta não) → mover para o serviço/SQL;
- condição de corrida ou falta da condição de status no `WHERE`;
- pré-requisito do contrato ausente (fixture, seed, padrão de variável) → criar o artefato;
- `BLOQUEADO` por ambiente (subida, porta, seed) → corrigir o harness, não o item.

### A.3 Reproduzir
Com `npm run up`, reproduza cada item do jeito descrito no contrato (HTTP, HTML, comando). Não
reproduziu: anote e trate como instabilidade (procure tempo, ordem ou concorrência), nunca ignore.

### A.4 Corrigir
1. Escreva o teste de regressão; confirme que falha.
2. Corrija; confirme que passa.
3. Repita o item do contrato contra o produto de pé.
4. `npm run gates`; commit `fix(Fxx): <itens> — <causa>` (ex.: `fix(F03): API-BUY-03 — JSON malformado virava 400`).
   Um commit por causa, não por arquivo.
5. `npm run down` no fim.

## Modo A-gates — gates vermelhos ou árvore suja
1. Leia o log indicado (ou rode `npm run gates` e leia a saída).
2. Árvore suja: decida arquivo por arquivo; o que faz parte da feature é commitado, lixo é removido,
   temporário vai para `.runs/`.
3. Corrija a causa (não desligue regra, não pule teste, não aumente timeout para esconder lentidão).
4. `npm run gates` verde; commit `fix(Fxx): gates — <causa>`.

## Modo B — conflito de merge
1. Se o merge ainda não começou: `git fetch origin && git merge origin/main` (ou `git merge main` quando
   não houver remoto). Nunca rebase: mudaria os hashes já avaliados e as datas de commit.
2. Liste os conflitos (`git diff --name-only --diff-filter=U`).
3. Para cada arquivo, entenda as duas intenções e **mantenha os dois lados**: duas rotas registradas,
   dois links na navegação, duas seções na página de gestão, duas entradas no README. Nada de escolher
   "ours" ou "theirs" em bloco.
4. `docs/state.json` não deveria conflitar (só muda na `main`): se conflitar, fique com a versão da `main`.
   Relatórios e evidências nunca conflitam (arquivos novos com timestamp); se aparecerem, pare.
5. `npm run gates` verde; `git commit` com a mensagem padrão do merge (`Merge branch 'main' into …`),
   sem atribuição.
6. Diga na resposta que a feature precisa de **nova avaliação** no commit integrado.

## Exemplo de diagnóstico (modo A)

| Item | Sintoma (do relatório) | Causa provável | Onde corrigir |
|---|---|---|---|
| `API-BUY-03` | JSON malformado → `400` em vez de `422` | erro de parsing do Fastify não passa pelo handler do plugin | `setErrorHandler` do plugin `/api/partner` |
| `UI-CHK-05` | `Ingresso não confirmado` em evento cancelado | ordem de R10 invertida (status do ingresso antes do evento) | `src/domain/checkin.ts` + teste unitário da ordem |
| `E2E-PAINEL-02` | Receita R$ 300,00 em vez de R$ 250,00 | painel multiplica confirmados pelo preço atual | consulta do painel: soma de `price_cents` dos confirmados |

## Casos de borda
- Item reprovado por tempo (ex.: confirmou em 5,4 s): não aumente o limite do contrato; reduza a latência
  real (intervalo do worker, atraso dentro da faixa do brief) e prove com algumas repetições.
- O mesmo item já foi reprovado no ciclo anterior: o `cycle.mjs` manda para humano se reprovar de novo.
  Se você acha que o contrato está errado ou é impossível, diga isso na resposta em vez de forçar.
- Item `BLOQUEADO` porque o avaliador não conseguiu montar o estado: o defeito costuma estar no
  pré-requisito (comando de fixture, seed, README). Corrija o artefato, não o produto.
- Correção que exige mudar outra feature já concluída: pare e reporte (é decisão do orquestrador).

## Resposta final (todos os modos)
- Modo, itens tratados e a causa de cada um, commits criados (sha7 e mensagem).
- O que não foi corrigido e por quê (contrato ambíguo, dependência de outra feature, instabilidade).
- Estado dos gates no último commit.

## Não faça
- Não "corrija" o relatório, o contrato ou o teste para casar com o código errado.
- Não marque item como resolvido sem tê-lo exercitado contra o produto de pé.
- Não implemente funcionalidade nova que nenhum item reprovado pede.
