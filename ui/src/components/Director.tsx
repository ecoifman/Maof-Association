// The director's panel: shown while the VR Control player is showing a film.
// The same film plays here, muted, as the flat picture; a dot marks where
// each viewer is looking, and a click on the picture tells them where to look.
import { useEffect, useRef, useState, type KeyboardEvent, type MouseEvent } from 'react'
import { CircleOff, Pause, Play, RotateCcw, Square } from 'lucide-react'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { t } from '@/lib/i18n'
import {
  clock, lookHere, pauseShow, restartShow, resumeShow, stopFile, type Layout, type Look, type PlayerState, type State,
  type Viewer,
} from '@/lib/store'
import { cn } from '@/lib/utils'

const RAD = Math.PI / 180
// The flat screen as the player page draws it: 6 wide, 4 away from the viewer.
const SCREEN_W = 6, SCREEN_DIST = 4

/** Where a direction falls on the picture, as fractions of its width and height. */
export function project(layout: Layout, look: Look, aspect: number) {
  if (layout !== 'flat') return { x: (look.yaw + 180) / 360, y: (90 - look.pitch) / 180 }
  const y = look.yaw * RAD, p = look.pitch * RAD
  const dx = Math.sin(y) * Math.cos(p), dy = Math.sin(p), dz = Math.cos(y) * Math.cos(p)
  // Looking away from the screen: the dot waits at the nearest edge.
  if (dz < 0.05) return { x: dx >= 0 ? 1 : 0, y: Math.min(1, Math.max(0, 0.5 - dy)) }
  const clamp = (v: number) => Math.min(1, Math.max(0, v))
  return {
    x: clamp(0.5 + (dx / dz) * SCREEN_DIST / SCREEN_W),
    y: clamp(0.5 - (dy / dz) * SCREEN_DIST / (SCREEN_W / aspect)),
  }
}
/** The direction of a point of the picture. */
export function unproject(layout: Layout, x: number, y: number, aspect: number): Look {
  if (layout !== 'flat') return { yaw: x * 360 - 180, pitch: 90 - y * 180 }
  const px = (x - 0.5) * SCREEN_W, py = (0.5 - y) * SCREEN_W / aspect
  return { yaw: Math.atan2(px, SCREEN_DIST) / RAD, pitch: Math.atan2(py, Math.hypot(px, SCREEN_DIST)) / RAD }
}

/** A viewer's direction in words, for the list that is read out. */
function direction(v: Look) {
  const yaw = Math.round(Math.abs(v.yaw)), pitch = Math.round(Math.abs(v.pitch))
  const side = yaw < 15 ? t('dAhead') : yaw > 165 ? t('dBehind') : t(v.yaw > 0 ? 'dRight' : 'dLeft', { d: yaw })
  return pitch < 10 ? side : side + ', ' + t(v.pitch > 0 ? 'dUp' : 'dDown', { d: pitch })
}
const watches = (v: Viewer) => v.connected && v.in_vr && v.state !== 'ended' && v.state !== 'idle'

/** Where the film is right now: the last reading, moved on by the time since. */
function useFilmTime(p: PlayerState, readAt: number) {
  const [, tick] = useState(0)
  const playing = p.phase === 'playing'
  useEffect(() => {
    if (!playing) return
    const id = setInterval(() => tick(n => n + 1), 250)
    return () => clearInterval(id)
  }, [playing])
  const pos = p.position + (playing ? Math.max(0, Date.now() - readAt) / 1000 : 0)
  return p.duration > 0 ? Math.min(pos, p.duration) : pos
}

export function Director({ s }: { s: State }) {
  if (!s.show) return null
  return <Panel s={s} p={s.show} />
}

