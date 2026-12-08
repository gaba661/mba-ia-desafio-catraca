# Validação final na `main` (2026-12-08)

Rodada depois do último merge (PR #6), a partir de um clone limpo do GitHub (commit `c92f55c`), sem `npm install`. Nesta máquina o clone usou um ajuste local fora do git (porta 27070 e sub-rede fixa, porque os pools padrão do Docker estavam esgotados por outros projetos); a última rodada usou a porta padrão 4300 sem `.env`.

| Verificação | Resultado | Evidência |
|---|---|---|
| `npm run up` no clone limpo (seed carregada, sem outro passo) | OK, 6 s com cache; depois de `docker compose build --no-cache`, sobe de novo | — |
| `npm run flow` — passos 2 a 16 do Fluxo do avaliador por HTTP, atrasos reais do gateway | 15/15 OK | [`flow-clone-limpo.txt`](flow-clone-limpo.txt) |
| Passos 2 a 14 pela interface, avaliador independente (Claude Code + playwright-cli, `claude-sonnet-5-5`, sessão nova) | 13/13 OK | [`fluxo-avaliador-ui-2026-12-08T17-18-40Z.md`](fluxo-avaliador-ui-2026-12-08T17-18-40Z.md) e [`ui-2026-12-08T17-18-40Z/`](ui-2026-12-08T17-18-40Z/) |
| `npm run burst` — comando literal do passo 15 em eventos novos | 10/10 + 10/10 rodadas com `5 202` e `25 409` | [`burst-clone-limpo-1.txt`](burst-clone-limpo-1.txt), [`burst-clone-limpo-2.txt`](burst-clone-limpo-2.txt) |
| `npm run gates` | OK (artifacts, lint, typecheck; 178 unit, 172 integration, 50 concurrency) | [`gates-clone-limpo.txt`](gates-clone-limpo.txt) |
| `npm run down` | nenhum container do projeto (nem dos gates) e porta sem resposta | — |
| Subir de novo após derrubar | OK; login das três contas da seed funciona | — |
| Porta padrão 4300 sem `.env` | `/health` 200, compra pela API `202 pending`, `down` limpo | — |
