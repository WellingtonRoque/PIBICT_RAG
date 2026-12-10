# Diário de desenvolvimento

Registro do que foi feito em cada etapa, como funciona e o que deu errado.
A seção "Pendências" fica no topo e é atualizada sempre que algo é resolvido ou surge.

## Pendências

- [ ] **Testar a chamada real ao Claude** quando a chave da API chegar (prevista até o
      início de dezembro de 2026). Colocar a chave no `.env` e rodar
      `python tests/teste_ambiente.py`: o Claude deve passar de `[PULADO]` para `[OK]`.
      Até lá, o critério de pronto da Etapa 1 ("banco + Claude") está parcial.
- [x] **Etapa 2:** `src/ingestao.py` deve criar `data/processed/` se a pasta não existir
      (ela não é versionada). Feito em 26/11/2026 (`mkdir(parents=True, exist_ok=True)`).
- [x] **Etapa 3 (retomada na Etapa 5):** comparação rodada no PC de casa em 09/12/2026 com as
      20 perguntas; escolha provisória: BGE-M3 (ver "Etapa 3 — resultado"). No PC da Fatec o
      torch não carrega (falta o Visual C++ Redistributable x64).
- [ ] **Reavaliar o modelo de embedding** (BGE-M3 × E5) com um conjunto maior de perguntas,
      com mais perguntas de conflito (regra alterada por portaria posterior) e de múltiplos lugares.
- [x] **Etapa 5, passo 4 (indexação):** se o mesmo PDF vier com outro nome na coleção
      (mesmo `hash_arquivo`, bloqueado por `documentos_colecao_hash_key`), conferir o hash antes
      de gravar e mostrar um aviso claro com os dois nomes, em vez do erro do banco.
      Decidido em 07/12/2026: o PDF repetido é pulado com aviso (também em `ingestoes.avisos`) e o
      resto da coleção é indexado. Feito em 09/12/2026 (`src/indexacao.py`, testado).
- [ ] **Etapa 7:** ligar `usuarios.id` aos usuários do Supabase Auth (chave estrangeira para
      `auth.users`). Na Etapa 5 ficou sem essa ligação, para o teste de isolamento poder criar
      usuários fictícios.
- [ ] **Etapa 7:** função para o papel `plataforma` listar os clientes (com a RLS, o `rag_app` só
      enxerga o cliente da transação; precisa de uma função `security definer` como as de
      `sql/esquema.sql`, com `search_path` fixo e `EXECUTE` só para o `rag_app`).
- [ ] **Etapa 7:** criar e editar clientes pela plataforma: endpoint `POST /plataforma/clientes`
      no contrato (`docs/api-admin.md`) e tela "Novo cliente" no mock. O `sql/dados_iniciais.sql`
      é só o seed inicial (09/12/2026); em produção, clientes, coleções e assistentes são criados
      pela plataforma, e a indexação é chamada pela API usando a mesma `indexar_colecao()`.
- [ ] **Etapa 7 (e toda tabela nova):** repetir em cada tabela nova o que o `sql/esquema.sql` faz
      nas atuais: `enable` e `force row level security`, a política `isolamento`, o `grant` para o
      `rag_app` e o `revoke` de `anon` e `authenticated`.
- [ ] **Antes do piloto:** colocar o contato real na mensagem de "sem resposta" do assistente
      `vestibular-fatec-indaiatuba` (o seed de 09/12/2026 usa "contato a definir").
- [ ] **Antes da Etapa 9 (avaliação):** gerar `requirements-lock.txt` com `pip freeze`, para fixar também
      as dependências indiretas.
- [x] **PC de casa:** o histórico do Git foi reescrito em 25/11/2026. Não usar `git pull` no
      clone antigo; clonar o repositório de novo e copiar o `.env`. Feito em 26/11/2026
      (clone novo, com venv em Python 3.12).

## Ideias futuras

