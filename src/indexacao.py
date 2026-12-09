"""Indexação: grava no banco os documentos e trechos de uma coleção, com seus embeddings.

Fluxo de indexar_colecao():
    1. descobre o cliente pelo slug e confere a coleção e o modelo de embedding;
    2. abre um registro em `ingestoes` (status "processando");
    3. lê o manifesto da coleção e calcula o hash (SHA-256) de cada PDF;
    4. decide, PDF por PDF:
         - mesmo nome e mesmo hash já no banco  → pula ("sem mudança");
         - mesmo hash com outro nome (na pasta ou no banco) → pula com aviso (duplicado);
         - nome já no banco com hash diferente  → substitui (apaga o antigo e indexa o novo);
         - nome novo                            → indexa;
    5. para indexar: extrai e divide o texto (funções de src/ingestao.py), gera os
       embeddings e grava documento + trechos numa transação só;
    6. fecha o registro em `ingestoes` com avisos, contagens e tempo.

Tudo roda como rag_app e dentro de transacao_do_cliente(): a RLS garante que a
indexação só lê e grava dados do cliente informado.

Uso:
    .\\.venv\\Scripts\\python -m src.indexacao --cliente fatec-indaiatuba --colecao vestibular-2027-1

Em produção, a mesma indexar_colecao() será chamada pela API (Etapa 7).
"""

import argparse
import hashlib
import json
import sys
import time
from pathlib import Path

from src.banco import conectar, transacao_do_cliente
from src.embeddings import MODELOS, gerar_embeddings
from src.ingestao import (
    PASTA_RAW,
    carregar_manifesto,
    dividir_em_trechos,
    extrair_paginas,
    remover_linhas_repetidas,
)

MODELO_PADRAO = "bge-m3"  # escolha provisória da Etapa 3 (09/12/2026)


class ErroIndexacao(Exception):
    """Problema que impede a indexação (cliente ou coleção inexistente, modelo diferente)."""


# ---------------------------------------------------------------- funções auxiliares

def hash_arquivo(caminho):
    """SHA-256 do arquivo, em 64 caracteres hexadecimais.

    Lê em blocos de 1 MB para não carregar o PDF inteiro na memória.
    Dois arquivos com o mesmo conteúdo têm o mesmo hash, mesmo com nomes diferentes.
    """
    sha = hashlib.sha256()
    with open(caminho, "rb") as arquivo:
        for bloco in iter(lambda: arquivo.read(1024 * 1024), b""):
            sha.update(bloco)
    return sha.hexdigest()


def separar_duplicados(documentos):
    """Separa os PDFs repetidos dentro da própria pasta (mesmo hash, nomes diferentes).

    `documentos` é a lista do manifesto, já com o campo "hash". O primeiro de cada hash
    fica; os seguintes são pulados. Devolve (unicos, avisos).
    """
    primeiro_por_hash = {}
    unicos, avisos = [], []
    for doc in documentos:
        original = primeiro_por_hash.get(doc["hash"])
        if original:
            avisos.append(
                f"PDF duplicado pulado: {doc['arquivo']} tem o mesmo conteúdo de {original}."
            )
        else:
            primeiro_por_hash[doc["hash"]] = doc["arquivo"]
            unicos.append(doc)
    return unicos, avisos


def vetor_para_texto(vetor):
    """Converte um vetor (numpy) para o texto que o pgvector entende: '[0.1,0.2,...]'.

    Assim não precisamos de biblioteca extra: no SQL, o texto vira vetor com ::vector.
    """
    return "[" + ",".join(format(float(x), ".8g") for x in vetor) + "]"


# ---------------------------------------------------------------- leitura do banco

def buscar_colecao(conexao, nome):
    """Devolve (id, modelo_embedding) da coleção do cliente atual, ou None."""
    return conexao.execute(
        "select id, modelo_embedding from colecoes where nome = %s", (nome,)
    ).fetchone()


def documentos_no_banco(conexao, colecao_id):
    """O que já está indexado na coleção: ({arquivo: (id, hash)}, {hash: arquivo})."""
    linhas = conexao.execute(
        "select id, arquivo, hash_arquivo from documentos where colecao_id = %s", (colecao_id,)
    ).fetchall()
    por_arquivo = {arquivo: (doc_id, hash_) for doc_id, arquivo, hash_ in linhas}
    por_hash = {hash_: arquivo for _, arquivo, hash_ in linhas}
    return por_arquivo, por_hash


# ---------------------------------------------------------------- indexação

