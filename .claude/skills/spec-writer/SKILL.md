---
name: spec-writer
description: Gera spec.md, plan.md e contract.md de uma ou mais features da Catraca a partir de docs/prd.md e docs/arquitetura.md. Use quando o orquestrador pedir "escreva a spec da F03", "specs da wave 2" ou "spec-writer F05 F06". Modo lote, sem entrevista; o contrato é a promessa observável que o avaliador vai exercitar.
---

# Spec writer

Transforma uma feature do PRD em três arquivos irmãos, escritos na mesma execução:

| Arquivo | Para quem | Conteúdo |
|---|---|---|
| `spec.md` | implementador | decisões técnicas, componentes, rotas, dados, testes |
| `plan.md` | implementador | etapas pequenas, cada uma com commit e gates |
| `contract.md` | implementador e avaliador | comportamento observável na borda, item a item, com mapa de cobertura |

Destino: `docs/<Fxx>-<slug>/`, com o `<slug>` do campo `folder` em `docs/state.json`
(ex.: `docs/F03-vendas-api/`). Não invente outro nome de pasta.

## Entrada

- Um ou mais IDs (`F03`, `F05 F06`) ou uma wave (`wave 4`).
- Sempre modo lote: não pergunte nada ao usuário. Onde houver escolha, decida pelo que
  `docs/arquitetura.md` já fixou; se não fixou, escolha a opção mais simples e registre a alternativa
  descartada na spec.
- Com várias features, escreva uma por vez e confira, no fim, que os contratos não se contradizem
  (mesmos textos do brief, mesmas rotas, mesmos comandos de fixture).

## Passos

### 1. Contexto
1. Leia `AGENTS.md`, `docs/prd.md` (brief, a feature, as que ela consome e as que a consomem, a tabela de
   CX) e `docs/arquitetura.md`.
2. Leia o código que já existe e que a feature vai usar (rotas registradas, schema, helpers, scripts do
   harness). Não leia relatórios de avaliação de outras features.
3. Liste para você: ACs da feature (`AC-Fxx-nn`), CXs cuja coluna "Contrato" é esta feature, regras
   `Rnn` citadas, o que ela **Provê** e o que **Consome**.

### 2. spec.md
Use `references/spec-template.md`. Pontos obrigatórios:
- Toda decisão com o porquê e a alternativa descartada.
- Rotas e formatos exatos (status HTTP, corpo, redirecionamentos, textos do brief entre crases).
- Arquivos que a feature cria ou altera, respeitando a estrutura e as camadas de `docs/arquitetura.md`.
- Nada de migration nova: o schema nasce inteiro na F01. Se faltar coluna, pare e reporte ao orquestrador.
- Estratégia de testes: o que é unitário, o que é integração com banco real, o que é concorrência.

### 3. plan.md
- De 3 a 8 etapas, cada uma entregável sozinha: termina com `npm run gates` verde e um commit
  `tipo(Fxx): texto`.
- Cada etapa lista arquivos, testes novos e o critério de pronto.
- A última etapa é sempre "autochecagem do contrato com o ambiente de pé".
- Ordem: domínio puro → persistência/serviço → HTTP/UI → testes de integração → documentação.

### 4. contract.md
Use `references/contract-template.md` (formato fixo). Regras:
- Só comportamento observável de fora: HTTP, HTML, saída de comando, estado consultável pela API ou pelo
  banco via `docker compose exec`. Nunca "a classe X existe" nem "o teste Y passa".
- Cada item tem ID estável no formato `SUPERFÍCIE-ASSUNTO-nn` (ex.: `API-BUY-05`, `UI-CHK-03`,
  `E2E-CANC-01`) e cabeçalho exatamente assim: `` #### `ID` — rótulo curto ``. O script de avaliação
  extrai os IDs desse cabeçalho.
- Cada item é Given/When/Then com comandos executáveis (`curl -si …`, `npm run fixture -- …`), valores
  concretos e limites de tempo explícitos ("em até 5 s, consultando a cada 1 s").
- Itens com cartão lento (`…0003`, `…0004`) declaram a espera (ex.: "aos 29 s ainda `pending`; aos 45 s
  `declined`").
- Textos do brief literais entre crases, copiados do PRD: `Ingressos esgotados`, `Entrada liberada`,
  `{"error":"sold_out"}` etc.
- Nenhum item subjetivo, "manual" ou dependente de olhar a tela sem critério.
- Se o orquestrador passar uma lista de itens previstos para a feature, ela é o mínimo: acrescentar é
  permitido, remover não.

### 5. Mapa de cobertura (o que o `check-artifacts` confere)
- Uma linha por `AC-Fxx-nn` da feature e por `CX-nn` atribuído a ela, com o texto do critério e os IDs dos
  itens que o comprovam.
- Todo ID citado no mapa existe como item no contrato. Todo item aparece em pelo menos uma linha.
- Toda regra `Rnn` citada nos critérios da feature aparece em algum item (no rótulo ou nas notas).

### 6. Autoconferência antes de terminar
- [ ] Os três arquivos existem na pasta certa.
- [ ] Nenhum AC ou CX atribuído ficou de fora do mapa.
- [ ] Todo item tem dado/quando/então e evidência esperada.
- [ ] Pré-requisitos dizem como criar cada estado (comando exato ou passo de UI).
- [ ] Endereços sempre como `$WEB`/`$API` (o endereço real é o impresso por `npm run up`).
- [ ] Nenhuma porta, caminho de máquina ou segredo decorado.

## Saída
- Os arquivos escritos, sem commit (o orquestrador revisa e commita `docs(Fxx): spec, plano e contrato`).
- Resposta curta: caminhos, número de itens do contrato por superfície, ACs e CXs cobertos e qualquer
  lacuna encontrada no PRD ou na arquitetura.

## Erros comuns que reprovam depois
- Item que verifica só a UI de uma regra que também vale por POST direto (ex.: edição de evento cancelado):
  inclua a tentativa por requisição direta.
- CX escrito só do lado de quem provê: o item precisa exercitar o lado de quem consome.
- Limite de tempo do brief copiado sem a frequência de consulta.

## Não faça
- Não altere `docs/prd.md`, `docs/arquitetura.md`, `docs/state.json` nem contratos de outras features.
- Não escreva código de produção nem testes.
- Não reescreva textos do brief para "melhorar" pontuação ou estilo.
- Não crie itens que só o implementador consegue verificar (dependentes de nome de arquivo ou função).

## Referências
- `references/contract-template.md` — formato do contrato.
- `references/spec-template.md` — formato da spec e do plano.