- **Padrões de remoção configuráveis por coleção** (26/11/2026): hoje a ingestão só remove
  linhas que se repetem em mais da metade das páginas de um documento, e por isso os rodapés
  do Diário Oficial ficam nas portarias de 1 página. Uma opção é listar no `manifesto.yaml` de
  cada coleção padrões de linhas a remover (ex.: a assinatura digital do DOE), mantendo o
  código livre de regras específicas de um cliente.

## Etapa 1 — Ambiente (18/11 a 25/11/2026)

- **Feito:** estrutura de pastas, `.gitignore`, venv com Python 3.12, `requirements.txt` com
  versões fixas, `.env.example` e `tests/teste_ambiente.py`.
- **Como funciona:** o teste lê o `.env`, conecta ao Supabase pelo Session pooler, confere a
  extensão vector (versão 0.8.2) calculando uma distância entre dois vetores (deu 1.0) e chama
  o Claude, ou pula essa parte com aviso quando a chave ainda é o valor de exemplo.
- **Decisões:** PDFs oficiais versionados em `data/raw/` (reprodutibilidade), com fontes em
  `FONTES.md`; nome do modelo do Claude no código, não no `.env`.
- **O que deu errado:** a chave da API do Claude não chegou a tempo, e a Etapa 1 foi fechada
  com essa pendência. O histórico do Git precisou ser reescrito para remover uma linha de
  coautoria, o que exigiu refazer clones antigos.

## Etapa 2 — Ingestão e chunking (26/11/2026)

- **Feito:** manifesto por coleção (`data/raw/vestibular-2027-1/manifesto.yaml`, que substitui o
  `FONTES.md`), `src/ingestao.py` e 21 testes com pytest (`tests/test_ingestao.py`).
- **Como funciona:** o manifesto é conferido contra os PDFs da pasta (falha se faltar ou sobrar
  arquivo); o texto é extraído por página com PyMuPDF; linhas repetidas em mais da metade das
  páginas (cabeçalhos e rodapés) são removidas; uma janela de 400 palavras avança 340 por vez
  (15% de sobreposição) e cada trecho guarda `pagina` e `pagina_fim`.
- **Resultado:** 7 documentos, 95 páginas, 86 trechos em `data/processed/vestibular-2027-1/`.
  As páginas 1 e 16 do manual são só imagem (capa e contracapa).
- **Decisões:** arquitetura v2 multi-cliente registrada no `CLAUDE.md` (assistente com várias
  coleções, RLS, busca híbrida na Etapa 4); trecho pode atravessar páginas (`pagina_fim`);
  pytest em `requirements-dev.txt`.
- **O que deu errado:** os PDFs vieram com extensão dupla (`.pdf.pdf`); a primeira versão da
  limpeza apagava o marcador "•" de listas; nas portarias de 1 página o rodapé do Diário
  Oficial continua (ver "Ideias futuras").

## Etapa 3 — Teste de embeddings (parte 1 concluída; pausada em 30/11/2026)

- **Feito:** `src/embeddings.py` (`gerar_embeddings()`, com BGE-M3 e multilingual-E5-large),
  `avaliacao/metricas.py` (Recall@5 e MRR@5), `avaliacao/teste_embeddings.py` (script da
  comparação) e o modelo `avaliacao/perguntas_embeddings.yaml` com a p01 (ainda fora do
  repositório). 52 testes passando no PC de casa.
- **Como funciona:** os vetores saem normalizados, então a similaridade de cosseno é o produto
  escalar; os prefixos `query: `/`passage: ` do E5 ficam dentro de `gerar_embeddings()`. O script
  indexa os 86 trechos em memória (numpy, sem banco), busca cada pergunta, calcula as métricas só
  com as perguntas que têm resposta e mede separadamente carga, indexação e tempo por pergunta.
- **Resultado parcial (só a p01, não conclusivo):** BGE-M3 indexou em 370 s e respondeu em
  205 ms por pergunta; E5 em 250 s e 222 ms. Com trechos de 400 palavras, o E5 corta 80 de 86
  trechos (93%), porque lê no máximo 512 tokens; decidimos manter as 400 palavras e registrar o corte.
