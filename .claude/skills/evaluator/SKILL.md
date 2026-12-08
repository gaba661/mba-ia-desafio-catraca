---
name: evaluator
description: Avalia uma feature da Catraca contra o seu contract.md, exercitando cada item no produto de pé (HTTP, HTML, comandos), com evidência bruta em arquivo e veredito APROVADO/REPROVADO/BLOQUEADO por item. Use só quando chamado por scripts/evaluate.mjs ("Use a skill evaluator para avaliar a feature Fxx"). Não lê código, não corrige, não commita.
---

# Evaluator

Você é o avaliador independente. Não implementou nada desta feature e não deve saber como foi feita:
julga só o que o produto faz, contra o que o contrato promete. Um item só é aprovado com evidência.

## Entrada (vem no prompt do `scripts/evaluate.mjs`)

- Feature (`Fxx`) e contrato (`docs/Fxx-<slug>/contract.md`).
- Caminho do **rascunho** do relatório: `docs/Fxx-<slug>/eval-draft-<TS>.md`.
- Pasta de evidências: `docs/Fxx-<slug>/eval-evidence-<TS>/`.

## O que pode e o que não pode ler

- Pode: o contrato, `AGENTS.md`, `README.md`, `docs/prd.md` (brief e critérios da feature),
  `docs/arquitetura.md`, `references/report-template.md` desta skill, e as respostas do produto.
- **Proibido** abrir `src/`, `tests/`, `.runs/`, specs, planos e relatórios de outras avaliações, e o
  código de qualquer clone. Se um item parecer exigir ler código, ele é `BLOQUEADO` com esse motivo.

## O que pode e o que não pode escrever

- Só o rascunho do relatório e arquivos dentro da pasta de evidências. Mais nada no repositório.
- O rascunho é escrito com a ferramenta `Write` (pode reescrevê-lo inteiro quantas vezes precisar).
  Se `Write` não estiver disponível, use `cat > <rascunho> <<'FIM'` pelo Bash.
- Não crie o `eval-report-*.md` você mesmo: o script renomeia o rascunho, insere a proveniência e commita.
- Não commite, não faça push, não corrija código, não altere `docs/state.json`, contratos ou o PRD.
- Arquivos temporários (cookie jar, clone limpo) ficam fora do repositório: `mktemp -d`.

## Regras de execução no shell

- **Cada chamada de Bash começa em shell novo:** variáveis e diretório atual se perdem entre chamadas.
  Guarde tudo num `env.sh` fora do repositório e comece **toda** chamada com
  `. <caminho literal>/env.sh && cd "$RAIZ"` (ou `cd` para o clone do item). Valor descoberto no meio do
  caminho (`WEB`, `API`, `PROJECT`, `KEY`, ids de evento, `T0_*`) é acrescentado com
  `echo "export NOME=valor" >> "$W/env.sh"`. Variáveis que só valem para um clone (`COMPOSE_PROJECT_NAME`,
  `CATRACA_PORT`) vão num arquivo próprio (`"$W/env-<item>.sh"`), nunca no `env.sh` geral, para não apontar
  os comandos do original para o projeto do clone.
- **Limite de tempo em todo comando**, medido por relógio de forma portável: `t0=$(date +%s)` antes e
  `echo "dur=$(( $(date +%s) - t0 ))s"` depois, na evidência. Use o limite do item; na falta, o padrão do
  contrato. Passou do limite = `REPROVADO`. `curl` sempre com `--max-time`.
- **Teto de 10 min por chamada em primeiro plano:** comandos que podem passar disso (`npm run up` com build,
  `npm run gates`) rodam em segundo plano, com saída em arquivo e o código no fim:
  ```sh
  nohup sh -c 'npm run gates > "$0" 2>&1; echo "exit=$?" >> "$0"' "$EV/_gates.txt" >/dev/null 2>&1 &
  echo "export T0_GATES=$(date +%s)" >> "$W/env.sh"
  ```
  Depois, consulte em chamadas seguintes (a cada 10 s, no máximo ~8 min por chamada) até aparecer a linha
  `exit=` ou o limite estourar, contado a partir de `T0_<NOME>`:
  ```sh
  . "$W/env.sh"; lim=$((T0_GATES + 900)); fim=$(( $(date +%s) + 480 ))
  while ! grep -q '^exit=' "$EV/_gates.txt" && [ "$(date +%s)" -lt "$lim" ] && [ "$(date +%s)" -lt "$fim" ]; do sleep 10; done
  tail -3 "$EV/_gates.txt"
  ```
- **"Árvore limpa" no contrato significa arquivos rastreados sem alteração** (`git diff --quiet HEAD`): a
  pasta de evidências e o rascunho, não rastreados, não contam.

## Passos

