// All page state and every call to the Go program. A plain mutable store read
// through useSyncExternalStore: actions are ordinary async functions, so the
// order of requests, the busy guard and the polling match the program's API
// exactly as the previous hand-written page drove it.
import { fileTitle } from './utils'
import { useSyncExternalStore } from 'react'
import { getLang, setLangValue, srv, t, type Lang } from './i18n'

export interface Video { id: string; name: string }
export interface App { package: string; name: string }
export interface InstalledApp { package: string; count: number }
/** How the VR Control player projects a film. */
export type Layout = 'mono360' | 'stereo_tb360' | 'flat'
export const LAYOUTS: Layout[] = ['mono360', 'stereo_tb360', 'flat']
/** Who plays a file: our player page, or the headset's own video player. */
export type PlayMode = 'player' | 'builtin'
/** `mode` is 'player' while `file` is shown by the VR Control player. */
export interface Session {
  package: string; name: string; remaining_sec: number; video_id?: string; file?: string; group?: string
  mode?: string; layout?: string
}
/** What a headset's player page last reported. Angles in degrees: yaw 0 is the middle of the picture, right is positive. */
export interface PlayerReport {
  connected: boolean; in_vr: boolean; state: string; position: number; duration: number; yaw: number; pitch: number; age_ms: number
}
export interface Viewer extends PlayerReport { serial: string; name: string }
export interface Look { yaw: number; pitch: number }
/** The player's show, for the director's panel. `phase`: loading, playing, paused or ended. */
export interface PlayerState {
  active: boolean; name: string; layout: Layout; phase: string; position: number; duration: number
  look: Look | null; headsets: Viewer[]
}
export interface Headset {
  name: string; serial: string; ip: string; connected: boolean
  battery: number; foreground?: string; viewing: string; position_sec: number; group?: string
  player?: PlayerReport
}
/** A file of the videos folder. `problem` is '' when it can be sent; `on` lists the serials that hold it. */
export interface FileInfo { name: string; size: number; problem: string; on: string[]; layout?: Layout }
export interface Result { name: string; ok: boolean; message: string }
export type Tab = 'video' | 'app' | 'file'
export type ToastKind = '' | 'ok' | 'err'
interface LastAction { path: string; body: Record<string, unknown>; doing: string; doneKey: string }
interface Confirm { title: string; text: string; yes: string; resolve: (v: boolean) => void }

