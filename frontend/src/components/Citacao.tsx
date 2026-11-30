import { ExternalLink } from 'lucide-react'
import type { Fonte } from '@/api'
import { textoSobre } from '@/lib/cores'
import { paginas } from '@/lib/formatos'

/** Trecho oficial citado, com marca-texto. `destaque` troca a cor pela do assistente (chat). */
export function Citacao({ fonte, destaque }: { fonte: Fonte; destaque?: string }) {
  const estilo = destaque ? { backgroundColor: destaque, color: textoSobre(destaque) } : undefined
  return (
    <blockquote className="border-l-2 border-input pl-3">
      <p className="text-sm">
        <mark className="box-decoration-clone rounded-xs bg-marca-texto px-1 text-sobre-marca-texto" style={estilo}>
          {fonte.trecho}
        </mark>
      </p>
      <footer className="mt-1 text-xs text-muted-foreground">
        <a href={fonte.url} target="_blank" rel="noreferrer" className="text-primary underline underline-offset-2">
          {fonte.documento}, {paginas(fonte.pagina, fonte.pagina_fim)}
          <ExternalLink aria-hidden className="ml-1 inline size-3" />
          <span className="sr-only">(abre o PDF em outra aba)</span>
        </a>
      </footer>
    </blockquote>
  )
}
