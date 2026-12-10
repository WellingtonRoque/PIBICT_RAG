-- =============================================================================
-- Migração 002 — rag_app enxerga o pgvector (Etapa 5, 07/12/2026)
--
-- Problema: no Supabase, a extensão vector fica no schema "extensions", não no
-- "public". O postgres procura nos dois (search_path = "$user", public, extensions),
-- mas o rag_app só procurava em "public" e não tinha permissão de uso em
-- "extensions". Resultado: para o rag_app, o tipo vector e o operador <=> (distância
-- de cosseno) não existiam ("type vector does not exist").
--
-- O que faz:
--   1. dá ao rag_app permissão de USAR o schema extensions (só usar os tipos,
--      funções e operadores de lá; não dá permissão de criar nem alterar nada);
--   2. faz o rag_app procurar em public e depois em extensions, em toda conexão.
--
-- Como rodar: uma vez, no SQL Editor do Supabase (como postgres). Vale a partir da
-- próxima conexão do rag_app. Bancos novos não precisam: o esquema.sql já traz isso.
-- =============================================================================

begin;

grant usage on schema extensions to rag_app;
alter role rag_app set search_path = public, extensions;

commit;
