import { Search, ThumbsDown, ThumbsUp } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { api, type ConversaResumo } from '@/api'
import { Cabecalho } from '@/components/Cabecalho'
import { Campo, Selecao } from '@/components/Campo'
import { Citacao } from '@/components/Citacao'
import { Resultado, Vazio } from '@/components/Estados'
import { Etiqueta } from '@/components/Etiqueta'
import { FiltroPeriodo } from '@/components/FiltroPeriodo'
import { Paginacao, Tabela, type Coluna } from '@/components/Tabela'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { dataHora, dinheiroFino, numero, plural, segundos } from '@/lib/formatos'
import { useSessao } from '@/lib/sessao'
import { useConsulta } from '@/lib/useConsulta'
import { useParametros } from '@/lib/useParametros'
import { usePeriodo } from '@/lib/usePeriodo'

export default function Conversas() {
  const { veCusto } = useSessao()
  const { periodo, mudar: mudarPeriodo } = usePeriodo()
  // Filtros, página e conversa aberta ficam na URL: dá para voltar, recarregar e mandar o link.
  const { busca, mudar, pagina } = useParametros()
  const valorFiltro = busca.get('filtro')
  const filtro = valorFiltro === 'sem_resposta' || valorFiltro === 'negativas' ? valorFiltro : undefined
  const termo = busca.get('busca') ?? ''
  const aberta = busca.get('id')
  const filtrado = Boolean(filtro || termo)

  const consulta = useConsulta(
    () => api.conversas({ ...periodo, filtro, busca: termo, pagina }),
    JSON.stringify([periodo, filtro, termo, pagina]),
  )

  const limpar = () => mudar({ filtro: null, busca: null, pagina: null })

  const colunas: Coluna<ConversaResumo>[] = [
    { titulo: 'Data', classe: 'whitespace-nowrap', celula: (c) => dataHora(c.data_hora) },
    {
      titulo: 'Pergunta',
      classe: 'min-w-72',
      celula: (c) => (
        <>
          <button type="button" className="text-left font-semibold underline-offset-4 hover:underline" onClick={() => mudar({ id: c.id })}>
            {c.pergunta}
          </button>
          <p className="text-xs text-muted-foreground">{c.resposta_resumo}</p>
        </>
      ),
    },
    { titulo: 'Situação', celula: (c) => <Etiqueta conversa={c} /> },
    { titulo: 'Tokens', numerica: true, celula: (c) => numero(c.tokens) },
    ...(veCusto ? [{ titulo: 'Custo', numerica: true, celula: (c: ConversaResumo) => dinheiroFino(c.custo_brl ?? 0) }] : []),
    { titulo: 'Tempo', numerica: true, celula: (c) => segundos(c.tempo_ms) },
  ]

  return (
    <>
      <Cabecalho titulo="Conversas" acoes={<FiltroPeriodo periodo={periodo} mudar={mudarPeriodo} />} />
      <div className="mb-4 flex flex-wrap items-end gap-2">
        <Campo rotulo="Mostrar">
          {(a) => (
            <Selecao {...a} value={filtro ?? ''} onChange={(e) => mudar({ filtro: e.target.value, pagina: null })}>
              <option value="">Todas</option>
              <option value="sem_resposta">Sem resposta</option>
              <option value="negativas">Avaliação negativa</option>
            </Selecao>
          )}
        </Campo>
        {/* A chave refaz o campo quando a busca muda por fora (voltar, limpar filtros). */}
        <Busca key={termo} inicial={termo} buscar={(novo) => mudar({ busca: novo, pagina: null })} />
        {filtrado && <Button variant="ghost" onClick={limpar}>Limpar filtros</Button>}
      </div>

      <Resultado consulta={consulta} linhas={10}>
        {(lista) =>
          lista.total === 0 ? (
            filtrado ? (
              <Vazio titulo="Nenhuma conversa com esses filtros" texto="Mude a busca, o filtro ou o período." acao={<Button onClick={limpar}>Limpar filtros</Button>} />
            ) : (
              <Vazio titulo="Nenhuma conversa neste período" texto="As perguntas feitas ao assistente aparecem aqui. Escolha outro período." />
            )
          ) : lista.itens.length === 0 ? (
            <Vazio titulo="Esta página não existe" texto="A lista tem menos páginas." acao={<Button onClick={() => mudar({ pagina: null })}>Ir para a primeira</Button>} />
          ) : (
            <>
              <p role="status" className="mb-2 text-sm text-muted-foreground">{plural(lista.total, 'conversa', 'conversas')}</p>
              <Tabela legenda="Conversas" colunas={colunas} itens={lista.itens} chave={(c) => c.id} />
              <Paginacao pagina={lista.pagina} porPagina={lista.por_pagina} total={lista.total} mudar={(p) => mudar({ pagina: String(p) })} />
            </>
          )
        }
      </Resultado>

      <Dialog open={aberta !== null} onOpenChange={(a) => !a && mudar({ id: null })}>
        <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-2xl">
          {aberta !== null && <Detalhe id={aberta} />}
        </DialogContent>
      </Dialog>
    </>
  )
}

