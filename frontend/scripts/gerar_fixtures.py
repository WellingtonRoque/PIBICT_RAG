"""Gera as fixtures (dados FICTÍCIOS) do mock a partir dos documentos reais da coleção.

Rodar na raiz do projeto, depois da ingestão (src/ingestao.py):
    .\\.venv\\Scripts\\python frontend\\scripts\\gerar_fixtures.py

São reais: documentos, trechos e citações. São inventados: conversas, tokens, custos e tempos.
A semente fixa faz o resultado ser sempre o mesmo.
"""
import json
import math
import random
from datetime import date
from pathlib import Path

import pymupdf
import yaml

RAIZ = Path(__file__).resolve().parents[2]
COLECAO = "vestibular-2027-1"
SAIDA = RAIZ / "frontend/src/api/mock/fixtures"
DIAS = 60  # 30 exibidos + 30 para comparar com o período anterior
# Valores inventados, só para o custo ter ordem de grandeza plausível (R$ por token).
CUSTO_ENTRADA, CUSTO_SAIDA = 0.0000165, 0.0000825

MANUAL = "manual-candidato-2027-1.pdf"
SEM_RESPOSTA = ("Não encontrei essa informação nos documentos oficiais. Consulte o site do Vestibular "
                "ou fale com a secretaria da unidade.")