export interface State {
  lang: Lang
  tab: Tab
  videos: Video[]; apps: App[]; installed: InstalledApp[]; fleet: Headset[]
  files: FileInfo[]
  /** Full path of the videos folder on this computer. */
  filesDir: string
  /** The group the big actions go to; '' for every headset. */
  group: string
  session: Session
  /** Largest remaining time seen in this session: the countdown bar's full width. */
  sessionTotal: number
  /** When `session` was last read from the program (ms), to tick between polls. */
  sessionAt: number
  /** Bumped whenever the installed-app list arrives. */
  installedTick: number
  selVideo: string; selApp: string; selFile: string
  minutes: number
  videosLoaded: boolean; appsLoaded: boolean; fleetLoaded: boolean; filesLoaded: boolean
  /** A file is being copied to the headsets. */
  sending: boolean
  /** The player is being opened on the headsets: the page keeps refreshing meanwhile. */
  opening: boolean
  playMode: PlayMode
  /** Layouts chosen on this page, by file name, until the file is played. */
  layouts: Record<string, Layout>
  /** The player's show, read every second; `showAt` is when (ms). */
  show: PlayerState | null
  showAt: number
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
  tab: (['app', 'file'] as Tab[]).find(x => x === localStorage.getItem('vr-tab')) || 'video',
  videos: [], apps: [], installed: [], fleet: [],
  files: [], filesDir: '',
  group: localStorage.getItem('vr-group') || '',
  session: { package: '', name: '', remaining_sec: -1 },
  sessionTotal: 0, sessionAt: 0, installedTick: 0,
  selVideo: localStorage.getItem('vr-selected') || '',
  selApp: localStorage.getItem('vr-app') || '',
  selFile: localStorage.getItem('vr-file') || '',
  minutes: 0,
  videosLoaded: false, appsLoaded: false, fleetLoaded: false, filesLoaded: false,
  sending: false, opening: false,
  playMode: localStorage.getItem('vr-playmode') === 'builtin' ? 'builtin' : 'player',
  layouts: {}, show: null, showAt: 0,
  results: {},
  lastAction: null,
  openSerial: '', headsetOpen: false,
  addOpen: false,
  played: localStorage.getItem('vr-played') === '1',
  editing: { video: false, app: false, file: false },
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
  if (h.viewing === 'left_app' || h.viewing === 'waiting_start' || (r && !r.ok)) return 2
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
/** Sizes as the file manager shows them. */
export function fileSize(bytes: number) {
  const units = ['B', 'KB', 'MB', 'GB']
  let n = bytes, u = 0
  while (n >= 1024 && u < units.length - 1) { n /= 1024; u++ }
  return (u === 0 || n >= 100 ? Math.round(n) : n.toFixed(1)) + ' ' + units[u]
}
/** The names of the groups in use, in alphabetical order. */
export function groupsOf(fleet: Headset[]) {
  return [...new Set(fleet.map(h => h.group || '').filter(Boolean))].sort((a, b) => a.localeCompare(b))
}
/** The headsets the big actions go to: the chosen group, else everyone. */
export function targetOf(s: State) {
  return s.group ? s.fleet.filter(h => h.group === s.group) : s.fleet
}
/** On how many of the connected target headsets the file already is. */
export function fileOn(s: State, f: FileInfo) {
  const connected = targetOf(s).filter(h => h.connected)
  return { have: connected.filter(h => f.on.includes(h.serial)).length, all: connected.length }
}
export function anyLive(fleet: Headset[] = targetOf(state)) {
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
  if (tab === 'file') loadFiles()
}
export function pickVideo(id: string) {
  localStorage.setItem('vr-selected', id)
  set({ selVideo: id })
}
export function pickFile(name: string) {
  localStorage.setItem('vr-file', name)
  set({ selFile: name })
}
export function setGroup(group: string) {
  if (group) localStorage.setItem('vr-group', group)
  else localStorage.removeItem('vr-group')
  set({ group })
}
export function pickApp(pkg: string) {
  localStorage.setItem('vr-app', pkg)
  set({ selApp: pkg })
}
export const setMinutes = (minutes: number) => set({ minutes })
export function setPlayMode(playMode: PlayMode) {
  localStorage.setItem('vr-playmode', playMode)
  set({ playMode })
}
export const setLayout = (name: string, layout: Layout) => set({ layouts: { ...state.layouts, [name]: layout } })
/** The layout a file will be played in: chosen here, else the remembered one. */
export function layoutOf(s: State, f: FileInfo): Layout {
  return s.layouts[f.name] || f.layout || 'mono360'
}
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
    // The chosen group has no headsets any more: back to everyone.
    if (state.group && !fleet.some(h => h.group === state.group)) {
      patch.group = ''
      localStorage.removeItem('vr-group')
    }
    set(patch)
  } catch (e) { fail(e) }
  refreshing = false
}
let loadingFiles = false
export async function loadFiles() {
  if (loadingFiles) return
  loadingFiles = true
  try {
    const d = await api<{ dir: string; files: FileInfo[] }>('GET', '/api/files')
    const files = d.files || []
    const patch: Partial<State> = { files, filesDir: d.dir, filesLoaded: true }
    const usable = files.filter(f => !f.problem)
    if (!usable.length) patch.editing = { ...state.editing, file: false }
    if (!usable.some(f => f.name === state.selFile)) patch.selFile = usable[0]?.name || ''
    set(patch)
  } catch (e) { fail(e) }
  loadingFiles = false
}
/** Reads the player's show. Cheap (no headset is asked), so it runs every second. */
let loadingShow = false
export async function loadShow() {
  if (loadingShow) return
  loadingShow = true
  try {
    const show = await api<PlayerState>('GET', '/api/player/state')
    // A mark that was just set here is newer than what this reading saw.
    if (state.show && show.active && (lookBusy || Date.now() - lookAt < 1500)) show.look = state.show.look
    if (show.active || state.show) set({ show: show.active ? show : null, showAt: Date.now() })
  } catch { /* the status poll reports a lost connection */ }
  loadingShow = false
}
export function refreshAll() { refresh(); loadApps(true); if (state.tab === 'file') loadFiles() }

// ---------- actions on headsets ----------
/**
 * Who a big action goes to: nothing for every headset, or the chosen group's
 * serials with its name. Null (with a message) while the group's headsets are
 * not known yet, so an action never reaches more headsets than the page shows.
 */
function scope(): Record<string, unknown> | null {
  if (!state.group) return {}
  const serials = targetOf(state).map(h => h.serial)
  if (!state.fleetLoaded || !serials.length) { setMsg(t('loadingFleet'), 'err'); return null }
  return { serials, group: state.group }
}
/** The key of a confirm text: its group wording when a group is chosen. */
const cf = (key: string) => t(state.group ? key + 'G' : key, { g: state.group })

