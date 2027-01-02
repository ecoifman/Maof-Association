// The VR Control player: the page a headset's browser opens at
// http://localhost:<port>/player?t=<token>. It shows the film all around the
// viewer (or on a flat screen) and does only what the program tells it, over
// Server-Sent Events. Inside VR there is nothing to press: no controls, no
// pointer, no text.
import {
  CanvasTexture, DoubleSide, LinearFilter, Matrix4, Mesh, MeshBasicMaterial, PerspectiveCamera, PlaneGeometry,
  Quaternion, Scene, Shape, ShapeGeometry, SphereGeometry, SRGBColorSpace, Vector3, VideoTexture, WebGLRenderer,
  type BufferGeometry, type Camera,
} from 'three'

type Layout = 'mono360' | 'stereo_tb360' | 'flat'
type Mode = 'idle' | 'loading' | 'ready' | 'playing' | 'paused' | 'ended' | 'error'
interface Look { yaw: number; pitch: number }
interface Ref { now: number; phase: string; position: number; gen: number }

const token = new URLSearchParams(location.search).get('t') || ''
const tokenOK = /^[a-z0-9]{16}$/.test(token)
const startBtn = document.getElementById('start') as HTMLButtonElement
const canvas = document.getElementById('view') as HTMLCanvasElement
const RAD = Math.PI / 180

// ---------- this computer's clock ----------
// The program's clock minus ours, from the quickest of a few round trips.
let clockOffset = 0
let clockKnown = false
let bestTrip = Infinity
const localNow = () => performance.timeOrigin + performance.now()
const serverNow = () => localNow() + clockOffset
async function measureClock(rounds = 5) {
  for (let i = 0; i < rounds; i++) {
    try {
      const sent = localNow()
      const res = await fetch('/api/player/time', { cache: 'no-store' })
      const { now } = await res.json() as { now: number }
      const trip = localNow() - sent
      if (trip <= bestTrip + 5) {
        bestTrip = Math.min(bestTrip, trip)
        clockOffset = now + trip / 2 - localNow()
        clockKnown = true
      }
    } catch { /* the next round may get through */ }
    await new Promise(r => setTimeout(r, 150))
  }
}

// ---------- the film ----------
const video = document.createElement('video')
video.playsInline = true
video.preload = 'auto'
video.muted = true // until the viewer's first press; then the sound is on

let mode: Mode = 'idle'
let gen = 0 // the load the program last asked for
let fileName = ''
let layout: Layout = 'mono360'
let black = true // nothing is shown: before the start, after a stop, at the end
let activated = false // the viewer pressed Start once: sound is allowed
let startTimer: ReturnType<typeof setTimeout> | undefined
let ref: Ref | null = null
let commandAt = 0 // program time of the last command: older references are stale
let nudging = false

function setMode(m: Mode) {
  if (mode === m) return
  mode = m
  report()
}

function playNow() {
  video.muted = !activated
  video.play().catch(() => {
    // Sound is not allowed yet: the film still runs, silent until Start is pressed.
    video.muted = true
    video.play().catch(() => {})
  })
}

/** Starts the film so that it is at `position` at program time `at`. */
function playAt(at: number, position: number) {
  clearTimeout(startTimer)
  black = false
  nudging = false
  video.playbackRate = 1
  commandAt = Math.max(commandAt, at) // a reference from before the start says nothing yet
  const wait = at - serverNow()
  const begin = () => {
    const late = Math.max(0, (serverNow() - at) / 1000)
    const want = position + late
    // Already there (a page that rejoined): a seek would only make it stutter.
    if (video.paused || Math.abs(video.currentTime - want) > 0.3) video.currentTime = want
    playNow()
    setMode('playing')
  }
  if (wait > 20) {
    video.pause()
    video.currentTime = position
    if (mode !== 'ready') setMode('ready')
    startTimer = setTimeout(begin, wait)
  } else begin()
}

function pause(position?: number) {
  clearTimeout(startTimer)
  video.pause()
  if (position !== undefined && Math.abs(video.currentTime - position) > 0.3) video.currentTime = position
  black = false
  if (mode !== 'loading' && mode !== 'error') setMode('paused')
}

function stop() {
  clearTimeout(startTimer)
  video.pause()
  if (fileName) {
    video.removeAttribute('src')
    video.load()
  }
  fileName = ''
  black = true
  setMode('idle')
}

function load(name: string, l: Layout, g: number) {
  const same = name === fileName && gen === g
  if (gen !== g) look = null // the program sends the mark again if it still stands
  gen = g
  layout = l
  if (same && mode !== 'error' && mode !== 'idle') { report(); return } // a reconnect: carry on
  clearTimeout(startTimer)
  black = true
  if (name === fileName && video.readyState >= 2 && !video.error) {
    // The same film again (a restart): no need to fetch it twice.
    video.pause()
    video.currentTime = 0
    mode = 'ready'
    report()
    return
  }
  fileName = name
  mode = 'loading'
  video.src = '/media/' + encodeURIComponent(name)
  video.load()
  report()
}