# (id, peso, taxa de 👍 entre os avaliados, formas de perguntar, resposta, [(documento, citação)])
MODELOS = [
    ("taxa", 9, .95,
     ["Qual o valor da taxa de inscrição?", "quanto custa pra se inscrever?", "Qual é o preço da inscrição do vestibular?"],
     "A taxa de inscrição é de R$ 90,00 e deve ser paga dentro do período previsto para as inscrições.",
     [(MANUAL, "A taxa de inscrição é de R$ 90,00 e deve ser paga dentro do período previsto para as inscrições.")]),
    ("isencao", 8, .85,
     ["Quem conseguiu isenção precisa pagar boleto?", "Consegui a redução da taxa, quanto vou pagar?", "Como vejo o resultado do pedido de isenção?"],
     "O resultado fica na Área do Candidato a partir de 09/10/2026. Com a isenção deferida, não é emitido boleto. Com a redução deferida, a taxa é de R$ 45,00. Se o pedido for indeferido, o valor é de R$ 90,00.",
     [(MANUAL, "Redução deferida: o valor da taxa será de R$ 45,00.")]),
    ("data-prova", 12, .97,
     ["Que dia é a prova?", "Qual a data e o horário do exame?", "quando vai ser o vestibular?"],
     "O Exame será em 13 de dezembro de 2026 (domingo), às 13h. Os portões abrem às 12h e fecham às 13h, impreterivelmente.",
     [(MANUAL, "13 de dezembro de 2026 (domingo), às 13h. Os portões serão abertos às 12h e fechados às 13h, impreterivelmente.")]),
    ("local", 8, .88,
     ["Onde vou fazer a prova?", "Quando sai o local de prova?", "Vão mandar o local da prova por e-mail?"],
     "O local do Exame fica disponível na Área do Candidato a partir das 15h de 09/12/2026. A consulta é de responsabilidade do candidato: não há convocação por Correios nem por e-mail.",
     [(MANUAL, "O local do Exame estará disponível na Área do Candidato a partir das 15h de 09/12/2026.")]),
    ("levar", 7, .95,
     ["O que preciso levar no dia da prova?", "Pode usar lápis na prova?", "Posso levar a CNH como documento na prova?"],
     "Leve caneta esferográfica preta ou azul, lápis preto nº 2, borracha e um documento de identidade original aceito pela Portaria. A CNH está entre os documentos aceitos no Exame.",
     [(MANUAL, "Caneta esferográfica de tinta preta ou azul. • Lápis preto nº 2 e borracha. • Documento de identidade original aceito pela Portaria.")]),
    ("celular", 4, .93,
     ["Posso levar celular?", "Pode usar calculadora na prova?", "Smartwatch é permitido?"],
     "Não é permitido usar calculadora, celular nem smartwatch durante a prova. Os equipamentos eletrônicos devem ficar totalmente desligados até a saída do prédio.",
     [(MANUAL, "Equipamentos eletrônicos deverão permanecer totalmente desligados até a saída do prédio.")]),
    ("questoes", 6, .94,
     ["Quantas questões tem a prova?", "Como é a prova da Fatec?", "Quantas questões de matemática caem?"],
     "O Exame tem uma redação e 60 questões objetivas com 5 alternativas cada. São 8 de Português, 8 de Matemática, 30 de Física, Química, Biologia, História, Geografia e Inglês (5 de cada), 5 de Raciocínio lógico e 9 multidisciplinares.",
     [(MANUAL, "O Exame é composto por uma redação e 60 questões objetivas com 5 alternativas cada.")]),
    ("redacao", 5, .9,
     ["A redação zera se fugir do tema?", "Quantas linhas precisa ter a redação?", "A redação precisa de título?"],
     "A redação deve ser em prosa, com título, e vale de 0 a 100 pontos. Fugir do tema ou do gênero implica nota zero, assim como textos com 5 linhas ou menos, sem contar o título.",
     [(MANUAL, "Textos com 5 linhas ou menos, sem contar o título, recebem nota zero.")]),
    ("enem", 6, .7,
     ["Posso usar a nota do ENEM?", "Como funciona o ENEM no vestibular?"],
     "Sim. O número de inscrição do ENEM pode ser informado na inscrição, e a nota só é usada quando beneficia o candidato no cálculo da parte objetiva. Se o número estiver incorreto, a nota é desconsiderada.",
     [(MANUAL, "A nota do ENEM somente será utilizada quando beneficiar o candidato no cálculo da parte objetiva da prova.")]),
    ("pontuacao", 5, .86,
     ["Quem estudou em escola pública ganha ponto extra?", "Como funciona a pontuação acrescida?", "Tenho direito ao bônus de 13%?"],
     "O acréscimo é de 3% para quem se declarar afrodescendente, 10% para quem cursou todo o Ensino Médio em escola pública no Brasil e 13% para quem atender às duas condições. A escolaridade pública é comprovada na matrícula.",
     [(MANUAL, "Candidato que se declarar afrodescendente 3% Candidato que cursou integralmente o Ensino Médio em escola pública no Brasil 10% Candidato que atender às duas condições 13%")]),
    ("nota", 4, .85,
     ["Como é calculada a nota final?", "Qual o peso da redação?", "A redação vale quanto da nota?"],
     "A nota final da prova é composta por 80% da parte objetiva e 20% da redação. Depois é aplicada a pontuação acrescida, quando houver direito.",
     [(MANUAL, "A nota final da prova é composta por 80% da parte objetiva e 20% da redação.")]),
    ("opcoes", 4, .9,
     ["Posso escolher segunda opção de curso?", "A segunda opção pode ser em outra Fatec?", "Como funciona a 2ª opção?"],
     "Sim. Na inscrição você escolhe uma 1ª e uma 2ª opção, e a 2ª pode ser de qualquer Fatec e período. A convocação pela 2ª opção só ocorre depois de chamados todos os aptos em 1ª opção.",
     [(MANUAL, "A convocação pela 2ª opção ocorre somente depois de chamados todos os candidatos aptos em 1ª opção.")]),
    ("inscricoes", 3, .9,
     ["Posso fazer mais de uma inscrição?", "Quantas inscrições posso fazer?"],
     "É possível fazer até 3 inscrições, para outros cursos, períodos ou Fatecs. Cada inscrição adicional exige novo pagamento da taxa, quando devido.",
     [(MANUAL, "É possível realizar até 3 inscrições para concorrer a vagas em outros cursos, períodos ou Fatecs.")]),
    ("prazo-inscricao", 6, .9,
     ["Até quando vão as inscrições?", "As inscrições foram prorrogadas?", "Qual o último dia para me inscrever?"],
     "O período de inscrições foi prorrogado até as 20h de 16 de novembro de 2026.",
     [("portaria-5541-2026-prorrogacao-inscricoes.pdf", "Fica prorrogado até as 20h do dia 16 de novembro de 2026, o período para as inscrições eletrônicas")]),
    ("prazo-taxa", 6, .62,
     ["Até quando posso pagar o boleto?", "Perdi o prazo do boleto, e agora?", "Qual o último dia para pagar a taxa?"],
     "O prazo de pagamento foi prorrogado até 17 de novembro de 2026. O pagamento precisa estar compensado até essa data para a inscrição valer.",
     [("portaria-5579-2026-prorrogacao-taxa.pdf", "Fica prorrogado até o dia 17 de novembro de 2026 o prazo para pagamento da taxa de inscrição")]),
    ("pcd", 4, .88,
     ["Como peço atendimento diferenciado?", "TDAH dá direito à reserva de vagas?", "Qual o prazo para enviar o laudo PcD?"],
     "A solicitação é feita na Área do Candidato, e o prazo foi reaberto de 03/11/2026 até as 20h de 16/11/2026. TDAH, dislexia e outros transtornos de aprendizagem podem gerar atendimento diferenciado, mas não dão direito, por si só, à reserva de vagas.",
     [(MANUAL, "O prazo foi reaberto e a solicitação deverá ser feita pela Área do Candidato, de 03/11/2026 até as 20h de 16/11/2026")]),
    ("resultado", 7, .93,
     ["Quando sai o resultado?", "Que dia sai a primeira lista?", "Quando é a segunda chamada?"],
     "A classificação geral e a 1ª lista saem em 18/01/2027. A 2ª lista sai em 26/01/2027 e a 3ª em 03/02/2027, se houver vagas.",
     [(MANUAL, "A classificação geral será divulgada em 18/01/2027. • A 1ª lista de convocados será divulgada junto com a classificação geral. • A 2ª lista será divulgada em 26/01/2027, se houver vagas. • A 3ª lista será divulgada em 03/02/2027, se houver vagas.")]),
    ("gabarito", 3, .95,
     ["Quando sai o gabarito?", "Que horas divulgam o gabarito oficial?"],
     "O gabarito oficial sai em 16/12/2026, a partir das 15h.",
     [(MANUAL, "Gabarito oficial 16/12/2026, a partir das 15h")]),
    ("matricula", 6, .84,
     ["Quais documentos preciso para a matrícula?", "A matrícula é online?", "Posso usar a CNH na matrícula?"],
     "A matrícula é online. Os documentos principais são certificado de conclusão e histórico do Ensino Médio, documento de identidade, CPF, foto 3x4 e, quando aplicável, documento militar. A CNH não é aceita como identidade na matrícula.",
     [(MANUAL, "A CNH e documentos de ordens ou conselhos profissionais não são aceitos como documento de identidade para fins de matrícula.")]),
    ("treineiro", 4, .9,
     ["Estou no 2º ano, posso fazer a prova?", "O que é treineiro?"],
     "Quem não terá concluído o Ensino Médio até a data da matrícula pode participar como treineiro, sem concorrer às vagas regulares.",
     [(MANUAL, "poderá participar como treineiro(a), sem concorrer às vagas regulares.")]),
    ("devolucao", 2, .7,
     ["Se eu desistir, devolvem o dinheiro?", "A taxa é devolvida?"],
     "Como regra, a taxa paga não é devolvida. A exceção é o candidato que comparecer ao Exame e tiver as duas opções de curso não implantadas.",
     [(MANUAL, "Como regra, a taxa paga não será devolvida.")]),
    ("portao", 3, .95,
     ["Que horas fecha o portão?", "Quanto tempo dura a prova?"],
     "Os portões abrem às 12h e fecham às 13h. A prova dura 5 horas e é preciso ficar na sala, no mínimo, até as 15h30.",
     [(MANUAL, "A prova terá duração de 5 horas. O candidato deverá permanecer na sala, no mínimo, até as 15h30.")]),
    # Sem resposta nos documentos da coleção.
    ("sr-corte", 4, .15, ["Qual foi a nota de corte do ano passado?", "Qual a nota mínima para passar em ADS?"], SEM_RESPOSTA, []),
    ("sr-onibus", 2, .1, ["Tem ônibus até o local da prova?", "Tem estacionamento no local da prova?"], SEM_RESPOSTA, []),
    ("sr-estagio", 2, .2, ["A Fatec oferece bolsa ou estágio?", "Tem auxílio moradia para alunos?"], SEM_RESPOSTA, []),
    ("sr-ead", 2, .1, ["Os cursos EaD têm aula gravada?", "Posso trancar o curso no primeiro semestre?"], SEM_RESPOSTA, []),
    ("sr-senha", 1, .1, ["Esqueci minha senha, meu CPF é [CPF], pode ver?", "Vocês podem me ligar no [TELEFONE]?"], SEM_RESPOSTA, []),
]


