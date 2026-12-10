"""Teste da busca (Etapa 5, passo 6): densa × híbrida com "E" × híbrida com "OU".

Usa a busca real (src/recuperacao.py) no banco, com as mesmas perguntas da Etapa 3
(avaliacao/perguntas_embeddings.yaml) e as mesmas métricas (Recall@5 e MRR@5).
Perguntas sem resposta não entram nas métricas.

Para as perguntas de conflito (resposta mudou por uma portaria posterior), mostra também
em que posição o documento certo apareceu, mesmo fora do top-5:
    - na lista fundida da configuração (até 20 candidatos por busca);
    - no ranking completo de cada busca sozinha (todos os trechos da coleção), para
      saber se o documento certo estava "longe" ou só perdeu por pouco.

Uso (a partir da raiz do repositório; precisa do banco e do torch):
    .\\.venv\\Scripts\\python -m avaliacao.teste_busca
"""

import argparse
import datetime
import json
import statistics
import sys
from pathlib import Path

from avaliacao.metricas import (
    lugares_esperados,
    metricas_por_grupo,
    mrr,
    posicao_do_primeiro_acerto,
    recall_at_k,
)
from avaliacao.teste_embeddings import ARQUIVO_PERGUNTAS, ErroPerguntas, carregar_perguntas
from src.banco import conectar
from src.recuperacao import CANDIDATOS, K_RRF, buscar

PASTA_RESULTADOS = Path("avaliacao/resultados")
K = 5
TODOS = 10_000  # "candidatos" grande o bastante para trazer a coleção inteira

# As três configurações comparadas: (nome, modo, operador).
CONFIGURACOES = [
    ("densa", "densa", "ou"),      # o operador não é usado na densa
    ("hibrida-e", "hibrida", "e"),
    ("hibrida-ou", "hibrida", "ou"),
]


def para_metricas(trechos):
    """Converte os trechos de buscar() para o formato de avaliacao/metricas.py.

    Em buscar(), "documento" é o título e "arquivo" é o nome do PDF; o gabarito usa o
    nome do PDF.
    """
    return [{"documento": t["arquivo"], "pagina": t["pagina"], "pagina_fim": t["pagina_fim"]}
            for t in trechos]


def posicao_em(conexao, assistente, pergunta, **parametros):
    """Posição do primeiro trecho certo na lista inteira devolvida por buscar(), ou None."""
    r = buscar(conexao, assistente, pergunta["pergunta"], top=None, **parametros)
    trechos = para_metricas(r["trechos"])
    return posicao_do_primeiro_acerto(trechos, lugares_esperados(pergunta), k=len(trechos)), len(trechos)


def avaliar(conexao, assistente, perguntas):
    """Roda as três configurações e devolve os resultados por configuração e por pergunta."""
    resultados = []
    for nome, modo, operador in CONFIGURACOES:
        posicoes, tempos, detalhes = [], [], []
        for pergunta in perguntas:
            # top=None: a lista fundida inteira; o top-5 são os 5 primeiros dela.
            r = buscar(conexao, assistente, pergunta["pergunta"], modo=modo, operador=operador, top=None)
            tempos.append(r["tempo_ms"])
            trechos = para_metricas(r["trechos"])
            lugares = lugares_esperados(pergunta)
            posicao_top5 = posicao_do_primeiro_acerto(trechos, lugares, k=K)
            posicao_lista = posicao_do_primeiro_acerto(trechos, lugares, k=len(trechos))
            posicoes.append(posicao_top5)
            detalhes.append({
                "id": pergunta["id"], "tipo": pergunta["tipo"],
                "posicao_top5": posicao_top5,
                "posicao_na_lista_fundida": posicao_lista,
                "tamanho_da_lista_fundida": len(trechos),
                "top1": r["trechos"][0]["arquivo"] if r["trechos"] else None,
            })
        resultados.append({
            "configuracao": nome, "modo": modo, "operador": operador,
            f"recall_at_{K}": round(recall_at_k(posicoes), 4),
            f"mrr_at_{K}": round(mrr(posicoes), 4),
            "por_tipo": metricas_por_grupo(perguntas, posicoes, "tipo"),
            "tempo_medio_ms": round(statistics.mean(tempos)),
            "perguntas": detalhes,
        })
    return resultados


def diagnosticar_conflitos(conexao, assistente, conflitos):
    """Posição do documento certo no ranking COMPLETO de cada busca sozinha."""
    diagnostico = []
    for pergunta in conflitos:
        densa, n_densa = posicao_em(conexao, assistente, pergunta, modo="densa", candidatos=TODOS)
        ou, n_ou = posicao_em(conexao, assistente, pergunta, modo="palavras", operador="ou", candidatos=TODOS)
        e, n_e = posicao_em(conexao, assistente, pergunta, modo="palavras", operador="e", candidatos=TODOS)
        diagnostico.append({
            "id": pergunta["id"], "pergunta": pergunta["pergunta"],
            "esperados": lugares_esperados(pergunta),
            "densa_completa": {"posicao": densa, "de": n_densa},
            "palavras_ou_completa": {"posicao": ou, "de": n_ou},
            "palavras_e_completa": {"posicao": e, "de": n_e},
        })
    return diagnostico


