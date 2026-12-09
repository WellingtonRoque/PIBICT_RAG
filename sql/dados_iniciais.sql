-- =============================================================================
-- Dados iniciais (seed): primeiro cliente, coleção e assistente.
--
-- Rodar UMA vez no SQL Editor do Supabase (como postgres), depois do esquema.sql.
-- Pode rodar de novo sem problema: "on conflict do nothing" não duplica nada
-- e não altera o que já existe.
--
-- É só o ponto de partida do MVP. Em produção, clientes, coleções e assistentes
-- são criados pela plataforma (Etapa 7), e a indexação é chamada pela API com a
-- mesma indexar_colecao() de src/indexacao.py.
--
-- Cada linha é localizada pelo slug/nome (e não por um id fixo), porque os ids são
-- gerados pelo banco.
-- =============================================================================

begin;

-- 1. Cliente
insert into clientes (nome, slug)
values ('Fatec Indaiatuba', 'fatec-indaiatuba')
on conflict (slug) do nothing;

-- 2. Coleção (mutável: muda a cada edição do Vestibular).
--    modelo_embedding fica vazio: a primeira indexação grava o modelo usado.
insert into colecoes (cliente_id, nome, tipo)
select id, 'vestibular-2027-1', 'mutavel'
from clientes
where slug = 'fatec-indaiatuba'
on conflict (cliente_id, nome) do nothing;

-- 3. Assistente com configuração mínima. O conteúdo final vem do YAML
--    (assistentes/vestibular-fatec-indaiatuba.yaml) ou do painel, na Etapa 7.
--    Cores neutras e contato a definir: sem marcas nem dados da Fatec/CPS por enquanto.
insert into assistentes (cliente_id, slug, config)
select id, 'vestibular-fatec-indaiatuba', '{
    "nome": "Assistente do Vestibular",
    "cores": {"primaria": "#1f3a5f", "destaque": "#2e7d6b"},
    "boas_vindas": "Olá! Tire suas dúvidas sobre o Vestibular com base nos documentos oficiais.",
    "perguntas_sugeridas": [
        "Até quando posso pagar a taxa de inscrição?",
        "Quem tem direito à isenção da taxa?"
    ],
    "sem_resposta": "Não encontrei essa informação nos documentos oficiais. Procure a secretaria da unidade (contato a definir).",
    "regras_prompt": [],
    "colecoes": ["vestibular-2027-1"]
}'::jsonb
from clientes
where slug = 'fatec-indaiatuba'
on conflict (slug) do nothing;

-- 4. Liga o assistente à coleção. As chaves compostas da tabela garantem que os
--    dois são do mesmo cliente.
insert into assistente_colecoes (assistente_id, colecao_id, cliente_id)
select a.id, c.id, a.cliente_id
from assistentes a
join colecoes c on c.cliente_id = a.cliente_id
where a.slug = 'vestibular-fatec-indaiatuba'
  and c.nome = 'vestibular-2027-1'
on conflict do nothing;

commit;

-- Conferência: deve mostrar 1 linha com o cliente, a coleção e o assistente ligados.
select cl.slug as cliente, co.nome as colecao, co.tipo, co.modelo_embedding,
       a.slug as assistente
from clientes cl
join colecoes co on co.cliente_id = cl.id
join assistente_colecoes ac on ac.colecao_id = co.id
join assistentes a on a.id = ac.assistente_id
where cl.slug = 'fatec-indaiatuba';
