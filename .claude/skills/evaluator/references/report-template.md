# Formato do relatório de avaliação

O avaliador grava o rascunho `docs/Fxx-<slug>/eval-draft-<TS>.md` neste formato. O `scripts/evaluate.mjs`
substitui a linha `<!-- PROVENIENCIA -->` pelo bloco de proveniência (data, commit avaliado e branch,
ferramenta, modelo, sessão, contrato, veredito geral), renomeia para `eval-report-<TS>.md` e commita.
Não escreva esses campos à mão e não mude a ordem nem os títulos das seções: o script e o
`check-artifacts` leem a forma.

```markdown
# Relatório de avaliação — Fxx <nome da feature>

<!-- PROVENIENCIA -->

## Pré-requisitos e gates
- ✓ `npm run up` — http://localhost:<porta impressa> — `/health` 200
- ✓ `npm run gates` — código 0 (<n> testes) — `eval-evidence-<TS>/_gates.txt`
- ✗ <pré-requisito ou gate que falhou> — <motivo> — `eval-evidence-<TS>/<arquivo>`

## Mapa de cobertura
| Critério | Resultado | Itens |
|---|---|---|
| AC-Fxx-06 Sem vaga, a compra responde 409 sold_out (R07) | ✓ | API-BUY-05 |
| CX-nn <texto> | ✗ | E2E-XXX-01 |

## Itens

### `API-BUY-05` — sem vaga responde sold_out
**Veredito:** APROVADO
- ✓ status | esperado `409` · observado `409`
- ✓ corpo | esperado `{"error":"sold_out"}` · observado `{"error":"sold_out"}`
- ✓ listagem | esperado `availableSeats` 0 · observado 0
**Evidência:** `eval-evidence-<TS>/API-BUY-05.txt`

### `UI-ESG-01` — Ingressos esgotados no lugar da compra
**Veredito:** REPROVADO
- ✗ texto | esperado `Ingressos esgotados` · observado formulário de compra ainda visível
**Evidência:** `eval-evidence-<TS>/UI-ESG-01.html`, `eval-evidence-<TS>/UI-ESG-01.txt`

### `WRK-GW-04` — reinício com pedido lento pendente
**Veredito:** BLOQUEADO
- motivo: <por que não foi possível exercitar>
**Evidência:** `eval-evidence-<TS>/WRK-GW-04.txt`

## Observações
- <divergências entre contrato e brief, instabilidades; nada de sugestão de código>
```

Regras:
- Um bloco `` ### `ID` `` por item do contrato, com exatamente uma linha `**Veredito:**` seguida de
  `APROVADO`, `REPROVADO` ou `BLOQUEADO`.
- Mapa de cobertura: `✓` quando todos os itens do critério foram aprovados, `✗` quando algum reprovou,
  `⊘` quando algum ficou bloqueado e nenhum reprovou.
- Linha `- ✗` em "Pré-requisitos e gates" deixa a avaliação reprovada mesmo com todos os itens aprovados.
- Evidência sempre aponta arquivo existente dentro de `eval-evidence-<TS>/`.
