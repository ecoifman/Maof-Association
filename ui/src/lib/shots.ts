// Live screenshots: one polling loop per headset, a new picture every 3 s.
// Paused while the tab is hidden, the live-view switch is off, or the headset
// is offline. Blob URLs are revoked as soon as they are replaced.
import { useEffect, useSyncExternalStore } from 'react'
import { get, type Headset } from './store'

interface Shot { url: string; visible: boolean; live: boolean }

const shots = new Map<string, Shot>()
let snapshot: Record<string, string> = {} // serial -> visible blob URL
const listeners = new Set<() => void>()

function publish() {
  const next: Record<string, string> = {}
  for (const [serial, s] of shots) if (s.visible && s.url) next[serial] = s.url
  snapshot = next
  for (const l of listeners) l()
}
function show(s: Shot, visible: boolean) {
  if (s.visible === visible) return
  s.visible = visible
  publish()
}

async function loop(serial: string, s: Shot) {
  while (shots.get(serial) === s) {
    if (s.live && get().shotsOn && !document.hidden) {
      try {
        const res = await fetch('/api/screen/' + encodeURIComponent(serial))
        if (!res.ok) throw new Error('no picture')
        const url = URL.createObjectURL(await res.blob())
        const old = s.url
        s.url = url
        s.visible = true
        if (shots.get(serial) === s) publish()
        if (old) setTimeout(() => URL.revokeObjectURL(old), 1000) // after the <img> has swapped
      } catch { show(s, false) }
    } else show(s, false)
    await new Promise(r => setTimeout(r, 3000))
  }
  if (s.url) URL.revokeObjectURL(s.url)
}

/** Keeps one loop per registered headset; returns serial -> picture URL. */
export function useShots(fleet: Headset[]): Record<string, string> {
  useEffect(() => {
    for (const h of fleet) {
      let s = shots.get(h.serial)
      if (!s) {
        s = { url: '', visible: false, live: h.connected }
        shots.set(h.serial, s)
        loop(h.serial, s)
      }
      s.live = h.connected
    }
    let dropped = false
    for (const serial of [...shots.keys()]) {
      if (!fleet.some(h => h.serial === serial)) { shots.delete(serial); dropped = true }
    }
    if (dropped) publish()
  }, [fleet])
  return useSyncExternalStore(
    cb => { listeners.add(cb); return () => listeners.delete(cb) },
    () => snapshot,
  )
}
