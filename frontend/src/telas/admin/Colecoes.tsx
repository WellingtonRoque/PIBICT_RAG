import { FileUp, Plus, RefreshCw } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router'
import { api, type Colecao, type TipoColecao } from '@/api'
import { Andamento } from '@/components/Andamento'
import { Cabecalho } from '@/components/Cabecalho'
import { Campo, Selecao } from '@/components/Campo'
import { Resultado, Vazio } from '@/components/Estados'
import { Situacao } from '@/components/Situacao'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { dataHora, plural } from '@/lib/formatos'
import { useSessao } from '@/lib/sessao'
import { useConsulta } from '@/lib/useConsulta'
import { useIndexacao } from '@/lib/useIndexacao'

export default function Colecoes() {
  const consulta = useConsulta(() => api.colecoes(), 'colecoes')
  const [criando, setCriando] = useState(false)
  const { podeEditar } = useSessao()
  const nova = podeEditar && (
    <Button onClick={() => setCriando(true)}>
      <Plus aria-hidden /> Nova coleção
    </Button>
  )

  return (
    <>
      <Cabecalho
        titulo="Base de conhecimento"
        descricao="Coleções de documentos que o assistente consulta para responder."
        acoes={consulta.dados?.length ? nova : undefined}
      />
      <Resultado consulta={consulta}>
        {(colecoes) =>
          colecoes.length === 0 ? (
            <Vazio
              titulo={podeEditar ? 'Crie a primeira coleção' : 'Nenhuma coleção ainda'}
              texto={
                podeEditar
                  ? 'Uma coleção reúne documentos do mesmo assunto. Depois de criar, envie os PDFs oficiais e indexe.'
                  : 'Quem administra o cliente cria as coleções; depois elas aparecem aqui.'
              }
              acao={nova}
            />
          ) : (
            <ul className="border-t">
              {colecoes.map((c) => (
                <LinhaColecao key={c.id} colecao={c} recarregar={consulta.recarregar} />
              ))}
            </ul>
          )
        }
      </Resultado>
      <NovaColecao aberta={criando} fechar={() => setCriando(false)} />
    </>
  )
}

function LinhaColecao({ colecao, recarregar }: { colecao: Colecao; recarregar: () => void }) {
  const { ingestao, erro, indexar, ocupado } = useIndexacao(colecao.id, colecao.status, recarregar)
  const { podeEditar } = useSessao()
  const destino = `/admin/colecoes/${colecao.id}`
  return (
    <li className="space-y-3 border-b py-4">
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <div className="min-w-0 flex-[1_1_280px]">
          <h2 className="text-lg break-words">
            <Link to={destino} className="underline-offset-4 hover:underline">{colecao.nome}</Link>
          </h2>
          <p className="text-sm text-muted-foreground">
            {colecao.tipo === 'mutavel' ? 'Mutável: muda a cada edição' : 'Estável: muda pouco'}
            {' · '}
            {plural(colecao.documentos, 'documento', 'documentos')}, {plural(colecao.trechos, 'trecho', 'trechos')}
          </p>
        </div>
        <div className="w-44 text-xs">
          <Situacao status={colecao.status} />
          <p className="text-muted-foreground">
            {colecao.atualizada_em ? `Atualizada em ${dataHora(colecao.atualizada_em)}` : 'Nunca indexada'}
          </p>
        </div>
        {podeEditar && <div className="flex sm:w-56 sm:justify-end">
        {colecao.documentos === 0 ? (
          <Button asChild>
            <Link to={`${destino}?enviar=1`}><FileUp aria-hidden /> Envie o primeiro documento</Link>
          </Button>
        ) : (
          <Button variant="outline" onClick={indexar} disabled={ocupado} aria-label={`Indexar ${colecao.nome}`}>
            <RefreshCw aria-hidden /> {ocupado ? 'Indexando…' : 'Indexar'}
          </Button>
        )}
        </div>}
      </div>
      <Andamento ingestao={ingestao} erro={erro} ocupado={ocupado} />
    </li>
  )
}

function NovaColecao({ aberta, fechar }: { aberta: boolean; fechar: () => void }) {
  return (
    <Dialog open={aberta} onOpenChange={(a) => !a && fechar()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Nova coleção</DialogTitle>
          <DialogDescription>Depois de criar, você envia os documentos.</DialogDescription>
        </DialogHeader>
        <FormularioColecao cancelar={fechar} />
      </DialogContent>
    </Dialog>
  )
}

function FormularioColecao({ cancelar }: { cancelar: () => void }) {
  const navegar = useNavigate()
  const [nome, setNome] = useState('')
  const [tipo, setTipo] = useState<TipoColecao>('mutavel')
  const [erro, setErro] = useState('')
  const [enviando, setEnviando] = useState(false)

  async function enviar(e: FormEvent) {
    e.preventDefault()
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(nome)) {
      setErro('Use só letras minúsculas sem acento, números e hífens.')
      return
    }
    setErro('')
    setEnviando(true)
    try {
      const criada = await api.criarColecao(nome, tipo)
      navegar(`/admin/colecoes/${criada.id}`)
    } catch (falha) {
      setErro((falha as Error).message)
      setEnviando(false)
    }
  }

  return (
    <form onSubmit={enviar} noValidate className="space-y-4">
      <Campo rotulo="Nome" ajuda="Ex.: vestibular-2027-2" erro={erro}>
        {(a) => <Input {...a} value={nome} onChange={(e) => setNome(e.target.value)} />}
      </Campo>
      <Campo rotulo="Tipo">
        {(a) => (
          <Selecao {...a} className="w-full" value={tipo} onChange={(e) => setTipo(e.target.value as TipoColecao)}>
            <option value="mutavel">Mutável: muda a cada edição</option>
            <option value="estavel">Estável: muda pouco</option>
          </Selecao>
        )}
      </Campo>
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={cancelar}>Cancelar</Button>
        <Button type="submit" disabled={enviando}>{enviando ? 'Criando…' : 'Criar coleção'}</Button>
      </div>
    </form>
  )
}
