import { CircleHelp } from 'lucide-react'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'

/** Ícone "?" que abre uma explicação (clique ou teclado; funciona também no toque). */
export function Ajuda({ sobre, texto }: { sobre: string; texto: string }) {
  return (
    <Popover>
      <PopoverTrigger
        aria-label={`O que é ${sobre}?`}
        className="inline-flex size-6 items-center justify-center rounded-full text-muted-foreground hover:text-foreground"
      >
        <CircleHelp aria-hidden className="size-4" />
      </PopoverTrigger>
      <PopoverContent aria-label={sobre} className="text-sm">
        {texto}
      </PopoverContent>
    </Popover>
  )
}