- **Observações para acompanhar:** o BGE-M3 errou a p01 devolvendo o prazo original da Portaria
  5304, em vez da prorrogação da 5579 (questão da regra vigente, a tratar na Etapa 6 da nova ordem); as pontuações
  do E5 ficam muito próximas (0,83–0,85), inclusive na pergunta sem resposta, o que pode dificultar
  o "não sei" por limiar.
- **O que deu errado:** nada bloqueante. O download dos dois modelos (~4,4 GB) levou ~7 min.

## Etapa 3 — resultado da comparação (09/12/2026, retomada na Etapa 5)

Rodada no PC de casa (CPU AMD, 4 threads, torch 2.15.0+cpu) com as 20 perguntas: 18 com resposta
e 2 sem resposta (p19, p20). Resultado em
`avaliacao/resultados/embeddings_vestibular-2027-1_2026-12-09_1528.json`.

| Modelo | Recall@5 | MRR@5 | Indexação (86 trechos) | Por pergunta | Trechos cortados |
|---|---|---|---|---|---|
| bge-m3 | 0,889 (16/18) | 0,615 | 408 s | 273 ms | 0% |
| multilingual-e5-large | 0,833 (15/18) | 0,557 | 370 s | 291 ms | 93% |

| Tipo | n | bge-m3 | multilingual-e5-large |
|---|---|---|---|
| direta | 14 | 0,93 / 0,67 | 0,86 / 0,59 |
| conflito | 3 | 0,67 / 0,44 | 1,00 / 0,61 |
| multipla | 1 | 1,00 / 0,33 | 0,00 / 0,00 |

(Recall@5 / MRR@5 por tipo.)

- **Escolha provisória: BGE-M3**, a reavaliar com um conjunto maior de perguntas (ver Pendências).
  A diferença geral é de uma pergunta (16 × 15 acertos em 18), pequena demais para ser conclusiva.
- **Corte do E5:** com trechos de 400 palavras, o E5 corta 80 de 86 trechos (93%), porque lê no
  máximo 512 tokens; o BGE-M3 lê todos inteiros (limite de 8192).
- **E5 melhor nas perguntas de conflito** (3/3 × 2/3): o BGE-M3 errou a p01, devolvendo o prazo
  original da Portaria 5304 em vez da prorrogação da 5579.
- **Limiar de pontuação não separa as perguntas sem resposta:** no E5, as sem resposta (0,835 e
  0,837) pontuam quase igual à média das com resposta (0,844); no BGE-M3 há diferença (0,543 e
  0,558 × média 0,617), mas a p03 acertou com 0,537. O "não sei" não pode depender só de um limiar.
- Erros: os dois erraram a p17; o BGE-M3 também a p01, e o E5 também a p04 e a p18.

## Etapa 4 — Interface ADM com mock (30/11/2026)

- **Feito:** painel `/admin` completo com dados fictícios (Login simulado, Painel, Base de
  conhecimento, Conversas, Relatórios, Assistente e Testar), três papéis, dois clientes fictícios
  e o contrato da API em `docs/api-admin.md` (com resposta em streaming NDJSON).
- **Como funciona:** as telas só falam com a API pela camada `frontend/src/api/`, que tem o mock
  e o real com as mesmas funções (`VITE_USE_MOCK` escolhe); Painel e Relatórios são calculados
  da mesma lista de conversas, então os números batem.
- **Decisões:** custo em R$ só para o papel plataforma; seletor de cliente conferido no servidor;
  perguntas da tela Testar fora das métricas; nome neutro no cliente fictício.
- **O que deu errado:** um streaming cortado no meio mostrava um erro genérico, e a variação do
  painel comparava o dia atual (parcial) com dias inteiros. Os dois foram corrigidos.

## Etapa 5 — Banco multi-cliente e busca

### Passo 1 — Perguntas e comparação de embeddings (02/12 e 09/12/2026)