async function act(path: string, body: Record<string, unknown>, doing: string, doneKey: string, targeted = false) {
  if (state.busy) return
  set({ busy: true, sending: doneKey === 'd_send', opening: path === '/api/player/play' || path === '/api/player/restart' }); setMsg(doing)
  try {
    const list = await api<Result[]>('POST', path, body)
    let results = state.results
    const patch: Partial<State> = {}
    if (!targeted) {
      results = {}
      const { serials: _serials, group: _group, ...rest } = body
      patch.lastAction = { path, body: rest, doing, doneKey }
    }
    results = { ...results }
    for (const r of list) results[r.name] = r
    patch.results = results
    const ok = list.filter(r => r.ok).length, d = t(doneKey)
    if (ok && ['d_play', 'd_launch', 'd_fplay', 'd_pplay'].includes(doneKey)) {
      patch.played = true
      localStorage.setItem('vr-played', '1')
    }
    set(patch)
    setMsg(ok === list.length ? t('doneAll', { d, ok }) : t('donePart', { d, ok, all: list.length }),
      ok === list.length ? 'ok' : 'err')
  } catch (e) { fail(e) }
  set({ busy: false, sending: false, opening: false })
  await Promise.all([refresh(), loadApps(false), loadShow(), state.tab === 'file' ? loadFiles() : null])
}
function chosenVideo() {
  const v = state.videos.find(v => v.id === state.selVideo)
  if (!v) setMsg(t('pickVideo'), 'err')
  return v
}
export function playAll() {
  const v = chosenVideo(), to = v && scope()
  if (v && to) act('/api/play', { url: v.id, ...to }, t('sending', { n: v.name }), 'd_play')
}
export async function restartAll() {
  const v = chosenVideo(), to = v && scope()
  if (!v || !to || (anyLive() && !await confirmBox(cf('cfRestartT'), cf('cfRestartB'), t('cfRestartY')))) return
  act('/api/restart', { url: v.id, ...to }, t('restarting'), 'd_restart')
}
/** The VR Control player is showing a film. */
const inPlayer = () => state.session.mode === 'player'
export async function stopAll() {
  const to = scope()
  if (!to || (anyLive() && !await confirmBox(cf('cfStopT'), cf('cfStopB'), cf('cfStopY')))) return
  act(inPlayer() ? '/api/player/stop' : '/api/stop', to, t('stopping'), 'd_stop')
}
export function release() {
  act('/api/release', {}, t('releasing'), 'd_release')
}
export function launchAll() {
  const a = state.apps.find(a => a.package === state.selApp)
  if (!a) return setMsg(t('pickApp'), 'err')
  const to = scope()
  if (!to) return
  set({ sessionTotal: 0 })
  act('/api/apps/launch', { package: a.package, minutes: state.minutes, ...to }, t('launching', { n: a.name }), 'd_launch')
}
export async function closeAll() {
  const to = scope()
  if (!to || (state.session.package && !await confirmBox(cf('cfCloseT'), cf('cfCloseB'), cf('cfCloseY')))) return
  act('/api/apps/stop', to, t('closing'), 'd_close')
}

// ---------- video files from this computer ----------
function chosenFile() {
  const f = state.files.find(f => f.name === state.selFile && !f.problem)
  if (!f) setMsg(t('pickFile'), 'err')
  return f
}
export function sendFile() {
  const f = chosenFile(), to = f && scope()
  // Only the serials: copying a file does not change what is running.
  if (f && to) act('/api/files/send', { name: f.name, serials: to.serials }, t('sendingFile', { n: fileTitle(f.name) }), 'd_send')
}
export function playFile() {
  const f = chosenFile(), to = f && scope()
  if (!f || !to) return
  if (state.playMode === 'player') {
    act('/api/player/play', { name: f.name, layout: layoutOf(state, f), ...to }, t('openingPlayer', { n: fileTitle(f.name) }), 'd_pplay')
  } else act('/api/files/play', { name: f.name, ...to }, t('playingFile', { n: fileTitle(f.name) }), 'd_fplay')
}
export async function stopFile() {
  const to = scope()
  if (!to || (anyLive() && !await confirmBox(cf('cfStopT'), cf('cfStopB'), cf('cfStopY')))) return
  // What is running decides; with nothing running, the way files are played.
  const player = inPlayer() || (!state.session.file && state.playMode === 'player')
  act(player ? '/api/player/stop' : '/api/files/stop', to, t('stopping'), 'd_stop')
}

// ---------- the director's panel ----------
/**
 * A quick command to the running show: no per-headset marks, a short note
 * when done. It does not make the page busy, so the button that was pressed
 * keeps the keyboard focus.
 */
let directing = false
async function direct(path: string, body: Record<string, unknown>, doneKey: string) {
  const to = scope()
  if (!to || state.busy || directing) return
  directing = true
  try {
    await api<Result[]>('POST', path, { ...body, ...to })
    if (doneKey) setMsg(t(doneKey), 'ok')
  } catch (e) { fail(e) }
  directing = false
  loadShow()
}
export const pauseShow = () => direct('/api/player/pause', {}, 'd_pause')
export const resumeShow = () => direct('/api/player/resume', {}, 'd_resume')
export async function restartShow() {
  const to = scope()
  if (!to || !await confirmBox(cf('cfRestartT'), cf('cfRestartB'), t('cfRestartY'))) return
  act('/api/player/restart', to, t('restarting'), 'd_prestart')
}
/**
 * Marks where the viewers should look; null removes the mark. Shown at once;
 * while one request is on its way only the newest mark waits behind it.
 */
