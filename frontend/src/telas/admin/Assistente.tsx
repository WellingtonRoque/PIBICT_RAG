import { Plus, X } from 'lucide-react'
import { useEffect, useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { api, type Colecao, type ConfigAssistente } from '@/api'
import { Cabecalho } from '@/components/Cabecalho'
import { Campo } from '@/components/Campo'
import { EscolhaAssistente } from '@/components/EscolhaAssistente'
import { Resultado } from '@/components/Estados'
import { JanelaChat, type Mensagem } from '@/components/JanelaChat'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { marcarAlteracoes } from '@/lib/alteracoes'
import { corValida } from '@/lib/cores'
import { plural } from '@/lib/formatos'
import { useSessao } from '@/lib/sessao'
import { useConsulta } from '@/lib/useConsulta'

const MAX_SUGERIDAS = 6

export default function Assistente() {
  return (
    <>
      <Cabecalho titulo="Assistente" descricao="Como o assistente se apresenta e o que ele consulta." />
      <EscolhaAssistente>{(slug) => <Carregar key={slug} slug={slug} />}</EscolhaAssistente>
    </>
  )
}

function Carregar({ slug }: { slug: string }) {
  const consulta = useConsulta(async () => {
    const [config, colecoes] = await Promise.all([api.assistente(slug), api.colecoes()])
    return { config, colecoes }
  }, slug)
  return (
    <Resultado consulta={consulta} linhas={8}>
      {({ config, colecoes }) => <Formulario slug={slug} inicial={config} colecoes={colecoes} />}
    </Resultado>
  )
}

type Erros = Partial<Record<'nome' | 'boas_vindas' | 'sem_resposta' | 'primaria' | 'destaque' | 'colecoes' | 'geral', string>>

function validar(c: ConfigAssistente): Erros {
  const e: Erros = {}
  if (!c.nome.trim()) e.nome = 'Informe o nome.'
  if (!c.boas_vindas.trim()) e.boas_vindas = 'Escreva a mensagem de boas-vindas.'
  if (!c.sem_resposta.trim()) e.sem_resposta = 'Escreva a mensagem com o contato.'
  if (!corValida(c.cores.primaria)) e.primaria = 'Use o formato #rrggbb.'
  if (!corValida(c.cores.destaque)) e.destaque = 'Use o formato #rrggbb.'
  if (c.colecoes.length === 0) e.colecoes = 'Escolha pelo menos uma coleção.'
  return e
}

interface Props {
  slug: string
  inicial: ConfigAssistente
  colecoes: Colecao[]
}

function Formulario({ slug, inicial, colecoes }: Props) {
  const { podeEditar } = useSessao()
  const [salvo, setSalvo] = useState(inicial)
  const [config, setConfig] = useState(inicial)
  const [erros, setErros] = useState<Erros>({})
  const [salvando, setSalvando] = useState(false)
  const [aviso, setAviso] = useState('')
  const alterado = JSON.stringify(config) !== JSON.stringify(salvo)

  // Avisa o Layout (outra tela, outro cliente, sair) e o navegador (fechar ou recarregar a aba).
  useEffect(() => {
    if (!alterado) return
    marcarAlteracoes(true)
    const avisar = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', avisar)
    return () => {
      marcarAlteracoes(false)
      window.removeEventListener('beforeunload', avisar)
    }
  }, [alterado])

  function mudar(parte: Partial<ConfigAssistente>) {
    setAviso('')
    setConfig((c) => ({ ...c, ...parte }))
  }

  function mudarSugerida(posicao: number, texto: string) {
    mudar({ perguntas_sugeridas: config.perguntas_sugeridas.map((p, i) => (i === posicao ? texto : p)) })
  }

  async function salvar(e: FormEvent) {
    e.preventDefault()
    const achados = validar(config)
    setErros(achados)
    if (Object.keys(achados).length > 0) {
      setAviso('Corrija os campos marcados antes de salvar.')
      return
    }
    setSalvando(true)
    try {
      const limpo = {
        ...config,
        nome: config.nome.trim(),
        perguntas_sugeridas: config.perguntas_sugeridas.map((p) => p.trim()).filter(Boolean),
      }
      const novo = await api.salvarAssistente(slug, limpo)
      setSalvo(novo)
      setConfig(novo)
      setAviso('Configuração salva.')
    } catch (falha) {
      setErros({ geral: (falha as Error).message })
    } finally {
      setSalvando(false)
    }
  }

  return (
    <div className="grid gap-7 xl:grid-cols-[minmax(0,1fr)_380px]">
      <form onSubmit={salvar} noValidate className="min-w-0">
        {/* fieldset disabled bloqueia todos os campos de uma vez (papel Leitura ou durante o envio). */}
        <fieldset disabled={!podeEditar || salvando} className="max-w-2xl min-w-0 space-y-5">
          <legend className="sr-only">Configuração do assistente</legend>
          {!podeEditar && <p className="text-sm text-muted-foreground">Seu papel permite só consultar esta configuração.</p>}
          <Campo rotulo="Nome" erro={erros.nome}>
            {(a) => <Input {...a} maxLength={80} value={config.nome} onChange={(e) => mudar({ nome: e.target.value })} />}
          </Campo>
          <Campo rotulo="Mensagem de boas-vindas" erro={erros.boas_vindas}>
            {(a) => <Textarea {...a} maxLength={400} value={config.boas_vindas} onChange={(e) => mudar({ boas_vindas: e.target.value })} />}
          </Campo>
          <fieldset className="space-y-2">
            <legend className="mb-1 text-sm font-medium">Perguntas sugeridas <span className="font-normal text-muted-foreground">(até {MAX_SUGERIDAS})</span></legend>
            {config.perguntas_sugeridas.map((p, i) => (
              <div key={i} className="flex gap-2">
                <Input aria-label={`Pergunta sugerida ${i + 1}`} maxLength={120} value={p} onChange={(e) => mudarSugerida(i, e.target.value)} />
                {podeEditar && (
                  <Button type="button" variant="ghost" size="icon" aria-label={`Remover pergunta sugerida ${i + 1}`} onClick={() => mudar({ perguntas_sugeridas: config.perguntas_sugeridas.filter((_, j) => j !== i) })}>
                    <X aria-hidden />
                  </Button>
                )}
              </div>
            ))}
            {podeEditar && config.perguntas_sugeridas.length < MAX_SUGERIDAS && (
              <Button type="button" variant="outline" size="sm" onClick={() => mudar({ perguntas_sugeridas: [...config.perguntas_sugeridas, ''] })}>
                <Plus aria-hidden /> Adicionar pergunta
              </Button>
            )}
          </fieldset>
          <Campo rotulo="Mensagem de “sem resposta”" ajuda="Aparece quando os documentos não respondem. Inclua um contato." erro={erros.sem_resposta}>
            {(a) => <Textarea {...a} maxLength={400} value={config.sem_resposta} onChange={(e) => mudar({ sem_resposta: e.target.value })} />}
          </Campo>
          <div className="grid gap-4 sm:grid-cols-2">
            <CampoCor rotulo="Cor principal" ajuda="Topo do chat e perguntas do usuário." valor={config.cores.primaria} erro={erros.primaria} mudar={(primaria) => mudar({ cores: { ...config.cores, primaria } })} />
            <CampoCor rotulo="Cor de destaque" ajuda="Marca-texto dos trechos citados." valor={config.cores.destaque} erro={erros.destaque} mudar={(destaque) => mudar({ cores: { ...config.cores, destaque } })} />
          </div>
          <fieldset aria-describedby={erros.colecoes ? 'erro-colecoes' : undefined}>
            <legend className="mb-1 text-sm font-medium">Coleções consultadas</legend>
            {colecoes.length === 0 && (
              <p className="text-sm text-muted-foreground">
                Nenhuma coleção ainda. <Link to="/admin/colecoes" className="text-primary underline underline-offset-2">Ir para a Base de conhecimento</Link>
              </p>
            )}
            {colecoes.map((c) => (
              <label key={c.id} className="flex items-start gap-2 py-1 text-sm">
                <input
                  type="checkbox"
                  className="mt-1 size-4 accent-primary"
                  checked={config.colecoes.includes(c.nome)}
                  onChange={(e) => mudar({ colecoes: e.target.checked ? [...config.colecoes, c.nome] : config.colecoes.filter((n) => n !== c.nome) })}
                />
                <span className="min-w-0 break-words">
                  {c.nome} <span className="text-muted-foreground">({plural(c.documentos, 'documento', 'documentos')})</span>
                </span>
              </label>
            ))}
            {erros.colecoes && <p id="erro-colecoes" className="text-xs font-medium text-destructive">{erros.colecoes}</p>}
          </fieldset>
        </fieldset>
        {podeEditar && (
          <div className="sticky bottom-0 mt-5 flex max-w-2xl flex-wrap items-center gap-3 border-t bg-background py-3">
            <Button type="submit" disabled={!alterado || salvando}>{salvando ? 'Salvando…' : 'Salvar'}</Button>
            <Button type="button" variant="outline" disabled={!alterado || salvando} onClick={() => { setConfig(salvo); setErros({}); setAviso('') }}>Descartar</Button>
            <p role="status" className="text-sm text-muted-foreground">{aviso || (alterado ? 'Alterações não salvas.' : '')}</p>
            <p role="alert" className="text-sm font-medium text-destructive empty:hidden">{erros.geral}</p>
          </div>
        )}
      </form>

      <section aria-label="Pré-visualização" className="min-w-0">
        <h2 className="mb-2 text-lg">Pré-visualização</h2>
        {/* inert: só para olhar; não recebe foco nem clique. */}
        <div inert className="xl:sticky xl:top-4">
          <JanelaChat previa config={paraVisualizar(config, salvo)} mensagens={exemplo(config)} />
        </div>
      </section>
    </div>
  )
}

/** Enquanto a cor está sendo digitada (ex.: "#0b"), mantém a última salva. */
function paraVisualizar(config: ConfigAssistente, salvo: ConfigAssistente): ConfigAssistente {
  return {
    ...config,
    cores: {
      primaria: corValida(config.cores.primaria) ? config.cores.primaria : salvo.cores.primaria,
      destaque: corValida(config.cores.destaque) ? config.cores.destaque : salvo.cores.destaque,
    },
  }
}

function exemplo(config: ConfigAssistente): Mensagem[] {
  const pronta = { estado: 'pronta' as const }
  return [
    { id: 1, autor: 'usuario', texto: 'Pergunta de exemplo', ...pronta },
    {
      id: 2, autor: 'assistente', texto: 'Resposta de exemplo, com o trecho oficial citado.', ...pronta,
      fontes: [{ documento: 'Documento de exemplo', pagina: 8, pagina_fim: 9, trecho: 'Trecho do documento oficial usado na resposta.', url: '#' }],
    },
    { id: 3, autor: 'usuario', texto: 'Pergunta sem resposta nos documentos', ...pronta },
    { id: 4, autor: 'assistente', texto: config.sem_resposta, ...pronta },
  ]
}

interface PropsCor {
  rotulo: string
  ajuda: string
  valor: string
  erro?: string
  mudar: (cor: string) => void
}

function CampoCor({ rotulo, ajuda, valor, erro, mudar }: PropsCor) {
  return (
    <Campo rotulo={rotulo} ajuda={ajuda} erro={erro}>
      {(a) => (
        <div className="flex gap-2">
          <input
            type="color"
            aria-label={`Escolher ${rotulo.toLowerCase()}`}
            className="h-9 w-12 shrink-0 rounded-lg border border-input bg-background p-1"
            value={corValida(valor) ? valor : '#000000'}
            onChange={(e) => mudar(e.target.value)}
          />
          <Input {...a} spellCheck={false} maxLength={7} value={valor} onChange={(e) => mudar(e.target.value.trim())} />
        </div>
      )}
    </Campo>
  )
}