video.addEventListener('canplay', () => { if (mode === 'loading') setMode('ready') })
video.addEventListener('error', () => { if (fileName) setMode('error') })
video.addEventListener('ended', () => { black = true; setMode('ended') })
video.addEventListener('loadedmetadata', sizeScreen)

// Keeps the film where the program says it should be: a small gap is closed
// by running a little faster or slower, a large one by jumping.
setInterval(() => {
  if (!ref || ref.gen !== gen || ref.now < commandAt) return
  if (ref.phase === 'paused' && mode === 'playing') { pause(); return }
  if (ref.phase !== 'playing') return
  const want = ref.position + (serverNow() - ref.now) / 1000
  if (mode === 'paused') { playAt(serverNow(), want); return }
  if (mode !== 'playing' || video.seeking || video.paused) return
  if (video.duration && want >= video.duration - 0.25) return
  const gap = video.currentTime - want
  if (Math.abs(gap) > 2) {
    video.currentTime = want + 0.05
    video.playbackRate = 1
    nudging = false
  } else if (Math.abs(gap) > 0.3 || (nudging && Math.abs(gap) > 0.05)) {
    nudging = true
    video.playbackRate = gap > 0 ? 0.95 : 1.05
  } else if (nudging) {
    nudging = false
    video.playbackRate = 1
  }
}, 250)

// ---------- the picture ----------
const renderer = new WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' })
renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2))
renderer.setClearColor(0x000000)
const scene = new Scene()
const camera = new PerspectiveCamera(75, 1, 0.05, 200)
camera.layers.enable(1) // outside VR the left eye's picture is the one shown
scene.add(camera)

const texture = new VideoTexture(video)
texture.colorSpace = SRGBColorSpace
texture.minFilter = LinearFilter
texture.generateMipmaps = false
const filmMaterial = new MeshBasicMaterial({ map: texture, toneMapped: false })

/** A sphere seen from inside, the middle of the picture straight ahead. */
function dome(vFrom: number, vTo: number, layer: number) {
  const g = new SphereGeometry(50, 96, 48)
  g.scale(-1, 1, 1)
  const uv = g.attributes.uv
  for (let i = 0; i < uv.count; i++) uv.setY(i, vFrom + uv.getY(i) * (vTo - vFrom))
  const m = new Mesh(g, filmMaterial)
  m.rotation.y = -Math.PI / 2
  m.layers.set(layer)
  m.frustumCulled = false
  scene.add(m)
  return m
}
const monoDome = dome(0, 1, 0)
const leftDome = dome(0.5, 1, 1) // top half of the frame: the left eye
const rightDome = dome(0, 0.5, 2) // bottom half: the right eye
const SCREEN_W = 6, SCREEN_Z = -4
const screen = new Mesh(new PlaneGeometry(1, 1), filmMaterial)
screen.position.set(0, 0, SCREEN_Z)
scene.add(screen)
function sizeScreen() {
  const aspect = video.videoWidth && video.videoHeight ? video.videoWidth / video.videoHeight : 16 / 9
  screen.scale.set(SCREEN_W, SCREEN_W / aspect, 1)
}
sizeScreen()

// ---------- "look here" ----------
const AMBER = 0xffd27a
function softRing() {
  const c = document.createElement('canvas')
  c.width = c.height = 256
  const g = c.getContext('2d')!
  const grad = g.createRadialGradient(128, 128, 0, 128, 128, 128)
  grad.addColorStop(0, 'rgba(255,255,255,0)')
  grad.addColorStop(0.55, 'rgba(255,255,255,0)')
  grad.addColorStop(0.74, 'rgba(255,255,255,0.95)')
  grad.addColorStop(0.82, 'rgba(255,255,255,0.95)')
  grad.addColorStop(1, 'rgba(255,255,255,0)')
  g.fillStyle = grad
  g.fillRect(0, 0, 256, 256)
  return new CanvasTexture(c)
}
function guide(geometry: BufferGeometry, material: MeshBasicMaterial) {
  const m = new Mesh(geometry, material)
  m.matrixAutoUpdate = false
  m.frustumCulled = false
  m.renderOrder = 10
  m.visible = false
  scene.add(m)
  return m
}
const guideOpts = { color: AMBER, transparent: true, depthTest: false, depthWrite: false, side: DoubleSide, toneMapped: false }
const ring = guide(new PlaneGeometry(2, 2), new MeshBasicMaterial({ ...guideOpts, map: softRing() }))
const arrowShape = new Shape()
arrowShape.moveTo(0, 0.5); arrowShape.lineTo(0.5, -0.1); arrowShape.lineTo(0.2, -0.1); arrowShape.lineTo(0.2, -0.5)
arrowShape.lineTo(-0.2, -0.5); arrowShape.lineTo(-0.2, -0.1); arrowShape.lineTo(-0.5, -0.1); arrowShape.closePath()
const arrow = guide(new ShapeGeometry(arrowShape), new MeshBasicMaterial({ ...guideOpts, opacity: 0.85 }))

