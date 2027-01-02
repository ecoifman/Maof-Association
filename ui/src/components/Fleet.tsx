import { BatteryFull, BatteryLow, BatteryMedium, Check, Plus, RefreshCw, Users, X } from 'lucide-react'
import { motion } from 'motion/react'

import { ClosesIn, useRemaining } from '@/components/Countdown'
import { Director } from '@/components/Director'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { Visor, type Ring } from '@/components/Visor'
import { I18N, srv, t } from '@/lib/i18n'
import {
  anyLive, dismissFailed, failedHeadsets, groupsOf, needs, openHeadset, positionOf, refreshAll, retryFailed, setAddOpen,
  setGroup, setShotsOn, sortedFleet, stateOf, stateText, type Headset, type Result, type State,
} from '@/lib/store'
import { cn, fileTitle } from '@/lib/utils'

/** The colour of a headset's visor ring and state badge. */
export function ringOf(h: Headset, r?: Result): Ring {
  const st = stateOf(h)
  if (st === 'offline') return 'idle'
  if (st === 'left_app' || (r && !r.ok)) return 'alert'
  if (st === 'playing' || st === 'in_app') return 'live'
  if (st === 'paused' || st === 'buffering' || st === 'open' || st === 'waiting_start') return 'warn'
  if (st === 'finished') return 'info'
  return 'idle'
}
function badgeOf(h: Headset): 'live' | 'warn' | 'alert' | 'info' | 'neutral' {
  const st = stateOf(h)
  if (st === 'playing' || st === 'in_app') return 'live'
  if (st === 'paused' || st === 'buffering' || st === 'open' || st === 'waiting_start') return 'warn'
  if (st === 'left_app') return 'alert'
  if (st === 'finished') return 'info'
  return 'neutral'
}

export function Fleet({ s, shots }: { s: State; shots: Record<string, string> }) {
  const live = s.fleet.filter(h => ['playing', 'in_app'].includes(stateOf(h))).length
  const warn = s.fleet.filter(h => needs(h, s.results) > 0).length
  return (
    <section className="min-w-0">
      <div className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-2">
        <h2 className="text-lg font-semibold">{t('headsets')}</h2>
        {live > 0 && <Badge variant="live">{t('statLive', { n: live })}</Badge>}
        {warn > 0 && <Badge variant="alert">{t('statWarn', { n: warn })}</Badge>}
        <TargetPicker s={s} />
        <div className="flex-1" />
        <div className="flex items-center gap-2">
          <Switch id="shots" checked={s.shotsOn} onCheckedChange={setShotsOn} />
          <Label htmlFor="shots" className="cursor-pointer">{t('liveView')}</Label>
        </div>
        <Button size="sm" variant="outline" onClick={() => setAddOpen(true)}><Plus />{t('addHeadset')}</Button>
        <Button size="sm" variant="outline" onClick={refreshAll}><RefreshCw />{t('refresh')}</Button>
      </div>
      <Guide s={s} />
      <NowBar s={s} />
      <FailedAlert s={s} />
      <Director s={s} />
      <div className="grid grid-cols-[repeat(auto-fill,minmax(158px,1fr))] gap-x-4 gap-y-5 sm:grid-cols-[repeat(auto-fill,minmax(212px,1fr))]">
        {!s.fleet.length && s.played && ( // before the first session the guide covers this
          <div className="col-span-full flex max-w-md flex-col items-start gap-3 rounded-xl border border-dashed p-5">
            <b className="font-medium">{t('countNone')}</b>
            <p className="text-sm text-muted-foreground">{t('addHeadsetHelp')}</p>
            <Button variant="default" onClick={() => setAddOpen(true)}><Plus />{t('addHeadset')}</Button>
          </div>
        )}
        {sortedFleet(s).map(h => (
          <Tile key={h.serial} h={h} result={s.results[h.name]} src={s.shotsOn ? shots[h.serial] : undefined}
            aside={!!s.group && h.group !== s.group} />
        ))}
      </div>
    </section>
  )
}

