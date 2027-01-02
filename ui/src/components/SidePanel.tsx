import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { CirclePlay, Film, FolderOpen, Gamepad2, LayoutGrid, LoaderCircle, MonitorPlay, Play, Plus, RefreshCw, Upload, X } from 'lucide-react'
import { motion } from 'motion/react'

import { ClosesIn, useRemaining } from '@/components/Countdown'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { I18N, t } from '@/lib/i18n'
import {
  addApp, addVideo, closeAll, deleteFile, fileOn, fileSize, freeApps, launchAll, LAYOUTS, layoutOf, loadFiles, pickApp,
  pickFile, pickVideo, playAll, playFile, pretty, removeApp, removeVideo, restartAll, sendFile, setLayout, setMinutes,
  setPlayMode, setTab, stopAll, stopFile, toggleEditing, type PlayMode, type State, type Tab,
} from '@/lib/store'
import { cn, fileExt, fileTitle } from '@/lib/utils'

const MINUTES = [0, 10, 15, 20, 30, 45]

export function SidePanel({ s }: { s: State }) {
  const dir = s.lang === 'he' ? 'rtl' : 'ltr'
  return (
    <section className="flex flex-col rounded-xl border bg-card p-4 shadow-[0_1px_2px_rgb(28_37_65/0.05),0_12px_28px_-16px_rgb(28_37_65/0.18)] min-[941px]:sticky min-[941px]:top-4 min-[941px]:max-h-[calc(100vh-32px)]">
      <Tabs dir={dir} value={s.tab} onValueChange={v => setTab(v as Tab)} className="min-h-0 flex-1">
        <TabsList className="mb-3 grid-cols-3">
          <TabTrigger value="video" active={s.tab === 'video'} icon={<MonitorPlay />} label={t('tabVideosShort')} full={t('tabVideos')} />
          <TabTrigger value="app" active={s.tab === 'app'} icon={<LayoutGrid />} label={t('tabAppsShort')} full={t('tabApps')} />
          <TabTrigger value="file" active={s.tab === 'file'} icon={<FolderOpen />} label={t('tabFilesShort')} full={t('tabFiles')} />
        </TabsList>
        {/* Both panes stay mounted so a half-typed form survives a tab switch. */}
        <TabsContent value="video" forceMount className="flex min-h-0 flex-1 flex-col data-[state=inactive]:hidden">
          <VideoPane s={s} />
        </TabsContent>
        <TabsContent value="app" forceMount className="flex min-h-0 flex-1 flex-col data-[state=inactive]:hidden">
          <AppPane s={s} dir={dir} />
        </TabsContent>
        <TabsContent value="file" forceMount className="flex min-h-0 flex-1 flex-col data-[state=inactive]:hidden">
          <FilePane s={s} />
        </TabsContent>
      </Tabs>
    </section>
  )
}

/** Three tabs share a narrow panel: a short label is shown, the full name is read out. */
function TabTrigger({ value, active, icon, label, full }: {
  value: Tab; active: boolean; icon: ReactNode; label: string; full: string
}) {
  return (
    <TabsTrigger value={value} aria-label={full} title={full} className="px-1 text-sm sm:px-2 sm:text-base">
      {active && (
        <motion.span
          layoutId="tab-active"
          className="absolute inset-0 rounded-[7px] bg-accent"
          transition={{ type: 'spring', duration: 0.35, bounce: 0.15 }}
        />
      )}
      <span className="relative flex min-w-0 items-center gap-1.5 sm:gap-2">
        {icon}
        <span className="truncate leading-tight">{label}</span>
      </span>
    </TabsTrigger>
  )
}

// ---------- the list: a radio group of plain rows ----------
/** `sub` as a string is an identifier shown left-to-right; `off` rows cannot be picked. */
interface Row { key: string; title: string; sub?: ReactNode; off?: boolean }
const LIST_LABEL: Record<Tab, string> = { video: 'tabVideos', app: 'tabApps', file: 'tabFiles' }
const LIST_ICON = { video: CirclePlay, app: Gamepad2, file: Film }