let look: Look | null = null
const RING_ANGLE = 7 * RAD // the ring's radius, as the viewer sees it
const CENTER = 15 * RAD // the middle 30° of the view
const ARROW_AT = 22 * RAD // how far from the middle the arrow sits
const ARROW_DIST = 2
const v1 = new Vector3(), v2 = new Vector3(), q1 = new Quaternion(), m1 = new Matrix4(), m2 = new Matrix4()
const Z = new Vector3(0, 0, 1)

function direction(l: Look, out: Vector3) {
  const y = l.yaw * RAD, p = l.pitch * RAD
  return out.set(Math.sin(y) * Math.cos(p), Math.sin(p), -Math.cos(y) * Math.cos(p))
}

/** Where the viewer is looking, in degrees; the same convention as Look. */
const gaze = { yaw: 0, pitch: 0 }

// Placed from the camera of this very frame, so nothing trails the head.
scene.onBeforeRender = (_r, _s, cam: Camera) => {
  cam.getWorldDirection(v1)
  gaze.yaw = Math.atan2(v1.x, -v1.z) / RAD
  gaze.pitch = Math.asin(Math.max(-1, Math.min(1, v1.y))) / RAD
  const on = !!look && !black
  ring.visible = on
  arrow.visible = false
  if (!on) return
  const dir = direction(look!, v1)
  // The ring: on the film, around the marked point, facing the viewer.
  const dist = layout === 'flat' ? 3.5 : 40
  v2.copy(dir).multiplyScalar(dist)
  m1.lookAt(v2, v1.set(0, 0, 0), camera.up)
  const size = dist * Math.tan(RING_ANGLE)
  ring.matrixWorld.compose(v2, q1.setFromRotationMatrix(m1), v1.set(size, size, size))
  // The arrow: fixed in the view, off the middle, pointing the way to turn.
  direction(look!, v1).transformDirection(m2.copy(cam.matrixWorld).invert())
  if (Math.acos(Math.max(-1, Math.min(1, -v1.z))) <= CENTER) return
  let ux = v1.x, uy = v1.y
  const len = Math.hypot(ux, uy)
  if (len < 1e-3) { ux = 1; uy = 0 } else { ux /= len; uy /= len }
  let off = Math.tan(ARROW_AT)
  if (!renderer.xr.isPresenting) {
    // A window can be narrower than a headset's view: stay inside it.
    const halfV = Math.tan(camera.fov * RAD / 2)
    off = Math.min(off, 0.7 * Math.min(halfV, halfV * camera.aspect))
  }
  const s = 0.26
  m1.compose(v2.set(ux * off * ARROW_DIST, uy * off * ARROW_DIST, -ARROW_DIST),
    q1.setFromAxisAngle(Z, Math.atan2(uy, ux) - Math.PI / 2), v1.set(s, s, s))
  arrow.matrixWorld.multiplyMatrices(cam.matrixWorld, m1)
  arrow.visible = true
}

// ---------- outside VR: a window to look around in ----------
let dragYaw = 0, dragPitch = 0
function aim() {
  dragPitch = Math.max(-89, Math.min(89, dragPitch))
  dragYaw = ((dragYaw + 540) % 360) - 180
  camera.rotation.set(dragPitch * RAD, -dragYaw * RAD, 0, 'YXZ')
}
let dragging = false, lastX = 0, lastY = 0
canvas.addEventListener('pointerdown', e => { dragging = true; lastX = e.clientX; lastY = e.clientY; canvas.setPointerCapture(e.pointerId) })
canvas.addEventListener('pointermove', e => {
  if (!dragging || renderer.xr.isPresenting) return
  const k = camera.fov / innerHeight // the picture follows the finger
  dragYaw -= (e.clientX - lastX) * k
  dragPitch += (e.clientY - lastY) * k
  lastX = e.clientX; lastY = e.clientY
  aim()
})
const endDrag = () => { dragging = false }
canvas.addEventListener('pointerup', endDrag)
canvas.addEventListener('pointercancel', endDrag)
addEventListener('keydown', e => {
  if (renderer.xr.isPresenting || !startBtn.hidden) return
  const step = { ArrowLeft: [-10, 0], ArrowRight: [10, 0], ArrowUp: [0, 10], ArrowDown: [0, -10] }[e.key]
  if (!step) return
  dragYaw += step[0]; dragPitch += step[1]
  aim()
})
function resize() {
  if (renderer.xr.isPresenting) return
  renderer.setSize(innerWidth, innerHeight, false)
  camera.aspect = innerWidth / innerHeight
  camera.updateProjectionMatrix()
}
addEventListener('resize', resize)
resize()

