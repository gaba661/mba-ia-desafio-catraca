# Formato da spec e do plano

## `spec.md`

```markdown
# Spec: Fxx <nome da feature>

- PRD: `docs/prd.md` (seção da Fxx) · Arquitetura: `docs/arquitetura.md`
- Provê: <copiado do PRD> · Consome: <copiado do PRD>
- Regras: R.., R..

## 1. Visão técnica
<3 a 6 linhas: o que a feature acrescenta e onde se encaixa no app.>

## 2. Impacto na arquitetura
- Arquivos novos: `src/...` (camada, responsabilidade)
- Arquivos alterados: `src/http/app.ts` (registro de rotas), ...
- Dependências novas: nenhuma | `pacote@versão exata` (com porquê)

## 3. Decisões técnicas
| Decisão | Escolha | Por quê | Alternativa descartada |
|---|---|---|---|

## 4. Componentes
- `nomeDaFuncao(args): Retorno` — o que faz, que erros devolve, quem chama.

## 5. Contratos de borda
- Rotas HTML: método, caminho, guard, resposta (status, redirecionamento, textos exatos).
- Rotas JSON: método, caminho, corpo, respostas por caso (status + corpo).
- Comandos de CLI/fixture: sintaxe e saída.

## 6. Dados
- Tabelas e colunas usadas (todas já existem desde a F01); consultas críticas em SQL, com a condição que
  garante a regra (ex.: `WHERE status = 'pending'`).
- Invariantes que a feature precisa manter (I1, I2).

## 7. Testes
- Unitários: <funções puras e casos>
- Integração (Postgres real, `inject()`): <cenários>
- Concorrência (se houver): <cenário, rodadas>
- Regressão das features consumidas: <o que precisa continuar verde>
```

## `plan.md`

```markdown
# Plano: Fxx <nome da feature>

## Etapa 1 — <título>
- Arquivos: ...
- Testes: ...
- Pronto quando: `npm run gates` verde; <condição observável>
- Commit: `feat(Fxx): <texto>`

## Etapa N — Autochecagem do contrato
- `npm run up`; exercitar cada item do contrato como o avaliador faria; anotar resultado em
  `.runs/Fxx/impl-report.md`; `npm run down`.
- Commit: só se algo mudou (`fix(Fxx): ...`).
```

Regras: etapas pequenas (cabem num commit legível), sem etapa "refatorar tudo" no fim, sem passo que
dependa de decisão humana no meio.
