import { useRef, useState, type ReactNode } from 'react'

import { ringOf } from '@/components/Fleet'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Visor } from '@/components/Visor'
import { t } from '@/lib/i18n'
import {
  addHeadset, answerConfirm, closeHeadset, groupsOf, headsetVideo, playHere, positionOf, removeHeadset, restartHere,
  setAddOpen, setHeadsetGroup, stateText, stopHere, type Headset, type State,
} from '@/lib/store'
import { cn, fileTitle } from '@/lib/utils'

/** Remembers the last non-empty value so a closing dialog keeps its content. */
function useLast<T>(value: T | null | undefined): T | undefined {
  const ref = useRef<T | undefined>(undefined)
  if (value != null) ref.current = value
  return ref.current
}

export function ConfirmDialog({ s }: { s: State }) {
  const c = useLast(s.confirm)
  const no = useRef<HTMLButtonElement>(null)
  return (
    <Dialog open={!!s.confirm} onOpenChange={o => { if (!o) answerConfirm(false) }}>
      <DialogContent onOpenAutoFocus={e => { e.preventDefault(); no.current?.focus() }}>
        <DialogTitle>{c?.title}</DialogTitle>
        <DialogDescription>{c?.text}</DialogDescription>
        <div className="mt-5 grid grid-cols-2 gap-2.5">
          <Button ref={no} onClick={() => answerConfirm(false)}>{t('cancel')}</Button>
          <Button variant="destructive" className="whitespace-normal" onClick={() => answerConfirm(true)}>{c?.yes}</Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}

export function AddHeadsetDialog({ s }: { s: State }) {
  const [name, setName] = useState('')
  const input = useRef<HTMLInputElement>(null)
  const submit = async () => { if (await addHeadset(name)) setName('') }
  return (
    <Dialog open={s.addOpen} onOpenChange={setAddOpen}>
      <DialogContent onOpenAutoFocus={e => { e.preventDefault(); input.current?.focus() }}>
        <DialogTitle>{t('addHeadset')}</DialogTitle>
        <DialogDescription>{t('addHeadsetHelp')}</DialogDescription>
        <div className="mt-5 grid gap-2.5">
          <Input ref={input} maxLength={40} placeholder={t('headsetName')} aria-label={t('headsetName')} value={name}
            onChange={e => setName(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') submit() }} />
          <Button variant="default" className="whitespace-normal" disabled={s.busy} onClick={submit}>{t('addHeadsetBtn')}</Button>
          <Button onClick={() => setAddOpen(false)}>{t('close')}</Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}

export function HeadsetDialog({ s, shots }: { s: State; shots: Record<string, string> }) {
  const h = useLast(s.fleet.find(h => h.serial === s.openSerial))
  const open = s.headsetOpen && !!h
  if (!h) return null
  const v = headsetVideo(s)
  const app = !!s.session.package
  const file = app ? '' : s.session.file || ''
  const src = s.shotsOn ? shots[h.serial] : undefined
  const pos = positionOf(h)
  const state = stateText(h) + (pos ? ' ' + pos : '') +
    (h.connected && h.battery >= 0 ? ', ' + t('battery') + ' ' + h.battery + '%' : '')
  return (
    <Dialog open={open} onOpenChange={o => { if (!o) closeHeadset() }}>
      <DialogContent>
        {src && <Visor src={src} ring={ringOf(h, s.results[h.name])} className="mb-4" />}
        <DialogTitle><bdi>{h.name}</bdi></DialogTitle>
        <DialogDescription>{state}</DialogDescription>
        <div className="mt-5 grid gap-2.5">
          {(app || file || v) && (
            <Button variant="default" className="whitespace-normal" disabled={s.busy} onClick={playHere}>
              {app ? t('launchHere', { n: s.session.name }) : t('playHere', { n: fileTitle(file) || v!.name })}
            </Button>
          )}
          {!app && !file && v && <Button className="whitespace-normal" disabled={s.busy} onClick={restartHere}>{t('restartHere')}</Button>}
          <Button variant="destructive" className="whitespace-normal" disabled={s.busy} onClick={stopHere}>
            {t(app ? 'closeHere' : 'stopHere')}
          </Button>
          <GroupField key={h.serial + '|' + (h.group || '')} h={h} groups={groupsOf(s.fleet)} />
          <Button onClick={closeHeadset}>{t('close')}</Button>
          <Button variant="link" size="sm" onClick={removeHeadset}>{t('removeHeadset')}</Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}

/** The headset's group: type a new name, or pick one that is already in use. */
function GroupField({ h, groups }: { h: Headset; groups: string[] }) {
  const current = h.group || ''
  const [name, setName] = useState(current)
  const save = () => { if (name.trim() !== current) setHeadsetGroup(name) }
  return (
    <div className="my-1.5 grid gap-1.5 border-y py-4">
      <Label htmlFor="hgroup">{t('group')}</Label>
      <div className="flex gap-2">
        <Input id="hgroup" className="min-w-0 flex-1" maxLength={40} placeholder={t('groupHint')} autoComplete="off" value={name}
          onChange={e => setName(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') save() }} />
        <Button disabled={name.trim() === current} onClick={save}>{t('save')}</Button>
      </div>
      {(groups.length > 0) && (
        <div role="group" aria-label={t('groupExisting')} className="mt-1 flex flex-wrap gap-1.5">
          {groups.map(g => <Chip key={g} on={g === current} onClick={() => setHeadsetGroup(g)}><bdi>{g}</bdi></Chip>)}
          {current && <Chip on={false} onClick={() => setHeadsetGroup('')}>{t('noGroup')}</Chip>}
        </div>
      )}
    </div>
  )
}

function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button aria-pressed={on} onClick={onClick}
      className={cn(
        'min-h-8 max-w-full truncate rounded-md border px-3 text-sm transition-colors',
        on ? 'border-transparent bg-foreground font-medium text-background' : 'text-muted-foreground hover:text-foreground',
      )}>
      {children}
    </button>
  )
}