# Cliente 2 (inventado): (título do documento, [(id, peso, taxa de 👍, perguntas, resposta)])
CLIENTE2 = [
    ("Guia do Aluno 2027 (fictício)", [
        ("c2-horario", 6, .9, ["Quais os horários das turmas?", "Tem turma à noite?"], "As turmas funcionam de segunda a sexta, nos períodos da manhã e da noite."),
        ("c2-faltas", 4, .75, ["Quantas faltas posso ter?", "Como repor uma aula?"], "O aluno pode faltar a até 25% das aulas e repor uma aula por mês, com agendamento."),
        ("c2-certificado", 3, .9, ["O curso dá certificado?"], "O certificado é emitido ao fim de cada nível, com nota mínima 7,0.")]),
    ("Tabela de Valores 2027 (fictícia)", [
        ("c2-valor", 8, .8, ["Quanto custa o curso?", "Qual o valor da mensalidade?"], "A mensalidade do curso regular é de R$ 320,00, com material incluso."),
        ("c2-desconto", 5, .6, ["Tem desconto para irmãos?", "Vocês dão bolsa?"], "Há desconto de 10% para irmãos matriculados no mesmo semestre.")]),
    ("Regulamento da Biblioteca (fictício)", [
        ("c2-emprestimo", 2, .9, ["Posso levar livro para casa?"], "O empréstimo é de até dois livros por quinze dias.")]),
]


