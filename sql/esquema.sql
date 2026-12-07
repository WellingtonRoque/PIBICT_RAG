-- =============================================================================
-- Esquema do banco do assistente RAG (multi-cliente) — Etapa 5
--
-- Roda UMA vez, num banco vazio, como o usuário `postgres` (editor SQL do Supabase).
-- Tudo fica dentro de uma transação: se qualquer comando falhar, nada é criado.
--
-- Como o isolamento entre clientes funciona:
--   1. A aplicação (API, indexação, testes) conecta como o papel `rag_app`, que NÃO
--      ignora a Row Level Security (RLS).
--   2. No início de cada transação, a aplicação diz qual cliente está atendendo:
--        select set_config('app.cliente_id', '<uuid do cliente>', true);
--      (o `true` faz o valor valer só até o fim da transação).
--   3. As políticas de RLS só deixam ver e gravar linhas com esse cliente_id.
--      Sem cliente definido, a aplicação não enxerga nenhuma linha.
--
-- Observação: no Supabase, o `postgres` tem BYPASSRLS e ignora a RLS mesmo com
-- FORCE ROW LEVEL SECURITY. Por isso a aplicação nunca deve usar o `postgres`.
-- =============================================================================

begin;

-- pgvector (já ligado na Etapa 1; o "if not exists" só evita erro).
create extension if not exists vector;


-- -----------------------------------------------------------------------------
-- Papel da aplicação
-- -----------------------------------------------------------------------------
-- Sem senha aqui (este arquivo vai para o Git). A senha é definida depois, a partir
-- do .env, sem aparecer em nenhum arquivo versionado.
create role rag_app login nobypassrls;


-- -----------------------------------------------------------------------------
-- Função auxiliar: o cliente da transação atual
-- -----------------------------------------------------------------------------
-- Lê o valor definido por set_config. O segundo argumento (true) faz devolver vazio
-- em vez de erro quando nada foi definido; nullif troca o vazio por NULL.
-- Como "cliente_id = NULL" nunca é verdadeiro, sem cliente nenhuma linha passa.
create function app_cliente_id() returns uuid
language sql stable
as $$
    select nullif(current_setting('app.cliente_id', true), '')::uuid
$$;


-- -----------------------------------------------------------------------------
-- Tabelas
-- -----------------------------------------------------------------------------
-- Ids são UUID gerados pelo banco (gen_random_uuid). As restrições
-- "unique (id, cliente_id)" existem para servir de alvo às chaves estrangeiras
-- compostas: elas obrigam a linha ligada a ser do MESMO cliente.

create table clientes (
    id         uuid primary key default gen_random_uuid(),
    nome       text not null,
    slug       text not null unique,
    criado_em  timestamptz not null default now()
);

-- id = id do usuário no Supabase Auth (login do ADM).
-- O papel plataforma não pertence a um cliente; os outros pertencem a exatamente um.
create table usuarios (
    id          uuid primary key,
    cliente_id  uuid references clientes (id),
    papel       text not null check (papel in ('plataforma', 'admin', 'leitura')),
    nome        text not null,
    email       text not null unique,
    check ((papel = 'plataforma') = (cliente_id is null))
);

-- modelo_embedding fica vazio até a primeira indexação, que grava o modelo usado.
create table colecoes (
    id                uuid primary key default gen_random_uuid(),
    cliente_id        uuid not null references clientes (id),
    nome              text not null,
    tipo              text not null check (tipo in ('mutavel', 'estavel')),
    modelo_embedding  text,
    criada_em         timestamptz not null default now(),
    unique (cliente_id, nome),
    unique (id, cliente_id)
);

create table documentos (
    id             uuid primary key default gen_random_uuid(),
    colecao_id     uuid not null,
    cliente_id     uuid not null,
    titulo         text not null,
    arquivo        text not null,
    -- SHA-256 do PDF (64 caracteres hexadecimais): mostra se o arquivo mudou desde a
    -- última indexação e prova qual versão do PDF foi usada no experimento.
    hash_arquivo   text not null check (hash_arquivo ~ '^[0-9a-f]{64}$'),
    fonte_url      text,
    baixado_em     date,
    paginas        integer,
    status         text not null default 'pendente'
                   check (status in ('pendente', 'processando', 'indexado', 'erro')),
    erro           text,
    origem         text not null check (origem in ('manifesto', 'upload')),
    metadados      jsonb not null default '{}',
    criado_em      timestamptz not null default now(),
    atualizado_em  timestamptz not null default now(),
    foreign key (colecao_id, cliente_id) references colecoes (id, cliente_id),
    unique (colecao_id, arquivo),
    -- alvo da chave de trechos: garante que o trecho é da mesma coleção do documento
    unique (id, colecao_id, cliente_id),
    -- o mesmo PDF (mesmo conteúdo) não entra duas vezes na coleção, nem com outro nome
    constraint documentos_colecao_hash_key unique (colecao_id, hash_arquivo)
);