- **Feito:** 20 perguntas em `avaliacao/perguntas_embeddings.yaml` (18 com resposta, 2 sem),
  com os tipos `direta` (14), `conflito` (3), `multipla` (1) e `sem_resposta` (2). Formato com a
  lista `esperados`: a pergunta acerta se qualquer um dos lugares estiver no top-5.
  `avaliacao/teste_embeddings.py` adaptado ao formato (02/12).
- **Como foram feitas:** criadas com apoio de IA e revisadas pelo bolsista. As 5 marcadas para
  conferir foram conferidas no PDF (02/12, commit 5203a7f): 1 página trocada (manual, 9 → 10) e
  2 lugares acrescentados (portaria 5304 p. 52 e manual p. 12).
- **Resultado:** comparação rodada em 09/12 (ver "Etapa 3 — resultado da comparação"); escolha
  provisória do BGE-M3.

### Passo 2 — Esquema do banco (02/12/2026; migrações em 07/12)

- **Feito:** `sql/esquema.sql` com 10 tabelas e as migrações `sql/migracoes/001_hash_arquivo.sql`
  e `002_rag_app_extensions.sql`.
- **Decisões e motivos:**
  - chaves estrangeiras compostas `(id, cliente_id)`: o banco recusa ligar dados de clientes
    diferentes (ex.: assistente de A com coleção de B);
  - RLS com `enable` e `force` nas 10 tabelas: `force` vale também para o dono das tabelas;
  - papel próprio `rag_app` (`nobypassrls`): o dono das tabelas (`postgres`) ignora a RLS;
  - 3 funções `security definer` (`cliente_do_assistente`, `dados_do_usuario`,
    `cliente_por_slug`), com `search_path` fixo e execução só para o `rag_app`: descobrem o
    cliente antes de ter um cliente, devolvendo só o id;
  - acesso de `anon` e `authenticated` revogado: não usamos a API web do Supabase;
  - `sessoes.cliente_id` acrescentado: para a tabela ficar sob a RLS;
  - tempos separados em `interacoes` (recuperação, geração, total);
  - migração 001: `hash_arquivo` (SHA-256) com `unique (colecao_id, hash_arquivo)`;
  - migração 002: `search_path` do `rag_app` com o schema `extensions`, onde o Supabase instala o
    pgvector (sem isso, o tipo `vector` "não existe" para o `rag_app`).
- **Observação:** no Supabase, o `postgres` tem BYPASSRLS. A proteção real é a aplicação usar
  sempre o `rag_app`.

### Passo 3 — Conexão (07/12/2026)

- **Feito:** `src/banco.py` e `tests/test_banco.py` (11 testes).
- **Como funciona:** `conectar()` falha se `current_user` não for `rag_app` (ex.: connection
  string do `postgres` por engano); `transacao_do_cliente()` valida o UUID e usa
  `set_config('app.cliente_id', ..., true)`, que vale só até o fim da transação, para um cliente
  nunca "vazar" para o atendimento seguinte na mesma conexão.

### Passo 4 — Indexação (09/12/2026)

- **Feito:** `sql/dados_iniciais.sql` (seed: cliente `fatec-indaiatuba`, coleção
  `vestibular-2027-1` do tipo `mutavel` e assistente `vestibular-fatec-indaiatuba` ligado a ela),
  `src/indexacao.py` e `tests/test_indexacao.py` (10 testes).
- **Como funciona:** descobre o cliente pelo slug (`cliente_por_slug`), confere a coleção e o
  modelo, abre um registro em `ingestoes`, calcula o SHA-256 de cada PDF e decide: pula (sem
  mudança ou duplicado), substitui (mesmo nome, hash diferente) ou indexa. Os embeddings são
  gerados fora da transação; documento e trechos são gravados juntos numa transação só.
