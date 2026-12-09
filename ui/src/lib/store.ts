// All page state and every call to the Go program. A plain mutable store read
// through useSyncExternalStore: actions are ordinary async functions, so the
// order of requests, the busy guard and the polling match the program's API
// exactly as the previous hand-written page drove it.
import { useSyncExternalStore } from 'react'
import { getLang, setLangValue, srv, t, type Lang } from './i18n'

export interface Video { id: string; name: string }
export interface App { package: string; name: string }
export interface InstalledApp { package: string; count: number }
export interface Session { package: string; name: string; remaining_sec: number; video_id?: string }
export interface Headset {
  name: string; serial: string; ip: string; connected: boolean
  battery: number; foreground?: string; viewing: string; position_sec: number
}
export interface Result { name: string; ok: boolean; message: string }
export type Tab = 'video' | 'app'
export type ToastKind = '' | 'ok' | 'err'
interface LastAction { path: string; body: Record<string, unknown>; doing: string; doneKey: string }
interface Confirm { title: string; text: string; yes: string; resolve: (v: boolean) => void }

export interface State {
  lang: Lang
  tab: Tab
  videos: Video[]; apps: App[]; installed: InstalledApp[]; fleet: Headset[]
  session: Session
  /** Largest remaining time seen in this session: the countdown bar's full width. */
  sessionTotal: number
  /** When `session` was last read from the program (ms), to tick between polls. */
  sessionAt: number
  /** Bumped whenever the installed-app list arrives. */
  installedTick: number
  selVideo: string; selApp: string
  minutes: number
  videosLoaded: boolean; appsLoaded: boolean; fleetLoaded: boolean
  results: Record<string, Result>
  lastAction: LastAction | null
  openSerial: string; headsetOpen: boolean
  addOpen: boolean
  played: boolean
  editing: Record<Tab, boolean>
  busy: boolean
  toast: { text: string; kind: ToastKind; id: number } | null
  confirm: Confirm | null
  shotsOn: boolean
}

let state: State = {
  lang: getLang(),
  tab: localStorage.getItem('vr-tab') === 'app' ? 'app' : 'video',
  videos: [], apps: [], installed: [], fleet: [],
  session: { package: '', name: '', remaining_sec: -1 },
  sessionTotal: 0, sessionAt: 0, installedTick: 0,
  selVideo: localStorage.getItem('vr-selected') || '',
  selApp: localStorage.getItem('vr-app') || '',
  minutes: 0,
  videosLoaded: false, appsLoaded: false, fleetLoaded: false,
  results: {},
  lastAction: null,
  openSerial: '', headsetOpen: false,
  addOpen: false,
  played: localStorage.getItem('vr-played') === '1',
  editing: { video: false, app: false },
  busy: false,
  toast: null,
  confirm: null,
  shotsOn: localStorage.getItem('vr-shots') !== '0',
}

const listeners = new Set<() => void>()
function set(patch: Partial<State>) {
  state = { ...state, ...patch }
  for (const l of listeners) l()
}
export const get = () => state
export function useStore(): State {
  return useSyncExternalStore(
    cb => { listeners.add(cb); return () => listeners.delete(cb) },
    get,
  )
}