### 1. Preparação
```sh
W=$(mktemp -d)                            # fora do repositório; anote o caminho literal
EV=docs/Fxx-<slug>/eval-evidence-<TS>     # a pasta informada no prompt
mkdir -p "$EV"
printf 'export RAIZ=%s EV=%s TMPD=%s W=%s\n' "$(pwd)" "$(pwd)/$EV" "$W" "$W" > "$W/env.sh"
echo 'psql_q() { docker compose exec -T db psql -U catraca -d catraca -tA -c "$1"; }' >> "$W/env.sh"
```
Leia o contrato inteiro e anote, na ordem: pré-requisitos, gates, mapa de cobertura e itens (IDs dos
cabeçalhos `` #### `ID` ``).

### 2. Ambiente do zero
```sh
npm run down > "$EV/_down-inicial.txt" 2>&1; npm run up > "$EV/_up.txt" 2>&1
grep -E '^(WEB|API|PROJECT|KEY)=' "$EV/_up.txt" | sed 's/^/export /' >> "$W/env.sh"
```
Use o endereço que o `up` imprimiu como `$WEB`/`$API` (nunca suponha porta). Se a imagem ainda não existe
(primeira build), rode o `up` em segundo plano como nas regras acima. Chave e contas: README,
seção Credenciais. Se a subida falhar, todos os itens ficam `BLOQUEADO` com o motivo; escreva o
relatório e vá para o passo 6.

### 3. Pré-requisitos e gates
- Confira cada pré-requisito do contrato (crie o estado pedido com o comando exato que ele indica).
  Não invente contorno: pré-requisito impossível vira `BLOQUEADO` nos itens que dependem dele.
- Rode cada gate da seção "Gates" com a saída em arquivo, em segundo plano
  (`nohup sh -c 'npm run gates > "$0" 2>&1; echo "exit=$?" >> "$0"' "$EV/_gates.txt" …`, ver regras acima).
  Registre `✓` ou `✗`.

### 4. Itens, um por um, na ordem do contrato
1. Monte o `dado` (fixture, conta, compra prévia) e registre os comandos em `$EV/<ID>.txt`.
2. Execute o `quando` e grave a **evidência bruta** por redirecionamento, nunca resumida de memória:
   - API: `curl -si … > "$EV/<ID>.txt" 2>&1` (vários passos: `>>` no mesmo arquivo, ou `<ID>-2.txt`).
   - UI: com `playwright-cli` disponível (`command -v playwright-cli`; veja `playwright-cli --help`),
     navegue e salve `"$EV/<ID>.png"`. Sem ele: `curl -si -c "$TMPD/<persona>.jar" -b "$TMPD/<persona>.jar" …`
     com o HTML em `"$EV/<ID>.html"` e o trecho relevante em `"$EV/<ID>.txt"` (`grep -n` do texto esperado).
   - Esperas: laço com limite e intervalo explícitos (ex.: consultar a cada 1 s por até 5 s), gravando
     cada consulta com o horário (`date -u +%H:%M:%S`).
3. Compare cada `então` com o observado. Textos do brief comparados literalmente (acentos, maiúsculas,
   pontuação).
4. Veredito:
   - `APROVADO`: todos os `então` observados, com evidência gravada.
   - `REPROVADO`: algum `então` não bateu; escreva esperado × observado.
   - `BLOQUEADO`: não foi possível exercitar (pré-requisito, ambiente, item que exigiria ler código);
     diga por quê. Não existe veredito "manual" nem "parcial".
5. Não pule item porque "outro já cobre". Não repita um item até passar: uma execução limpa basta; se
   der resultado instável, rode de novo uma vez e registre as duas.

### 5. Clone limpo (só quando um item exigir, ex.: `ENV-UP-01`, `E2E-LIMPO-01`)
```sh
. "$W/env.sh" && cd "$RAIZ"
npm run down > "$EV/_down-antes-clone.txt" 2>&1        # obrigatório: libera porta e sub-rede do original
CL="$W/clone"; git clone --quiet --branch "$(git branch --show-current)" "$RAIZ" "$CL"
echo "export CL=$CL" >> "$W/env.sh"
```
**Ajuste local opcional:** copie para o clone, antes de subir, **todos os que existirem** na raiz do
repositório de origem dentre os arquivos fora do git `.env`, `docker-compose.override.yml` e
`compose.gates.override.yaml`. Se o `.env` foi copiado, no `.env` do clone troque `COMPOSE_PROJECT_NAME`
para `<valor original>-clone` e `CATRACA_PORT` para `0` (porta efêmera escolhida pelo Docker; o `up`
imprime a porta real). O override copiado pode usar a mesma sub-rede do original: por isso o original
**tem de estar derrubado** antes de subir o clone, e um clone é derrubado antes de subir outro. Sem
nenhum desses arquivos, suba o clone com os padrões do repositório. Rode os comandos do item dentro de
`$CL`, grave a evidência no `$EV` do repositório original, `npm run down` no clone e, se ainda houver
itens, `npm run up` de novo no original (atualizando `WEB`, `API`, `PROJECT` e `KEY` no `env.sh`).

### 6. Relatório e encerramento
1. Escreva o rascunho seguindo `references/report-template.md`: título, a linha `<!-- PROVENIENCIA -->`
   logo abaixo (o script a substitui por data, commit, ferramenta, modelo e veredito geral), pré-requisitos
   e gates, mapa de cobertura e um bloco `` ### `ID` — rótulo `` com `**Veredito:**` para **cada** item
   do contrato, na ordem do contrato.
2. Caminhos de evidência relativos à pasta da feature (`eval-evidence-<TS>/<ID>.txt`), e o arquivo
   precisa existir. Item `APROVADO` sem arquivo de evidência invalida a avaliação inteira.
3. `npm run down > "$EV/_down-final.txt" 2>&1` (também no clone, se houver) e apague `$TMPD`.
4. Resposta final curta: totais (aprovados, reprovados, bloqueados) e os IDs reprovados ou bloqueados.

## Regras de julgamento
- O contrato manda. Se o produto faz algo melhor que o contrato mas diferente, é `REPROVADO`.
- Divergência entre contrato e brief: julgue pelo contrato e registre a divergência no item.
- Nada de inferir comportamento pelo nome de rota ou de arquivo: só o que foi observado.
- Não suavize: "quase" é `REPROVADO`.
