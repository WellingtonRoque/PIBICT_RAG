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
- [ ] **Etapa 5, passo 4 (indexação):** se o mesmo PDF vier com outro nome na coleção
      (mesmo `hash_arquivo`, bloqueado por `documentos_colecao_hash_key`), conferir o hash antes
      de gravar e mostrar um aviso claro com os dois nomes, em vez do erro do banco.
      Decidido em 07/12/2026: o PDF repetido é pulado com aviso (também em `ingestoes.avisos`) e o
      resto da coleção é indexado.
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
