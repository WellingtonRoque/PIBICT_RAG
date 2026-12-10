"""Teste de isolamento entre clientes (obrigatório antes de todo merge que mexa em banco,
busca ou API — ver CLAUDE.md, "Segurança e LGPD").

Confere, no banco real (Supabase), conectado como rag_app:
    1. um cliente só enxerga os próprios dados, em todas as tabelas;
    2. a busca (vetorial e full-text) como cliente A nunca devolve trechos do cliente B;
    3. A não consegue alterar, apagar nem criar dados em nome de B;
    4. o banco recusa ligar dados de clientes diferentes (ex.: assistente de A com
       coleção de B), pelas chaves estrangeiras compostas;
    5. sem cliente definido, nenhuma linha aparece e nada pode ser gravado.

Como os dados de teste não ficam no banco:
    Tudo roda dentro de UMA transação aberta com force_rollback=True: ao fim de cada
    teste, o banco desfaz tudo (ROLLBACK), mesmo que o teste passe. Cada comando que
    deve falhar roda num savepoint (um conexao.transaction() dentro da transação
    principal): o erro desfaz só aquele comando, e o teste continua.

Rodar a partir da raiz do repositório:
    .\\.venv\\Scripts\\python -m pytest tests/test_isolamento.py -v

Os testes dos três papéis de usuário (plataforma, admin, leitura) entram na Etapa 7,
junto com a API.
"""

import hashlib
import json
import os
import random
import uuid

import psycopg
import pytest
from dotenv import load_dotenv

from src.banco import conectar, transacao_do_cliente

load_dotenv()
pytestmark = pytest.mark.skipif(
    not os.getenv("DATABASE_URL_APP"), reason="DATABASE_URL_APP ausente no .env"
)

DIMENSAO = 1024  # igual a vector(1024) no sql/esquema.sql
TRECHOS_POR_CLIENTE = 3

# Tabelas com dados de cliente; em "clientes" a coluna do cliente é o próprio id.
TABELAS = {
    "clientes": "id",
    "usuarios": "cliente_id",
    "colecoes": "cliente_id",
    "documentos": "cliente_id",
    "trechos": "cliente_id",
    "assistentes": "cliente_id",
    "assistente_colecoes": "cliente_id",
    "sessoes": "cliente_id",
    "interacoes": "cliente_id",
    "ingestoes": "cliente_id",
}


# ---------------------------------------------------------------- auxiliares

def vetor_aleatorio(gerador):
    """Vetor de 1024 números no formato de texto que o pgvector entende: '[0.1,0.2,...]'.

    Assim não precisamos de nenhuma biblioteca extra: o SQL converte com ::vector.
    """
    return "[" + ",".join(f"{gerador.uniform(-1, 1):.6f}" for _ in range(DIMENSAO)) + "]"


def definir_cliente(conexao, cliente_id):
    """Troca o cliente dentro da transação de teste ('' = nenhum cliente)."""
    conexao.execute("select set_config('app.cliente_id', %s, true)", (str(cliente_id),))


def criar_cliente(conexao, palavra, gerador):
    """Cria um cliente fictício com uma linha em cada tabela. Devolve os ids e os vetores.

    `palavra` aparece só nos trechos deste cliente (para testar o full-text).
    """
    sufixo = uuid.uuid4().hex[:8]  # evita colidir com slugs que já existam no banco
    c = {"id": uuid.uuid4(), "palavra": palavra, "vetores": []}

    with transacao_do_cliente(conexao, c["id"]):
        def inserir(sql, parametros):
            return conexao.execute(sql, parametros).fetchone()[0]

        inserir("insert into clientes (id, nome, slug) values (%s, %s, %s) returning id",
                (c["id"], f"Cliente teste {palavra}", f"teste-isolamento-{sufixo}"))
        inserir("insert into usuarios (id, cliente_id, papel, nome, email) "
                "values (%s, %s, 'admin', 'Usuário teste', %s) returning id",
                (uuid.uuid4(), c["id"], f"teste-{sufixo}@exemplo.invalid"))
        c["colecao"] = inserir(
            "insert into colecoes (cliente_id, nome, tipo, modelo_embedding) "
            "values (%s, 'colecao-teste', 'estavel', 'teste') returning id", (c["id"],))
        c["documento"] = inserir(
            "insert into documentos (colecao_id, cliente_id, titulo, arquivo, hash_arquivo, origem) "
            "values (%s, %s, 'Documento teste', 'teste.pdf', %s, 'upload') returning id",
            (c["colecao"], c["id"], hashlib.sha256(sufixo.encode()).hexdigest()))
        for posicao in range(TRECHOS_POR_CLIENTE):
            vetor = vetor_aleatorio(gerador)
            c["vetores"].append(vetor)
            inserir(
                "insert into trechos (documento_id, cliente_id, colecao_id, pagina, pagina_fim, "
                "posicao, texto, embedding) values (%s, %s, %s, 1, 1, %s, %s, %s::vector) returning id",
                (c["documento"], c["id"], c["colecao"], posicao,
                 f"Trecho de teste {posicao} sobre {palavra} e o vestibular.", vetor))
        c["assistente_slug"] = f"teste-isolamento-{sufixo}"
        c["assistente"] = inserir(
            "insert into assistentes (cliente_id, slug, config) values (%s, %s, %s) returning id",
            (c["id"], c["assistente_slug"], json.dumps({"nome": f"Teste {palavra}"})))
        inserir("insert into assistente_colecoes (assistente_id, colecao_id, cliente_id) "
                "values (%s, %s, %s) returning assistente_id",
                (c["assistente"], c["colecao"], c["id"]))
        c["sessao"] = inserir(
            "insert into sessoes (assistente_id, cliente_id) values (%s, %s) returning id",
            (c["assistente"], c["id"]))
        inserir("insert into interacoes (sessao_id, cliente_id, pergunta) "
                "values (%s, %s, 'Pergunta de teste?') returning id", (c["sessao"], c["id"]))
        inserir("insert into ingestoes (colecao_id, cliente_id) values (%s, %s) returning id",
                (c["colecao"], c["id"]))
    return c