function Busca({ inicial, buscar }: { inicial: string; buscar: (termo: string) => void }) {
  const [texto, setTexto] = useState(inicial)
  function enviar(e: FormEvent) {
    e.preventDefault()
    buscar(texto.trim())
  }
  return (
    <form role="search" onSubmit={enviar} className="flex min-w-0 flex-[1_1_240px] items-end gap-2 sm:max-w-md">
      <div className="min-w-0 flex-1">
        <Campo rotulo="Buscar na pergunta ou na resposta">
          {(a) => <Input {...a} type="search" value={texto} onChange={(e) => setTexto(e.target.value)} />}
        </Campo>
      </div>
      <Button type="submit" variant="outline"><Search aria-hidden /> Buscar</Button>
    </form>
  )
}

function Detalhe({ id }: { id: string }) {
  const { veCusto } = useSessao()
  const consulta = useConsulta(() => api.conversa(id), id)
  const conversa = consulta.dados
  return (
    <>
      <DialogHeader>
        <DialogTitle className="pr-8 text-lg leading-snug">{conversa?.pergunta ?? 'Conversa'}</DialogTitle>
        <DialogDescription>{conversa ? dataHora(conversa.data_hora) : 'Detalhe da conversa'}</DialogDescription>
      </DialogHeader>
      <Resultado consulta={consulta}>
        {(c) => (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
              <Etiqueta conversa={c} />
              <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                {c.util === null ? 'Sem avaliação' : c.util ? <><ThumbsUp aria-hidden className="size-3.5" /> Avaliada como útil</> : <><ThumbsDown aria-hidden className="size-3.5" /> Avaliada como não útil</>}
              </span>
            </div>
            <section>
              <h3 className="text-sm">Resposta</h3>
              <p className="mt-1 max-w-[70ch] text-base whitespace-pre-line">{c.resposta}</p>
            </section>
            <section>
              <h3 className="text-sm">Fontes citadas</h3>
              {c.fontes.length === 0 ? (
                <p className="mt-1 text-sm text-muted-foreground">Nenhuma: os documentos não traziam a resposta.</p>
              ) : (
                <div className="mt-2 space-y-3">
                  {c.fontes.map((f) => <Citacao key={`${f.url}|${f.trecho}`} fonte={f} />)}
                </div>
              )}
            </section>
            <dl className="flex flex-wrap gap-x-8 gap-y-2 border-t pt-3 text-sm">
              <Dado rotulo="Tokens" valor={numero(c.tokens)} />
              {veCusto && <Dado rotulo="Custo" valor={dinheiroFino(c.custo_brl ?? 0)} />}
              <Dado rotulo="Tempo" valor={segundos(c.tempo_ms)} />
            </dl>
          </div>
        )}
      </Resultado>
    </>
  )
}

function Dado({ rotulo, valor }: { rotulo: string; valor: string }) {
  return (
    <div>
      <dt className="text-xs text-muted-foreground">{rotulo}</dt>
      <dd className="font-semibold tabular-nums">{valor}</dd>
    </div>
  )
}
