import { ArrowLeft, ExternalLink, FileUp, Plus, RefreshCw, Trash2, X } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Link, useParams, useSearchParams } from 'react-router'
import { api, type Colecao as TipoColecao, type Documento } from '@/api'
import { Andamento } from '@/components/Andamento'
import { Cabecalho } from '@/components/Cabecalho'
import { Campo } from '@/components/Campo'
import { EnvioArquivo } from '@/components/EnvioArquivo'
import { Resultado, Vazio } from '@/components/Estados'
import { Situacao } from '@/components/Situacao'
import { Paginacao, Tabela, type Coluna } from '@/components/Tabela'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { data, hoje, numero, paginas, plural } from '@/lib/formatos'
import { useSessao } from '@/lib/sessao'
import { useConsulta } from '@/lib/useConsulta'
import { useIndexacao } from '@/lib/useIndexacao'

const LIMITE_MB = 20

export default function Colecao() {
  const { id = '' } = useParams()
  // O contrato não tem "uma coleção por id": pega na lista, junto com os documentos.
  const consulta = useConsulta(async () => {
    const [colecoes, documentos] = await Promise.all([api.colecoes(), api.documentos(id)])
    return { colecao: colecoes.find((c) => c.id === id), documentos }
  }, id)

  return (
    <>
      <Link to="/admin/colecoes" className="mb-2 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft aria-hidden className="size-4" /> Base de conhecimento
      </Link>
      <Resultado consulta={consulta}>
        {({ colecao, documentos }) =>
          colecao ? (
            <Conteudo key={id} colecao={colecao} documentos={documentos} recarregar={consulta.recarregar} />
          ) : (
            <>
              <Cabecalho titulo="Coleção não encontrada" />
              <Vazio
                titulo="Esta coleção não existe"
                texto="Ela pode ter sido removida, ou o endereço está errado."
                acao={<Button asChild><Link to="/admin/colecoes">Ver coleções</Link></Button>}
              />
            </>
          )
        }
      </Resultado>
    </>
  )
}

interface PropsConteudo {
  colecao: TipoColecao
  documentos: Documento[]
  recarregar: () => void
}