- **Decisões e motivos:**
  - seed rodado pelo bolsista no SQL Editor, e não pela indexação: criar cliente é ação de
    administração (em produção, pela plataforma — pendência da Etapa 7);
  - PDF igual (mesmo nome e hash) é pulado e PDF alterado é substituído (o antigo é apagado e os
    trechos saem em cascata): a coleção acompanha os PDFs sem precisar apagar nada à mão;
  - modelo diferente do gravado em `colecoes.modelo_embedding` para com erro: vetores de dois
    modelos não são comparáveis e estragariam a busca;
  - vetor enviado como texto `'[...]'::vector`: dispensa biblioteca nova;
  - `custo_estimado = 0` na ingestão: embeddings locais, em CPU, sem custo de API.
- **Números:** 1ª execução: 7 documentos e 86 trechos gravados em 530 s (a portaria 5304, com 53
  trechos, levou 293 s), vetores de 1024 dimensões, 0 avisos, `modelo_embedding = bge-m3`.
  2ª execução: os 7 documentos pulados ("sem mudança"), 0 gravados, 6,3 s; o banco continuou com
  7 documentos e 86 trechos. `tests/test_indexacao.py`: 10 passed.

### Passo 5 — Recuperação (09/12/2026)

- **Feito:** `src/recuperacao.py` (`buscar()` com os modos `densa`, `palavras` e `hibrida`) e
  `tests/test_recuperacao.py` (14 testes).
- **Como funciona:** recebe o slug do assistente, descobre o cliente (`cliente_do_assistente`) e
  as coleções ligadas a ele; gera o vetor da pergunta com o modelo da coleção; faz a busca densa
  (pgvector) e a busca por palavras (full-text), cada uma com 20 candidatos e filtro explícito de
  `cliente_id` e coleções, e combina por RRF; devolve o top-5 com documento, páginas, texto e as
  pontuações de cada busca (para `interacoes.pontuacoes_busca`).
- **Decisões e motivos:**
  - 20 candidatos por busca antes da fusão: com 5, um trecho bom numa lista e fraco na outra
    ficaria de fora (na p01 real, um trecho 10º na densa entrou no top-5 pela busca por palavra);
  - `hnsw.iterative_scan = relaxed_order`, só na transação, com reordenação no fim: sem a
    varredura iterativa, o filtro por cliente/coleção pode deixar menos de 5 resultados;
    `relaxed_order` é o mais rápido, e a reordenação corrige a ordem;
  - RRF com k = 60 (Cormack, Clarke e Büttcher, SIGIR 2009): usa só a posição, então as escalas
    diferentes da similaridade e do `ts_rank_cd` não importam;
  - busca por palavra com "OU" (troca `&` por `|` na saída do `plainto_tsquery`);
  - consulta vazia depois da limpeza ("de a o"): a busca por palavra devolve lista vazia e a
    híbrida segue só com a densa;
  - erro se o assistente não existe, não tem coleções, tem coleção não indexada ou coleções com
    modelos diferentes (a pergunta vira um vetor só).
