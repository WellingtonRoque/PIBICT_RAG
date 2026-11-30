import { ArrowRight } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router'
import { api, type ConversaResumo, type Pagina, type PerguntaAgrupada, type Periodo, type Resumo } from '@/api'
import { Cabecalho } from '@/components/Cabecalho'
import { Resultado, Vazio } from '@/components/Estados'
import { Etiqueta } from '@/components/Etiqueta'
import { FiltroPeriodo, usePeriodo } from '@/components/FiltroPeriodo'
import { Grafico } from '@/components/Graficos'
import { FaixaMetricas, Metrica, type Variacao } from '@/components/Metricas'
import { Button } from '@/components/ui/button'
import {
  data,
  dataHora,
  diasNoPeriodo,
  dinheiro,
  dinheiroFino,
  numero,
  numeroCurto,
  percentual,
  periodoAnterior,
  plural,
  segundos,
  umaCasa,
} from '@/lib/formatos'
import { useSessao } from '@/lib/sessao'
import { useConsulta } from '@/lib/useConsulta'

export default function Painel() {
  const { periodo, mudar } = usePeriodo()
  const consulta = useConsulta(() => buscarTudo(periodo), `${periodo.inicio}|${periodo.fim}`)
  const anterior = periodoAnterior(periodo)
  const { veCusto } = useSessao()

  return (
    <>
      <Cabecalho
        titulo="Painel"
        descricao={`Variação em relação a ${data(anterior.inicio)} – ${data(anterior.fim)}`}
        acoes={<FiltroPeriodo periodo={periodo} mudar={mudar} />}
      />
      <Resultado consulta={consulta} linhas={10}>
        {({ atual, antes, serie, semResposta, recentes, temDocumentos }) =>
          atual.perguntas === 0 ? (
            <PainelVazio temDocumentos={temDocumentos} />
          ) : (
            <div className="space-y-7">
              <Numeros atual={atual} antes={antes} dias={diasNoPeriodo(periodo)} />
              <div className="grid gap-7 xl:grid-cols-2">
                <Grafico
                  titulo="Perguntas por dia"
                  tipo="colunas"
                  cor="--grafico-perguntas"
                  pontos={serie.map((p) => ({ data: p.data, valor: p.perguntas }))}
                  formatar={numero}
                />
                {veCusto ? (
                  <Grafico
                    titulo="Custo por dia"
                    tipo="linha"
                    cor="--grafico-custo"
                    pontos={serie.map((p) => ({ data: p.data, valor: p.custo_brl ?? 0 }))}
                    formatar={dinheiro}
                  />
                ) : (
                  <Grafico
                    titulo="Tokens por dia"
                    tipo="linha"
                    cor="--grafico-tokens"
                    pontos={serie.map((p) => ({ data: p.data, valor: p.tokens_entrada + p.tokens_saida }))}
                    formatar={numeroCurto}
                  />
                )}
              </div>
              <Perguntas
                periodo={periodo}
                recentes={recentes}
                semResposta={semResposta}
                totalSemResposta={Math.round(atual.taxa_sem_resposta * atual.perguntas)}
              />
            </div>
          )
        }
      </Resultado>
    </>
  )
}

async function buscarTudo(periodo: Periodo) {
  // Promise.all faz as buscas ao mesmo tempo e espera todas.
  const [atual, antes, serie, semResposta, recentes, colecoes] = await Promise.all([
    api.resumo(periodo),
    api.resumo(periodoAnterior(periodo)),
    api.serie(periodo),
    api.relatorioPerguntas({ ...periodo, filtro: 'sem_resposta' }),
    api.conversas(periodo),
    api.colecoes(),
  ])
  return { atual, antes, serie, semResposta, recentes, temDocumentos: colecoes.some((c) => c.documentos > 0) }
}

function linkConversas(periodo: Periodo, filtro?: string) {
  return `/admin/conversas?${new URLSearchParams({ ...(filtro && { filtro }), ...periodo })}`
}