-- vector(1024): BGE-M3 e multilingual-E5-large geram vetores de 1024 dimensões.
-- texto_busca é calculado pelo próprio banco a partir de texto (coluna gerada).
create table trechos (
    id            uuid primary key default gen_random_uuid(),
    documento_id  uuid not null,
    cliente_id    uuid not null,
    colecao_id    uuid not null,
    pagina        integer not null,
    pagina_fim    integer not null,
    posicao       integer not null,  -- ordem do trecho dentro do documento (0, 1, 2...)
    texto         text not null,
    metadados     jsonb not null default '{}',
    embedding     vector(1024) not null,
    texto_busca   tsvector generated always as (to_tsvector('portuguese', texto)) stored,
    -- apagar um documento apaga os trechos dele
    foreign key (documento_id, colecao_id, cliente_id)
        references documentos (id, colecao_id, cliente_id) on delete cascade,
    unique (documento_id, posicao),
    check (pagina_fim >= pagina)
);

-- O slug é único no sistema todo, porque o chat chega ao assistente só pelo slug.
create table assistentes (
    id             uuid primary key default gen_random_uuid(),
    cliente_id     uuid not null references clientes (id),
    slug           text not null unique,
    config         jsonb not null,
    criado_em      timestamptz not null default now(),
    atualizado_em  timestamptz not null default now(),
    unique (id, cliente_id)
);

-- As duas chaves compostas impedem ligar a um assistente do cliente A
-- uma coleção do cliente B (é o que o teste de isolamento confere).
create table assistente_colecoes (
    assistente_id  uuid not null,
    colecao_id     uuid not null,
    cliente_id     uuid not null,
    primary key (assistente_id, colecao_id),
    foreign key (assistente_id, cliente_id)
        references assistentes (id, cliente_id) on delete cascade,
    foreign key (colecao_id, cliente_id)
        references colecoes (id, cliente_id)
);

-- cliente_id coloca a sessão sob a RLS e serve de alvo para a chave composta de
-- interacoes (a interação fica presa ao cliente da sessão).
create table sessoes (
    id             uuid primary key default gen_random_uuid(),
    assistente_id  uuid not null,
    cliente_id     uuid not null,
    criada_em      timestamptz not null default now(),
    foreign key (assistente_id, cliente_id) references assistentes (id, cliente_id),
    unique (id, cliente_id)
);

-- pergunta já chega mascarada (sem nome, e-mail, CPF ou telefone).
-- custo_estimado em R$, convertido no momento da interação.
create table interacoes (
    id                    uuid primary key default gen_random_uuid(),
    sessao_id             uuid not null,
    cliente_id            uuid not null,
    criada_em             timestamptz not null default now(),  -- data_hora
    pergunta              text not null,
    resposta              text,
    fontes                jsonb not null default '[]',  -- inclui o id do documento
    encontrou             boolean,
    util                  boolean,          -- 👍/👎; NULL = sem avaliação
    categoria             text,             -- preenchida na análise
    teste                 boolean not null default false,  -- tela Testar: fora das métricas
    tokens_entrada        integer,
    tokens_saida          integer,
    custo_estimado        numeric(12, 6),
    tempo_recuperacao_ms  integer,
    tempo_geracao_ms      integer,
    tempo_total_ms        integer,
    pontuacoes_busca      jsonb,
    modelo                text,
    versao_prompt         text,
    foreign key (sessao_id, cliente_id) references sessoes (id, cliente_id)
);

create table ingestoes (
    id              uuid primary key default gen_random_uuid(),
    colecao_id      uuid not null,
    cliente_id      uuid not null,
    inicio          timestamptz not null default now(),
    fim             timestamptz,
    status          text not null default 'processando'
                    check (status in ('pendente', 'processando', 'indexado', 'erro')),
    progresso       integer not null default 0 check (progresso between 0 and 100),
    avisos          jsonb not null default '[]',
    documentos      integer,
    trechos         integer,
    tempo_s         numeric(10, 1),
    custo_estimado  numeric(12, 6),  -- em R$
    foreign key (colecao_id, cliente_id) references colecoes (id, cliente_id)
);


-- -----------------------------------------------------------------------------
-- Índices
-- -----------------------------------------------------------------------------
-- HNSW para a busca densa por cosseno (operador <=>). Os vetores saem normalizados
-- de gerar_embeddings(), então cosseno e produto escalar dão a mesma ordem.
-- O hnsw.iterative_scan é ligado na consulta (src/recuperacao.py), não aqui.
create index trechos_embedding_idx on trechos using hnsw (embedding vector_cosine_ops);

-- GIN para o full-text search em português.
create index trechos_texto_busca_idx on trechos using gin (texto_busca);

-- Filtro de toda busca: cliente e coleções do assistente.
create index trechos_cliente_colecao_idx on trechos (cliente_id, colecao_id);

-- Painel e relatórios filtram as interações por cliente e período.
create index interacoes_cliente_data_idx on interacoes (cliente_id, criada_em);


