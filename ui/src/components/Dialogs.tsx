import { useRef, useState } from 'react'

import { ringOf } from '@/components/Fleet'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Visor } from '@/components/Visor'
import { t } from '@/lib/i18n'
import {
  addHeadset, answerConfirm, closeHeadset, headsetVideo, playHere, positionOf, removeHeadset, restartHere,
  setAddOpen, stateText, stopHere, type State,
} from '@/lib/store'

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
          {(app || v) && (
            <Button variant="default" className="whitespace-normal" disabled={s.busy} onClick={playHere}>
              {app ? t('launchHere', { n: s.session.name }) : t('playHere', { n: v!.name })}
            </Button>
          )}
          {!app && v && <Button className="whitespace-normal" disabled={s.busy} onClick={restartHere}>{t('restartHere')}</Button>}
          <Button variant="destructive" className="whitespace-normal" disabled={s.busy} onClick={stopHere}>
            {t(app ? 'closeHere' : 'stopHere')}
          </Button>
          <Button onClick={closeHeadset}>{t('close')}</Button>
          <Button variant="link" size="sm" onClick={removeHeadset}>{t('removeHeadset')}</Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
