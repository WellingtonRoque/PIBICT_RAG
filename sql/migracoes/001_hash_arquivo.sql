-- =============================================================================
-- Migração 001 — hash_arquivo em documentos (Etapa 5, 07/12/2026)
--
-- O que faz: acrescenta a coluna hash_arquivo (SHA-256 do PDF, em hexadecimal
-- minúsculo) à tabela documentos. A indexação (src/indexacao.py) calcula o hash ao
-- ler cada PDF; com ele dá para saber se o arquivo mudou desde a última indexação e
-- registrar exatamente qual versão do PDF foi usada no experimento.
--
-- Como rodar: uma vez, no SQL Editor do Supabase (como postgres), num banco criado
-- pelo sql/esquema.sql ANTES desta coluna existir. Bancos novos não precisam: o
-- esquema.sql já traz a coluna.
--
-- "not null" funciona porque a tabela documentos ainda está vazia. Se já houver
-- linhas, o comando falha (nada é alterado) e é preciso combinar outro caminho.
-- =============================================================================

begin;

alter table documentos
    add column hash_arquivo text not null
    check (hash_arquivo ~ '^[0-9a-f]{64}$');

alter table documentos
    add constraint documentos_colecao_hash_key unique (colecao_id, hash_arquivo);
commit;