function PainelVazio({ temDocumentos }: { temDocumentos: boolean }) {
  return temDocumentos ? (
    <Vazio
      titulo="Nenhuma pergunta neste período"
      texto="Escolha outro período ou faça uma pergunta de teste ao assistente."
      acao={<Button asChild><Link to="/admin/testar">Testar o assistente</Link></Button>}
    />
  ) : (
    <Vazio
      titulo="Comece pela base de conhecimento"
      texto="O assistente responde só com base nos documentos oficiais. Depois do primeiro envio, as perguntas aparecem aqui."
      acao={<Button asChild><Link to="/admin/colecoes">Envie o primeiro documento</Link></Button>}
    />
  )
}

/** Diferença percentual; null quando não há período anterior com perguntas. */
function comparar(agora: number, antes: Resumo, valorAntes: number, bom?: 'subir' | 'descer'): Variacao | null {
  if (antes.perguntas === 0 || valorAntes === 0) return null
  const fracao = agora / valorAntes - 1
  const texto = `${fracao > 0 ? '+' : ''}${percentual(fracao)}`
  // Mudança menor que 1% aparece, mas sem cor de boa ou ruim.
  return montarVariacao(Math.abs(fracao) < 0.0005 ? 0 : fracao, texto, Math.abs(fracao) < 0.01 ? undefined : bom)
}

/** Para taxas a diferença é em pontos percentuais (de 8% para 9% = +1 p.p.). */
function compararTaxa(agora: number | null, antes: Resumo, valorAntes: number | null, bom: 'subir' | 'descer') {
  if (antes.perguntas === 0 || agora === null || valorAntes === null) return null
  const pontos = (agora - valorAntes) * 100
  const texto = `${pontos > 0 ? '+' : ''}${umaCasa(pontos)} p.p.`
  return montarVariacao(Math.abs(pontos) < 0.05 ? 0 : pontos, texto, Math.abs(pontos) < 0.5 ? undefined : bom)
}

function montarVariacao(diferenca: number, texto: string, bom?: 'subir' | 'descer'): Variacao {
  if (diferenca === 0) return { texto: 'sem mudança', direcao: 'igual' }
  const subiu = diferenca > 0
  return {
    texto,
    direcao: subiu ? 'subiu' : 'desceu',
    avaliacao: bom && ((bom === 'subir') === subiu ? 'boa' : 'ruim'),
  }
}

function Numeros({ atual, antes, dias }: { atual: Resumo; antes: Resumo; dias: number }) {
  const tokens = atual.tokens_entrada + atual.tokens_saida
  const custo = atual.custo_brl // null para quem não vê custo
  const custoAntes = antes.custo_brl ?? 0
  return (
    <FaixaMetricas>
      <Metrica
        rotulo="Perguntas"
        valor={numero(atual.perguntas)}
        detalhe={`${umaCasa(atual.perguntas / dias)} por dia`}
        ajuda="Quantas perguntas os usuários fizeram ao assistente no período."
        variacao={comparar(atual.perguntas, antes, antes.perguntas)}
      />
      <Metrica
        rotulo="Tokens"
        valor={numeroCurto(tokens)}
        detalhe={`${numeroCurto(atual.tokens_entrada)} entrada, ${numeroCurto(atual.tokens_saida)} saída`}
        ajuda="Pedaços de texto lidos (entrada: pergunta e trechos) e escritos (saída: resposta) pelo modelo. O custo depende deles."
        variacao={comparar(tokens, antes, antes.tokens_entrada + antes.tokens_saida)}
      />
      {custo !== null && (
      <>
      <Metrica
        rotulo="Custo"
        valor={dinheiro(custo)}
        ajuda="Custo estimado do modelo de linguagem no período, em reais, pela cotação registrada no sistema."
        variacao={comparar(custo, antes, custoAntes)}
      />
      <Metrica
        rotulo="Custo por pergunta"
        valor={dinheiroFino(custo / atual.perguntas)}
        ajuda="Custo do período dividido pelo número de perguntas. Mostra se cada resposta está ficando mais cara ou mais barata."
        variacao={comparar(custo / atual.perguntas, antes, antes.perguntas ? custoAntes / antes.perguntas : 0, 'descer')}
      />
      </>
      )}
      <Metrica
        rotulo="Tempo médio"
        valor={segundos(atual.tempo_medio_ms)}
        ajuda="Tempo médio entre a pergunta e o fim da resposta."
        variacao={comparar(atual.tempo_medio_ms, antes, antes.tempo_medio_ms, 'descer')}
      />
      <Metrica
        rotulo="Sem resposta"
        valor={percentual(atual.taxa_sem_resposta)}
        detalhe={plural(Math.round(atual.taxa_sem_resposta * atual.perguntas), 'pergunta', 'perguntas')}
        ajuda="Parte das perguntas em que o assistente não encontrou a resposta nos documentos. Indica o que falta na base de conhecimento."
        variacao={compararTaxa(atual.taxa_sem_resposta, antes, antes.taxa_sem_resposta, 'descer')}
      />
      <Metrica
        rotulo="Satisfação"
        valor={atual.satisfacao === null ? '—' : percentual(atual.satisfacao)}
        detalhe={atual.satisfacao === null ? 'nenhuma avaliação' : undefined}
        ajuda="Avaliações positivas divididas pelo total de avaliações. Perguntas não avaliadas não entram na conta."
        variacao={compararTaxa(atual.satisfacao, antes, antes.satisfacao, 'subir')}
      />
    </FaixaMetricas>
  )
}

