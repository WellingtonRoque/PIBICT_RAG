# Contrato da API do ADM

Formatos usados pelo painel `/admin`. As fixtures do mock (Etapa 4) e o FastAPI (Etapa 7)
seguem exatamente estes formatos. O `cliente_id` vem do usuário logado, **nunca** do
navegador. A única exceção é o papel `plataforma` (ver "Papéis").

## Papéis

| `papel` | Clientes | `custo_brl` | Rotas que alteram dados |
|---|---|---|---|
| `plataforma` | todos, um por vez | valor | permitidas |
| `admin` | só o próprio | `null` | permitidas |
| `leitura` | só o próprio | `null` | 403 `sem_permissao` |

- `plataforma` escolhe o cliente no cabeçalho `X-Cliente-Id`. O servidor confere o papel antes de
  usar o valor. Enviado por outro papel: 403. `plataforma` sem o cabeçalho: 422
  `escolha_cliente` (menos em `/me` e nas rotas `/plataforma/...`).
- O custo é retirado no servidor (`custo_brl: null`), não só escondido na tela.
- `/plataforma/...` responde 403 para os outros papéis.

## Resumo das rotas

| Método | Rota | Devolve |
|---|---|---|
| GET | `/api/admin/me` | usuário logado, papel e cliente |
| GET | `/api/admin/plataforma/clientes` | todos os clientes (só `plataforma`) |
| GET | `/api/admin/plataforma/clientes/{id}` | um cliente (só `plataforma`) |
| GET | `/api/admin/metricas/resumo?inicio=&fim=` | totais do período |
| GET | `/api/admin/metricas/serie?inicio=&fim=&agrupar=dia` | valores por dia |
| GET | `/api/admin/colecoes` | coleções do cliente |
| POST | `/api/admin/colecoes` | coleção criada |
| GET | `/api/admin/colecoes/{id}/documentos` | documentos da coleção |
| POST | `/api/admin/colecoes/{id}/documentos` | documento enviado |
| DELETE | `/api/admin/documentos/{id}` | — |
| POST | `/api/admin/colecoes/{id}/indexar` | id da ingestão iniciada |
| GET | `/api/admin/ingestoes/{id}` | andamento da ingestão |
| GET | `/api/admin/documentos/{id}/trechos?pagina=` | trechos (lista paginada) |
| GET | `/api/admin/conversas?inicio=&fim=&filtro=sem_resposta\|negativas&busca=&pagina=` | conversas (lista paginada) |
| GET | `/api/admin/conversas/{id}` | conversa completa |
| GET | `/api/admin/relatorios/documentos?inicio=&fim=` | uso de cada documento |
| GET | `/api/admin/relatorios/perguntas?inicio=&fim=&filtro=sem_resposta&pagina=` | perguntas iguais agrupadas (lista paginada) |
| GET | `/api/admin/assistentes/{slug}` | configuração do assistente |
| PUT | `/api/admin/assistentes/{slug}` | configuração salva |

A tela "Testar" usa o `POST /perguntar` definido no `CLAUDE.md`, com `"teste": true` a mais na
requisição. O campo só vale com login do ADM do mesmo cliente do assistente (sem isso, 401 ou
404); a interação é gravada com `teste` e fica fora das métricas e da lista de conversas. O papel
`leitura` não usa essa tela (403), porque ela gasta tokens.

**Streaming do `/perguntar`** (proposta, a confirmar na Etapa 6): `application/x-ndjson`, uma linha
JSON por vez.
```
{"tipo": "texto", "texto": "A taxa "}
{"tipo": "fim", "resposta": "...", "fontes": [], "encontrou": true, "id_interacao": "...", "sessao": "...", "tempo_ms": 0}
{"tipo": "erro", "erro": {"codigo": "...", "mensagem": "..."}}
```
`fim` ou `erro` é sempre a última linha.