- **Números:** `tests/test_recuperacao.py`: 14 passed (isolamento entre clientes e entre coleções
  nos três modos, OU × E, consulta vazia, `iterative_scan`). Busca real no assistente
  `vestibular-fatec-indaiatuba` (3 perguntas): ~2,4 a 2,6 s por pergunta, incluindo o vetor da
  pergunta e as consultas ao Supabase (a divisão desse tempo ainda não foi medida). Na p01 ("Até
  quando posso pagar a taxa?") a portaria 5579, que tem a resposta, continuou fora do top-5 também
  na híbrida.
- **Pendências:** medir a divisão do tempo da busca (vetor × banco); a p01 (regra vigente) segue
  para a Etapa 6.

### Passo 6 — Densa × híbrida "E" × híbrida "OU" (09/12/2026)

- **Feito:** `avaliacao/teste_busca.py`, que roda a busca real no banco com as 18 perguntas com
  resposta (as 2 sem resposta ficam fora) e mostra, nas de conflito, a posição do documento
  certo mesmo fora do top-5. `buscar()` ganhou `top=None` (lista fundida inteira) e
  `candidatos` (só para a avaliação; o sistema usa os padrões). Resultado em
  `avaliacao/resultados/busca_vestibular-fatec-indaiatuba_2026-12-09_2200.json`.
- **Números** (20 candidatos por busca, RRF k = 60, top-5):

| Configuração | Recall@5 | MRR@5 | Tempo médio |
|---|---|---|---|
| densa | 0,889 | 0,615 | 2132 ms |
| híbrida "E" | 0,889 | 0,615 | 2379 ms |
| híbrida "OU" | 0,778 | 0,499 | 2460 ms |

| Tipo | n | densa | híbrida "E" | híbrida "OU" |
|---|---|---|---|---|
| conflito | 3 | 0,67 / 0,44 | 0,67 / 0,44 | 0,33 / 0,08 |
| direta | 14 | 0,93 / 0,67 | 0,93 / 0,67 | 0,86 / 0,59 |
| multipla | 1 | 1,00 / 0,33 | 1,00 / 0,33 | 1,00 / 0,50 |

  Posição do documento certo nas perguntas de conflito:

| Pergunta | densa (top-5 / completa) | híbrida "OU" (top-5 / lista fundida) | palavras "OU" sozinha | palavras "E" sozinha |
|---|---|---|---|---|
| p01 (taxa, portaria 5579) | fora / 7º de 86 | fora / 10º de 24 | 15º de 42 | não aparece (1 trecho achado) |
| p03 (inscrição, 5541 ou manual p. 6) | 1º / 1º de 86 | fora / 7º de 30 | 20º de 48 | não aparece (0) |
| p14 (PcD, 5542 ou manual p. 8) | 3º / 3º de 86 | 4º / 4º de 30 | 4º de 58 | não aparece (0) |

- **Observações:**
  - a densa no banco (HNSW) deu exatamente o mesmo resultado da Etapa 3 em memória (0,889 / 0,615),
    o que confere a indexação e a busca;
  - a híbrida "OU" ficou **pior** que a densa: com "OU", palavras comuns nos documentos ("taxa",
    "inscrição", "prova") fazem trechos genéricos da portaria 5304 subirem, e o RRF dá às duas
    listas o mesmo peso. A p03, 1ª na densa, caiu para 7º;
  - a híbrida "E" empatou com a densa porque a busca por palavra com "E" quase não acha nada
    (0 ou 1 trecho nas perguntas de conflito);
  - a decisão de usar "OU" (tomada antes da medição) precisa ser revista.
- **Decisão (09/12/2026): densa como padrão em `buscar()`**, por ter o melhor resultado medido e ser
  a mais rápida. A híbrida continua no código (`modo="hibrida"`) para ser medida de novo com o
  conjunto maior de perguntas.
- **Viés do conjunto de teste:** as perguntas foram escritas de propósito com outras palavras,
  evitando as dos documentos (orientação do modelo do YAML). Isso favorece a busca densa e
  prejudica a busca por palavra; o resultado do passo 6 não vale para perguntas que usam os
  termos dos documentos.
- **O conjunto ampliado deve incluir perguntas com termos exatos** (números de portaria, como
  "5579", e siglas, como "PcD"), que são o ponto forte da busca por palavra.
- **p01 em 7º na densa:** a portaria 5579 está perto do top-5, mas fora dele. Saídas possíveis, a
  avaliar na Etapa 6: (a) mandar mais trechos ao modelo (ex.: top-8 ou top-10); (b) dar peso aos
  documentos que alteram outros (metadado `altera`), puxando a portaria mais recente para cima.
- **A falha da p01 é da recuperação, não só da geração:** a portaria 5579 (que prorrogou o prazo
  de pagamento) não entra no top-5 em nenhuma configuração (7º na densa, 10º na híbrida "OU").
  Se ela não chega ao modelo, ele não tem como aplicar a regra do documento mais recente, por
  melhor que seja o prompt da Etapa 6.

### Medição do tempo da busca (09/12/2026)

Mediana de 5 perguntas, do PC de casa ao Supabase, com o modelo já carregado:

| Etapa | Tempo |
|---|---|
| Ida e volta ao banco (`select 1`) | 147 ms |
| 1. `contexto_do_assistente` (descobre cliente e coleções) | 735 ms |
| 2. Embedding da pergunta (BGE-M3, CPU) | 235 ms |
| 3. Busca densa (`set_config` + consulta) | 306 ms |
| 4a. Montar consulta de palavras (`plainto_tsquery`) | 151 ms |
| 4b. Busca por palavras | 149 ms |
| 5. RRF (Python) | 0 ms |
| 6. Detalhes dos 5 trechos | 149 ms |
| Transação inteira (3 a 6 + `set_config` do cliente + commit) | 1214 ms |
| **Total por pergunta** | **2330 ms** |
| Abrir a conexão (`conectar()`, uma vez) | 1087 ms |

- **Conclusão:** cada consulta custa ~150 ms, quase todo de rede (ida e volta ao Supabase), e uma
  busca faz ~15 idas e voltas (~2,1 s). O embedding é ~10% do total e o processamento no banco é
  desprezível (a consulta densa leva o mesmo que um `select 1`).
- **Pendência:** reduzir as idas e voltas (juntar consultas, guardar o contexto do assistente)
  e/ou hospedar a API perto do banco — decidir na Etapa 7.

### Passo 7 — Teste de isolamento (07/12/2026)

- **Feito:** `tests/test_isolamento.py` (12 testes) com dois clientes fictícios, uma linha em cada
  tabela, dentro de uma transação com ROLLBACK (`force_rollback=True`); cada comando que deve
  falhar roda num savepoint.
- **Números:** 23/23 junto com `test_banco.py` (07/12); o banco ficou vazio depois (conferido
  pelo bolsista). Em 09/12, o pytest completo passou com 82 testes, incluindo esses 23.

### Limitação da busca por palavra: radicais diferentes (conferido em 09/12/2026)

O full-text do Postgres (configuração `portuguese`) reduz cada palavra a um radical, mas palavras
da mesma família podem ficar com radicais diferentes e então não se encontram. Saída real de
`to_tsvector('portuguese', ...)` no Supabase:

| Palavra | Radical |
|---|---|
| inscrições | `inscriçõ` |
| inscrição | `inscriçã` |
| inscrever | `inscrev` |
| inscrito | `inscrit` |

Ou seja, "inscrição" não acha "inscrições" (nem "inscrever") pela busca por palavra. É uma das
razões para a busca híbrida: a busca densa (BGE-M3) aproxima essas formas pelo significado.
Também conferido: uma pergunta só com palavras vazias ("de a o") vira consulta vazia (`''`), e
"o que é isso?" vira só `'é'`.

### Fechamento — README (09/12/2026)

- **Feito:** `README.md` com a situação das etapas, o `DATABASE_URL_APP`, a ordem do banco
  (`esquema.sql`, senha do `rag_app`, migrações só para bancos antigos, `dados_iniciais.sql`),
  ingestão, indexação, as duas avaliações e os testes.
- **Decisão e motivo:** as migrações ficam documentadas como "só para bancos criados antes de
  07/12/2026", porque o `esquema.sql` atual já traz as duas mudanças (num banco novo, a 001 dá
  erro). A senha do `rag_app` é definida no SQL Editor e nunca salva em arquivo versionado.

### Decisões gerais da Etapa 5

- **Busca por palavra com "OU":** com "E", o trecho precisa ter todas as palavras da pergunta, e
  as perguntas reformuladas não acham nada. **Em revisão (09/12/2026):** na medição do passo 6,
  a híbrida com "OU" ficou abaixo da densa (Recall@5 0,778 × 0,889), e a densa virou o padrão.
- **Reindexação:** substitui só o documento alterado (mesmo nome, hash diferente); os outros são
  pulados.
- **PDF duplicado:** pulado com aviso (também em `ingestoes.avisos`), e o resto da coleção é
  indexado.
