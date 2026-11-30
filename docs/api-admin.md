# Contrato da API do ADM

Formatos usados pelo painel `/admin`. As fixtures do mock (Etapa 4) e o FastAPI (Etapa 7)
seguem exatamente estes formatos. O `cliente_id` vem do usuário logado, **nunca** do
navegador: nenhuma rota recebe `cliente_id`.

## Resumo das rotas

| Método | Rota | Devolve |
|---|---|---|
| GET | `/api/admin/me` | usuário logado e seu cliente |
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
| GET | `/api/admin/assistentes/{slug}` | configuração do assistente |
| PUT | `/api/admin/assistentes/{slug}` | configuração salva |

A tela "Testar" usa o `POST /perguntar` definido no `CLAUDE.md`.

**Lista paginada** (sempre este formato):
```json
{ "itens": [], "total": 0, "pagina": 1, "por_pagina": 20 }
```

## Formatos

### Usuário — `GET /api/admin/me`
```json
{ "nome": "...", "email": "...", "cliente": { "id": "...", "nome": "..." } }
```

### Métricas
`GET /api/admin/metricas/resumo?inicio=&fim=`
```json
{ "perguntas": 0, "tokens_entrada": 0, "tokens_saida": 0, "custo_brl": 0.0,
  "tempo_medio_ms": 0, "taxa_sem_resposta": 0.0, "satisfacao": 0.0 }
```
`GET /api/admin/metricas/serie?inicio=&fim=&agrupar=dia`
```json
[ { "data": "2026-11-30", "perguntas": 0, "tokens_entrada": 0, "tokens_saida": 0, "custo_brl": 0.0 } ]
```

### Coleções
`GET /api/admin/colecoes`
```json
[ { "id": "...", "nome": "vestibular-2027-1", "tipo": "mutavel|estavel", "documentos": 7,
    "trechos": 86, "atualizada_em": "...", "status": "..." } ]
```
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
{ "fontes": [ { "documento": "...", "pagina": 8, "trecho": "...", "url": "https://...pdf#page=8" } ] }
```
A pergunta aparece sempre mascarada (ver "Segurança e LGPD" no `CLAUDE.md`).

### Assistente — `GET` e `PUT /api/admin/assistentes/{slug}`
Usa os campos de "Configuração do assistente" do `CLAUDE.md`. A tela edita `nome`,
`boas_vindas`, `perguntas_sugeridas`, `sem_resposta`, `cores` e `colecoes`.

## Convenções propostas (a aprovar)

O contrato acima não define estes detalhes; o mock precisa de um valor para cada um.

- Datas `AAAA-MM-DD`; data e hora em ISO 8601 com fuso. Período `inicio`/`fim` inclusivo.
- `taxa_sem_resposta` e `satisfacao` são frações de 0 a 1 (a tela mostra em %).
  `satisfacao` = 👍 ÷ (👍 + 👎), e `null` se não houver avaliações.
- `progresso` vai de 0 a 100. `util` é `true`, `false` ou `null` (sem avaliação).
- `status` de coleção e de ingestão usa os mesmos quatro valores dos documentos.
- O detalhe da conversa repete os campos da lista e acrescenta `resposta` e `fontes`.
- Na conversa, `tokens` = entrada + saída.

## Lacunas a resolver (sem mudar nada por enquanto)

1. **Qual assistente abrir?** Nenhuma rota informa o `slug`. Necessário antes das telas
   Assistente e Testar.
2. **Dados que o modelo do `CLAUDE.md` ainda não tem** (decidir na Etapa 5):
   `colecoes.tipo`, `status` e `atualizada_em`; `documentos.paginas`, `status` e `erro`;
   `interacoes.sem_resposta`; `ingestoes.status`, `progresso` e `avisos`; e a ligação entre
   usuário logado e cliente. `documentos` também não tem `cliente_id`, usado nas regras de RLS.
3. **Citação:** as `fontes` da conversa não têm `pagina_fim`, mas a regra fixa pede o
   intervalo (ex.: p. 8–9) e o `POST /perguntar` já o devolve.
4. **YAML × painel:** o `PUT` grava no banco, mas o YAML versionado é carregado no banco e
   pode sobrescrever a edição. Definir quem vale (Etapa 7).
5. **Upload × reprodutibilidade:** PDFs do experimento são versionados com manifesto; um PDF
   enviado pelo painel não passa por isso (Etapa 7).
6. **Custo em R$:** o Claude cobra em dólar; falta definir a cotação usada (Etapa 6).
7. **Erros e login:** formato das mensagens de erro e envio do login do Supabase (Etapa 7).
8. **Teste de isolamento:** deve cobrir também as rotas do ADM (Etapa 7).