**Lista paginada** (sempre este formato):
```json
{ "itens": [], "total": 0, "pagina": 1, "por_pagina": 20 }
```

## Formatos

### Usuário — `GET /api/admin/me`
```json
{ "nome": "...", "email": "...", "papel": "plataforma|admin|leitura",
  "cliente": { "id": "...", "nome": "..." },
  "assistentes": [ { "slug": "...", "nome": "..." } ] }
```
Para `plataforma`, `cliente` e `assistentes` são do cliente escolhido; sem escolha, `null` e `[]`.

### Clientes — `GET /api/admin/plataforma/clientes`
```json
[ { "id": "...", "nome": "...", "slug": "..." } ]
```
Com `/{id}`, devolve um item no mesmo formato.

### Métricas
`GET /api/admin/metricas/resumo?inicio=&fim=`
```json
{ "perguntas": 0, "tokens_entrada": 0, "tokens_saida": 0, "custo_brl": 0.0,
  "tempo_medio_ms": 0, "taxa_sem_resposta": 0.0, "satisfacao": 0.0 }
```
`GET /api/admin/metricas/serie?inicio=&fim=&agrupar=dia`
```json
[ { "data": "2026-11-30", "perguntas": 0, "sem_resposta": 0, "tokens_entrada": 0, "tokens_saida": 0, "custo_brl": 0.0 } ]
```

### Relatórios
Por dia: usa `metricas/serie`. Por documento, `GET /api/admin/relatorios/documentos`:
```json
[ { "documento_id": "...", "titulo": "...", "citacoes": 0, "positivas": 0, "negativas": 0 } ]
```
`citacoes` = respostas que citaram o documento (uma resposta pode citar vários). Documentos nunca
citados aparecem com 0; documento removido, com `documento_id: null`.

Por pergunta, `GET /api/admin/relatorios/perguntas` (lista paginada, da mais para a menos frequente):
```json
{ "pergunta": "...", "total": 0, "sem_resposta": 0, "positivas": 0, "negativas": 0,
  "tokens": 0, "custo_brl": 0.0, "ultima_em": "..." }
```
São iguais as perguntas que só diferem em maiúsculas, acentos, pontuação ou espaços.

O CSV é montado pelo painel a partir dessas rotas (sem rota nova).

### Coleções
`GET /api/admin/colecoes`
```json
[ { "id": "...", "nome": "vestibular-2027-1", "tipo": "mutavel|estavel", "documentos": 7,
    "trechos": 86, "atualizada_em": "...", "status": "...", "ingestao_id": null } ]
```
`ingestao_id` é a indexação em andamento (para o painel retomar o progresso) ou `null`.
`POST /api/admin/colecoes` recebe `{ "nome": "...", "tipo": "mutavel|estavel" }` e devolve a
coleção criada.

### Documentos
`GET /api/admin/colecoes/{id}/documentos`
```json
[ { "id": "...", "titulo": "...", "arquivo": "...pdf", "fonte_url": "https://...",
    "baixado_em": "2026-11-26", "paginas": 0, "trechos": 0,
    "status": "pendente|processando|indexado|erro", "erro": null } ]
```
`POST /api/admin/colecoes/{id}/documentos` (multipart: `arquivo`, `titulo`, `fonte_url`,
`baixado_em`, `metadados`) devolve o documento com status `"pendente"`.

`GET /api/admin/documentos/{id}/trechos?pagina=` devolve uma lista paginada de
```json
{ "posicao": 0, "pagina": 8, "pagina_fim": 9, "texto": "..." }
```

### Indexação
`POST /api/admin/colecoes/{id}/indexar`
```json
{ "ingestao_id": "..." }
```
`GET /api/admin/ingestoes/{id}`
```json
{ "status": "...", "progresso": 0, "documentos": 0, "trechos": 0, "tempo_s": 0,
  "custo_brl": 0.0, "avisos": [] }
```

