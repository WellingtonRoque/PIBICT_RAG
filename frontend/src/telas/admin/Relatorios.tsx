import { Download } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { useSearchParams } from 'react-router'
import { api, type Periodo, type PerguntaAgrupada, type PontoSerie, type UsoDocumento } from '@/api'
import { Cabecalho } from '@/components/Cabecalho'
import { Resultado, Vazio } from '@/components/Estados'
import { FiltroPeriodo } from '@/components/FiltroPeriodo'
import { Paginacao, Tabela, type Coluna } from '@/components/Tabela'
import { Button } from '@/components/ui/button'
import { baixarCsv, montarCsv } from '@/lib/csv'
import { data, dataHora, dinheiro, dinheiroFino, hoje, numero, plural } from '@/lib/formatos'
import { useSessao } from '@/lib/sessao'
import { useConsulta } from '@/lib/useConsulta'
import { usePeriodo } from '@/lib/usePeriodo'

const ABAS = [
  { id: 'dia', texto: 'Por dia' },
  { id: 'documento', texto: 'Por documento' },
  { id: 'pergunta', texto: 'Por pergunta' },
]

export default function Relatorios() {
  const { periodo, mudar } = usePeriodo()
  const [busca, setBusca] = useSearchParams()
  const aba = ABAS.find((a) => a.id === busca.get('aba'))?.id ?? 'dia'

  function abrir(id: string) {
    setBusca((atual) => {
      const copia = new URLSearchParams(atual)
      copia.set('aba', id)
      copia.delete('pagina')
      return copia
    }, { replace: true })
  }

  return (
    <>
      <Cabecalho titulo="Relatórios" acoes={<FiltroPeriodo periodo={periodo} mudar={mudar} />} />
      <div role="group" aria-label="Tipo de relatório" className="mb-4 flex flex-wrap gap-1 border-b pb-2">
        {ABAS.map((a) => (
          <Button key={a.id} variant={a.id === aba ? 'secondary' : 'ghost'} aria-pressed={a.id === aba} onClick={() => abrir(a.id)}>
            {a.texto}
          </Button>
        ))}
      </div>
      {aba === 'dia' && <PorDia periodo={periodo} />}
      {aba === 'documento' && <PorDocumento periodo={periodo} />}
      {aba === 'pergunta' && <PorPergunta periodo={periodo} />}
    </>
  )
}

/** Linha acima da tabela: explicação à esquerda e botão de exportar à direita. */
function Barra({ texto, nome, gerar }: { texto: ReactNode; nome: string; gerar: () => Promise<string> }) {
  const [gerando, setGerando] = useState(false)
  const [erro, setErro] = useState('')

  async function exportar() {
    setErro('')
    setGerando(true)
    try {
      baixarCsv(nome, await gerar())
    } catch (falha) {
      setErro((falha as Error).message)
    } finally {
      setGerando(false)
    }
  }

  return (
    <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
      <p className="min-w-0 flex-[1_1_240px] text-sm text-muted-foreground">{texto}</p>
      <div className="flex flex-wrap items-center gap-3">
        <p role="alert" className="text-sm font-medium text-destructive empty:hidden">{erro}</p>
        <Button variant="outline" onClick={exportar} disabled={gerando}>
          <Download aria-hidden /> {gerando ? 'Gerando…' : 'Exportar CSV'}
        </Button>
      </div>
    </div>
  )
}

function nomeArquivo(tipo: string, p: Periodo) {
  return `relatorio-${tipo}-${p.inicio}_${p.fim}.csv`
}

const SEM_DADOS = (
  <Vazio titulo="Nenhuma pergunta neste período" texto="Escolha outro período para ver o relatório." />
)

function PorDia({ periodo }: { periodo: Periodo }) {
  const { veCusto } = useSessao()
  const consulta = useConsulta(() => api.serie(periodo), `${periodo.inicio}|${periodo.fim}`)
  const colunas: Coluna<PontoSerie>[] = [
    { titulo: 'Dia', classe: 'whitespace-nowrap', celula: (p) => `${data(p.data)}${p.data === hoje() ? ' (parcial)' : ''}` },
    { titulo: 'Perguntas', numerica: true, celula: (p) => numero(p.perguntas) },
    { titulo: 'Sem resposta', numerica: true, celula: (p) => numero(p.sem_resposta) },
    { titulo: 'Tokens de entrada', numerica: true, celula: (p) => numero(p.tokens_entrada) },
    { titulo: 'Tokens de saída', numerica: true, celula: (p) => numero(p.tokens_saida) },
  ]
  if (veCusto) colunas.push({ titulo: 'Custo', numerica: true, celula: (p) => dinheiro(p.custo_brl ?? 0) })

  return (
    <Resultado consulta={consulta} linhas={8}>
      {(serie) => {
        const total = serie.reduce((t, p) => t + p.perguntas, 0)
        if (total === 0) return SEM_DADOS
        return (
          <>
            <Barra
              texto={`${plural(total, 'pergunta', 'perguntas')} em ${plural(serie.length, 'dia', 'dias')}.`}
              nome={nomeArquivo('por-dia', periodo)}
              gerar={async () =>
                montarCsv(
                  ['Dia', 'Parcial', 'Perguntas', 'Sem resposta', 'Tokens de entrada', 'Tokens de saída', ...(veCusto ? ['Custo (R$)'] : [])],
                  serie.map((p) => [
                    data(p.data), p.data === hoje() ? 'sim' : 'não', p.perguntas, p.sem_resposta, p.tokens_entrada, p.tokens_saida,
                    ...(veCusto ? [arredondar(p.custo_brl)] : []),
                  ]),
                )
              }
            />
            <Tabela legenda="Uso por dia" colunas={colunas} itens={[...serie].reverse()} chave={(p) => p.data} />
          </>
        )
      }}
    </Resultado>
  )
}