// ---------- helpers ----------
export function clock(sec: number) {
  return Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0')
}
export function pretty(pkg: string) {
  const last = pkg.split('.').pop() || ''
  return last.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/^./, c => c.toUpperCase())
}
/** 3 offline, 2 left the app or failed, 1 low battery, 0 fine. */
export function needs(h: Headset, results: Record<string, Result>) {
  const r = results[h.name]
  if (!h.connected) return 3
  if (h.viewing === 'left_app' || (r && !r.ok)) return 2
  if (h.battery >= 0 && h.battery < 20) return 1
  return 0
}
export function stateOf(h: Headset) {
  return h.connected ? h.viewing || 'closed' : 'offline'
}
export function stateText(h: Headset) {
  return h.connected ? t('v_' + stateOf(h)) : t('offline')
}
/** Playback position, shown only while playing or paused. */
export function positionOf(h: Headset) {
  return h.position_sec >= 0 && ['playing', 'paused'].includes(stateOf(h)) ? clock(h.position_sec) : ''
}
export function anyLive(fleet: Headset[] = state.fleet) {
  return fleet.some(h => h.connected && ['playing', 'paused', 'buffering', 'in_app'].includes(h.viewing))
}
export function failedHeadsets(s: State) {
  return s.fleet.filter(h => s.results[h.name] && !s.results[h.name].ok)
}
/** Headsets that need the operator come first; the rest keep their order. */
export function sortedFleet(s: State) {
  return s.fleet
    .map((h, i) => [h, i] as const)
    .sort((a, b) => needs(b[0], s.results) - needs(a[0], s.results) || a[1] - b[1])
    .map(x => x[0])
}
/** Installed apps that are not on the list yet. */
export function freeApps(s: State) {
  return s.installed.filter(i => !s.apps.some(a => a.package === i.package))
}

// ---------- toast ----------
let toastTimer: ReturnType<typeof setTimeout> | undefined
let toastId = 0
export function setMsg(text: string, kind: ToastKind = '') {
  clearTimeout(toastTimer)
  set({ toast: text ? { text, kind, id: ++toastId } : null })
  // Progress messages stay until the result replaces them.
  if (text && kind) toastTimer = setTimeout(() => set({ toast: null }), kind === 'err' ? 9000 : 4000)
}
const fail = (e: unknown) => setMsg(e instanceof Error ? e.message : t('error'), 'err')

// ---------- API ----------
async function api<T>(method: string, path: string, body?: unknown): Promise<T> {
  const opt: RequestInit = { method, headers: {} }
  if (method !== 'GET') {
    opt.headers = { 'Content-Type': 'application/json' }
    opt.body = JSON.stringify(body || {})
  }
  let res: Response
  try { res = await fetch(path, opt) } catch { throw new Error(t('noServer')) }
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(srv(data.error) || t('error'))
  return data as T
}

// ---------- confirm dialog ----------
export function confirmBox(title: string, text: string, yes: string) {
  return new Promise<boolean>(resolve => set({ confirm: { title, text, yes, resolve } }))
}
export function answerConfirm(v: boolean) {
  const c = state.confirm
  if (!c) return
  set({ confirm: null })
  c.resolve(v)
}

// ---------- simple setters ----------
export function setLang(lang: Lang) {
  setLangValue(lang)
  localStorage.setItem('vr-lang', lang)
  setMsg('')
  set({ lang })
}
export function setTab(tab: Tab) {
  localStorage.setItem('vr-tab', tab)
  set({ tab })
}
export function pickVideo(id: string) {
  localStorage.setItem('vr-selected', id)
  set({ selVideo: id })
}
export function pickApp(pkg: string) {
  localStorage.setItem('vr-app', pkg)
  set({ selApp: pkg })
}
export const setMinutes = (minutes: number) => set({ minutes })
export const toggleEditing = (kind: Tab) => set({ editing: { ...state.editing, [kind]: !state.editing[kind] } })
export function setShotsOn(on: boolean) {
  localStorage.setItem('vr-shots', on ? '1' : '0')
  set({ shotsOn: on })
}
export const setAddOpen = (addOpen: boolean) => set({ addOpen })
export const openHeadset = (serial: string) => set({ openSerial: serial, headsetOpen: true })
export const closeHeadset = () => set({ headsetOpen: false })

