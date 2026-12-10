"""Recuperação: pergunta → os 5 trechos mais relevantes das coleções do assistente.

Três modos de busca:
    - "densa":    por significado, comparando o vetor da pergunta com o dos trechos
                  (pgvector, distância de cosseno);
    - "palavras": por palavras em comum (full-text search do Postgres, em português);
    - "hibrida":  as duas, combinadas por RRF (Reciprocal Rank Fusion).

Padrão: "densa". Decisão de 09/12/2026 (Etapa 5, passo 6): com as 18 perguntas de teste, a
densa teve Recall@5 0,889 e a híbrida com "OU" 0,778. A híbrida fica no código para ser
medida de novo com um conjunto maior de perguntas (ver docs/diario.md).

Segurança (ver CLAUDE.md): o navegador manda só o slug do assistente. O cliente e as
coleções são descobertos aqui, no servidor; toda consulta roda como rag_app dentro de
transacao_do_cliente() (RLS) e ainda filtra cliente_id e colecao_id explicitamente.

Cada trecho devolvido traz as pontuações de cada busca, que vão para o campo
interacoes.pontuacoes_busca dos logs.

Versão síncrona (scripts e testes). A API (Etapa 7) terá a versão assíncrona.
"""

import time

from src.banco import transacao_do_cliente
from src.embeddings import gerar_embeddings
from src.indexacao import vetor_para_texto

# ---------------------------------------------------------------- parte 1: constantes

# Quantos trechos cada busca traz ANTES da fusão. Com só 5 de cada lista, um trecho que
# fosse 6º na densa e 1º nas palavras ficaria de fora; 20 dá margem para a fusão.
CANDIDATOS = 20

# Constante do RRF. Referência: G. V. Cormack, C. L. A. Clarke e S. Büttcher,
# "Reciprocal Rank Fusion outperforms Condorcet and individual Rank Learning Methods",
# SIGIR 2009. O k = 60 é o valor usado no artigo: ele suaviza a diferença entre as
# primeiras posições, para um único 1º lugar não dominar a soma.
K_RRF = 60

TOP_K = 5  # quantos trechos vão para o LLM, depois da fusão

MODOS = ("densa", "palavras", "hibrida")
OPERADORES = ("ou", "e")


class ErroRecuperacao(Exception):
    """Busca impossível: assistente inexistente, sem coleções ou coleção não indexada."""


# ---------------------------------------------------------------- parte 2: assistente

def contexto_do_assistente(conexao, slug):
    """Descobre o cliente, as coleções e o modelo de embedding do assistente.

    1. cliente_do_assistente() é uma função security definer (sql/esquema.sql): roda
       como o dono das tabelas e devolve SÓ o id do cliente. É necessária porque, antes
       de saber o cliente, a RLS não deixa o rag_app enxergar nada.
    2. Já sob a RLS do cliente, lê as coleções ligadas ao assistente.
    """
    cliente_id = conexao.execute("select cliente_do_assistente(%s)", (slug,)).fetchone()[0]
    if cliente_id is None:
        raise ErroRecuperacao(f"Assistente {slug!r} não existe.")

    with transacao_do_cliente(conexao, cliente_id):
        colecoes = conexao.execute(
            """
            select c.id, c.nome, c.modelo_embedding
            from assistentes a
            join assistente_colecoes ac on ac.assistente_id = a.id
            join colecoes c on c.id = ac.colecao_id
            where a.slug = %s
            """,
            (slug,),
        ).fetchall()

    if not colecoes:
        raise ErroRecuperacao(f"O assistente {slug!r} não tem coleções ligadas.")
    nao_indexadas = [nome for _, nome, modelo in colecoes if not modelo]
    if nao_indexadas:
        raise ErroRecuperacao(f"Coleção ainda não indexada: {', '.join(nao_indexadas)}.")
    modelos = {modelo for _, _, modelo in colecoes}
    if len(modelos) > 1:
        # A pergunta vira UM vetor; ele só é comparável com trechos do mesmo modelo.
        raise ErroRecuperacao(
            f"As coleções do assistente {slug!r} usam modelos diferentes: {', '.join(sorted(modelos))}."
        )

    return {
        "cliente_id": cliente_id,
        "colecoes": [colecao_id for colecao_id, _, _ in colecoes],
        "modelo": modelos.pop(),
    }


