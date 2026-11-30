import { FileUp } from 'lucide-react'
import { useState, type DragEvent } from 'react'

interface Props {
  id: string
  arquivo: File | null
  escolher: (arquivo: File | null) => void
  'aria-describedby'?: string
  'aria-invalid'?: true
}

/** Área de envio de PDF: clicar, usar o teclado ou arrastar o arquivo. */
export function EnvioArquivo({ id, arquivo, escolher, ...aria }: Props) {
  const [sobre, setSobre] = useState(false)

  function soltar(e: DragEvent) {
    e.preventDefault()
    setSobre(false)
    const solto = e.dataTransfer.files[0]
    if (solto) escolher(solto)
  }

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault()
        setSobre(true)
      }}
      onDragLeave={() => setSobre(false)}
      onDrop={soltar}
      className={`relative rounded-lg border border-dashed px-4 py-5 text-center focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-ring ${
        aria['aria-invalid'] ? 'border-destructive' : 'border-input'
      } ${sobre ? 'bg-secondary' : 'bg-muted'}`}
    >
      <FileUp aria-hidden className="mx-auto size-5 text-muted-foreground" />
      <p className="mt-1 text-sm break-words">
        {arquivo ? <strong>{arquivo.name}</strong> : 'Arraste um PDF aqui ou clique para escolher'}
      </p>
      {arquivo && <p className="text-xs text-muted-foreground">{tamanho(arquivo.size)} · clique para trocar</p>}
      {/* O input cobre a área toda, invisível: clique e teclado funcionam de forma nativa. */}
      <input
        id={id}
        type="file"
        accept="application/pdf,.pdf"
        className="absolute inset-0 cursor-pointer opacity-0"
        onChange={(e) => {
          const escolhido = e.target.files?.[0]
          if (escolhido) escolher(escolhido)
        }}
        {...aria}
      />
    </div>
  )
}

function tamanho(bytes: number) {
  const mb = bytes / 1024 / 1024
  return mb >= 1 ? `${mb.toFixed(1).replace('.', ',')} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`
}