// ---------- loading ----------
export async function loadVideos() {
  try {
    const videos = await api<Video[]>('GET', '/api/playlist')
    const patch: Partial<State> = { videos, videosLoaded: true }
    if (!videos.length) patch.editing = { ...state.editing, video: false }
    else if (!videos.some(v => v.id === state.selVideo)) patch.selVideo = videos[0].id
    set(patch)
  } catch (e) { fail(e) }
}
export async function loadApps(withInstalled: boolean) {
  try {
    const d = await api<{ apps: App[]; session: Session; installed?: InstalledApp[] }>(
      'GET', '/api/apps' + (withInstalled ? '' : '?installed=0'))
    const apps = d.apps || []
    const patch: Partial<State> = { apps, session: d.session, sessionAt: Date.now(), appsLoaded: true }
    if (d.installed) { patch.installed = d.installed; patch.installedTick = state.installedTick + 1 }
    if (!apps.length) patch.editing = { ...state.editing, app: false }
    else if (!apps.some(a => a.package === state.selApp)) patch.selApp = apps[0].package
    patch.sessionTotal = d.session.package && d.session.remaining_sec >= 0
      ? Math.max(state.sessionTotal, d.session.remaining_sec) : 0
    set(patch)
  } catch (e) { fail(e) }
}
let refreshing = false
export async function refresh() {
  if (refreshing) return
  refreshing = true
  try {
    const fleet = await api<Headset[]>('GET', '/api/status')
    const patch: Partial<State> = { fleet, fleetLoaded: true }
    // The headset whose dialog is open was removed: close the dialog.
    if (state.headsetOpen && !fleet.some(h => h.serial === state.openSerial)) patch.headsetOpen = false
    set(patch)
  } catch (e) { fail(e) }
  refreshing = false
}
export function refreshAll() { refresh(); loadApps(true) }

// ---------- actions on headsets ----------
async function act(path: string, body: Record<string, unknown>, doing: string, doneKey: string, targeted = false) {
  if (state.busy) return
  set({ busy: true }); setMsg(doing)
  try {
    const list = await api<Result[]>('POST', path, body)
    let results = state.results
    const patch: Partial<State> = {}
    if (!targeted) {
      results = {}
      const { serials: _serials, ...rest } = body
      patch.lastAction = { path, body: rest, doing, doneKey }
    }
    results = { ...results }
    for (const r of list) results[r.name] = r
    patch.results = results
    const ok = list.filter(r => r.ok).length, d = t(doneKey)
    if (ok && (doneKey === 'd_play' || doneKey === 'd_launch')) {
      patch.played = true
      localStorage.setItem('vr-played', '1')
    }
    set(patch)
    setMsg(ok === list.length ? t('doneAll', { d, ok }) : t('donePart', { d, ok, all: list.length }),
      ok === list.length ? 'ok' : 'err')
  } catch (e) { fail(e) }
  set({ busy: false })
  await Promise.all([refresh(), loadApps(false)])
}
function chosenVideo() {
  const v = state.videos.find(v => v.id === state.selVideo)
  if (!v) setMsg(t('pickVideo'), 'err')
  return v
}
export function playAll() {
  const v = chosenVideo()
  if (v) act('/api/play', { url: v.id }, t('sending', { n: v.name }), 'd_play')
}
export async function restartAll() {
  const v = chosenVideo()
  if (!v || (anyLive() && !await confirmBox(t('cfRestartT'), t('cfRestartB'), t('cfRestartY')))) return
  act('/api/restart', { url: v.id }, t('restarting'), 'd_restart')
}
export async function stopAll() {
  if (anyLive() && !await confirmBox(t('cfStopT'), t('cfStopB'), t('cfStopY'))) return
  act('/api/stop', {}, t('stopping'), 'd_stop')
}
export function release() {
  act('/api/release', {}, t('releasing'), 'd_release')
}
export function launchAll() {
  const a = state.apps.find(a => a.package === state.selApp)
  if (!a) return setMsg(t('pickApp'), 'err')
  set({ sessionTotal: 0 })
  act('/api/apps/launch', { package: a.package, minutes: state.minutes }, t('launching', { n: a.name }), 'd_launch')
}
export async function closeAll() {
  if (state.session.package && !await confirmBox(t('cfCloseT'), t('cfCloseB'), t('cfCloseY'))) return
  act('/api/apps/stop', {}, t('closing'), 'd_close')
}
export function retryFailed() {
  const failed = failedHeadsets(state), last = state.lastAction
  if (!last || !failed.length) return
  act(last.path, { ...last.body, serials: failed.map(h => h.serial) }, last.doing, last.doneKey, true)
}
export function dismissFailed() {
  const results = { ...state.results }
  for (const h of failedHeadsets(state)) delete results[h.name]
  set({ results })
}