function Conteudo({ colecao, documentos, recarregar }: PropsConteudo) {
  const [busca, setBusca] = useSearchParams()
  const { podeEditar } = useSessao()
  const [enviando, setEnviando] = useState(podeEditar && busca.get('enviar') === '1')
  const [verTrechos, setVerTrechos] = useState<Documento | null>(null)
  const [remover, setRemover] = useState<Documento | null>(null)
  const { ingestao, erro, indexar, ocupado } = useIndexacao(colecao.id, colecao.status, recarregar)
  const pendentes = documentos.filter((d) => d.status === 'pendente').length

  function fecharEnvio() {
    setEnviando(false)
    if (busca.has('enviar')) setBusca({}, { replace: true })
  }

  const colunas: Coluna<Documento>[] = [
    {
      titulo: 'Documento',
      classe: 'min-w-64',
      celula: (d) => (
        <>
          <p className="font-semibold">{d.titulo}</p>
          <p className="text-xs break-all text-muted-foreground">
            {d.arquivo}
            {d.fonte_url && (
              <>
                {' · '}
                <a href={d.fonte_url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-primary underline underline-offset-2">
                  fonte oficial <ExternalLink aria-hidden className="size-3" />
                  <span className="sr-only">(abre em outra aba)</span>
                </a>
              </>
            )}
          </p>
        </>
      ),
    },
    { titulo: 'Situação', celula: (d) => <Situacao status={d.status} detalhe={d.erro} /> },
    { titulo: 'Baixado em', classe: 'whitespace-nowrap', celula: (d) => data(d.baixado_em) },
    { titulo: 'Páginas', numerica: true, celula: (d) => numero(d.paginas) },
    {
      titulo: 'Trechos',
      numerica: true,
      celula: (d) =>
        d.trechos > 0 ? (
          <Button variant="link" size="sm" className="h-auto p-0 tabular-nums" onClick={() => setVerTrechos(d)} aria-label={`Ver ${plural(d.trechos, 'trecho', 'trechos')} de ${d.titulo}`}>
            Ver {numero(d.trechos)}
          </Button>
        ) : (
          '0'
        ),
    },
  ]
  if (podeEditar) {
    colunas.push({
      titulo: 'Ações',
      tituloOculto: true,
      celula: (d) => (
        <Button variant="ghost" size="icon-sm" onClick={() => setRemover(d)} disabled={ocupado} aria-label={`Remover ${d.titulo}`}>
          <Trash2 aria-hidden />
        </Button>
      ),
    })
  }

  return (
    <>
      <Cabecalho
        titulo={colecao.nome}
        descricao={
          <>
            {colecao.tipo === 'mutavel' ? 'Mutável' : 'Estável'} · {plural(colecao.documentos, 'documento', 'documentos')} ·{' '}
            {plural(colecao.trechos, 'trecho', 'trechos')}
          </>
        }
        acoes={
          podeEditar && documentos.length > 0 && (
            <>
              <Button variant="outline" onClick={indexar} disabled={ocupado}>
                <RefreshCw aria-hidden /> {ocupado ? 'Indexando…' : 'Indexar'}
              </Button>
              <Button onClick={() => setEnviando(true)} disabled={ocupado}>
                <FileUp aria-hidden /> Enviar documento
              </Button>
            </>
          )
        }
      />
      <div className="mb-4 space-y-3 empty:hidden">
        {podeEditar && pendentes > 0 && !ocupado && (
          <p className="text-sm text-aviso">
            {plural(pendentes, 'documento pendente', 'documentos pendentes')}: indexe para o assistente poder usar.
          </p>
        )}
        <Andamento ingestao={ingestao} erro={erro} ocupado={ocupado} />
      </div>
      {documentos.length === 0 ? (
        <Vazio
          titulo={podeEditar ? 'Envie o primeiro documento' : 'Nenhum documento ainda'}
          texto={
            podeEditar
              ? 'Aceita PDF com texto (não digitalizado como imagem). Depois do envio, use Indexar para o assistente poder consultá-lo.'
              : 'Quem administra o cliente envia os documentos; depois eles aparecem aqui.'
          }
          acao={podeEditar && <Button onClick={() => setEnviando(true)}><FileUp aria-hidden /> Enviar documento</Button>}
        />
      ) : (
        <Tabela legenda={`Documentos de ${colecao.nome}`} colunas={colunas} itens={documentos} chave={(d) => d.id} />
      )}

      <Dialog open={enviando} onOpenChange={(a) => !a && fecharEnvio()}>
        <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Enviar documento</DialogTitle>
            <DialogDescription>A coleção {colecao.nome} recebe o PDF como pendente, até ser indexada.</DialogDescription>
          </DialogHeader>
          <FormularioDocumento
            colecaoId={colecao.id}
            cancelar={fecharEnvio}
            aoEnviar={() => {
              fecharEnvio()
              recarregar()
            }}
          />
        </DialogContent>
      </Dialog>

      <Dialog open={verTrechos !== null} onOpenChange={(a) => !a && setVerTrechos(null)}>
        <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-3xl">
          {verTrechos && <Trechos documento={verTrechos} />}
        </DialogContent>
      </Dialog>

      <Dialog open={remover !== null} onOpenChange={(a) => !a && setRemover(null)}>
        <DialogContent className="sm:max-w-md">
          {remover && (
            <ConfirmarRemocao
              documento={remover}
              cancelar={() => setRemover(null)}
              aoRemover={() => {
                setRemover(null)
                recarregar()
              }}
            />
          )}
        </DialogContent>
      </Dialog>
    </>
  )
}

interface PropsFormulario {
  colecaoId: string
  cancelar: () => void
  aoEnviar: () => void
}

type Erros = Partial<Record<'arquivo' | 'titulo' | 'fonte_url' | 'baixado_em' | 'geral', string>>

function FormularioDocumento({ colecaoId, cancelar, aoEnviar }: PropsFormulario) {
  const [arquivo, setArquivo] = useState<File | null>(null)
  const [titulo, setTitulo] = useState('')
  const [fonteUrl, setFonteUrl] = useState('')
  const [baixadoEm, setBaixadoEm] = useState(hoje())
  const [metadados, setMetadados] = useState<{ id: number; campo: string; valor: string }[]>([])
  const [erros, setErros] = useState<Erros>({})
  const [enviando, setEnviando] = useState(false)

  function validar(): Erros {
    const e: Erros = {}
    if (!arquivo) e.arquivo = 'Escolha um arquivo PDF.'
    else if (!arquivo.name.toLowerCase().endsWith('.pdf')) e.arquivo = 'O arquivo precisa ser um PDF.'
    else if (arquivo.size > LIMITE_MB * 1024 * 1024) e.arquivo = `O arquivo passa de ${LIMITE_MB} MB.`
    if (!titulo.trim()) e.titulo = 'Informe o título do documento.'
    if (!/^https?:\/\/\S+\.\S+$/.test(fonteUrl.trim())) e.fonte_url = 'Informe o link oficial, começando com https://'
    if (!baixadoEm || baixadoEm > hoje()) e.baixado_em = 'Informe uma data até hoje.'
    return e
  }

  async function enviar(evento: FormEvent) {
    evento.preventDefault()
    const achados = validar()
    setErros(achados)
    if (Object.keys(achados).length > 0 || !arquivo) return
    setEnviando(true)
    try {
      await api.enviarDocumento(colecaoId, {
        arquivo,
        titulo: titulo.trim(),
        fonte_url: fonteUrl.trim(),
        baixado_em: baixadoEm,
        metadados: Object.fromEntries(
          metadados.filter((m) => m.campo.trim()).map((m) => [m.campo.trim(), m.valor.trim()]),
        ),
      })
      aoEnviar()
    } catch (falha) {
      setErros({ geral: (falha as Error).message })
      setEnviando(false)
    }
  }

  function mudarMetadado(id: number, parte: { campo?: string; valor?: string }) {
    setMetadados((lista) => lista.map((m) => (m.id === id ? { ...m, ...parte } : m)))
  }

  return (
    <form onSubmit={enviar} noValidate className="space-y-4">
      <Campo rotulo="Arquivo" ajuda={`PDF de até ${LIMITE_MB} MB.`} erro={erros.arquivo}>
        {(a) => <EnvioArquivo {...a} arquivo={arquivo} escolher={setArquivo} />}
      </Campo>
      <Campo rotulo="Título" erro={erros.titulo}>
        {(a) => <Input {...a} value={titulo} onChange={(e) => setTitulo(e.target.value)} />}
      </Campo>
      <Campo rotulo="Link da fonte oficial" erro={erros.fonte_url}>
        {(a) => <Input {...a} type="url" placeholder="https://" value={fonteUrl} onChange={(e) => setFonteUrl(e.target.value)} />}
      </Campo>
      <Campo rotulo="Baixado em" erro={erros.baixado_em}>
        {(a) => <Input {...a} type="date" className="w-40" max={hoje()} value={baixadoEm} onChange={(e) => setBaixadoEm(e.target.value)} />}
      </Campo>
      <fieldset className="space-y-2">
        <legend className="mb-1 text-sm font-medium">
          Metadados <span className="font-normal text-muted-foreground">(opcional)</span>
        </legend>
        {metadados.map((m, i) => (
          <div key={m.id} className="flex gap-2">
            <Input aria-label={`Nome do metadado ${i + 1}`} placeholder="Ex.: tipo" value={m.campo} onChange={(e) => mudarMetadado(m.id, { campo: e.target.value })} />
            <Input aria-label={`Valor do metadado ${i + 1}`} placeholder="Ex.: portaria" value={m.valor} onChange={(e) => mudarMetadado(m.id, { valor: e.target.value })} />
            <Button type="button" variant="ghost" size="icon" aria-label={`Remover metadado ${i + 1}`} onClick={() => setMetadados((l) => l.filter((x) => x.id !== m.id))}>
              <X aria-hidden />
            </Button>
          </div>
        ))}
        <Button type="button" variant="outline" size="sm" onClick={() => setMetadados((l) => [...l, { id: Date.now(), campo: '', valor: '' }])}>
          <Plus aria-hidden /> Adicionar metadado
        </Button>
      </fieldset>
      <p role="alert" className="text-sm font-medium text-destructive empty:hidden">{erros.geral}</p>
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={cancelar}>Cancelar</Button>
        <Button type="submit" disabled={enviando}>{enviando ? 'Enviando…' : 'Enviar documento'}</Button>
      </div>
    </form>
  )
}

function Trechos({ documento }: { documento: Documento }) {
  const [pagina, setPagina] = useState(1)
  const consulta = useConsulta(() => api.trechos(documento.id, pagina), `${documento.id}|${pagina}`)
  return (
    <>
      <DialogHeader>
        <DialogTitle className="pr-8 leading-snug">{documento.titulo}</DialogTitle>
        <DialogDescription>Trechos que o assistente pode consultar e citar.</DialogDescription>
      </DialogHeader>
      <Resultado consulta={consulta}>
        {(lista) => (
          <div>
            <ol className="divide-y border-y">
              {lista.itens.map((t) => (
                <li key={t.posicao} className="py-3">
                  <p className="text-xs font-semibold text-muted-foreground">
                    Trecho {t.posicao + 1} · {paginas(t.pagina, t.pagina_fim)}
                  </p>
                  <details className="group mt-1">
                    <summary className="list-none rounded-sm">
                      <span className="line-clamp-3 max-w-[75ch] group-open:line-clamp-none">{t.texto}</span>
                      <span className="text-xs font-semibold text-primary group-open:hidden">Ver trecho completo</span>
                      <span className="hidden text-xs font-semibold text-primary group-open:inline">Recolher</span>
                    </summary>
                  </details>
                </li>
              ))}
            </ol>
            <Paginacao pagina={lista.pagina} porPagina={lista.por_pagina} total={lista.total} mudar={setPagina} />
          </div>
        )}
      </Resultado>
    </>
  )
}

interface PropsRemocao {
  documento: Documento
  cancelar: () => void
  aoRemover: () => void
}

function ConfirmarRemocao({ documento, cancelar, aoRemover }: PropsRemocao) {
  const [erro, setErro] = useState('')
  const [removendo, setRemovendo] = useState(false)

  async function confirmar() {
    setRemovendo(true)
    try {
      await api.removerDocumento(documento.id)
      aoRemover()
    } catch (falha) {
      setErro((falha as Error).message)
      setRemovendo(false)
    }
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle>Remover documento?</DialogTitle>
        <DialogDescription>
          “{documento.titulo}” e seus trechos saem da coleção, e o assistente deixa de usá-los. Não dá para desfazer.
        </DialogDescription>
      </DialogHeader>
      <p role="alert" className="text-sm font-medium text-destructive empty:hidden">{erro}</p>
      <div className="flex justify-end gap-2">
        <Button variant="outline" onClick={cancelar}>Cancelar</Button>
        <Button variant="destructive" onClick={confirmar} disabled={removendo}>
          {removendo ? 'Removendo…' : 'Remover documento'}
        </Button>
      </div>
    </>
  )
}
