"""Testes das partes do script de avaliação que não precisam de modelo.

Rodar a partir da raiz do repositório:
    .\\.venv\\Scripts\\python -m pytest tests/test_teste_embeddings.py -v
"""

import numpy as np
import pytest

from avaliacao.teste_embeddings import (
    ErroPerguntas,
    carregar_perguntas,
    ranquear,
    separar_perguntas,
)

DOCUMENTOS = {"manual.pdf", "portaria.pdf"}


def pergunta(ident="p01", texto="x", esperados=None, **outros):
    """Atalho para uma pergunta no formato novo, já com categoria e tipo."""
    dados = {"id": ident, "categoria": "taxa", "tipo": "direta", "pergunta": texto,
             "esperados": [] if esperados is None else esperados}
    dados.update(outros)
    return dados


# ---------------------------------------------------------------- separação das perguntas

def test_separa_com_resposta_sem_resposta_e_vazias():
    perguntas = [
        pergunta("p01", "Qual a taxa?", [{"documento": "manual.pdf", "pagina": 6}]),
        pergunta("p02", "Tem estacionamento?", []),
        pergunta("p03", None),  # ainda do modelo
    ]
    com, sem, vazias = separar_perguntas(perguntas, DOCUMENTOS)
    assert [p["id"] for p in com] == ["p01"]
    assert [p["id"] for p in sem] == ["p02"]
    assert vazias == ["p03"]


def test_varios_esperados_e_campo_conferir_sao_aceitos():
    esperados = [
        {"documento": "manual.pdf", "pagina": 7},
        {"documento": "portaria.pdf", "pagina": 5, "conferir": True},
    ]
    com, _, _ = separar_perguntas([pergunta(esperados=esperados)], DOCUMENTOS)
    assert len(com) == 1


def test_falta_esperados_da_erro():
    # Sem o campo, não dá para saber se é "sem resposta" ou esquecimento.
    dados = pergunta()
    del dados["esperados"]
    with pytest.raises(ErroPerguntas, match="esperados"):
        separar_perguntas([dados], DOCUMENTOS)


@pytest.mark.parametrize("campo", ["categoria", "tipo"])
def test_falta_categoria_ou_tipo_da_erro(campo):
    dados = pergunta()
    del dados[campo]
    with pytest.raises(ErroPerguntas, match=campo):
        separar_perguntas([dados], DOCUMENTOS)


def test_id_repetido_da_erro():
    with pytest.raises(ErroPerguntas, match="repetido"):
        separar_perguntas([pergunta("p01"), pergunta("p01")], DOCUMENTOS)


def test_documento_inexistente_da_erro():
    esperados = [{"documento": "manual.pdf", "pagina": 1}, {"documento": "manaul.pdf", "pagina": 1}]
    with pytest.raises(ErroPerguntas, match="manaul.pdf"):
        separar_perguntas([pergunta(esperados=esperados)], DOCUMENTOS)


@pytest.mark.parametrize("pagina", [None, "6", 0, 2.5, True])
def test_pagina_invalida_da_erro(pagina):
    esperados = [{"documento": "manual.pdf", "pagina": pagina}]
    with pytest.raises(ErroPerguntas, match="p01"):
        separar_perguntas([pergunta(esperados=esperados)], DOCUMENTOS)


# ---------------------------------------------------------------- leitura do arquivo

def test_carregar_le_lista_do_yaml(tmp_path):
    arquivo = tmp_path / "perguntas.yaml"
    arquivo.write_text(
        "- id: p01\n  categoria: taxa\n  tipo: direta\n  pergunta: Qual a taxa?\n"
        "  esperados:\n    - {documento: manual.pdf, pagina: 7}\n"
        "- id: p02\n  categoria: fora\n  tipo: sem_resposta\n  pergunta: Tem estacionamento?\n"
        "  esperados: []\n",
        encoding="utf-8",
    )
    com, sem, _ = carregar_perguntas(arquivo, DOCUMENTOS)
    assert [p["id"] for p in com] == ["p01"]
    assert [p["id"] for p in sem] == ["p02"]


def test_carregar_formato_antigo_da_erro(tmp_path):
    arquivo = tmp_path / "perguntas.yaml"
    arquivo.write_text("perguntas:\n  - id: p01\n", encoding="utf-8")
    with pytest.raises(ErroPerguntas, match="lista"):
        carregar_perguntas(arquivo, DOCUMENTOS)


# ---------------------------------------------------------------- ranqueamento

def test_ranquear_ordena_pela_similaridade():
    # Vetores já normalizados; a pergunta é igual ao trecho 2, parecida com o 0.
    trechos = np.array([[0.8, 0.6], [0.0, 1.0], [1.0, 0.0]])
    pergunta = np.array([1.0, 0.0])
    ranking = ranquear(trechos, pergunta, k=3)
    assert [i for i, _ in ranking] == [2, 0, 1]
    assert [p for _, p in ranking] == pytest.approx([1.0, 0.8, 0.0])


def test_ranquear_devolve_so_k_trechos():
    trechos = np.eye(10)  # 10 trechos
    assert len(ranquear(trechos, np.ones(10) / np.sqrt(10), k=5)) == 5