// ---------- one headset ----------
/** The video a single headset would play: the running one, else the selected one. */
export function headsetVideo(s: State) {
  return s.videos.find(v => v.id === (s.session.video_id || s.selVideo))
}
function one(path: string, body: Record<string, unknown>, doing: string, doneKey: string) {
  set({ headsetOpen: false })
  act(path, { ...body, serials: [state.openSerial] }, doing, doneKey, true)
}
export function playHere() {
  const s = state.session
  if (s.package) return one('/api/apps/launch', { package: s.package, minutes: 0 }, t('launching', { n: s.name }), 'd_launch')
  const v = headsetVideo(state)
  if (v) one('/api/play', { url: v.id }, t('sending', { n: v.name }), 'd_play')
}
export function restartHere() {
  const v = headsetVideo(state)
  if (v) one('/api/restart', { url: v.id }, t('restarting'), 'd_restart')
}
export function stopHere() {
  if (state.session.package) one('/api/apps/stop', {}, t('closing'), 'd_close')
  else one('/api/stop', {}, t('stopping'), 'd_stop')
}
export async function removeHeadset() {
  const h = state.fleet.find(h => h.serial === state.openSerial)
  set({ headsetOpen: false })
  if (!h || !await confirmBox(t('cfRemoveT'), h.name, t('cfRemoveY'))) return
  try { await api('DELETE', '/api/headsets/' + encodeURIComponent(h.serial)); refresh() } catch (e) { fail(e) }
}
/** Adds the headset on the USB cable; resolves true when it was added. */
export async function addHeadset(name: string) {
  if (state.busy) return false
  set({ busy: true }); setMsg(t('connecting'))
  let added = false
  try {
    const h = await api<Headset>('POST', '/api/headsets', { name })
    added = true
    set({ addOpen: false })
    setMsg(t('headsetAdded', { n: h.name }), 'ok')
  } catch (e) { fail(e) }
  set({ busy: false })
  refresh(); loadApps(true)
  return added
}

// ---------- the lists ----------
export async function addVideo(url: string, name: string) {
  if (state.busy) return false
  set({ busy: true }); setMsg(t('adding'))
  let added = false
  try {
    const v = await api<Video>('POST', '/api/playlist', { url, name })
    added = true
    pickVideo(v.id)
    setMsg(t('added', { n: v.name }), 'ok')
  } catch (e) { fail(e) }
  set({ busy: false })
  loadVideos()
  return added
}
export async function removeVideo(v: Video) {
  if (!await confirmBox(t('cfRemoveT'), v.name, t('cfRemoveY'))) return
  try { await api('DELETE', '/api/playlist/' + encodeURIComponent(v.id)); loadVideos() } catch (e) { fail(e) }
}
export async function addApp(pkg: string, name: string) {
  if (state.busy) return false
  if (!pkg) { setMsg(t('noAppChoice'), 'err'); return false }
  set({ busy: true })
  let added = false
  try {
    const a = await api<App>('POST', '/api/apps', { package: pkg, name })
    added = true
    pickApp(a.package)
    setMsg(t('added', { n: a.name }), 'ok')
  } catch (e) { fail(e) }
  set({ busy: false })
  loadApps(true)
  return added
}
export async function removeApp(a: App) {
  if (!await confirmBox(t('cfRemoveT'), a.name, t('cfRemoveY'))) return
  try { await api('DELETE', '/api/apps/' + encodeURIComponent(a.package)); loadApps(true) } catch (e) { fail(e) }
}

// ---------- start ----------
let started = false
export function start() {
  if (started) return
  started = true
  loadVideos(); loadApps(true); refresh()
  setInterval(() => { if (!state.busy && !document.hidden) { refresh(); loadApps(false) } }, 5000)
}