# ---------------------------------------------------------------- parte 3: busca densa

SQL_DENSA = """
with candidatos as materialized (
    select id, embedding <=> %(vetor)s::vector as distancia
    from trechos
    where cliente_id = %(cliente)s
      and colecao_id = any(%(colecoes)s)
    order by embedding <=> %(vetor)s::vector
    limit %(n)s
)
select id, 1 - distancia as similaridade
from candidatos
order by distancia
"""


def busca_densa(conexao, cliente_id, colecoes, vetor_texto, n=CANDIDATOS):
    """Os n trechos mais próximos do vetor da pergunta: [(id, similaridade)], do melhor ao pior.

    Chamar dentro de transacao_do_cliente().

    hnsw.iterative_scan: sem ele, o índice HNSW pega ~40 candidatos do banco INTEIRO e só
    depois aplica o filtro de cliente/coleção, o que pode deixar menos de n resultados.
    Com a varredura iterativa, o índice continua procurando até completar o pedido.
    O `true` do set_config faz a opção valer só nesta transação.

    relaxed_order é mais rápido, mas pode devolver a lista levemente fora de ordem; por
    isso a consulta guarda os candidatos (CTE "materialized") e reordena no fim.
    """
    conexao.execute("select set_config('hnsw.iterative_scan', 'relaxed_order', true)")
    return conexao.execute(
        SQL_DENSA, {"vetor": vetor_texto, "cliente": cliente_id, "colecoes": colecoes, "n": n}
    ).fetchall()


# ---------------------------------------------------------------- parte 4: busca por palavras

def montar_consulta_palavras(conexao, pergunta, operador="ou"):
    """Transforma a pergunta numa consulta full-text, ou None se não sobrar nenhuma palavra.

    plainto_tsquery('portuguese', ...) tira as palavras vazias ("de", "o", "a"...),
    reduz cada palavra ao radical ("pagar" → "pag") e liga tudo com E (&).
    Ex.: "Até quando posso pagar a taxa?" → 'poss' & 'pag' & 'tax'

    Com "ou", troca & por |: basta o trecho ter ALGUMA das palavras. Com "e", o trecho
    precisaria ter todas, e perguntas reformuladas quase nunca acham nada.
    Os radicais não têm "&" dentro, então a troca é segura.
    """
    consulta = conexao.execute(
        "select plainto_tsquery('portuguese', %s)::text", (pergunta,)
    ).fetchone()[0]
    if not consulta:
        return None  # só palavras vazias: não há o que procurar
    if operador == "ou":
        consulta = consulta.replace(" & ", " | ")
    return consulta


SQL_PALAVRAS = """
select id, ts_rank_cd(texto_busca, %(consulta)s::tsquery) as pontuacao
from trechos
where cliente_id = %(cliente)s
  and colecao_id = any(%(colecoes)s)
  and texto_busca @@ %(consulta)s::tsquery
order by pontuacao desc, id
limit %(n)s
"""


def busca_palavras(conexao, cliente_id, colecoes, consulta, n=CANDIDATOS):
    """Os n trechos com melhor pontuação full-text: [(id, pontuação)]. Lista vazia se consulta=None.

    Chamar dentro de transacao_do_cliente().

    ts_rank_cd (cover density) favorece trechos com mais palavras da consulta e com as
    palavras mais próximas umas das outras.
    """
    if consulta is None:
        return []
    return conexao.execute(
        SQL_PALAVRAS, {"consulta": consulta, "cliente": cliente_id, "colecoes": colecoes, "n": n}
    ).fetchall()


# ---------------------------------------------------------------- parte 5: fusão RRF

