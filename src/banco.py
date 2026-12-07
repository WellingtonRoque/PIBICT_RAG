"""Conexão com o banco como o papel rag_app, sempre com um cliente definido.

Por que este módulo existe:
    A Row Level Security (RLS) do banco só deixa ver e gravar as linhas do cliente
    informado em `app.cliente_id` (ver sql/esquema.sql). Para isso funcionar, toda
    parte do sistema (indexação, busca, API, testes) precisa:
      1. conectar como rag_app, o papel que obedece à RLS (o postgres a ignora);
      2. dentro de cada transação, dizer ao banco qual cliente está atendendo.
    Este módulo faz as duas coisas, num lugar só.

Uso:
    from src.banco import conectar, transacao_do_cliente

    with conectar() as conexao:
        with transacao_do_cliente(conexao, cliente_id):
            conexao.execute("select ...")   # só enxerga as linhas desse cliente
        # aqui a transação acabou e o banco "esqueceu" o cliente

Versão síncrona: usada por scripts e testes. A API (Etapa 7) terá a versão assíncrona.
"""

import os
import uuid
from contextlib import contextmanager

import psycopg
from dotenv import load_dotenv

PAPEL_ESPERADO = "rag_app"


class ErroBanco(Exception):
    """Configuração do banco errada (variável ausente, papel errado, cliente inválido)."""


def conectar(url=None):
    """Abre uma conexão como rag_app e confere o papel.

    `url` serve para os testes; normalmente vem de DATABASE_URL_APP no .env.
    Falha (ErroBanco) se a variável não existir ou se o usuário conectado não for
    rag_app, por exemplo quando alguém usa por engano a connection string do postgres.
    """
    if url is None:
        load_dotenv()
        url = os.getenv("DATABASE_URL_APP")
    if not url:
        raise ErroBanco("DATABASE_URL_APP não está definida no .env (veja o .env.example).")

    # connect_timeout evita ficar travado se a rede bloquear a conexão.
    # autocommit=True: nenhuma transação fica aberta "escondida"; as transações são
    # abertas explicitamente por transacao_do_cliente() (que usa conexao.transaction()).
    conexao = psycopg.connect(url, connect_timeout=10, autocommit=True)
    try:
        usuario = conexao.execute("select current_user").fetchone()[0]
    except Exception:
        conexao.close()
        raise
    if usuario != PAPEL_ESPERADO:
        conexao.close()
        raise ErroBanco(
            f"Conectado como {usuario!r}, mas a aplicação deve usar {PAPEL_ESPERADO!r} "
            "(o único papel que obedece à Row Level Security). Confira DATABASE_URL_APP."
        )
    return conexao


@contextmanager
def transacao_do_cliente(conexao, cliente_id):
    """Abre uma transação em que o banco só enxerga os dados de `cliente_id`.

    - Confere se cliente_id é um UUID válido (nunca um texto qualquer).
    - set_config(..., true): o `true` faz o valor valer só até o fim desta transação.
      Na próxima transação o cliente precisa ser informado de novo; assim um cliente
      nunca "vaza" para o atendimento seguinte na mesma conexão.
    - Se der erro dentro do bloco, a transação é desfeita (rollback); senão, é gravada.
    """
    try:
        cliente = uuid.UUID(str(cliente_id))
    except ValueError:
        raise ErroBanco(f"cliente_id inválido: {cliente_id!r} não é um UUID.") from None

    with conexao.transaction():
        conexao.execute("select set_config('app.cliente_id', %s, true)", (str(cliente),))
        yield conexao
