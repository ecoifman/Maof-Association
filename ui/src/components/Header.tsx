import { Projector } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { t, type Lang } from '@/lib/i18n'
import { release, setLang, type State } from '@/lib/store'
import { cn } from '@/lib/utils'

export function Header({ s }: { s: State }) {
  const on = s.fleet.filter(h => h.connected).length
  return (
    <header className="mb-6 flex flex-wrap items-center gap-x-4 gap-y-3">
      <div className="flex min-w-0 items-center gap-3">
        <div className="grid size-11 shrink-0 place-items-center rounded-md bg-primary text-primary-foreground" aria-hidden="true">
          <Projector className="size-6" strokeWidth={1.8} />
        </div>
        <div className="min-w-0">
          <h1 className="text-lg leading-tight font-semibold" dir="ltr">VR Control</h1>
          <p className="text-sm text-muted-foreground">{t('tagline')}</p>
        </div>
      </div>
      <div className="flex-1" />
      <div className="flex items-center gap-2 text-sm whitespace-nowrap text-muted-foreground">
        <span className={cn('size-2 rounded-full', on ? 'pulse-live bg-live' : 'bg-input')} />
        <span className={cn(on > 0 && 'text-foreground')}>
          {s.fleet.length ? t('count', { on, all: s.fleet.length }) : t('countNone')}
        </span>
      </div>
      <Tooltip>
        <TooltipTrigger asChild>
          <Button size="sm" variant="outline" disabled={s.busy} onClick={release}>
            {t('normalMode')}
          </Button>
        </TooltipTrigger>
        <TooltipContent>{t('normalModeTip')}</TooltipContent>
      </Tooltip>
      <div role="group" aria-label="Language" className="inline-flex rounded-md border p-0.5">
        {(['he', 'en'] as Lang[]).map(l => (
          <button
            key={l}
            aria-pressed={s.lang === l}
            onClick={() => setLang(l)}
            className={cn(
              'rounded-[7px] px-3 py-1 text-sm transition-colors',
              s.lang === l ? 'bg-foreground font-medium text-background' : 'text-muted-foreground hover:text-foreground',
            )}
          >
            {l === 'he' ? 'עברית' : 'English'}
          </button>
        ))}
      </div>
    </header>
  )
}