# ---------------------------------------------------------------- fixtures

@pytest.fixture(scope="module")
def conexao():
    with conectar() as c:
        yield c


@pytest.fixture
def clientes(conexao):
    """Cria os clientes A e B; ao fim do teste, tudo é desfeito (ROLLBACK)."""
    gerador = random.Random(42)  # semente fixa: o teste é sempre igual
    with conexao.transaction(force_rollback=True):
        a = criar_cliente(conexao, "jabuticaba", gerador)
        b = criar_cliente(conexao, "girassol", gerador)
        yield a, b


def contar(conexao, tabela, coluna=None, valor=None):
    """Quantas linhas da tabela o cliente atual enxerga (opcionalmente com um filtro)."""
    sql = f"select count(*) from {tabela}"  # nomes vêm da constante TABELAS, não do usuário
    if coluna:
        return conexao.execute(sql + f" where {coluna} = %s", (valor,)).fetchone()[0]
    return conexao.execute(sql).fetchone()[0]


# ---------------------------------------------------------------- 1. leitura

def test_cada_cliente_so_ve_os_proprios_dados(conexao, clientes):
    for eu, outro in (clientes, clientes[::-1]):
        definir_cliente(conexao, eu["id"])
        for tabela, coluna in TABELAS.items():
            # Mesmo pedindo explicitamente os dados do outro, a RLS devolve zero.
            assert contar(conexao, tabela, coluna, outro["id"]) == 0, tabela
            # E tudo o que aparece é do próprio cliente.
            assert contar(conexao, tabela) == contar(conexao, tabela, coluna, eu["id"]), tabela


# ---------------------------------------------------------------- 2. busca

def test_busca_vetorial_nunca_devolve_trechos_de_outro_cliente(conexao, clientes):
    a, b = clientes
    definir_cliente(conexao, a["id"])
    for vetor_de_b in b["vetores"]:
        # O vetor da "pergunta" é idêntico a um trecho de B (distância 0). Sem RLS, esse
        # trecho viria em 1º lugar. Sem filtro por cliente no SQL, de propósito: quem
        # protege aqui é só a RLS.
        linhas = conexao.execute(
            "select cliente_id from trechos order by embedding <=> %s::vector limit 5",
            (vetor_de_b,),
        ).fetchall()
        assert linhas, "A deveria encontrar os próprios trechos"
        assert {linha[0] for linha in linhas} == {a["id"]}


def test_busca_full_text_nunca_devolve_trechos_de_outro_cliente(conexao, clientes):
    a, b = clientes
    definir_cliente(conexao, a["id"])
    buscar = ("select count(*) from trechos "
              "where texto_busca @@ plainto_tsquery('portuguese', %s)")
    assert conexao.execute(buscar, (b["palavra"],)).fetchone()[0] == 0  # palavra só de B
    assert conexao.execute(buscar, (a["palavra"],)).fetchone()[0] == TRECHOS_POR_CLIENTE


# ---------------------------------------------------------------- 3. escrita