let lookBusy = false
let lookNext: { look: Look | null } | null = null
let lookAt = 0
export async function lookHere(look: Look | null) {
  if (!state.show) return
  lookAt = Date.now()
  set({ show: { ...state.show, look } })
  if (lookBusy) { lookNext = { look }; return }
  const to = scope()
  if (!to) return
  lookBusy = true
  try {
    const body = look ? { yaw: Math.round(look.yaw * 10) / 10, pitch: Math.round(look.pitch * 10) / 10 } : { clear: true }
    await api<Result[]>('POST', '/api/player/look', { ...body, ...to })
  } catch (e) { fail(e) }
  lookBusy = false
  if (lookNext) { const next = lookNext.look; lookNext = null; lookHere(next) }
}
/** Removes the file from the target headsets; the copy on this computer stays. */
export async function deleteFile(f: FileInfo) {
  const to = scope()
  if (!to || state.busy || !await confirmBox(t('cfDelFileT'), cf('cfDelFileB').replace('{n}', f.name), t('cfDelFileY'))) return
  if (state.busy) return
  set({ busy: true }); setMsg(t('deletingFile'))
  try {
    const q = to.serials ? '?serials=' + (to.serials as string[]).map(encodeURIComponent).join(',') : ''
    const list = await api<Result[]>('DELETE', '/api/files/' + encodeURIComponent(f.name) + q)
    const results: Record<string, Result> = {}
    for (const r of list) results[r.name] = r
    set({ results, lastAction: null })
    const ok = list.filter(r => r.ok).length, d = t('d_fdelete')
    setMsg(ok === list.length ? t('doneAll', { d, ok }) : t('donePart', { d, ok, all: list.length }),
      ok === list.length ? 'ok' : 'err')
  } catch (e) { fail(e) }
  set({ busy: false })
  refresh(); loadFiles()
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
  if (s.file && inPlayer()) return one('/api/player/play', { name: s.file }, t('openingPlayer', { n: fileTitle(s.file) }), 'd_pplay')
  if (s.file) return one('/api/files/play', { name: s.file }, t('playingFile', { n: fileTitle(s.file) }), 'd_fplay')
  const v = headsetVideo(state)
  if (v) one('/api/play', { url: v.id }, t('sending', { n: v.name }), 'd_play')
}
export function restartHere() {
  const v = headsetVideo(state)
  if (v) one('/api/restart', { url: v.id }, t('restarting'), 'd_restart')
}
export function stopHere() {
  if (state.session.package) one('/api/apps/stop', {}, t('closing'), 'd_close')
  else if (inPlayer()) one('/api/player/stop', {}, t('stopping'), 'd_stop')
  else if (state.session.file) one('/api/files/stop', {}, t('stopping'), 'd_stop')
  else one('/api/stop', {}, t('stopping'), 'd_stop')
}
export async function removeHeadset() {
  const h = state.fleet.find(h => h.serial === state.openSerial)
  set({ headsetOpen: false })
  if (!h || !await confirmBox(t('cfRemoveT'), h.name, t('cfRemoveY'))) return
  try { await api('DELETE', '/api/headsets/' + encodeURIComponent(h.serial)); refresh() } catch (e) { fail(e) }
}
/** Puts the open headset in a group; an empty name takes it out of its group. */
export async function setHeadsetGroup(group: string) {
  const h = state.fleet.find(h => h.serial === state.openSerial)
  if (!h) return
  try {
    const saved = await api<{ group?: string }>('PUT', '/api/headsets/' + encodeURIComponent(h.serial) + '/group', { group })
    setMsg(saved.group ? t('groupSet', { n: h.name, g: saved.group }) : t('groupCleared', { n: h.name }), 'ok')
    await refresh()
  } catch (e) { fail(e) }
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
  loadVideos(); loadApps(true); refresh(); loadShow()
  if (state.tab === 'file') loadFiles()
  let tick = 0
  setInterval(() => {
    if (document.hidden) return
    loadShow()
    // During a show the tiles follow the viewers more closely than every 5 s.
    if (state.show && ++tick % 2 === 0 && (!state.busy || state.opening)) refresh()
  }, 1000)
  setInterval(() => {
    // While the player is being opened the headsets change state: keep showing it.
    if ((state.busy && !state.opening) || document.hidden) return
    refresh(); loadApps(false)
    if (state.tab === 'file') loadFiles()
  }, 5000)
}
