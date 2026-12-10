"""Testes da recuperação (src/recuperacao.py).

Rodar a partir da raiz do repositório:
    .\\.venv\\Scripts\\python -m pytest tests/test_recuperacao.py -v

Duas partes:
    1. combinar_rrf() com listas inventadas, com o resultado calculado à mão;
    2. buscar() no banco real, como rag_app, com dois clientes fictícios e vetores
       escolhidos à mão (sem modelo). Tudo é desfeito no fim (force_rollback=True).
"""

import hashlib
import json
import os
import uuid

import numpy as np
import pytest
from dotenv import load_dotenv

from src import recuperacao
from src.banco import conectar, transacao_do_cliente
from src.indexacao import vetor_para_texto
from src.recuperacao import (
    ErroRecuperacao,
    busca_densa,
    buscar,
    combinar_rrf,
    contexto_do_assistente,
    montar_consulta_palavras,
)

load_dotenv()
precisa_banco = pytest.mark.skipif(
    not os.getenv("DATABASE_URL_APP"), reason="DATABASE_URL_APP ausente no .env"
)

DIMENSAO = 1024


# ---------------------------------------------------------------- 1. RRF (sem banco)

def test_rrf_calculado_a_mao():
    listas = {
        "densa": [("a", 0.9), ("b", 0.8)],
        "palavras": [("b", 0.5), ("c", 0.4)],
    }
    resultado = dict(combinar_rrf(listas, k=60, top=5))
    # b: 2º na densa e 1º nas palavras → 1/62 + 1/61; a: 1/61; c: 1/62.
    assert resultado["b"]["rrf"] == pytest.approx(1 / 62 + 1 / 61, abs=1e-6)
    assert resultado["a"]["rrf"] == pytest.approx(1 / 61, abs=1e-6)
    assert resultado["c"]["rrf"] == pytest.approx(1 / 62, abs=1e-6)
    assert [i for i, _ in combinar_rrf(listas)] == ["b", "a", "c"]


def test_rrf_guarda_posicao_e_valor_de_cada_busca():
    listas = {"densa": [("a", 0.91234)], "palavras": [("b", 0.3)]}
    resultado = dict(combinar_rrf(listas))
    assert resultado["a"]["densa"] == {"posicao": 1, "similaridade": 0.9123}
    assert resultado["a"]["palavras"] is None  # "a" não apareceu na busca por palavras
    assert resultado["b"]["palavras"] == {"posicao": 1, "pontuacao": 0.3}


def test_rrf_corta_no_top():
    listas = {"densa": [(f"t{i}", 1 - i / 100) for i in range(20)]}
    assert len(combinar_rrf(listas, top=5)) == 5


def test_rrf_com_lista_de_palavras_vazia_segue_so_com_a_densa():
    listas = {"densa": [("a", 0.9), ("b", 0.8)], "palavras": []}
    assert [i for i, _ in combinar_rrf(listas)] == ["a", "b"]


# ---------------------------------------------------------------- 2. no banco

def vetor_base(i):
    """Vetor com 1 na posição i e 0 nas outras (já normalizado)."""
    vetor = np.zeros(DIMENSAO)
    vetor[i] = 1.0
    return vetor


def criar_cliente(conexao, trechos_por_colecao, ligadas):
    """Cliente fictício com coleções, trechos e um assistente ligado só às `ligadas`.

    trechos_por_colecao: {nome_da_colecao: [(texto, índice do vetor base), ...]}
    """
    cliente_id, sufixo = uuid.uuid4(), uuid.uuid4().hex[:8]
    c = {"id": cliente_id, "slug": f"teste-recuperacao-{sufixo}", "colecoes": {}}
    with transacao_do_cliente(conexao, cliente_id):
        def um(sql, parametros):
            return conexao.execute(sql, parametros).fetchone()[0]

        um("insert into clientes (id, nome, slug) values (%s, 'Teste', %s) returning id",
           (cliente_id, f"cliente-{c['slug']}"))
        assistente = um("insert into assistentes (cliente_id, slug, config) values (%s, %s, %s) returning id",
                        (cliente_id, c["slug"], json.dumps({"nome": "Teste"})))
        for nome, trechos in trechos_por_colecao.items():
            colecao = um("insert into colecoes (cliente_id, nome, tipo, modelo_embedding) "
                         "values (%s, %s, 'estavel', 'bge-m3') returning id", (cliente_id, nome))
            c["colecoes"][nome] = colecao
            documento = um(
                "insert into documentos (colecao_id, cliente_id, titulo, arquivo, hash_arquivo, origem) "
                "values (%s, %s, %s, %s, %s, 'upload') returning id",
                (colecao, cliente_id, f"Doc {nome}", f"{nome}.pdf",
                 hashlib.sha256(f"{sufixo}{nome}".encode()).hexdigest()))
            for posicao, (texto, indice) in enumerate(trechos):
                um("insert into trechos (documento_id, cliente_id, colecao_id, pagina, pagina_fim, "
                   "posicao, texto, embedding) values (%s, %s, %s, 1, 1, %s, %s, %s::vector) returning id",
                   (documento, cliente_id, colecao, posicao, texto, vetor_para_texto(vetor_base(indice))))
            if nome in ligadas:
                um("insert into assistente_colecoes (assistente_id, colecao_id, cliente_id) "
                   "values (%s, %s, %s) returning assistente_id", (assistente, colecao, cliente_id))
    return c


@pytest.fixture(scope="module")
def conexao():
    with conectar() as c:
        yield c