function PickList({ kind, rows, selected, editing, empty, removeLabel, onPick, onRemove }: {
  kind: Tab; rows: Row[]; selected: string; editing: boolean; empty: ReactNode; removeLabel?: string
  onPick: (key: string) => void; onRemove: (key: string) => void
}) {
  const box = useRef<HTMLDivElement>(null)
  const focusNext = useRef(false)
  useEffect(() => {
    if (!focusNext.current) return
    focusNext.current = false
    box.current?.querySelector<HTMLElement>('[aria-checked="true"]')?.focus()
  }, [selected])

  if (!rows.length) {
    return typeof empty === 'string'
      ? <p className="rounded-md border border-dashed px-4 py-6 text-center text-muted-foreground">{empty}</p>
      : <>{empty}</>
  }
  const Icon = LIST_ICON[kind]
  const remove = removeLabel || t('remove')
  const onKey = (e: KeyboardEvent, i: number) => {
    if (e.target !== e.currentTarget) return
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onPick(rows[i].key); return }
    const step = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0
    if (!step) return
    e.preventDefault()
    // The next row that can be picked, skipping those that cannot.
    let j = i
    do { j = (j + step + rows.length) % rows.length } while (rows[j].off && j !== i)
    focusNext.current = true
    onPick(rows[j].key)
  }
  return (
    <div ref={box} role="radiogroup" aria-label={t(LIST_LABEL[kind])} className="grid gap-0.5">
      {rows.map((r, i) => {
        const sel = r.key === selected
        if (r.off) {
          return (
            <div key={r.key} role="radio" aria-checked={false} aria-disabled="true"
              className="flex min-h-12 items-center gap-3 rounded-md py-1.5 ps-4 pe-2">
              <Icon className="size-5 shrink-0 text-muted-foreground/50" strokeWidth={1.8} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-muted-foreground"><bdi>{r.title}</bdi></span>
                <span className="block text-sm text-warn">{r.sub}</span>
              </span>
            </div>
          )
        }
        return (
          <div
            key={r.key}
            role="radio"
            aria-checked={sel}
            tabIndex={sel ? 0 : -1}
            onClick={() => onPick(r.key)}
            onKeyDown={e => onKey(e, i)}
            className={cn(
              'relative flex min-h-12 cursor-pointer items-center gap-3 rounded-md py-1.5 ps-4 pe-2',
              !sel && 'hover:bg-accent/50',
            )}
          >
            {sel && (
              <motion.span
                layoutId={'sel-' + kind}
                className="absolute inset-0 rounded-md bg-primary/10"
                transition={{ type: 'spring', duration: 0.3, bounce: 0.1 }}
              >
                <span className="absolute inset-y-1.5 start-0 w-[3px] rounded-full bg-primary" />
              </motion.span>
            )}
            <Icon className={cn('relative size-5 shrink-0', sel ? 'text-primary' : 'text-muted-foreground')} strokeWidth={1.8} />
            <span className="relative min-w-0 flex-1">
              <span className={cn('block truncate', sel && 'font-medium')}><bdi>{r.title}</bdi></span>
              {typeof r.sub === 'string'
                ? r.sub && <span dir="ltr" className="block truncate text-left text-sm text-muted-foreground rtl:text-right">{r.sub}</span>
                : r.sub && <span className="block text-sm text-muted-foreground">{r.sub}</span>}
            </span>
            {editing && (
              <Button
                variant="ghost" size="icon" className="relative size-9 hover:text-destructive"
                title={remove} aria-label={remove + ' ' + r.title}
                onClick={e => { e.stopPropagation(); onRemove(r.key) }}
              >
                <X />
              </Button>
            )}
          </div>
        )
      })}
    </div>
  )
}

/** The "add" toggle, the edit toggle, and the form they open. */
function Adder({ kind, count, editing, open, setOpen, label, children }: {
  kind: Tab; count: number; editing: boolean; open: boolean; setOpen: (o: boolean) => void; label: string; children: ReactNode
}) {
  return (
    <div className="mt-3">
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" size="sm" aria-expanded={open} onClick={() => setOpen(!open)}
          className={cn('border-dashed', open && 'border-solid bg-accent')}>
          <Plus />{label}
        </Button>
        {count > 0 && (
          <Button variant="outline" size="sm" aria-pressed={editing} onClick={() => toggleEditing(kind)}
            className={cn(editing && 'border-transparent bg-foreground font-medium text-background hover:bg-foreground')}>
            {t(editing ? 'editDone' : 'editList')}
          </Button>
        )}
      </div>
      <div hidden={!open} className="mt-3 grid gap-3">{children}</div>
    </div>
  )
}

/** Opens the add form by itself once the data has loaded and the list is empty. */
function useAutoOpen(loaded: boolean, count: number) {
  const [open, setOpen] = useState(false)
  const empty = loaded && count === 0
  useEffect(() => { if (empty) setOpen(true) }, [empty])
  return [open, setOpen] as const
}