def gravar(nome, dados):
    SAIDA.mkdir(parents=True, exist_ok=True)
    texto = json.dumps(dados, ensure_ascii=False, indent=1)
    (SAIDA / nome).write_text(texto + "\n", encoding="utf-8", newline="\n")
    print(f"{nome}: {len(dados)} itens, {len(texto) // 1024} KB")


def main():
    sorteio = random.Random(2027)
    pasta = RAIZ / "data/raw" / COLECAO
    manifesto = yaml.safe_load((pasta / "manifesto.yaml").read_text(encoding="utf-8"))["documentos"]
    trechos = json.loads((RAIZ / "data/processed" / COLECAO / "trechos.json").read_text(encoding="utf-8"))

    documentos, por_arquivo = [], {}
    for n, doc in enumerate(manifesto, 1):
        deste = [t for t in trechos if t["documento"] == doc["arquivo"]]
        por_arquivo[doc["arquivo"]] = (doc, deste)
        with pymupdf.open(pasta / doc["arquivo"]) as pdf:
            paginas = len(pdf)
        baixado = doc["baixado_em"]
        documentos.append({
            "id": f"doc-{n}", "colecao_id": "col-1", "titulo": doc["titulo"], "arquivo": doc["arquivo"],
            "fonte_url": doc["fonte_url"],
            "baixado_em": baixado.isoformat() if isinstance(baixado, date) else baixado,
            "paginas": paginas, "trechos": len(deste), "status": "indexado", "erro": None})
    ids = {d["arquivo"]: d["id"] for d in documentos}
    lista_trechos = [
        {"documento_id": ids[t["documento"]], "posicao": t["posicao"], "pagina": t["pagina"],
         "pagina_fim": t["pagina_fim"], "texto": t["texto"]} for t in trechos]

    modelos = []
    for id_, _, _, _, resposta, citacoes in MODELOS:
        fontes = []
        for arquivo, citado in citacoes:
            doc, deste = por_arquivo[arquivo]
            achado = next((t for t in deste if citado in t["texto"]), None)
            if achado is None:
                raise SystemExit(f"A citação de '{id_}' não existe em {arquivo}: {citado!r}")
            fontes.append({"documento": doc["titulo"], "pagina": achado["pagina"],
                           "pagina_fim": achado["pagina_fim"], "trecho": citado,
                           "url": f"{doc['fonte_url']}#page={achado['pagina']}"})
        modelos.append({"id": id_, "resposta": resposta, "fontes": fontes, "sem_resposta": not fontes})
    modelos2 = acrescentar_cliente2(documentos, lista_trechos, modelos)
    gravar("documentos.json", documentos)
    gravar("trechos.json", lista_trechos)
    gravar("modelos.json", modelos)

    conversas = sortear_conversas(sorteio, MODELOS, "cli-1", 11, 17)
    conversas += sortear_conversas(random.Random(7), modelos2, "cli-2", 5, 4)
    for n, conversa in enumerate(conversas, 1):
        conversa["id"] = f"conv-{n:04d}"
    gravar("conversas.json", conversas)
    gravar_contas()


