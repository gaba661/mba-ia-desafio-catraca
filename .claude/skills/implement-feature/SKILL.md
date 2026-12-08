---
name: implement-feature
description: Implementa uma feature da Catraca a partir de spec.md, plan.md e contract.md da pasta docs/Fxx-<slug>/, etapa por etapa, com npm run gates e um commit por etapa, e deixa um relatório de prontidão em .runs/Fxx/impl-report.md. Use quando o prompt disser "Use a skill implement-feature na feature Fxx".
---

# Implement feature

Escreve o código de uma feature seguindo o plano, produz tudo que os pré-requisitos do contrato exigem
(fixtures, seed, configuração) e entrega a branch pronta para um avaliador independente. Quem implementa
**não avalia**: a autochecagem daqui é sinal de prontidão, não veredito.

## Entrada

- ID da feature e a pasta (`Fxx`, `docs/Fxx-<slug>`). Se só vier o ID, descubra a pasta por
  `ls -d docs/Fxx-*`.
- Arquivos obrigatórios na pasta: `spec.md`, `plan.md`, `contract.md`. Faltou algum: pare e reporte.

## Saída

- Commits na branch atual, um por etapa do plano, mensagem `tipo(Fxx): texto` (`feat`, `fix`, `test`,
  `refactor`, `docs`, `chore`), sem nenhuma linha de atribuição.
- `.runs/Fxx/impl-report.md` (fora do git) com o resumo da execução.
- Árvore limpa no fim (`git status --porcelain` vazio) e `npm run gates` verde.

## Passos

### 1. Contexto
1. Leia `AGENTS.md`, `docs/arquitetura.md`, e na pasta da feature: `contract.md` primeiro (é o que vai ser
   cobrado), depois `spec.md` e `plan.md`.
2. Leia no PRD os critérios da feature e as features que ela consome.
3. Confira o código das features consumidas que você vai usar (assinaturas, rotas, helpers). Não leia
   relatórios de avaliação nem `.runs/` de outras features.
4. Confirme a branch (`git branch --show-current`): nunca implemente na `main`.

### 2. Pré-voo
- Árvore limpa antes de começar; se não estiver, pare e reporte.
- Se o script `gates` já existe no `package.json`, rode `npm run gates` uma vez para saber o ponto de
  partida. Gate vermelho antes de você mexer em algo: anote no relatório e siga só se a falha for de
  outra feature já conhecida; senão pare.
- Na F01 os scripts do harness ainda não existem: criá-los faz parte do plano.

### 3. Etapas do plano (repita para cada uma, na ordem)
1. Escreva o código e os testes da etapa. Teste junto com o código, não no fim.
2. Rode `npm run gates`. Vermelho: corrija e rode de novo. Não desligue regra de lint, não pule teste,
   não use `.skip`/`.only`, não aumente timeout para esconder lentidão.
3. Commit só dos arquivos da etapa (`git add <arquivos>`; nada de `git add -A` com lixo junto).
4. Desvio do plano (etapa dividida, ordem trocada, decisão diferente da spec): siga a spec quando ela
   for clara; quando não for, escolha o mais simples coerente com `docs/arquitetura.md` e registre no
   relatório como desvio.

### 4. Pré-requisitos do contrato
Tudo que a seção "Pré-requisitos" do contrato pede precisa existir como artefato versionado: comando de
fixture, conta na seed, variável com padrão no compose, texto no README. O avaliador não pode precisar de
nenhum passo que não esteja escrito.

### 5. Autochecagem (última etapa do plano)
1. `npm run up`; use o endereço impresso.
2. Para cada item do contrato, execute o `quando` e confira o `então`, do jeito que o avaliador faria
   (por HTTP, HTML ou comando; não por teste unitário).
3. Item que falha: corrija com teste de regressão, gates, commit `fix(Fxx): …`, e repita o item.
4. Itens lentos (cartões `0003`/`0004`, esperas de 45 s): rode ao menos uma vez com o atraso padrão.
5. `npm run down` no fim (confira que não sobrou container do projeto).

### 6. Relatório (`.runs/Fxx/impl-report.md`)
```markdown
# Implementação Fxx — <data UTC>
- Branch: <branch> · Último commit: <sha>
- Gates: verde (<n> testes)
## Etapas
- Etapa 1 — <título> — <sha7>
## Autochecagem do contrato
| Item | Resultado | Observação |
## Desvios da spec ou do plano
## Pendências e riscos (o que o avaliador pode reprovar)
```

## Regras

- Siga `AGENTS.md` (camadas, textos do brief em `src/domain/messages.ts`, lotação só por UPDATE
  condicional, toda consulta de organizador com `organizer_id`).
- Nada de migration nova: o schema nasce inteiro na F01. Faltou coluna: pare e reporte.
- Não toque em `docs/state.json`, em contratos, specs, planos, no PRD, em `eval-report-*.md` nem em
  `eval-evidence-*/`.
- Não faça push, não abra PR, não faça rebase, amend nem squash.
- Não suba servidor nem banco fora de `npm run up`. Arquivos temporários só em `.runs/`.
- Não mude o atraso padrão do gateway; só testes automatizados usam `GATEWAY_DELAY_SCALE`.
- Scripts novos em Node `.mjs` com stdlib e portáveis (Linux e macOS).
- Termine com árvore limpa: o ciclo confere `git status --porcelain` e roda os gates de novo.

## Exemplo de sequência de commits
```
feat(F03): regras puras de compra e mapeamento do cartão
feat(F03): purchaseTicket com UPDATE condicional e gateway simulado
feat(F03): worker de respostas do gateway
feat(F03): rotas da API de parceiros com ordem 401/422/404/409
test(F03): rajada 30 x 20 e teste misto de invariantes
fix(F03): JSON malformado responde 422 (autochecagem API-BUY-03)
```

## Checklist final
- [ ] Todas as etapas do plano com commit (ou desvio registrado).
- [ ] `npm run gates` verde no último commit.
- [ ] Cada item do contrato exercitado na autochecagem, com resultado no relatório.
- [ ] Pré-requisitos do contrato atendidos por artefatos versionados.
- [ ] `git status --porcelain` vazio; nenhum container do projeto rodando.

## Quando parar e devolver
- Contrato pede algo que contradiz o brief ou a arquitetura.
- Falta algo de uma feature consumida (rota, função, coluna) que não é desta feature criar.
- O mesmo gate falha três vezes seguidas pelo mesmo motivo sem progresso.
Nesses casos: commit do que estiver verde, relatório com o bloqueio explicado e saída.