renderer.setAnimationLoop(() => {
  monoDome.visible = !black && layout === 'mono360'
  leftDome.visible = rightDome.visible = !black && layout === 'stereo_tb360'
  screen.visible = !black && layout === 'flat'
  renderer.render(scene, camera)
})

// ---------- entering VR ----------
let xrSupported = false
let session: XRSession | null = null
let entering = false
let windowed = false // no VR here: the film plays in the window once Start is pressed
const inVR = () => !!session || windowed

async function enterVR() {
  if (!xrSupported || session || entering) return
  entering = true
  try {
    // Only the plain session: no hand tracking, so no hands are ever drawn.
    const s = await navigator.xr!.requestSession('immersive-vr')
    renderer.xr.setReferenceSpaceType('local')
    await renderer.xr.setSession(s)
    session = s
    startBtn.hidden = true
    s.addEventListener('end', () => {
      // The viewer left VR (or the headset did): the button is back.
      session = null
      startBtn.hidden = false
      startBtn.focus()
      resize()
      report()
    })
    report()
  } catch { /* not allowed without a press: the button stays */ }
  entering = false
}

startBtn.addEventListener('click', () => {
  activated = true
  video.muted = false
  if (xrSupported) enterVR()
  else {
    windowed = true
    startBtn.hidden = true
    canvas.tabIndex = 0
    canvas.focus()
    report()
  }
})

async function setUpVR() {
  try { xrSupported = !!navigator.xr && await navigator.xr.isSessionSupported('immersive-vr') } catch { xrSupported = false }
  if (!xrSupported) return
  renderer.xr.enabled = true
  // A browser that lets the page in without a press (it was already in VR) says so.
  navigator.xr!.addEventListener('sessiongranted', () => { enterVR() })
  enterVR()
}

// ---------- talking to the program ----------
let reporting = false
let again = false
async function report() {
  if (!tokenOK) return
  if (reporting) { again = true; return }
  reporting = true
  try {
    const res = await fetch('/api/player/report', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        // Not "ready" before the clocks were compared: the start would be off.
        token, state: mode === 'ready' && !clockKnown ? 'loading' : mode, gen, inVR: inVR(),
        currentTime: video.currentTime || 0,
        duration: Number.isFinite(video.duration) ? video.duration : 0,
        yaw: Math.round(gaze.yaw * 10) / 10, pitch: Math.round(gaze.pitch * 10) / 10,
      }),
    })
    if (res.ok) ref = await res.json() as Ref
  } catch { /* the program is away; the next report may get through */ }
  reporting = false
  if (again) { again = false; report() }
}

function listen() {
  const es = new EventSource('/api/player/events?t=' + token)
  const on = <T>(name: string, fn: (d: T) => void) => es.addEventListener(name, e => {
    commandAt = serverNow()
    try { fn(JSON.parse((e as MessageEvent).data) as T) } catch { /* not for us */ }
  })
  on('hello', () => { bestTrip = Infinity; measureClock().then(report) })
  on<{ name: string; layout: Layout; gen: number }>('load', d => load(d.name, d.layout, d.gen))
  on<{ at: number; position: number }>('play', d => playAt(d.at, d.position))
  on<{ at: number; position: number }>('resume', d => playAt(d.at, d.position))
  on<{ position?: number }>('pause', d => pause(d.position))
  on<{ position: number }>('seek', d => { video.currentTime = d.position; black = false })
  on('stop', stop)
  on<Look | null>('look', d => { look = d })
}

if (tokenOK) {
  listen()
  setInterval(report, 1000)
  setInterval(() => measureClock(2), 30_000)
}
setUpVR()
startBtn.focus()

// For the program's own checks in a desktop browser.
Object.assign(window, {
  vrPlayer: () => ({
    mode, gen, layout, black, activated, inVR: inVR(), xrSupported, time: video.currentTime, muted: video.muted,
    rate: video.playbackRate, yaw: gaze.yaw, pitch: gaze.pitch, look, ring: ring.visible, arrow: arrow.visible,
    clockOffset,
  }),
  /** Pushes the film off its place, to see the drift control bring it back. */
  vrDebugSkew: (seconds: number) => { video.currentTime += seconds },
})
