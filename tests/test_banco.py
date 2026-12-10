"""Testes de src/banco.py, no banco real (Supabase).

Rodar a partir da raiz do repositório:
    .\\.venv\\Scripts\\python -m pytest tests/test_banco.py -v

Nenhum teste grava dados: só leem configurações da conexão.
Os testes são pulados se o .env não tiver DATABASE_URL_APP e DATABASE_URL.
"""

import os
import uuid

import pytest
from dotenv import load_dotenv

from src.banco import ErroBanco, conectar, transacao_do_cliente

load_dotenv()
URL_APP = os.getenv("DATABASE_URL_APP")
URL_POSTGRES = os.getenv("DATABASE_URL")

precisa_banco = pytest.mark.skipif(
    not URL_APP or not URL_POSTGRES, reason="DATABASE_URL_APP/DATABASE_URL ausentes no .env"
)


def cliente_atual(conexao):
    """O que o banco tem guardado em app.cliente_id agora ('' ou None = nada)."""
    return conexao.execute("select current_setting('app.cliente_id', true)").fetchone()[0]


# ---------------------------------------------------------------- sem banco

def test_sem_variavel_da_erro():
    with pytest.raises(ErroBanco, match="DATABASE_URL_APP"):
        conectar(url="")


# ---------------------------------------------------------------- com banco

@pytest.fixture
def conexao():
    with conectar() as c:
        yield c


@precisa_banco
def test_conecta_como_rag_app(conexao):
    assert conexao.execute("select current_user").fetchone()[0] == "rag_app"


@precisa_banco
def test_recusa_conectar_como_postgres():
    # A connection string do postgres (que ignora a RLS) nunca pode ser usada pela aplicação.
    with pytest.raises(ErroBanco, match="postgres"):
        conectar(url=URL_POSTGRES)


@precisa_banco
def test_cliente_vale_so_dentro_da_transacao(conexao):
    cliente = uuid.uuid4()
    assert not cliente_atual(conexao)  # antes: nada definido
    with transacao_do_cliente(conexao, cliente):
        assert cliente_atual(conexao) == str(cliente)
    assert not cliente_atual(conexao)  # depois: o banco "esqueceu" o cliente


@precisa_banco
def test_cliente_nao_passa_para_a_transacao_seguinte(conexao):
    a, b = uuid.uuid4(), uuid.uuid4()
    with transacao_do_cliente(conexao, a):
        pass
    with transacao_do_cliente(conexao, b):
        assert cliente_atual(conexao) == str(b)


@precisa_banco
def test_erro_dentro_do_bloco_desfaz_e_esquece_o_cliente(conexao):
    with pytest.raises(ZeroDivisionError):
        with transacao_do_cliente(conexao, uuid.uuid4()):
            1 / 0
    assert not cliente_atual(conexao)


@pytest.mark.parametrize("invalido", ["", "abc", "1; drop table trechos", None, 42])
def test_cliente_invalido_e_recusado(invalido):
    # Não precisa de banco: a validação acontece antes de qualquer consulta.
    with pytest.raises(ErroBanco, match="inválido"):
        with transacao_do_cliente(conexao=None, cliente_id=invalido):
            pass