def preparar_trechos(caminho_pdf, modelo):
    """Extrai, limpa e divide o PDF; gera os embeddings. Não toca no banco.

    Fica fora da transação de propósito: gerar embeddings em CPU leva minutos, e não
    queremos uma transação aberta no banco durante todo esse tempo.
    """
    paginas = extrair_paginas(caminho_pdf)
    paginas_limpas, _ = remover_linhas_repetidas(paginas)
    trechos = dividir_em_trechos(paginas_limpas)
    if trechos:
        vetores = gerar_embeddings([t["texto"] for t in trechos], modelo, "trecho")
        for trecho, vetor in zip(trechos, vetores):
            trecho["embedding"] = vetor_para_texto(vetor)
    return len(paginas), trechos


def gravar_documento(conexao, cliente_id, colecao_id, doc, paginas, trechos, id_antigo=None):
    """Grava um documento e seus trechos (chamar dentro de transacao_do_cliente).

    Se `id_antigo` vier preenchido, apaga antes a versão anterior do documento; os
    trechos dela saem junto (on delete cascade no esquema).
    """
    if id_antigo:
        conexao.execute("delete from documentos where id = %s", (id_antigo,))

    metadados = json.dumps(doc.get("metadados") or {}, ensure_ascii=False)
    documento_id = conexao.execute(
        """
        insert into documentos (colecao_id, cliente_id, titulo, arquivo, hash_arquivo,
                                fonte_url, baixado_em, paginas, status, origem, metadados)
        values (%s, %s, %s, %s, %s, %s, %s, %s, 'indexado', 'manifesto', %s)
        returning id
        """,
        (colecao_id, cliente_id, doc["titulo"], doc["arquivo"], doc["hash"],
         doc.get("fonte_url"), doc.get("baixado_em"), paginas, metadados),
    ).fetchone()[0]

    with conexao.cursor() as cursor:
        # executemany: envia todos os trechos do documento num só comando.
        cursor.executemany(
            """
            insert into trechos (documento_id, cliente_id, colecao_id, pagina, pagina_fim,
                                 posicao, texto, metadados, embedding)
            values (%s, %s, %s, %s, %s, %s, %s, %s, %s::vector)
            """,
            [(documento_id, cliente_id, colecao_id, t["pagina"], t["pagina_fim"],
              t["posicao"], t["texto"], metadados, t["embedding"]) for t in trechos],
        )
    return documento_id