/** Chooses who the big actions go to: every headset, or one group. Shown once a group exists. */
function TargetPicker({ s }: { s: State }) {
  const groups = groupsOf(s.fleet)
  if (!groups.length) return null
  return (
    <Select dir={s.lang === 'he' ? 'rtl' : 'ltr'} value={s.group ? 'g:' + s.group : 'all'}
      onValueChange={v => setGroup(v === 'all' ? '' : v.slice(2))}>
      <SelectTrigger aria-label={t('target')} title={t('target')}
        className={cn('min-h-9 w-auto max-w-full gap-2 py-1 text-sm', s.group && 'border-primary text-primary')}>
        <Users className="size-4 shrink-0" />
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="all">{t('allHeadsets')} ({s.fleet.length})</SelectItem>
        {groups.map(g => (
          <SelectItem key={g} value={'g:' + g}>
            <bdi>{g}</bdi> ({s.fleet.filter(h => h.group === g).length})
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

function Tile({ h, result, src, aside }: { h: Headset; result?: Result; src?: string; aside: boolean }) {
  const pos = positionOf(h)
  const label = stateText(h) + (pos ? ' ' + pos : '')
  const low = h.battery >= 0 && h.battery < 20
  const Battery = low ? BatteryLow : h.battery < 45 ? BatteryMedium : BatteryFull
  return (
    <motion.button
      layout="position"
      transition={{ type: 'spring', duration: 0.45, bounce: 0.12 }}
      aria-label={h.name + ', ' + label}
      onClick={() => openHeadset(h.serial)}
      className={cn('group flex flex-col rounded-xl p-1.5 text-start transition-opacity', aside && 'opacity-40 hover:opacity-100 focus-visible:opacity-100')}
    >
      <Visor src={src} ring={ringOf(h, result)} className={cn('transition-opacity', !h.connected && 'opacity-55')} />
      <span className="mt-2.5 block w-full px-1.5">
        <span className="block truncate font-medium group-hover:text-primary"><bdi>{h.name}</bdi></span>
        <span className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-sm text-muted-foreground">
          <Badge variant={badgeOf(h)}>
            <i className="size-1.5 rounded-full bg-current" />
            {stateText(h)}
            {pos && <span dir="ltr" className="tabular-nums">{pos}</span>}
          </Badge>
          {h.connected && h.battery >= 0 && (
            <span className="inline-flex items-center gap-1 tabular-nums" title={t('battery')}>
              <Battery className={cn('size-4', low ? 'text-destructive' : h.battery < 45 ? 'text-primary' : 'text-live')} />
              {h.battery}%
            </span>
          )}
        </span>
        <span className="mt-1 flex flex-wrap gap-x-2 text-sm text-muted-foreground/80">
          <span dir="ltr" className="tabular-nums">{h.ip}</span>
          {h.group && <span className="inline-flex min-w-0 items-center gap-1"><Users className="size-3.5 shrink-0" /><bdi className="truncate">{h.group}</bdi></span>}
        </span>
        {result && !result.ok ? (
          <span className="mt-1 block text-sm break-words text-[#ffb3ae]">{srv(result.message)}</span>
        ) : !h.connected ? (
          <span className="mt-1 block text-sm text-primary">{t('offlineHelp')}</span>
        ) : h.viewing === 'waiting_start' ? (
          <span className="mt-1 block text-sm text-primary">{t('waitingStartHint')}</span>
        ) : low ? (
          <span className="mt-1 block text-sm text-primary">{t('lowBattery')}</span>
        ) : null}
      </span>
    </motion.button>
  )
}

function Guide({ s }: { s: State }) {
  const hasHeadset = s.fleet.length > 0
  const steps = [hasHeadset, s.videos.length + s.apps.length > 0, s.played]
  if (!s.fleetLoaded || !s.videosLoaded || !s.appsLoaded || steps.every(Boolean)) return null
  const firstOpen = steps.indexOf(false)
  return (
    <div className="mb-4 rounded-xl border border-primary/40 p-5">
      <h3 className="mb-3 text-lg font-semibold">{t('guideTitle')}</h3>
      <ol className="grid gap-2.5">
        {steps.map((done, i) => (
          <li key={i} className="flex flex-wrap items-center gap-3">
            <b className={cn(
              'grid size-7 shrink-0 place-items-center rounded-full border text-sm font-medium',
              done ? 'border-transparent bg-live text-[#06281b]' : i === firstOpen ? 'border-primary text-primary' : 'text-muted-foreground',
            )}>
              {done ? <Check className="size-4" strokeWidth={3} /> : i + 1}
            </b>
            <span className={cn('min-w-0 flex-1', done ? 'text-muted-foreground' : i === firstOpen && 'font-medium')}>
              {t('guide' + (i + 1))}
            </span>
            {i === 0 && !hasHeadset && (
              <Button size="sm" variant="default" onClick={() => setAddOpen(true)}>{t('addHeadset')}</Button>
            )}
          </li>
        ))}
      </ol>
    </div>
  )
}

function NowBar({ s }: { s: State }) {
  const remaining = useRemaining(s.session, s.sessionAt)
  if (!s.session.package && !s.session.video_id && !s.session.file) return null
  const live = anyLive(s.fleet)
  const v = s.videos.find(v => v.id === s.session.video_id)
  return (
    <div className={cn('mb-4 flex flex-wrap items-center gap-x-2.5 gap-y-1 rounded-md border px-4 py-2.5', live && 'border-live/45')}>
      <span className={cn('size-2 shrink-0 rounded-full', live ? 'pulse-live bg-live' : 'bg-input')} />
      <span className="text-muted-foreground">{t(s.session.package ? 'runningNow' : 'nowPlaying')}</span>
      <b className="min-w-0 truncate font-medium"><bdi>{s.session.package ? s.session.name : fileTitle(s.session.file || '') || (v ? v.name : s.session.video_id)}</bdi></b>
      {s.session.group && <Badge><Users className="size-3.5" /><bdi>{s.session.group}</bdi></Badge>}
      {s.session.package && remaining >= 0 && (
        <span className="text-muted-foreground"><ClosesIn sec={remaining} template={I18N[s.lang].closesIn} /></span>
      )}
    </div>
  )
}

function FailedAlert({ s }: { s: State }) {
  const failed = failedHeadsets(s)
  if (!failed.length || !s.lastAction) return null
  return (
    <div role="alert" className="mb-4 flex flex-wrap items-center gap-3 rounded-md border border-destructive/60 bg-destructive/10 py-2.5 ps-4 pe-2">
      <div className="min-w-[180px] flex-1">
        <b className="block font-medium text-[#ffc4c0]">
          {failed.length === 1 ? t('failedOne') : t('failedTitle', { n: failed.length })}
        </b>
        <span className="block text-sm text-[#ffb3ae]">{failed.map((h, i) => <span key={h.serial}>{i > 0 && ', '}<bdi>{h.name}</bdi></span>)}</span>
      </div>
      <Button variant="destructive" size="sm" disabled={s.busy} onClick={retryFailed}>{t('retryFailed')}</Button>
      <Button variant="ghost" size="icon" className="size-9" aria-label={t('close')} onClick={dismissFailed}><X /></Button>
    </div>
  )
}