def acrescentar_cliente2(documentos, lista_trechos, modelos):
    """Cliente 2, todo inventado: serve para testar o seletor de cliente e o isolamento."""
    saida = []
    for n, (titulo, itens) in enumerate(CLIENTE2, 1):
        url = f"https://example.com/escola/documento-{n}.pdf"
        documentos.append({"id": f"doc-c2-{n}", "colecao_id": "col-3", "titulo": titulo, "arquivo": f"documento-{n}.pdf",
                           "fonte_url": url, "baixado_em": "2026-11-10", "paginas": len(itens), "trechos": len(itens),
                           "status": "indexado", "erro": None})
        for i, (id_, peso, positiva, perguntas, resposta) in enumerate(itens):
            lista_trechos.append({"documento_id": f"doc-c2-{n}", "posicao": i, "pagina": i + 1, "pagina_fim": i + 1, "texto": resposta})
            modelos.append({"id": id_, "resposta": resposta, "sem_resposta": False, "fontes": [
                {"documento": titulo, "pagina": i + 1, "pagina_fim": i + 1, "trecho": resposta, "url": f"{url}#page={i + 1}"}]})
            saida.append((id_, peso, positiva, perguntas, resposta, []))
    resposta = "Não encontrei essa informação nos documentos da escola. Fale com a secretaria."
    modelos.append({"id": "c2-sr", "resposta": resposta, "sem_resposta": True, "fontes": []})
    saida.append(("c2-sr", 3, .1, ["Tem aula aos domingos?", "Vocês dão aula de mandarim?"], resposta, []))
    return saida