def indexar_colecao(conexao, cliente_slug, colecao, modelo=MODELO_PADRAO, pasta_raw=PASTA_RAW):
    """Indexa a coleção `colecao` do cliente `cliente_slug`. Devolve um resumo (dict)."""
    if modelo not in MODELOS:
        raise ErroIndexacao(f"Modelo desconhecido: {modelo!r}. Opções: {', '.join(MODELOS)}")
    inicio = time.perf_counter()

    # 1. Cliente: a função security definer devolve só o id (ver sql/esquema.sql).
    cliente_id = conexao.execute("select cliente_por_slug(%s)", (cliente_slug,)).fetchone()[0]
    if cliente_id is None:
        raise ErroIndexacao(f"Cliente {cliente_slug!r} não existe no banco.")

    # 2. Coleção, modelo e registro da ingestão.
    with transacao_do_cliente(conexao, cliente_id):
        encontrada = buscar_colecao(conexao, colecao)
        if encontrada is None:
            raise ErroIndexacao(f"Coleção {colecao!r} não existe para o cliente {cliente_slug!r}.")
        colecao_id, modelo_gravado = encontrada
        if modelo_gravado and modelo_gravado != modelo:
            # Misturar vetores de dois modelos estraga a busca: eles não são comparáveis.
            raise ErroIndexacao(
                f"A coleção {colecao!r} foi indexada com {modelo_gravado!r}; "
                f"não dá para acrescentar trechos com {modelo!r}."
            )
        if not modelo_gravado:
            conexao.execute(
                "update colecoes set modelo_embedding = %s where id = %s", (modelo, colecao_id)
            )
        ingestao_id = conexao.execute(
            "insert into ingestoes (colecao_id, cliente_id) values (%s, %s) returning id",
            (colecao_id, cliente_id),
        ).fetchone()[0]

    # 3. Manifesto, hashes e duplicados dentro da pasta.
    pasta = Path(pasta_raw) / colecao
    documentos = carregar_manifesto(pasta)
    for doc in documentos:
        doc["hash"] = hash_arquivo(pasta / doc["arquivo"])
    unicos, avisos = separar_duplicados(documentos)

    with transacao_do_cliente(conexao, cliente_id):
        por_arquivo, por_hash = documentos_no_banco(conexao, colecao_id)

    # 4 e 5. Um documento por vez, cada um na sua transação.
    detalhes, erros = [], 0
    for numero, doc in enumerate(unicos, start=1):
        no_banco = por_arquivo.get(doc["arquivo"])
        mesmo_conteudo = por_hash.get(doc["hash"])

        if no_banco and no_banco[1] == doc["hash"]:
            detalhes.append({"documento": doc["arquivo"], "acao": "sem mudança"})
        elif mesmo_conteudo and mesmo_conteudo != doc["arquivo"]:
            avisos.append(
                f"PDF duplicado pulado: {doc['arquivo']} tem o mesmo conteúdo de "
                f"{mesmo_conteudo}, já indexado nesta coleção."
            )
            detalhes.append({"documento": doc["arquivo"], "acao": "duplicado"})
        else:
            try:
                t0 = time.perf_counter()
                paginas, trechos = preparar_trechos(pasta / doc["arquivo"], modelo)
                with transacao_do_cliente(conexao, cliente_id):
                    gravar_documento(conexao, cliente_id, colecao_id, doc, paginas, trechos,
                                     id_antigo=no_banco[0] if no_banco else None)
                detalhes.append({
                    "documento": doc["arquivo"],
                    "acao": "substituído" if no_banco else "indexado",
                    "paginas": paginas,
                    "trechos": len(trechos),
                    "tempo_s": round(time.perf_counter() - t0, 1),
                })
            except Exception as erro:  # um PDF com problema não derruba a coleção inteira
                erros += 1
                avisos.append(f"Erro ao indexar {doc['arquivo']}: {erro}")
                detalhes.append({"documento": doc["arquivo"], "acao": "erro"})

        with transacao_do_cliente(conexao, cliente_id):
            conexao.execute(
                "update ingestoes set progresso = %s where id = %s",
                (round(100 * numero / len(unicos)), ingestao_id),
            )

    # 6. Fecha o registro da ingestão.
    gravados = [d for d in detalhes if d["acao"] in ("indexado", "substituído")]
    resumo = {
        "ingestao_id": str(ingestao_id),
        "cliente": cliente_slug,
        "colecao": colecao,
        "modelo": modelo,
        "status": "erro" if erros else "indexado",
        "documentos": len(gravados),
        "trechos": sum(d["trechos"] for d in gravados),
        "tempo_s": round(time.perf_counter() - inicio, 1),
        "avisos": avisos,
        "detalhes": detalhes,
    }
    with transacao_do_cliente(conexao, cliente_id):
        conexao.execute(
            """
            update ingestoes
            set fim = now(), status = %s, progresso = 100, avisos = %s,
                documentos = %s, trechos = %s, tempo_s = %s,
                custo_estimado = 0   -- embeddings locais (CPU): sem custo de API
            where id = %s
            """,
            (resumo["status"], json.dumps(avisos, ensure_ascii=False), resumo["documentos"],
             resumo["trechos"], resumo["tempo_s"], ingestao_id),
        )
    return resumo


# ---------------------------------------------------------------- linha de comando

def imprimir_resumo(resumo):
    print(f"\nIngestão {resumo['ingestao_id']} — {resumo['cliente']} / {resumo['colecao']} "
          f"({resumo['modelo']})")
    for d in resumo["detalhes"]:
        extra = ""
        if "trechos" in d:
            extra = f" — {d['paginas']} págs, {d['trechos']} trechos, {d['tempo_s']} s"
        print(f"  {d['acao']:<12} {d['documento']}{extra}")
    for aviso in resumo["avisos"]:
        print(f"AVISO: {aviso}")
    print(f"Status: {resumo['status']} · {resumo['documentos']} documentos e "
          f"{resumo['trechos']} trechos gravados · {resumo['tempo_s']} s")


def main():
    parser = argparse.ArgumentParser(description="Indexa uma coleção de PDFs no banco.")
    parser.add_argument("--cliente", required=True, help="slug do cliente (ex.: fatec-indaiatuba)")
    parser.add_argument("--colecao", required=True, help="nome da coleção (pasta em data/raw/)")
    parser.add_argument("--modelo", default=MODELO_PADRAO, choices=list(MODELOS))
    args = parser.parse_args()

    sys.stdout.reconfigure(encoding="utf-8")
    try:
        with conectar() as conexao:
            resumo = indexar_colecao(conexao, args.cliente, args.colecao, args.modelo)
    except ErroIndexacao as erro:
        print(f"ERRO: {erro}")
        sys.exit(1)
    imprimir_resumo(resumo)


if __name__ == "__main__":
    main()