function Dock({ children }: { children: ReactNode }) {
  return <div className="mt-4 border-t pt-4">{children}</div>
}
const PLAY_BTN = 'w-full shadow-[0_10px_30px_-8px_rgb(52_87_213/0.45)] disabled:shadow-none'
/** The main button names the group when one is chosen. */
function playLabel(s: State, key: string) {
  return s.group ? <span className="min-w-0"><span>{t('playOn', { g: '' })}</span><bdi>{s.group}</bdi></span> : t(key)
}

// ---------- videos ----------
function VideoPane({ s }: { s: State }) {
  const [open, setOpen] = useAutoOpen(s.videosLoaded, s.videos.length)
  const [url, setUrl] = useState('')
  const [name, setName] = useState('')
  const cur = s.videos.find(v => v.id === s.selVideo)
  const submit = async () => {
    if (await addVideo(url, name)) { setUrl(''); setName(''); setOpen(false) }
  }
  const onEnter = (e: KeyboardEvent) => { if (e.key === 'Enter') submit() }
  return (
    <>
      <div className="-m-1 min-h-[90px] flex-1 overflow-y-auto p-1">
        <PickList
          kind="video" selected={s.selVideo} editing={s.editing.video} empty={t('emptyVideos')}
          rows={s.videos.map(v => ({ key: v.id, title: v.name }))}
          onPick={pickVideo}
          onRemove={id => { const v = s.videos.find(v => v.id === id); if (v) removeVideo(v) }}
        />
        <Adder kind="video" count={s.videos.length} editing={s.editing.video} open={open} setOpen={setOpen} label={t('addVideo')}>
          <div className="grid gap-1.5">
            <Label htmlFor="url">{t('ytLink')}</Label>
            <Input id="url" dir="ltr" className="text-left" placeholder="https://www.youtube.com/watch?v=..." autoComplete="off"
              spellCheck={false} value={url} onChange={e => setUrl(e.target.value)} onKeyDown={onEnter} />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="vname">{t('nameOptional')}</Label>
            <Input id="vname" maxLength={80} placeholder={t('nameFromYT')} value={name}
              onChange={e => setName(e.target.value)} onKeyDown={onEnter} />
          </div>
          <Button disabled={s.busy} onClick={submit}>{t('addToList')}</Button>
        </Adder>
      </div>
      <Dock>
        <p className="mb-3 flex min-h-[22px] gap-2 text-sm text-muted-foreground">
          <span className="shrink-0">{t('selected')}</span>
          <b className="truncate font-medium text-foreground"><bdi>{cur ? cur.name : '—'}</bdi></b>
        </p>
        <Button variant="default" size="lg" className={cn(PLAY_BTN, 'whitespace-normal')} disabled={s.busy} onClick={playAll}>
          <Play className="size-5 fill-current" />{playLabel(s, 'playAll')}
        </Button>
        <div className="mt-2.5 grid grid-cols-2 gap-2.5">
          <Button className="whitespace-normal" disabled={s.busy} onClick={restartAll}>{t('restart')}</Button>
          <Button className="whitespace-normal" variant="destructive" disabled={s.busy} onClick={stopAll}>{t('stop')}</Button>
        </div>
        <p className="mt-3 text-sm text-muted-foreground">{t('videoHint')}</p>
      </Dock>
    </>
  )
}