-- -----------------------------------------------------------------------------
-- Row Level Security
-- -----------------------------------------------------------------------------
-- enable: liga a RLS. force: vale também para o dono da tabela (proteção extra
-- caso o dono um dia deixe de ter BYPASSRLS). Cada política vale para leitura
-- (using) e para escrita (with check).

alter table clientes enable row level security;
alter table clientes force row level security;
create policy isolamento on clientes to rag_app
    using (id = app_cliente_id()) with check (id = app_cliente_id());

alter table usuarios enable row level security;
alter table usuarios force row level security;
create policy isolamento on usuarios to rag_app
    using (cliente_id = app_cliente_id()) with check (cliente_id = app_cliente_id());

alter table colecoes enable row level security;
alter table colecoes force row level security;
create policy isolamento on colecoes to rag_app
    using (cliente_id = app_cliente_id()) with check (cliente_id = app_cliente_id());

alter table documentos enable row level security;
alter table documentos force row level security;
create policy isolamento on documentos to rag_app
    using (cliente_id = app_cliente_id()) with check (cliente_id = app_cliente_id());

alter table trechos enable row level security;
alter table trechos force row level security;
create policy isolamento on trechos to rag_app
    using (cliente_id = app_cliente_id()) with check (cliente_id = app_cliente_id());

alter table assistentes enable row level security;
alter table assistentes force row level security;
create policy isolamento on assistentes to rag_app
    using (cliente_id = app_cliente_id()) with check (cliente_id = app_cliente_id());

alter table assistente_colecoes enable row level security;
alter table assistente_colecoes force row level security;
create policy isolamento on assistente_colecoes to rag_app
    using (cliente_id = app_cliente_id()) with check (cliente_id = app_cliente_id());

alter table sessoes enable row level security;
alter table sessoes force row level security;
create policy isolamento on sessoes to rag_app
    using (cliente_id = app_cliente_id()) with check (cliente_id = app_cliente_id());

alter table interacoes enable row level security;
alter table interacoes force row level security;
create policy isolamento on interacoes to rag_app
    using (cliente_id = app_cliente_id()) with check (cliente_id = app_cliente_id());

alter table ingestoes enable row level security;
alter table ingestoes force row level security;
create policy isolamento on ingestoes to rag_app
    using (cliente_id = app_cliente_id()) with check (cliente_id = app_cliente_id());


-- -----------------------------------------------------------------------------
-- Descobrir o cliente antes de ter um cliente
-- -----------------------------------------------------------------------------
-- Problema: para definir app.cliente_id, a aplicação precisa saber o cliente, mas
-- com a RLS ela não enxerga nada antes disso. Estas três funções resolvem só essa
-- pergunta. "security definer" faz a função rodar como o dono (postgres, que ignora
-- a RLS); cada uma devolve só o id do cliente (e o papel), nunca outros dados.
-- "set search_path" impede que alguém troque as tabelas usadas por outras de mesmo nome.

-- Chat: o assistente consultado define o cliente.
create function cliente_do_assistente(p_slug text) returns uuid
language sql stable security definer set search_path = public, pg_temp
as $$
    select cliente_id from assistentes where slug = p_slug
$$;

-- ADM: o usuário logado define o cliente (cliente_id vazio = papel plataforma).
create function dados_do_usuario(p_id uuid)
returns table (cliente_id uuid, papel text)
language sql stable security definer set search_path = public, pg_temp
as $$
    select cliente_id, papel from usuarios where id = p_id
$$;

-- Indexação: o cliente é informado pelo slug.
create function cliente_por_slug(p_slug text) returns uuid
language sql stable security definer set search_path = public, pg_temp
as $$
    select id from clientes where slug = p_slug
$$;


-- -----------------------------------------------------------------------------
-- Permissões
-- -----------------------------------------------------------------------------
-- rag_app lê e grava as tabelas (sempre limitado pela RLS), mas não cria nem
-- apaga tabelas.
grant usage on schema public to rag_app;
grant select, insert, update, delete on all tables in schema public to rag_app;

-- No Supabase, o pgvector fica no schema "extensions": o rag_app precisa poder usá-lo
-- e procurar nele, senão o tipo vector e o operador <=> "não existem" para ele.
grant usage on schema extensions to rag_app;
alter role rag_app set search_path = public, extensions;

-- O Supabase dá acesso automático às tabelas de "public" para os papéis da API web
-- dele (anon e authenticated). Não usamos essa API: retiramos o acesso.
revoke all on all tables in schema public from anon, authenticated;

-- Funções security definer: só a aplicação pode chamar.
revoke execute on function cliente_do_assistente(text) from public, anon, authenticated;
revoke execute on function dados_do_usuario(uuid) from public, anon, authenticated;
revoke execute on function cliente_por_slug(text) from public, anon, authenticated;
grant execute on function cliente_do_assistente(text) to rag_app;
grant execute on function dados_do_usuario(uuid) to rag_app;
grant execute on function cliente_por_slug(text) to rag_app;

commit;