def test_nao_altera_nem_apaga_dados_de_outro_cliente(conexao, clientes):
    a, b = clientes
    definir_cliente(conexao, a["id"])
    alterou = conexao.execute(
        "update trechos set texto = 'alterado' where cliente_id = %s", (b["id"],)).rowcount
    apagou = conexao.execute("delete from trechos where cliente_id = %s", (b["id"],)).rowcount
    assert (alterou, apagou) == (0, 0)  # a RLS esconde as linhas: nada a alterar

    definir_cliente(conexao, b["id"])
    textos = [r[0] for r in conexao.execute("select texto from trechos").fetchall()]
    assert len(textos) == TRECHOS_POR_CLIENTE and "alterado" not in textos


def test_nao_grava_linha_em_nome_de_outro_cliente(conexao, clientes):
    a, b = clientes
    definir_cliente(conexao, a["id"])
    with pytest.raises(psycopg.errors.InsufficientPrivilege, match="row-level security"):
        with conexao.transaction():  # savepoint: o erro desfaz só este comando
            conexao.execute(
                "insert into colecoes (cliente_id, nome, tipo) values (%s, 'invasao', 'estavel')",
                (b["id"],))


def test_nao_muda_linha_propria_para_outro_cliente(conexao, clientes):
    a, b = clientes
    definir_cliente(conexao, a["id"])
    # O "with check" da política vale também no update: a linha não pode "virar" de B.
    with pytest.raises(psycopg.errors.InsufficientPrivilege, match="row-level security"):
        with conexao.transaction():
            conexao.execute("update ingestoes set cliente_id = %s", (b["id"],))


# ---------------------------------------------------------------- 4. ligações entre clientes

def test_banco_recusa_ligar_assistente_de_a_a_colecao_de_b(conexao, clientes):
    a, b = clientes
    definir_cliente(conexao, a["id"])
    # Com cliente_id = A: a chave composta (colecao_id, cliente_id) não existe → recusa.
    with pytest.raises(psycopg.errors.ForeignKeyViolation):
        with conexao.transaction():
            conexao.execute(
                "insert into assistente_colecoes (assistente_id, colecao_id, cliente_id) "
                "values (%s, %s, %s)", (a["assistente"], b["colecao"], a["id"]))
    # Com cliente_id = B: a RLS recusa antes (A não grava em nome de B).
    with pytest.raises(psycopg.errors.InsufficientPrivilege):
        with conexao.transaction():
            conexao.execute(
                "insert into assistente_colecoes (assistente_id, colecao_id, cliente_id) "
                "values (%s, %s, %s)", (a["assistente"], b["colecao"], b["id"]))


def test_banco_recusa_trecho_de_a_em_documento_de_b(conexao, clientes):
    a, b = clientes
    definir_cliente(conexao, a["id"])
    with pytest.raises(psycopg.errors.ForeignKeyViolation):
        with conexao.transaction():
            conexao.execute(
                "insert into trechos (documento_id, cliente_id, colecao_id, pagina, pagina_fim, "
                "posicao, texto, embedding) values (%s, %s, %s, 1, 1, 99, 'x', %s::vector)",
                (b["documento"], a["id"], b["colecao"], a["vetores"][0]))


def test_banco_recusa_sessao_de_a_em_assistente_de_b(conexao, clientes):
    a, b = clientes
    definir_cliente(conexao, a["id"])
    with pytest.raises(psycopg.errors.ForeignKeyViolation):
        with conexao.transaction():
            conexao.execute("insert into sessoes (assistente_id, cliente_id) values (%s, %s)",
                            (b["assistente"], a["id"]))


# ---------------------------------------------------------------- 5. sem cliente

def test_sem_cliente_nenhuma_linha_aparece(conexao, clientes):
    definir_cliente(conexao, "")  # os dados de A e B existem nesta transação...
    for tabela in TABELAS:
        assert contar(conexao, tabela) == 0, tabela  # ...mas nenhum aparece


def test_sem_cliente_nada_pode_ser_gravado(conexao, clientes):
    definir_cliente(conexao, "")
    with pytest.raises(psycopg.errors.InsufficientPrivilege, match="row-level security"):
        with conexao.transaction():
            conexao.execute("insert into clientes (nome, slug) values ('x', 'teste-sem-cliente')")


# ---------------------------------------------------------------- funções de descoberta

def test_funcao_descobre_o_cliente_pelo_assistente(conexao, clientes):
    a, b = clientes
    definir_cliente(conexao, "")  # o chat ainda não sabe o cliente
    descobrir = "select cliente_do_assistente(%s)"
    assert conexao.execute(descobrir, (a["assistente_slug"],)).fetchone()[0] == a["id"]
    assert conexao.execute(descobrir, (b["assistente_slug"],)).fetchone()[0] == b["id"]
    assert conexao.execute(descobrir, ("nao-existe",)).fetchone()[0] is None