def texto_posicao(posicao, total=None):
    if posicao is None:
        return "não aparece" if total is None else f"não aparece ({total})"
    return f"{posicao}º" if total is None else f"{posicao}º de {total}"


def imprimir(resultados, diagnostico, n_com, n_sem):
    print(f"\nPerguntas: {n_com} com resposta (nas métricas), {n_sem} sem resposta (fora)")
    print(f"Candidatos por busca: {CANDIDATOS} · RRF k = {K_RRF} · top-{K}\n")
    print(f"{'Configuração':<14}{'Recall@5':>10}{'MRR@5':>8}{'Tempo médio (ms)':>18}")
    for r in resultados:
        print(f"{r['configuracao']:<14}{r[f'recall_at_{K}']:>10.3f}{r[f'mrr_at_{K}']:>8.3f}"
              f"{r['tempo_medio_ms']:>18}")

    print("\nPor tipo (Recall@5 / MRR@5; n = nº de perguntas):")
    tipos = sorted(resultados[0]["por_tipo"])
    print(f"  {'tipo':<10}{'n':>3}" + "".join(f"{r['configuracao']:>16}" for r in resultados))
    for tipo in tipos:
        n = resultados[0]["por_tipo"][tipo]["n"]
        celulas = "".join(
            f"{r['por_tipo'][tipo]['recall']:>9.2f} / {r['por_tipo'][tipo]['mrr']:.2f}" for r in resultados)
        print(f"  {tipo:<10}{n:>3}{celulas}")

    print("\nPerguntas de conflito — posição do documento certo:")
    print("  (top-5 e lista fundida: em cada configuração; completa: cada busca sozinha, todos os trechos)")
    for d in diagnostico:
        print(f"\n  {d['id']}: {d['pergunta']}")
        print(f"      esperado: {', '.join(f'{doc} p.{pag}' for doc, pag in d['esperados'])}")
        for r in resultados:
            p = next(x for x in r["perguntas"] if x["id"] == d["id"])
            print(f"      {r['configuracao']:<11} top-5: {texto_posicao(p['posicao_top5']):<12}"
                  f"lista fundida: {texto_posicao(p['posicao_na_lista_fundida'], p['tamanho_da_lista_fundida'])}"
                  f"   (1º: {p['top1']})")
        print(f"      completa    densa: {texto_posicao(d['densa_completa']['posicao'], d['densa_completa']['de'])}"
              f" · palavras OU: {texto_posicao(d['palavras_ou_completa']['posicao'], d['palavras_ou_completa']['de'])}"
              f" · palavras E: {texto_posicao(d['palavras_e_completa']['posicao'], d['palavras_e_completa']['de'])}")


def main():
    parser = argparse.ArgumentParser(description="Compara densa × híbrida E × híbrida OU.")
    parser.add_argument("--assistente", default="vestibular-fatec-indaiatuba")
    parser.add_argument("--perguntas", default=str(ARQUIVO_PERGUNTAS))
    args = parser.parse_args()
    sys.stdout.reconfigure(encoding="utf-8")

    with conectar() as conexao:
        # Documentos válidos = os arquivos indexados nas coleções do assistente.
        r = buscar(conexao, args.assistente, "documentos", modo="densa", top=None, candidatos=TODOS)
        documentos = {t["arquivo"] for t in r["trechos"]}  # também carrega o modelo uma vez
        try:
            com_resposta, sem_resposta, _ = carregar_perguntas(args.perguntas, documentos)
        except ErroPerguntas as erro:
            print(f"ERRO: {erro}")
            sys.exit(1)

        resultados = avaliar(conexao, args.assistente, com_resposta)
        conflitos = [p for p in com_resposta if p["tipo"] == "conflito"]
        diagnostico = diagnosticar_conflitos(conexao, args.assistente, conflitos)

    imprimir(resultados, diagnostico, len(com_resposta), len(sem_resposta))

    agora = datetime.datetime.now()
    PASTA_RESULTADOS.mkdir(parents=True, exist_ok=True)
    caminho = PASTA_RESULTADOS / f"busca_{args.assistente}_{agora:%Y-%m-%d_%H%M}.json"
    with open(caminho, "w", encoding="utf-8") as arquivo:
        json.dump({
            "data_hora": agora.isoformat(timespec="seconds"),
            "assistente": args.assistente,
            "candidatos": CANDIDATOS, "k_rrf": K_RRF, "k": K,
            "perguntas_com_resposta": len(com_resposta),
            "perguntas_sem_resposta": len(sem_resposta),
            "resultados": resultados,
            "conflitos": diagnostico,
        }, arquivo, ensure_ascii=False, indent=2, default=str)
    print(f"\nResultados salvos em {caminho}")


if __name__ == "__main__":
    main()