function PorDocumento({ periodo }: { periodo: Periodo }) {
  const consulta = useConsulta(() => api.relatorioDocumentos(periodo), `${periodo.inicio}|${periodo.fim}`)
  const colunas: Coluna<UsoDocumento>[] = [
    {
      titulo: 'Documento',
      classe: 'min-w-64',
      celula: (d) => <>{d.titulo}{d.documento_id === null && <span className="text-muted-foreground"> (removido)</span>}</>,
    },
    { titulo: 'Citações', numerica: true, celula: (d) => numero(d.citacoes) },
    { titulo: 'Avaliações positivas', numerica: true, celula: (d) => numero(d.positivas) },
    { titulo: 'Avaliações negativas', numerica: true, celula: (d) => numero(d.negativas) },
  ]
  return (
    <Resultado consulta={consulta} linhas={8}>
      {(itens) =>
        itens.length === 0 ? (
          <Vazio titulo="Nenhum documento ainda" texto="Os documentos enviados na Base de conhecimento aparecem aqui." />
        ) : (
          <>
            <Barra
              texto="Quantas respostas citaram cada documento. Uma resposta pode citar mais de um."
              nome={nomeArquivo('por-documento', periodo)}
              gerar={async () =>
                montarCsv(
                  ['Documento', 'Citações', 'Avaliações positivas', 'Avaliações negativas'],
                  itens.map((d) => [d.titulo, d.citacoes, d.positivas, d.negativas]),
                )
              }
            />
            <Tabela legenda="Uso por documento" colunas={colunas} itens={itens} chave={(d) => d.documento_id ?? d.titulo} />
          </>
        )
      }
    </Resultado>
  )
}

function PorPergunta({ periodo }: { periodo: Periodo }) {
  const { veCusto } = useSessao()
  const [busca, setBusca] = useSearchParams()
  const pagina = Math.max(1, Math.floor(Number(busca.get('pagina'))) || 1)
  const consulta = useConsulta(
    () => api.relatorioPerguntas({ ...periodo, pagina }),
    `${periodo.inicio}|${periodo.fim}|${pagina}`,
  )
  const colunas: Coluna<PerguntaAgrupada>[] = [
    { titulo: 'Pergunta', classe: 'min-w-64', celula: (p) => p.pergunta },
    { titulo: 'Vezes', numerica: true, celula: (p) => numero(p.total) },
    { titulo: 'Sem resposta', numerica: true, celula: (p) => numero(p.sem_resposta) },
    { titulo: 'Positivas', numerica: true, celula: (p) => numero(p.positivas) },
    { titulo: 'Negativas', numerica: true, celula: (p) => numero(p.negativas) },
    { titulo: 'Tokens', numerica: true, celula: (p) => numero(p.tokens) },
    ...(veCusto ? [{ titulo: 'Custo', numerica: true, celula: (p: PerguntaAgrupada) => dinheiroFino(p.custo_brl ?? 0) }] : []),
    { titulo: 'Última vez', classe: 'whitespace-nowrap', celula: (p) => dataHora(p.ultima_em) },
  ]

  function irPara(nova: number) {
    setBusca((atual) => {
      const copia = new URLSearchParams(atual)
      copia.set('pagina', String(nova))
      return copia
    })
  }

  return (
    <Resultado consulta={consulta} linhas={8}>
      {(lista) =>
        lista.total === 0 ? (
          SEM_DADOS
        ) : (
          <>
            <Barra
              texto={`${plural(lista.total, 'pergunta diferente', 'perguntas diferentes')}, da mais para a menos frequente. O arquivo traz todas as páginas.`}
              nome={nomeArquivo('por-pergunta', periodo)}
              gerar={async () =>
                montarCsv(
                  ['Pergunta', 'Vezes', 'Sem resposta', 'Positivas', 'Negativas', 'Tokens', ...(veCusto ? ['Custo (R$)'] : []), 'Última vez'],
                  (await todasAsPerguntas(periodo)).map((p) => [
                    p.pergunta, p.total, p.sem_resposta, p.positivas, p.negativas, p.tokens,
                    ...(veCusto ? [arredondar(p.custo_brl)] : []),
                    dataHora(p.ultima_em),
                  ]),
                )
              }
            />
            <Tabela legenda="Uso por pergunta" colunas={colunas} itens={lista.itens} chave={(p) => p.pergunta} />
            <Paginacao pagina={lista.pagina} porPagina={lista.por_pagina} total={lista.total} mudar={irPara} />
          </>
        )
      }
    </Resultado>
  )
}

async function todasAsPerguntas(periodo: Periodo) {
  const itens: PerguntaAgrupada[] = []
  for (let pagina = 1; ; pagina++) {
    const lista = await api.relatorioPerguntas({ ...periodo, pagina })
    itens.push(...lista.itens)
    if (itens.length >= lista.total || lista.itens.length === 0) return itens
  }
}

/** Quatro casas evitam "0,06570000000000001" no arquivo. */
function arredondar(valor: number | null) {
  return valor === null ? null : Math.round(valor * 10_000) / 10_000
}
