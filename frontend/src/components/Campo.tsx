// Peças de formulário: rótulo, campo, texto de ajuda e erro sempre ligados entre si.
import { useId, type ComponentProps, type ReactNode } from 'react'
import { Label } from '@/components/ui/label'

interface Props {
  rotulo: string
  ajuda?: string
  erro?: string
  opcional?: boolean
  /** Recebe os atributos que ligam o campo ao rótulo e às mensagens. */
  children: (atributos: { id: string; 'aria-describedby'?: string; 'aria-invalid'?: true }) => ReactNode
}

export function Campo({ rotulo, ajuda, erro, opcional, children }: Props) {
  const id = useId()
  const descricao = [ajuda && `${id}-ajuda`, erro && `${id}-erro`].filter(Boolean).join(' ')
  return (
    <div className="min-w-0 space-y-1">
      <Label htmlFor={id}>
        {rotulo} {opcional && <span className="font-normal text-muted-foreground">(opcional)</span>}
      </Label>
      {children({ id, 'aria-describedby': descricao || undefined, 'aria-invalid': erro ? true : undefined })}
      {ajuda && (
        <p id={`${id}-ajuda`} className="text-xs text-muted-foreground">
          {ajuda}
        </p>
      )}
      {erro && (
        <p id={`${id}-erro`} className="text-xs font-medium text-destructive">
          {erro}
        </p>
      )}
    </div>
  )
}

export function Selecao({ className = '', ...props }: ComponentProps<'select'>) {
  return (
    <select
      className={`h-9 rounded-lg border border-input bg-background px-2.5 text-sm text-foreground ${className}`}
      {...props}
    />
  )
}