def combinar_rrf(listas, k=K_RRF, top=TOP_K):
    """Junta várias listas ordenadas num ranking só, pela posição em cada uma (RRF).

    listas: {"densa": [(id, valor), ...], "palavras": [(id, valor), ...]}, cada lista
            já do melhor para o pior.
    Para cada trecho: rrf = soma de 1 / (k + posição) nas listas em que ele aparece
    (posição começa em 1). Ex.: 1º na densa e 3º nas palavras → 1/61 + 1/63.

    O RRF usa só a posição, então não importa que a similaridade (0 a 1) e o ts_rank_cd
    estejam em escalas diferentes. Uma lista vazia não soma nada: a híbrida continua
    funcionando só com a outra.

    Devolve [(id, {"rrf": ..., "densa": {...} ou None, "palavras": {...} ou None})], top itens
    (top=None: todos).
    """
    nome_do_valor = {"densa": "similaridade", "palavras": "pontuacao"}
    combinados = {}
    for nome, lista in listas.items():
        for posicao, (trecho_id, valor) in enumerate(lista, start=1):
            info = combinados.setdefault(trecho_id, {"rrf": 0.0, "densa": None, "palavras": None})
            info["rrf"] += 1 / (k + posicao)
            info[nome] = {"posicao": posicao, nome_do_valor[nome]: round(float(valor), 4)}

    # Empate no rrf: desempata pelo id, para o resultado ser sempre o mesmo.
    ordem = sorted(combinados.items(), key=lambda item: (-item[1]["rrf"], str(item[0])))
    for _, info in ordem:
        info["rrf"] = round(info["rrf"], 6)
    return ordem[:top]


# ---------------------------------------------------------------- parte 6: busca completa

def detalhes_dos_trechos(conexao, ids):
    """Dados para a resposta e para a citação da fonte: {id: {...}}."""
    if not ids:
        return {}
    linhas = conexao.execute(
        """
        select t.id, t.documento_id, d.titulo, d.arquivo, d.fonte_url,
               t.pagina, t.pagina_fim, t.posicao, t.texto, t.metadados
        from trechos t
        join documentos d on d.id = t.documento_id
        where t.id = any(%s)
        """,
        (ids,),
    ).fetchall()
    campos = ("trecho_id", "documento_id", "documento", "arquivo", "fonte_url",
              "pagina", "pagina_fim", "posicao", "texto", "metadados")
    return {linha[0]: dict(zip(campos, linha)) for linha in linhas}


def buscar(conexao, slug_assistente, pergunta, modo="densa", operador="ou", top=TOP_K,
           candidatos=CANDIDATOS):
    """Busca os `top` trechos mais relevantes para a pergunta, nas coleções do assistente.

    Devolve {"trechos": [...], "modo", "operador", "modelo", "tempo_ms"}. Cada trecho tem
    documento, páginas, texto e "pontuacoes" ({"densa", "palavras", "rrf"}) para os logs.

    Os dois últimos parâmetros servem à avaliação (avaliacao/teste_busca.py); o sistema
    usa os valores padrão:
      top=None: devolve a lista fundida inteira, para saber a posição de um trecho
                mesmo fora do top-5;
      candidatos: quantos trechos cada busca traz antes da fusão (padrão 20).
    """
    if modo not in MODOS:
        raise ValueError(f"Modo desconhecido: {modo!r}. Opções: {', '.join(MODOS)}")
    if operador not in OPERADORES:
        raise ValueError(f"Operador desconhecido: {operador!r}. Opções: {', '.join(OPERADORES)}")
    inicio = time.perf_counter()

    contexto = contexto_do_assistente(conexao, slug_assistente)

    # O vetor da pergunta é gerado fora da transação (leva ~0,3 s em CPU).
    vetor_texto = None
    if modo in ("densa", "hibrida"):
        vetor = gerar_embeddings([pergunta], contexto["modelo"], "pergunta")[0]
        vetor_texto = vetor_para_texto(vetor)

    with transacao_do_cliente(conexao, contexto["cliente_id"]):
        listas = {}
        if vetor_texto is not None:
            listas["densa"] = busca_densa(
                conexao, contexto["cliente_id"], contexto["colecoes"], vetor_texto, candidatos)
        if modo in ("palavras", "hibrida"):
            consulta = montar_consulta_palavras(conexao, pergunta, operador)
            listas["palavras"] = busca_palavras(
                conexao, contexto["cliente_id"], contexto["colecoes"], consulta, candidatos)

        melhores = combinar_rrf(listas, top=top)
        detalhes = detalhes_dos_trechos(conexao, [trecho_id for trecho_id, _ in melhores])

    trechos = [{**detalhes[trecho_id], "pontuacoes": pontuacoes}
               for trecho_id, pontuacoes in melhores]
    return {
        "trechos": trechos,
        "modo": modo,
        "operador": operador,
        "modelo": contexto["modelo"],
        "tempo_ms": round(1000 * (time.perf_counter() - inicio)),
    }
