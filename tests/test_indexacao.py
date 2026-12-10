"""Testes da indexação (src/indexacao.py).

Rodar a partir da raiz do repositório:
    .\\.venv\\Scripts\\python -m pytest tests/test_indexacao.py -v

Duas partes:
    1. funções puras (hash, duplicados, formato do vetor), sem banco;
    2. indexar_colecao() no banco real, como rag_app, com um cliente fictício, PDFs
       pequenos criados no teste e embeddings falsos (sem baixar modelo).
       Como no test_isolamento.py, tudo roda numa transação com force_rollback=True:
       ao fim de cada teste o banco desfaz tudo.
"""

import hashlib
import os
import uuid

import numpy as np
import pymupdf
import pytest
import yaml
from dotenv import load_dotenv

from src import indexacao
from src.banco import conectar, transacao_do_cliente
from src.indexacao import (
    ErroIndexacao,
    hash_arquivo,
    indexar_colecao,
    separar_duplicados,
    vetor_para_texto,
)

load_dotenv()
precisa_banco = pytest.mark.skipif(
    not os.getenv("DATABASE_URL_APP"), reason="DATABASE_URL_APP ausente no .env"
)

COLECAO = "colecao-teste"


# ---------------------------------------------------------------- 1. funções puras

def test_hash_arquivo_e_o_sha256_do_conteudo(tmp_path):
    arquivo = tmp_path / "a.pdf"
    arquivo.write_bytes(b"conteudo de teste")
    assert hash_arquivo(arquivo) == hashlib.sha256(b"conteudo de teste").hexdigest()


def test_mesmo_conteudo_mesmo_hash_com_nomes_diferentes(tmp_path):
    (tmp_path / "a.pdf").write_bytes(b"igual")
    (tmp_path / "b.pdf").write_bytes(b"igual")
    assert hash_arquivo(tmp_path / "a.pdf") == hash_arquivo(tmp_path / "b.pdf")


def test_separar_duplicados_mantem_o_primeiro_e_avisa_com_os_dois_nomes():
    documentos = [
        {"arquivo": "a.pdf", "hash": "h1"},
        {"arquivo": "b.pdf", "hash": "h2"},
        {"arquivo": "copia-de-a.pdf", "hash": "h1"},
    ]
    unicos, avisos = separar_duplicados(documentos)
    assert [d["arquivo"] for d in unicos] == ["a.pdf", "b.pdf"]
    assert len(avisos) == 1
    assert "copia-de-a.pdf" in avisos[0] and "a.pdf" in avisos[0]


def test_vetor_para_texto_no_formato_do_pgvector():
    assert vetor_para_texto(np.array([0.5, -0.25, 1.0])) == "[0.5,-0.25,1]"


# ---------------------------------------------------------------- 2. no banco

def criar_pdf(caminho, texto):
    """Cria um PDF de uma página com o texto dado."""
    pdf = pymupdf.open()
    pdf.new_page().insert_text((72, 72), texto)
    pdf.save(caminho)
    pdf.close()


def criar_colecao_em_disco(pasta_raw, arquivos):
    """Cria data/raw/<COLECAO>/ com os PDFs {nome: texto} e o manifesto."""
    pasta = pasta_raw / COLECAO
    pasta.mkdir(parents=True)
    for nome, texto in arquivos.items():
        criar_pdf(pasta / nome, texto)
    manifesto = {"colecao": COLECAO, "documentos": [
        {"arquivo": nome, "titulo": f"Título {nome}", "metadados": {"tipo": "teste"}}
        for nome in arquivos
    ]}
    (pasta / "manifesto.yaml").write_text(yaml.safe_dump(manifesto), encoding="utf-8")
    return pasta


def embeddings_falsos(textos, modelo, tipo):
    """Um vetor normalizado de 1024 posições por texto, sem modelo."""
    gerador = np.random.default_rng(len(textos))
    vetores = gerador.normal(size=(len(textos), 1024))
    return vetores / np.linalg.norm(vetores, axis=1, keepdims=True)


@pytest.fixture(scope="module")
def conexao():
    with conectar() as c:
        yield c


@pytest.fixture
def cliente(conexao, monkeypatch):
    """Cliente fictício com uma coleção vazia; tudo é desfeito no fim (ROLLBACK)."""
    monkeypatch.setattr(indexacao, "gerar_embeddings", embeddings_falsos)
    cliente_id, slug = uuid.uuid4(), f"teste-indexacao-{uuid.uuid4().hex[:8]}"
    with conexao.transaction(force_rollback=True):
        with transacao_do_cliente(conexao, cliente_id):
            conexao.execute("insert into clientes (id, nome, slug) values (%s, 'Teste', %s)",
                            (cliente_id, slug))
            conexao.execute("insert into colecoes (cliente_id, nome, tipo) values (%s, %s, 'estavel')",
                            (cliente_id, COLECAO))
        yield {"id": cliente_id, "slug": slug}


def consultar(conexao, cliente_id, sql, parametros=()):
    with transacao_do_cliente(conexao, cliente_id):
        return conexao.execute(sql, parametros).fetchall()