interface PropsPerguntas {
  periodo: Periodo
  recentes: Pagina<ConversaResumo>
  semResposta: Pagina<PerguntaAgrupada>
  totalSemResposta: number
}

const VISIVEIS = 8

function Perguntas({ periodo, recentes, semResposta, totalSemResposta }: PropsPerguntas) {
  const [soSemResposta, setSoSemResposta] = useState(false)
  const filtrando = soSemResposta && totalSemResposta > 0
  return (
    <section aria-labelledby="perguntas">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="perguntas" className="text-lg">Perguntas</h2>
        <div role="group" aria-label="Filtrar perguntas" className="flex flex-wrap gap-1">
          <Button variant={filtrando ? 'ghost' : 'secondary'} aria-pressed={!filtrando} onClick={() => setSoSemResposta(false)}>
            Recentes
          </Button>
          <Button
            variant={filtrando ? 'secondary' : 'ghost'}
            aria-pressed={filtrando}
            disabled={totalSemResposta === 0}
            onClick={() => setSoSemResposta(true)}
          >
            Sem resposta ({numero(totalSemResposta)})
          </Button>
        </div>
      </div>
      {filtrando && (
        <p className="text-xs text-muted-foreground">
          {plural(semResposta.total, 'pergunta diferente', 'perguntas diferentes')}, da mais para a menos frequente
        </p>
      )}
      <ul className="mt-2 border-t">
        {filtrando
          ? semResposta.itens.slice(0, VISIVEIS).map((p) => (
              <li key={p.pergunta} className="flex flex-wrap items-baseline gap-x-4 border-b py-2">
                <span className="min-w-0 flex-[1_1_260px] break-words">{p.pergunta}</span>
                <Etiqueta conversa={{ sem_resposta: true, util: null }} />
                <span className="text-right text-sm font-semibold whitespace-nowrap tabular-nums sm:w-20">{plural(p.total, 'vez', 'vezes')}</span>
              </li>
            ))
          : recentes.itens.slice(0, VISIVEIS).map((c) => (
              <li key={c.id} className="flex flex-wrap items-baseline gap-x-4 border-b py-2">
                <span className="min-w-0 flex-[1_1_260px] break-words">{c.pergunta}</span>
                <span className="sm:w-40"><Etiqueta conversa={c} /></span>
                <span className="text-right text-xs whitespace-nowrap text-muted-foreground sm:w-32">{dataHora(c.data_hora)}</span>
              </li>
            ))}
      </ul>
      <Link
        to={linkConversas(periodo, filtrando ? 'sem_resposta' : undefined)}
        className="mt-3 inline-flex items-center gap-1 text-sm font-semibold text-primary underline-offset-4 hover:underline"
      >
        {filtrando ? 'Ver conversas sem resposta' : 'Ver todas as conversas'} <ArrowRight aria-hidden className="size-4" />
      </Link>
    </section>
  )
}