@pytest.fixture
def clientes(conexao, monkeypatch):
    """Cliente A (coleção ligada + coleção não ligada) e cliente B; desfeitos no fim.

    A pergunta vira sempre o vetor base 0, que é idêntico ao dos trechos de "taxa" de
    TODAS as coleções. Assim, se o filtro falhar, esses trechos apareceriam no resultado.
    """
    monkeypatch.setattr(recuperacao, "gerar_embeddings",
                        lambda textos, modelo, tipo: np.array([vetor_base(0)]))
    with conexao.transaction(force_rollback=True):
        a = criar_cliente(conexao, {
            "ligada": [("A taxa de inscrição foi prorrogada.", 0),
                       ("Isenção para estudantes da rede pública.", 1)],
            "nao-ligada": [("A taxa de inscrição custa R$ 50.", 0)],
        }, ligadas={"ligada"})
        b = criar_cliente(conexao, {
            "do-b": [("A taxa de inscrição do cliente B.", 0)],
        }, ligadas={"do-b"})
        yield a, b


def colecoes_do_resultado(conexao, cliente, resultado):
    """Coleção de cada trecho devolvido (consultada sob a RLS do cliente)."""
    ids = [t["trecho_id"] for t in resultado["trechos"]]
    with transacao_do_cliente(conexao, cliente["id"]):
        return {colecao for (colecao,) in conexao.execute(
            "select colecao_id from trechos where id = any(%s)", (ids,)).fetchall()}


@precisa_banco
@pytest.mark.parametrize("modo", ["densa", "palavras", "hibrida"])
def test_busca_so_traz_trechos_das_colecoes_do_assistente(conexao, clientes, modo):
    a, _ = clientes
    resultado = buscar(conexao, a["slug"], "taxa de inscrição", modo=modo)
    assert resultado["trechos"], "a busca deveria achar algo"
    # Nada da coleção não ligada de A, nem do cliente B (que a RLS nem deixaria ver).
    assert colecoes_do_resultado(conexao, a, resultado) == {a["colecoes"]["ligada"]}
    assert all("cliente B" not in t["texto"] for t in resultado["trechos"])


@precisa_banco
def test_padrao_e_a_busca_densa(conexao, clientes):
    a, _ = clientes
    resultado = buscar(conexao, a["slug"], "taxa de inscrição")
    assert resultado["modo"] == "densa"
    assert all(t["pontuacoes"]["palavras"] is None for t in resultado["trechos"])


@precisa_banco
def test_resultado_tem_documento_pagina_texto_e_pontuacoes(conexao, clientes):
    a, _ = clientes
    trecho = buscar(conexao, a["slug"], "taxa de inscrição", modo="hibrida")["trechos"][0]
    assert trecho["documento"] == "Doc ligada"
    assert (trecho["pagina"], trecho["pagina_fim"]) == (1, 1)
    assert "prorrogada" in trecho["texto"]
    assert set(trecho["pontuacoes"]) == {"densa", "palavras", "rrf"}
    assert trecho["pontuacoes"]["densa"] == {"posicao": 1, "similaridade": 1.0}
    assert trecho["pontuacoes"]["palavras"]["posicao"] == 1


@precisa_banco
def test_ou_acha_trecho_com_uma_das_palavras_e_o_e_nao(conexao, clientes):
    a, _ = clientes
    # Nenhum trecho tem "taxa" E "estudantes"; cada um tem uma das duas.
    com_ou = buscar(conexao, a["slug"], "taxa estudantes", modo="palavras", operador="ou")
    com_e = buscar(conexao, a["slug"], "taxa estudantes", modo="palavras", operador="e")
    assert len(com_ou["trechos"]) == 2
    assert com_e["trechos"] == []


@precisa_banco
def test_consulta_vazia_depois_da_limpeza(conexao, clientes):
    a, _ = clientes
    # "de a o" só tem palavras vazias: a consulta full-text fica vazia.
    assert montar_consulta_palavras(conexao, "de a o") is None
    assert buscar(conexao, a["slug"], "de a o", modo="palavras")["trechos"] == []
    # A híbrida segue só com a densa.
    hibrida = buscar(conexao, a["slug"], "de a o", modo="hibrida")
    densa = buscar(conexao, a["slug"], "de a o", modo="densa")
    assert [t["trecho_id"] for t in hibrida["trechos"]] == [t["trecho_id"] for t in densa["trechos"]]
    assert all(t["pontuacoes"]["palavras"] is None for t in hibrida["trechos"])


@precisa_banco
def test_iterative_scan_ligado_so_na_transacao(conexao, clientes):
    a, _ = clientes
    contexto = contexto_do_assistente(conexao, a["slug"])
    with transacao_do_cliente(conexao, a["id"]):
        busca_densa(conexao, a["id"], contexto["colecoes"], vetor_para_texto(vetor_base(0)))
        dentro = conexao.execute("select current_setting('hnsw.iterative_scan')").fetchone()[0]
    assert dentro == "relaxed_order"


@precisa_banco
def test_assistente_inexistente_da_erro(conexao):
    with pytest.raises(ErroRecuperacao, match="não existe"):
        buscar(conexao, f"nao-existe-{uuid.uuid4().hex[:8]}", "taxa")


@precisa_banco
def test_colecao_nao_indexada_da_erro(conexao, clientes):
    a, _ = clientes
    with transacao_do_cliente(conexao, a["id"]):
        conexao.execute("update colecoes set modelo_embedding = null where id = %s",
                        (a["colecoes"]["ligada"],))
    with pytest.raises(ErroRecuperacao, match="não indexada"):
        buscar(conexao, a["slug"], "taxa")


def test_modo_e_operador_invalidos_dao_erro():
    with pytest.raises(ValueError, match="Modo"):
        buscar(None, "x", "taxa", modo="semantica")
    with pytest.raises(ValueError, match="Operador"):
        buscar(None, "x", "taxa", operador="xor")