@precisa_banco
def test_indexa_e_pula_pdf_duplicado_com_aviso(conexao, cliente, tmp_path):
    criar_colecao_em_disco(tmp_path, {
        "a.pdf": "Inscrições até 16 de novembro.",
        "b.pdf": "A taxa de inscrição custa R$ 50.",
    })
    # Cópia de a.pdf com outro nome (mesmo conteúdo, mesmo hash).
    pasta = tmp_path / COLECAO
    (pasta / "copia-de-a.pdf").write_bytes((pasta / "a.pdf").read_bytes())
    manifesto = yaml.safe_load((pasta / "manifesto.yaml").read_text(encoding="utf-8"))
    manifesto["documentos"].append({"arquivo": "copia-de-a.pdf", "titulo": "Cópia"})
    (pasta / "manifesto.yaml").write_text(yaml.safe_dump(manifesto), encoding="utf-8")

    resumo = indexar_colecao(conexao, cliente["slug"], COLECAO, pasta_raw=tmp_path)

    assert resumo["status"] == "indexado"
    assert resumo["documentos"] == 2
    docs = consultar(conexao, cliente["id"], "select arquivo, status, paginas from documentos order by arquivo")
    assert docs == [("a.pdf", "indexado", 1), ("b.pdf", "indexado", 1)]
    assert consultar(conexao, cliente["id"], "select count(*) from trechos")[0][0] == resumo["trechos"]

    # O aviso do duplicado fica gravado na ingestão, com os dois nomes.
    status, avisos, progresso = consultar(
        conexao, cliente["id"], "select status, avisos, progresso from ingestoes")[0]
    assert status == "indexado" and progresso == 100
    assert any("copia-de-a.pdf" in a and "a.pdf" in a for a in avisos)

    # A primeira indexação grava o modelo usado na coleção.
    assert consultar(conexao, cliente["id"], "select modelo_embedding from colecoes")[0][0] == "bge-m3"


@precisa_banco
def test_segunda_execucao_sem_mudanca_pula_tudo(conexao, cliente, tmp_path):
    criar_colecao_em_disco(tmp_path, {"a.pdf": "Texto A.", "b.pdf": "Texto B."})
    primeira = indexar_colecao(conexao, cliente["slug"], COLECAO, pasta_raw=tmp_path)
    segunda = indexar_colecao(conexao, cliente["slug"], COLECAO, pasta_raw=tmp_path)

    assert segunda["documentos"] == 0
    assert [d["acao"] for d in segunda["detalhes"]] == ["sem mudança", "sem mudança"]
    total = consultar(conexao, cliente["id"], "select count(*) from trechos")[0][0]
    assert total == primeira["trechos"]


@precisa_banco
def test_pdf_alterado_com_mesmo_nome_e_substituido(conexao, cliente, tmp_path):
    pasta = criar_colecao_em_disco(tmp_path, {"a.pdf": "Prazo original: 6 de novembro."})
    indexar_colecao(conexao, cliente["slug"], COLECAO, pasta_raw=tmp_path)
    id_antigo = consultar(conexao, cliente["id"], "select id from documentos")[0][0]

    criar_pdf(pasta / "a.pdf", "Prazo prorrogado: 16 de novembro.")  # mesmo nome, outro conteúdo
    resumo = indexar_colecao(conexao, cliente["slug"], COLECAO, pasta_raw=tmp_path)

    assert [d["acao"] for d in resumo["detalhes"]] == ["substituído"]
    docs = consultar(conexao, cliente["id"], "select id from documentos")
    assert len(docs) == 1 and docs[0][0] != id_antigo
    textos = [t for (t,) in consultar(conexao, cliente["id"], "select texto from trechos")]
    assert all("prorrogado" in t for t in textos)  # os trechos antigos saíram em cascata


@precisa_banco
def test_modelo_diferente_do_gravado_para_com_erro(conexao, cliente, tmp_path):
    criar_colecao_em_disco(tmp_path, {"a.pdf": "Texto A."})
    indexar_colecao(conexao, cliente["slug"], COLECAO, pasta_raw=tmp_path)  # grava bge-m3

    with pytest.raises(ErroIndexacao, match="bge-m3"):
        indexar_colecao(conexao, cliente["slug"], COLECAO,
                        modelo="multilingual-e5-large", pasta_raw=tmp_path)
    # Nada novo foi gravado: continua uma ingestão só.
    assert consultar(conexao, cliente["id"], "select count(*) from ingestoes")[0][0] == 1


@precisa_banco
def test_cliente_inexistente_para_com_erro(conexao, tmp_path):
    with pytest.raises(ErroIndexacao, match="não existe"):
        indexar_colecao(conexao, f"nao-existe-{uuid.uuid4().hex[:8]}", COLECAO, pasta_raw=tmp_path)


@precisa_banco
def test_colecao_inexistente_para_com_erro(conexao, cliente, tmp_path):
    with pytest.raises(ErroIndexacao, match="outra-colecao"):
        indexar_colecao(conexao, cliente["slug"], "outra-colecao", pasta_raw=tmp_path)
