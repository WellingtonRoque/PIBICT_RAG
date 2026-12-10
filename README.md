# Assistente RAG — Vestibular Fatec Indaiatuba

Projeto de Iniciação Científica (PIBICT/CPS 2026/2027). O objetivo é desenvolver e avaliar
uma arquitetura RAG (geração aumentada por recuperação) que responda dúvidas de candidatos
ao Vestibular usando apenas documentos oficiais, sempre indicando a fonte (documento e página).

- Bolsista: Vicenzo Cirilo
- Orientador: Prof. Dr. Wellington Roque

## Situação

| Etapa | Situação |
|---|---|
| 1. Ambiente | Concluída (teste real da chave pendente, aguardando a chave da API) |
| 2. Ingestão e chunking | Concluída |
| 3. Teste de embeddings | Concluída na Etapa 5 (09/12/2026): BGE-M3, escolha provisória |
| 4. Interface ADM com mock | Concluída (dados fictícios; a API real é a Etapa 7) |
| 5. Banco multi-cliente e busca | Concluída (09/12/2026): esquema com RLS, indexação, busca densa (padrão) e híbrida |
| 6 a 9 | A fazer |

## Tecnologias

Python 3.12 · PostgreSQL + pgvector no Supabase · API do Claude (SDK `anthropic`) ·
PyMuPDF · sentence-transformers · FastAPI · React + Vite + TypeScript no Vercel.
As bibliotecas entram no `requirements.txt` à medida que cada etapa começa.

## Pré-requisitos

- Windows com Python 3.12 e Git
- Projeto no Supabase com a extensão `vector` ativada
- Chave da API do Claude (opcional por enquanto: sem ela, o teste do Claude é pulado)
- Node.js LTS (front-end; versão usada: 26)
- No Windows, **Visual C++ Redistributable x64**, exigido pelo torch (embeddings). Sem ele,
  o torch falha ao carregar com `WinError 126` em `shm.dll`

## Instalação

No PowerShell:

```powershell
git clone https://github.com/WellingtonRoque/PIBICT_RAG.git
cd PIBICT_RAG
py -3.12 -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install --upgrade pip
pip install -r requirements-dev.txt   # requirements.txt + pytest (para rodar os testes)
Copy-Item .env.example .env
notepad .env
```

No `.env`, preencha:

- `DATABASE_URL`: connection string do Supabase (Connect → Session pooler, porta 5432), com o
  usuário `postgres`. Caracteres especiais da senha precisam ser codificados (ex.: `@` vira `%40`).
- `DATABASE_URL_APP`: a mesma connection string, mas com o usuário `rag_app.SEU_PROJETO` e a
  senha do `rag_app` (ver "Banco de dados"). É a que o sistema e os testes usam.
- `ANTHROPIC_API_KEY`: chave da API do Claude.

O `.env` guarda segredos e **nunca** vai para o Git (já está no `.gitignore`).

Se a ativação do venv for bloqueada pela política de execução, rode
`Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass` e ative de novo.

## Teste do ambiente

Com o venv ativo, na raiz do projeto:

```powershell
python tests/teste_ambiente.py
```

Saída esperada (sem a chave do Claude):

```
[OK]     Banco: conectado (PostgreSQL 17.x)
[OK]     Extensão vector: versão 0.8.x; distância de teste = 1.0
[PULADO] Claude: ANTHROPIC_API_KEY ausente ou com valor de exemplo (...)
```

O script termina com código 1 se algum item falhar. "PULADO" não conta como falha.

## Banco de dados

Os arquivos SQL rodam no **SQL Editor do Supabase**, como `postgres`, nesta ordem:

1. **`sql/esquema.sql`** — uma vez, num banco vazio. Cria as 10 tabelas, a Row Level Security
   (RLS), o papel `rag_app` e as funções que descobrem o cliente. Tudo numa transação: se algo
   falhar, nada é criado.
2. **Senha do `rag_app`** — o esquema cria o papel sem senha (o arquivo vai para o Git).
   Escolha uma senha, defina-a no SQL Editor e coloque a mesma no `DATABASE_URL_APP` do `.env`:
   ```sql
   alter role rag_app with password 'A_SENHA_ESCOLHIDA';
   ```
   Não salve esse comando em nenhum arquivo do repositório.