// ---------- apps & games ----------
function AppPane({ s, dir }: { s: State; dir: 'rtl' | 'ltr' }) {
  const [open, setOpen] = useAutoOpen(s.appsLoaded, s.apps.length)
  const [pkgWish, setPkg] = useState('')
  const [name, setName] = useState('')
  const free = freeApps(s)
  // Like a native <select>: keep the choice while it exists, else the first one.
  const pkg = free.some(i => i.package === pkgWish) ? pkgWish : free[0]?.package || ''
  // When the installed apps arrive and no name was typed, suggest one.
  const nameRef = useRef(name); nameRef.current = name
  const pkgRef = useRef(pkg); pkgRef.current = pkg
  useEffect(() => {
    if (s.installedTick && !nameRef.current && pkgRef.current) setName(pretty(pkgRef.current))
  }, [s.installedTick])

  const cur = s.apps.find(a => a.package === s.selApp)
  const remaining = useRemaining(s.session, s.sessionAt)
  const running = !!s.session.package
  const total = Math.max(s.sessionTotal, remaining)
  const submit = async () => {
    if (await addApp(pkg, name)) { setName(''); setOpen(false) }
  }
  return (
    <>
      <div className="-m-1 min-h-[90px] flex-1 overflow-y-auto p-1">
        <PickList
          kind="app" selected={s.selApp} editing={s.editing.app} empty={t('emptyApps')}
          rows={s.apps.map(a => ({ key: a.package, title: a.name, }))}
          onPick={pickApp}
          onRemove={p => { const a = s.apps.find(a => a.package === p); if (a) removeApp(a) }}
        />
        <Adder kind="app" count={s.apps.length} editing={s.editing.app} open={open} setOpen={setOpen} label={t('addApp')}>
          <div className="grid gap-1.5">
            <Label htmlFor="pkg">{t('installedApp')}</Label>
            <Select dir={dir} value={pkg} disabled={!free.length}
              onValueChange={v => { setPkg(v); if (v) setName(pretty(v)) }}>
              <SelectTrigger id="pkg"><SelectValue placeholder={t('noMoreApps')} /></SelectTrigger>
              <SelectContent>
                {free.map(i => (
                  <SelectItem key={i.package} value={i.package}>
                    <span className="flex flex-wrap items-baseline gap-x-2">
                      <span>{pretty(i.package)}</span>
                      <span dir="ltr" className="text-sm break-all text-muted-foreground">{i.package}</span>
                      <span className="text-sm text-muted-foreground">({t('onHeadsets', { n: i.count })})</span>
                    </span>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="aname">{t('displayName')}</Label>
            <Input id="aname" maxLength={80} placeholder="Beat Saber" value={name} onChange={e => setName(e.target.value)} />
          </div>
          <Button disabled={s.busy} onClick={submit}>{t('addToList')}</Button>
        </Adder>
      </div>
      <Dock>
        <p className="mb-3 flex min-h-[22px] flex-wrap gap-x-2 text-sm text-muted-foreground">
          <span className="shrink-0">{t(running ? 'runningNow' : 'selected')}</span>
          <b className="max-w-full truncate font-medium text-foreground"><bdi>{running ? s.session.name : cur ? cur.name : '—'}</bdi></b>
          {running && remaining >= 0 && <ClosesIn sec={remaining} template={I18N[s.lang].closesIn} />}
        </p>
        <div role="group" aria-label={t('duration')} className="mb-3 flex flex-wrap items-center gap-1.5">
          <span className="me-1 text-sm text-muted-foreground">{t('duration')}</span>
          {MINUTES.map(m => (
            <button
              key={m}
              aria-pressed={s.minutes === m}
              onClick={() => setMinutes(m)}
              className={cn(
                'min-h-8 rounded-md border px-3 text-sm tabular-nums transition-colors',
                s.minutes === m ? 'border-transparent bg-foreground font-medium text-background' : 'text-muted-foreground hover:text-foreground',
              )}
            >
              {m || t('noLimit')}
            </button>
          ))}
        </div>
        <Button variant="default" size="lg" className={cn(PLAY_BTN, 'whitespace-normal')} disabled={s.busy} onClick={launchAll}>
          <Play className="size-5 fill-current" />{playLabel(s, 'launchAll')}
        </Button>
        <Button variant="destructive" className="mt-2.5 w-full whitespace-normal" disabled={s.busy} onClick={closeAll}>
          {s.group ? <span className="min-w-0"><span>{t('closeOn', { g: '' })}</span><bdi>{s.group}</bdi></span> : t('closeAll')}
        </Button>
        {running && remaining >= 0 && (
          <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-background" role="progressbar"
            aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(total ? 100 - (100 * remaining) / total : 0)}>
            <div className="h-full rounded-full bg-primary transition-[width] duration-1000 ease-linear"
              style={{ width: (total ? 100 - (100 * remaining) / total : 0) + '%' }} />
          </div>
        )}
        <p className="mt-3 text-sm text-muted-foreground">{t('appHint')}</p>
      </Dock>
    </>
  )
}

// ---------- video files from this computer ----------
function FilePane({ s }: { s: State }) {
  const cur = s.files.find(f => f.name === s.selFile && !f.problem)
  const on = cur ? fileOn(s, cur) : { have: 0, all: 0 }
  const missing = on.all - on.have
  // Our player streams the film from this computer; the headset's own player needs a copy on it.
  const player = s.playMode === 'player'
  // Why the play button is off, in the operator's words.
  const why = !cur ? '' : !on.all ? t('noConnected') : player ? ''
    : missing === 1 ? t('needSendOne') : missing > 1 ? t('needSend', { n: missing }) : ''
  const usable = s.files.some(f => !f.problem)
  const folder = s.filesDir && (
    <p className="mt-3 text-sm text-muted-foreground">
      {t('filesFolder')}{' '}
      <span dir="ltr" className="inline-block text-left break-all text-foreground/85 select-all">{s.filesDir}</span>
    </p>
  )
  return (
    <>
      <div className="-m-1 min-h-[90px] flex-1 overflow-y-auto p-1">
        <PickList
          kind="file" selected={s.selFile} editing={s.editing.file} removeLabel={t('deleteFromHeadsets')}
          empty={s.filesLoaded && (
            <div className="rounded-md border border-dashed px-4 py-5">
              <b className="font-medium">{t('emptyFilesT')}</b>
              <p className="mt-1 text-muted-foreground">{t('emptyFiles')}</p>
              {folder}
            </div>
          )}
          rows={s.files.map(f => {
            if (f.problem) return { key: f.name, title: f.name, off: true, sub: t(f.problem === 'type' ? 'fileBadType' : 'fileBadName') }
            const o = fileOn(s, f)
            return {
              key: f.name, title: fileTitle(f.name),
              sub: (
                <>
                  <span dir="ltr" className="tabular-nums">{fileExt(f.name)} {fileSize(f.size)}</span>
                  {!player && o.all > 0 && <span className={cn(o.have === o.all && 'text-live')}>{' · '}{t('fileOn', { n: o.have, all: o.all })}</span>}
                </>
              ),
            }
          })}
          onPick={pickFile}
          onRemove={name => { const f = s.files.find(f => f.name === name); if (f) deleteFile(f) }}
        />
        <div className="mt-3 flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={loadFiles}><RefreshCw />{t('refresh')}</Button>
          {usable && (
            <Button variant="outline" size="sm" aria-pressed={s.editing.file} onClick={() => toggleEditing('file')}
              className={cn(s.editing.file && 'border-transparent bg-foreground font-medium text-background hover:bg-foreground')}>
              {t(s.editing.file ? 'editDone' : 'deleteFromHeadsets')}
            </Button>
          )}
        </div>
        {s.files.length > 0 && folder}
      </div>
      <Dock>
        <p className="mb-3 flex min-h-[22px] gap-2 text-sm text-muted-foreground">
          <span className="shrink-0">{t('selected')}</span>
          <b className="truncate font-medium text-foreground"><bdi>{cur ? fileTitle(cur.name) : '—'}</bdi></b>
        </p>
        <Choice label={t('playWith')} value={s.playMode} onPick={v => setPlayMode(v as PlayMode)}
          options={[['player', t('modePlayer')], ['builtin', t('modeBuiltin')]]} />
        {player && cur && (
          <Choice label={t('layoutLabel')} value={layoutOf(s, cur)} onPick={v => setLayout(cur.name, v as typeof LAYOUTS[number])}
            options={LAYOUTS.map(l => [l, t('layout_' + l)])} />
        )}
        <Button variant="default" size="lg" className={cn(PLAY_BTN, 'whitespace-normal')} disabled={s.busy || !cur || !!why}
          aria-describedby={why ? 'file-why' : undefined} onClick={playFile}>
          <Play className="size-5 fill-current" />{playLabel(s, 'playAll')}
        </Button>
        {why && <p id="file-why" className="mt-2 text-sm text-warn">{why}</p>}
        {player ? (
          <Button className="mt-2.5 w-full whitespace-normal" variant="destructive" disabled={s.busy} onClick={stopFile}>{t('stop')}</Button>
        ) : (
          <div className="mt-2.5 grid grid-cols-2 gap-2.5">
            <Button className="whitespace-normal" disabled={s.busy || !cur || !on.all} onClick={sendFile}>
              {s.sending ? <LoaderCircle className="animate-spin" /> : <Upload />}{t('sendFile')}
            </Button>
            <Button className="whitespace-normal" variant="destructive" disabled={s.busy} onClick={stopFile}>{t('stop')}</Button>
          </div>
        )}
        <p className="mt-3 text-sm text-muted-foreground">{t(player ? 'playerNote' : 'fileNote')}</p>
      </Dock>
    </>
  )
}

/** A short either-or choice: a labelled row of buttons, the chosen one pressed. */
function Choice({ label, value, options, onPick }: {
  label: string; value: string; options: string[][]; onPick: (v: string) => void
}) {
  return (
    <div role="group" aria-label={label} className="mb-3 flex flex-wrap items-center gap-1.5">
      <span className="me-1 text-sm text-muted-foreground">{label}</span>
      {options.map(([v, text]) => (
        <button
          key={v}
          aria-pressed={value === v}
          onClick={() => onPick(v)}
          className={cn(
            'min-h-8 rounded-md border px-3 py-1 text-sm transition-colors',
            value === v ? 'border-transparent bg-foreground font-medium text-background' : 'text-muted-foreground hover:text-foreground',
          )}
        >
          {text}
        </button>
      ))}
    </div>
  )
}