### Conversas
`GET /api/admin/conversas?...` devolve uma lista paginada de
```json
{ "id": "...", "data_hora": "...", "pergunta": "...", "resposta_resumo": "...", "util": true,
  "sem_resposta": false, "tokens": 0, "custo_brl": 0.0, "tempo_ms": 0 }
```
`GET /api/admin/conversas/{id}` devolve a conversa completa, com
```json
{ "fontes": [ { "documento": "...", "pagina": 8, "pagina_fim": 9, "trecho": "...", "url": "https://...pdf#page=8" } ] }
```
A pergunta aparece sempre mascarada (ver "Segurança e LGPD" no `CLAUDE.md`).

### Assistente — `GET` e `PUT /api/admin/assistentes/{slug}`
Usa os campos de "Configuração do assistente" do `CLAUDE.md`. A tela edita `nome`,
`boas_vindas`, `perguntas_sugeridas`, `sem_resposta`, `cores` e `colecoes` (nomes das coleções).
```json
"cores": { "primaria": "#0b5d66", "destaque": "#ffe27a" }
```
O `GET` e o `PUT` levam só esses seis campos, e o `PUT` preserva os demais (ex.: `regras_prompt`).
Coleção de outro cliente no `PUT`: 422. A cor do texto sobre cada cor é calculada pela interface.

## Convenções (aprovadas em 30/11/2026)

- Datas `AAAA-MM-DD`; data e hora em ISO 8601 com fuso. Período `inicio`/`fim` inclusivo.
- `taxa_sem_resposta` e `satisfacao` são frações de 0 a 1 (a tela mostra em %).
  `satisfacao` = 👍 ÷ (👍 + 👎), e `null` se não houver avaliações.
- `progresso` vai de 0 a 100. `util` é `true`, `false` ou `null` (sem avaliação).
- `status` de coleção e de ingestão usa os mesmos quatro valores dos documentos.
- O detalhe da conversa repete os campos da lista e acrescenta `resposta` e `fontes`.
- Na conversa, `tokens` = entrada + saída.
- O painel calcula, sem rota nova: variação (um `resumo` dos dias completos
  do período e outro do período anterior de mesmo tamanho; hoje fica de fora), custo por pergunta
  (`custo_brl` ÷ `perguntas`) e o filtro "Sem resposta" (`relatorios/perguntas` com `filtro`).

## Lacunas resolvidas (30/11/2026)

1. **Assistente:** o `GET /api/admin/me` lista os assistentes; com mais de um, o painel abre o
   primeiro e deixa trocar.
2. **Modelo de dados:** `CLAUDE.md` ganhou `usuarios`, `colecoes.tipo`, os campos de situação em
   `documentos` e `ingestoes`, `documentos.cliente_id` e `interacoes.encontrou`. São calculados,
   e não gravados: `sem_resposta` (= não `encontrou`) e, na coleção, `status` e `atualizada_em`
   (da última ingestão; sem ingestão, `pendente` e `null`).
3. **Citação:** as `fontes` da conversa têm `pagina_fim`.
4. **YAML × painel:** vale o banco; o YAML só cria o assistente na primeira vez e não sobrescreve
   sem opção explícita. Antes da avaliação, a configuração é exportada e versionada.
5. **Upload × reprodutibilidade:** `documentos.origem` é `manifesto` ou `upload`; a avaliação usa
   só documentos `manifesto`. Onde guardar o PDF enviado: decidir na Etapa 7.
6. **Custo em R$:** cotação fixa, com data, junto dos preços; o valor é gravado já em R$.
7. **Erros e login:** login do Supabase enviado em `Authorization: Bearer <token>`. Erro:
   `{ "erro": { "codigo": "...", "mensagem": "..." } }`, com HTTP 400, 401, 403, 404, 409, 422 ou 500.
   Recurso de outro cliente responde 404, sem revelar que existe.
8. **Teste de isolamento:** cobre também todas as rotas do ADM, com os três papéis.
