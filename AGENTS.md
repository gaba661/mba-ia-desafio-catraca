# Catraca — guia dos agentes

## Comandos (sempre por aqui; nunca subir servidor ou banco direto)
- Subir: `npm run up` (imprime `WEB=`, `API=`, `PROJECT=`, `KEY=` e as contas; use o endereço impresso, a porta muda por worktree)
- Derrubar: `npm run down` (remove containers, volume e rede do produto e dos gates; banco volta zerado no próximo `up`)
- Gates: `npm run gates` (obrigatório antes de declarar qualquer coisa pronta; `-- --only <gate>[,<gate>]` para alguns:
  `artifacts`, `lint`, `typecheck`, `unit`, `integration`, `concurrency`). Rodam em container próprio
  (`<projeto>-gates`), sem `npm install` no host
- Artefatos: `npm run check-artifacts` (`-- --final` na entrega)
- Seed: `npm run seed` (idempotente; o `up` já roda)
- Fixtures (com o produto de pé; `-s` deixa o stdout só com o JSON):
  `npm run -s fixture -- event [--organizer <email>] --capacity 5 --price-cents 5000 --status draft|published|cancelled [--name …] [--venue …] [--starts-at <ISO -03:00>]`
  · `npm run -s fixture -- cancel-event <eventId>`
- Validação final (produto de pé, atrasos reais): `npm run flow` (Fluxo do avaliador, passos 2–16, ~4 min; `-- --from N --until N`) · `npm run burst` (rajada do passo 15 em eventos novos; `BURST_ROUNDS=N`, padrão 10)
- Estado: `npm run state -- list` · `get Fxx` · `set Fxx campo=valor …` (só na `main`, só o orquestrador)
- Avaliação: `npm run evaluate -- Fxx` · Ciclo completo: `npm run cycle -- Fxx` · Worktree: `npm run worktree -- add Fxx --slot N`
- Contas e chave de parceiro: ver README, seção Credenciais.

## Mapa dos artefatos
- PRD: `docs/prd.md` · Decisões técnicas e modelo de dados: `docs/arquitetura.md`
- Por feature: `docs/Fxx-<slug>/` com `spec.md`, `plan.md`, `contract.md`, `eval-report-<ts>.md`, `eval-evidence-<ts>/` (nomes das pastas em `docs/state.json`, campo `folder`)
- Estado do projeto: `docs/state.json` (só `npm run state`, só na `main`)
- Skills: `.claude/skills/` (spec-writer, implement-feature, evaluator, fix-runner)
- Scripts do harness: `scripts/` (Node `.mjs`, só stdlib) · Saídas locais de execução: `.runs/` (fora do git)

## Regras do projeto
- Quem implementa não avalia. Avaliação só por `npm run evaluate -- Fxx`, em sessão nova.
- Relatório de avaliação nunca é editado, movido nem apagado depois de commitado. Nova avaliação = arquivo novo.
- `.claude/settings.json` nega `Edit` em `eval-report-*.md`; essa regra cobre também `Write` (inclusive criar), por isso o avaliador grava `eval-draft-<ts>.md` e o `evaluate.mjs` renomeia para `eval-report-<ts>.md`, insere a proveniência e commita.
- Nunca use rebase, amend ou squash em branch que já tem relatório. Conflito se resolve com `git merge main`.
- Commits pequenos por etapa do plano, mensagem `tipo(Fxx): texto`. Sem Co-Authored-By, Claude-Session, "Generated with" nem outra atribuição (o hook `commit-msg` recusa).
- Textos do brief (mensagens, rótulos, códigos de erro) vêm de `src/domain/messages.ts`; não reescreva.
- Toda mudança de status de ingresso trava a linha do evento primeiro e é condicional ao status de origem.
- Lotação só por UPDATE condicional em `events.occupied`. Nunca "ler, conferir e gravar".
- `process.env` só em `src/config/env.ts`. `domain/` não importa banco nem HTTP. Rotas não falam SQL.
- Área de organizador: toda consulta leva o dono (`organizer_id`). Evento de outro = 404 sem dados.
- Migration nova só com ok do orquestrador (o schema nasce completo na F01).
- Função nova ganha teste; bug corrigido ganha teste de regressão. Banco real nos testes de integração, sem mock de banco.
- Atraso do gateway: padrão segue o brief; só testes automatizados mudam a escala.
- Não crie arquivos temporários na raiz; use `.runs/` (ignorado pelo git).
- Scripts rodam em Linux e macOS: Node `.mjs` com stdlib; nada de `sed -i`, `readlink -f`, `date -d`, `grep -P`, `xargs -r`.
- Hooks de git em `.githooks/` (ative uma vez por clone: `git config core.hooksPath .githooks`).