def sortear_conversas(sorteio, lista, cliente_id, base, crescimento):
    conversas = []
    pesos = [m[1] for m in lista]
    for dias_atras in range(DIAS - 1, -1, -1):
        avanco = (DIAS - 1 - dias_atras) / (DIAS - 1)
        # O movimento cresce ao se aproximar da prova e oscila ao longo da semana.
        quantidade = round((base + crescimento * avanco) * (1 + .28 * math.sin(dias_atras * 2 * math.pi / 7)) + sorteio.gauss(0, 2))
        do_dia = []
        for _ in range(max(4, quantidade)):
            modelo = sorteio.choices(lista, pesos)[0]
            entrada = int(sorteio.gauss(3550, 220))
            saida = int(len(modelo[4]) / 3.6 + sorteio.gauss(60, 15))
            util = sorteio.random() < modelo[2] if sorteio.random() < .36 else None
            do_dia.append({
                "cliente_id": cliente_id, "modelo": modelo[0], "pergunta": sorteio.choice(modelo[3]), "dias_atras": dias_atras,
                "minuto": min(1439, max(0, int(sorteio.gauss(15 * 60, 240)))),
                "tokens_entrada": entrada, "tokens_saida": saida,
                "custo_brl": round(entrada * CUSTO_ENTRADA + saida * CUSTO_SAIDA, 4),
                # O tempo melhora um pouco no período recente.
                "tempo_ms": int(max(900, sorteio.gauss(2500 - 300 * avanco, 420))), "util": util})
        conversas += sorted(do_dia, key=lambda c: c["minuto"])
    return conversas


def gravar_contas():
    gravar("colecoes.json", [
        {"id": "col-1", "cliente_id": "cli-1", "nome": COLECAO, "tipo": "mutavel",
         "atualizada_em": "2026-11-26T16:40:00-03:00", "status": "indexado"},
        {"id": "col-2", "cliente_id": "cli-1", "nome": "fatec-indaiatuba-institucional", "tipo": "estavel",
         "atualizada_em": None, "status": "pendente"},
        {"id": "col-3", "cliente_id": "cli-2", "nome": "cursos-2027", "tipo": "mutavel",
         "atualizada_em": "2026-11-10T09:15:00-03:00", "status": "indexado"}])
    gravar("clientes.json", [
        {"id": "cli-1", "nome": "Vestibular Fatec Indaiatuba", "slug": "vestibular-fatec-indaiatuba"},
        {"id": "cli-2", "nome": "Escola de Idiomas Exemplo", "slug": "escola-idiomas-exemplo"}])
    gravar("assistentes.json", [
        {"slug": "vestibular-fatec-indaiatuba", "cliente_id": "cli-1", "config": {
            "nome": "Assistente do Vestibular",
            "boas_vindas": "Olá! Respondo dúvidas sobre o Vestibular com base nos documentos oficiais.",
            "perguntas_sugeridas": ["Que dia é a prova?", "Qual o valor da taxa de inscrição?", "Quais documentos preciso para a matrícula?"],
            "sem_resposta": SEM_RESPOSTA,
            "cores": {"primaria": "#0b5d66", "destaque": "#ffe27a"},
            "colecoes": [COLECAO, "fatec-indaiatuba-institucional"]}},
        {"slug": "escola-idiomas-exemplo", "cliente_id": "cli-2", "config": {
            "nome": "Assistente da Escola",
            "boas_vindas": "Oi! Pergunte sobre turmas, valores e regras da escola.",
            "perguntas_sugeridas": ["Quanto custa o curso?", "Quantas faltas posso ter?"],
            "sem_resposta": "Não encontrei essa informação nos documentos da escola. Fale com a secretaria.",
            "cores": {"primaria": "#5b3a8c", "destaque": "#ffd0a8"},
            "colecoes": ["cursos-2027"]}}])
    gravar("usuarios.json", [
        {"papel": "plataforma", "cliente_id": None, "nome": "Pessoa da Plataforma", "email": "plataforma@exemplo.com"},
        {"papel": "admin", "cliente_id": "cli-1", "nome": "Pessoa Administradora", "email": "admin@exemplo.com"},
        {"papel": "leitura", "cliente_id": "cli-1", "nome": "Pessoa de Consulta", "email": "leitura@exemplo.com"}])


if __name__ == "__main__":
    main()