3. **`sql/migracoes/`, em ordem (`001_hash_arquivo.sql`, depois `002_rag_app_extensions.sql`)** —
   **só** para bancos criados com uma versão do `esquema.sql` anterior a 07/12/2026. Um banco
   novo **não** precisa: o `esquema.sql` atual já inclui as duas mudanças (nele, a 001 dá erro
   porque a coluna já existe; a 002 só repete o que já está feito).
4. **`sql/dados_iniciais.sql`** — o primeiro cliente (`fatec-indaiatuba`), a coleção
   `vestibular-2027-1` e o assistente `vestibular-fatec-indaiatuba` ligado a ela. Pode rodar de
   novo sem duplicar nada. A última consulta deve mostrar 1 linha com os três.

O sistema conecta sempre como `rag_app`, o único papel que obedece à RLS (no Supabase, o
`postgres` a ignora). Em produção, clientes, coleções e assistentes serão criados pelo painel
(Etapa 7); o `dados_iniciais.sql` é só o ponto de partida.

## Ingestão e indexação

Com o venv ativo, na raiz do projeto:

```powershell
# 1. PDFs → trechos em data/processed/vestibular-2027-1/trechos.json (sem banco)
python -m src.ingestao vestibular-2027-1

# 2. Trechos → embeddings (BGE-M3, em CPU) → banco
python -m src.indexacao --cliente fatec-indaiatuba --colecao vestibular-2027-1
```

- A ingestão confere o `manifesto.yaml` da coleção e falha se faltar ou sobrar PDF.
- A indexação levou ~9 min na primeira vez (7 documentos, 86 trechos) e baixa o modelo BGE-M3
  (~2,2 GB) se ele ainda não estiver no cache. Rodar de novo pula os PDFs sem mudança, substitui
  os alterados e pula PDF duplicado (mesmo conteúdo com outro nome) com aviso. Cada execução
  fica registrada na tabela `ingestoes`.

## Avaliações

Os resultados são salvos em `avaliacao/resultados/` (versionados). As perguntas com gabarito
ficam em `avaliacao/perguntas_embeddings.yaml`.

```powershell
# Comparação de modelos de embedding (BGE-M3 × multilingual-E5), em memória, sem banco.
# Precisa do trechos.json (passo 1 acima). Leva ~12 a 15 min em CPU.
python -m avaliacao.teste_embeddings

# Comparação da busca no banco: densa × híbrida "E" × híbrida "OU".
# Precisa da coleção indexada (passo 2 acima) e do DATABASE_URL_APP.
python -m avaliacao.teste_busca
```

Ambas mostram Recall@5 e MRR@5 (geral e por tipo de pergunta). A `teste_busca` também mostra,
nas perguntas de conflito, a posição do documento certo mesmo fora do top-5.

## Testes

```powershell
python -m pytest tests/ -q
```

Os testes que usam o banco conectam como `rag_app` e desfazem tudo no fim (nada fica gravado);
sem `DATABASE_URL_APP` no `.env`, eles são pulados. Inclui o teste de isolamento entre clientes,
obrigatório antes de todo merge que mexa em banco, busca ou API.

## Painel de administração (front-end)

Funciona com dados fictícios, sem back-end:

```powershell
cd frontend
npm.cmd install
npm.cmd run dev
```

Abra `http://localhost:5173/admin`. O login é simulado: qualquer e-mail e senha entram. Acrescente
`?simular=erro`, `?simular=vazio` ou `?simular=carregando` ao endereço para ver esses estados.
Uploads e indexações somem ao recarregar a página. Para usar a API real (Etapa 7), copie
`frontend/.env.example` para `frontend/.env.local` e defina `VITE_USE_MOCK=false`.

## Estrutura

```
data/raw/<colecao>/  PDFs oficiais (versionados) + manifesto.yaml (título, origem, data e metadados de cada arquivo)
data/processed/   trechos extraídos, gerados pelo código (não versionados)
sql/              esquema do banco, migrações e dados iniciais
src/              código do pipeline (ingestão, indexação, recuperação, geração, API)
frontend/         interface em React (painel /admin; chat na Etapa 8)
avaliacao/        perguntas com gabarito e scripts de métricas
tests/            testes
docs/diario.md    diário de desenvolvimento e pendências
docs/api-admin.md contrato da API do painel de administração
```