function Panel({ s, p }: { s: State; p: PlayerState }) {
  const video = useRef<HTMLVideoElement>(null)
  const [aspect, setAspect] = useState(16 / 9)
  const [broken, setBroken] = useState(false)
  const now = useFilmTime(p, s.showAt)
  const src = '/media/' + encodeURIComponent(p.name)
  useEffect(() => setBroken(false), [src])

  // The preview follows the show's clock: a jump when it is far off, else it just runs.
  useEffect(() => {
    const v = video.current
    if (!v || broken) return
    const want = p.position + (p.phase === 'playing' ? Math.max(0, Date.now() - s.showAt) / 1000 : 0)
    if (p.phase === 'playing') {
      if (Math.abs(v.currentTime - want) > 0.7) v.currentTime = want
      if (v.paused) v.play().catch(() => {})
    } else {
      if (!v.paused) v.pause()
      if (Math.abs(v.currentTime - want) > 0.2) v.currentTime = want
    }
  }, [p.position, p.phase, s.showAt, broken])

  const shape = p.layout === 'flat' ? aspect : 2
  const at = (look: Look) => project(p.layout, look, aspect)
  const onPick = (e: MouseEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect()
    lookHere(unproject(p.layout, (e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height, aspect))
  }
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.target !== e.currentTarget) return
    if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); lookHere(null); return }
    const step = { ArrowLeft: [-10, 0], ArrowRight: [10, 0], ArrowUp: [0, 10], ArrowDown: [0, -10] }[e.key]
    if (!step) return
    e.preventDefault()
    const from = p.look || { yaw: 0, pitch: 0 }
    const yaw = p.look ? ((from.yaw + step[0] + 540) % 360) - 180 : 0
    lookHere({ yaw, pitch: Math.max(-80, Math.min(80, p.look ? from.pitch + step[1] : 0)) })
  }
  const watching = p.headsets.filter(watches)
  const phase = { loading: 'warn', playing: 'live', paused: 'warn', ended: 'info' }[p.phase] as 'warn' | 'live' | 'info' | undefined
  const mark = p.look && at(p.look)

  return (
    <section aria-label={t('director')} className="mb-4 rounded-xl border bg-card p-3 shadow-[0_1px_2px_rgb(28_37_65/0.05),0_12px_28px_-16px_rgb(28_37_65/0.18)] sm:p-4">
      <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <h3 className="font-semibold">{t('director')}</h3>
        <Badge variant={phase}>
          <i className={cn('size-1.5 rounded-full bg-current', p.phase === 'playing' && 'pulse-live')} />
          {t('ph_' + p.phase)}
        </Badge>
        <span dir="ltr" className="text-sm text-muted-foreground tabular-nums">
          {clock(Math.floor(now))}{p.duration > 0 && ' / ' + clock(Math.floor(p.duration))}
        </span>
        <span className="text-sm text-muted-foreground">{t('watching', { n: watching.length, all: p.headsets.length })}</span>
      </div>

      <div
        role="group" tabIndex={0} aria-label={t('dirPicture')} aria-describedby="dir-hint" onClick={onPick} onKeyDown={onKey}
        className="graticule relative w-full cursor-crosshair overflow-hidden rounded-md bg-black select-none"
        style={{ aspectRatio: String(shape) }}
      >
        {!broken && (
          <video
            ref={video} src={src} muted playsInline preload="auto" aria-hidden="true" tabIndex={-1}
            onLoadedMetadata={e => { const v = e.currentTarget; if (v.videoWidth && v.videoHeight) setAspect(v.videoWidth / v.videoHeight) }}
            onError={() => setBroken(true)}
            // A top-bottom 3D film: only the upper picture (the left eye) is shown.
            className={cn('pointer-events-none absolute inset-x-0 top-0 w-full object-fill', p.layout === 'stereo_tb360' ? 'h-[200%]' : 'h-full',
              p.phase === 'ended' && 'opacity-30')}
          />
        )}
        {mark && (
          <span aria-hidden="true" style={{ left: mark.x * 100 + '%', top: mark.y * 100 + '%' }}
            className="pointer-events-none absolute size-10 -translate-x-1/2 -translate-y-1/2 rounded-full border-[3px] border-sun shadow-[0_0_14px_2px_rgb(245_184_65/0.7),inset_0_0_10px_rgb(245_184_65/0.5)]" />
        )}
        {watching.map(v => <Dot key={v.serial} v={v} pos={at(v)} />)}
      </div>

      <p id="dir-hint" className="mt-2 text-sm text-muted-foreground">{broken ? t('noPreview') + ' ' : ''}{t('dirHint')}</p>
      <ul className="sr-only" aria-label={t('viewersList')}>
        {p.headsets.map(v => <li key={v.serial}>{v.name}: {watches(v) ? direction(v) : t('notWatching')}</li>)}
        {p.look && <li>{t('lookMark')}: {direction(p.look)}</li>}
      </ul>

      <div className="mt-3 grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
        {p.phase === 'paused'
          ? <Button variant="default" disabled={s.busy} onClick={resumeShow}><Play className="fill-current" />{t('resume')}</Button>
          : <Button disabled={s.busy || p.phase !== 'playing'} onClick={pauseShow}><Pause />{t('pause')}</Button>}
        <Button className="whitespace-normal" disabled={s.busy} onClick={restartShow}><RotateCcw />{t('restart')}</Button>
        <Button disabled={!p.look} onClick={() => lookHere(null)}><CircleOff />{t('clearLook')}</Button>
        <Button className="whitespace-normal sm:ms-auto" variant="destructive" disabled={s.busy} onClick={stopFile}><Square />{t('stop')}</Button>
      </div>
    </section>
  )
}

/** One viewer's gaze. The name shows on hover and on keyboard focus; pressing it marks that spot. */
function Dot({ v, pos }: { v: Viewer; pos: { x: number; y: number } }) {
  // Crossing the seam at the back of the picture: jump, do not slide across it.
  const last = useRef(pos.x)
  const jump = Math.abs(pos.x - last.current) > 0.5
  useEffect(() => { last.current = pos.x })
  return (
    <button
      type="button" aria-label={v.name + ': ' + direction(v)}
      onClick={e => { e.stopPropagation(); lookHere({ yaw: v.yaw, pitch: v.pitch }) }}
      style={{ left: pos.x * 100 + '%', top: pos.y * 100 + '%' }}
      className={cn(
        'group/dot absolute size-6 -translate-x-1/2 -translate-y-1/2 cursor-pointer rounded-full',
        !jump && 'transition-[left,top] duration-1000 ease-linear',
      )}
    >
      <span className="absolute inset-1 rounded-full border-2 border-[#06281b] bg-live shadow-[0_0_0_1.5px_rgb(255_255_255/0.85)]" />
      {/* Inside the picture's edges: below the dot near the top, pulled in near the sides. */}
      <span className={cn(
        'pointer-events-none absolute hidden max-w-40 truncate rounded-md bg-background/95 px-2 py-0.5 text-sm whitespace-nowrap text-foreground',
        pos.y < 0.2 ? 'top-full mt-1' : 'bottom-full mb-1',
        pos.x < 0.15 ? 'left-0' : pos.x > 0.85 ? 'right-0' : 'left-1/2 -translate-x-1/2',
        'group-hover/dot:block group-focus-visible/dot:block',
      )}>
        <bdi>{v.name}</bdi>
      </span>
    </button>
  )
}
