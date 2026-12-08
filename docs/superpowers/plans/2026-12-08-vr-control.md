# VR Control Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A single Windows `.exe` that opens a local page where one Play button starts the same YouTube video in the YouTube VR app on 6 Quest 3S headsets over WiFi.

**Architecture:** Go program serving an embedded Hebrew RTL page on `127.0.0.1`. HTTP handlers call a `Fleet`, which runs `adb` shell commands against each headset in parallel through a `Runner` interface (real `adb.exe` in production, a fake in tests). All device commands are templates in `config.json`.

**Tech Stack:** Go 1.24, standard library only. `GOOS=windows GOARCH=amd64` build. No JS framework.

**Spec:** `docs/superpowers/specs/2026-12-08-vr-control-design.md`

## Global Constraints

- Standard library only; no third-party modules.
- Server binds `127.0.0.1` only.
- Only a validated video id (`[A-Za-z0-9_-]{11}`) may reach an adb shell string; never raw user text.
- YouTube VR package: `com.google.android.apps.youtube.vr.oculus`.
- All user-facing text in Hebrew; page is `dir="rtl"`.
- Every adb call has a timeout (default 8s); one headset failing never blocks the others.
- Module path `vrcontrol`, everything in package `main`, repo root `/home/user/vr-control`.

## Review Focus

1. Pasted text is not a usable YouTube link (empty, other site, playlist-only link) → Hebrew error, nothing sent to any headset. (Task 1)
2. A headset is asleep/off/out of WiFi → its adb call times out; it is reported failed, the other five still play. (Task 3)
3. A headset's IP changed (DHCP) and it is re-added over USB → existing entry updated by serial, no duplicate. (Task 3)
4. Add-headset with zero or two USB devices, or one that is `unauthorized` → specific Hebrew error telling the operator what to do. (Task 3)
5. `config.json` corrupt → program reports it and does not overwrite the file; missing → created with defaults. (Task 1)

---

### Task 1: Video id extraction and config

**Files:** Create `go.mod`, `youtube.go`, `youtube_test.go`, `config.go`, `config_test.go`

**Interfaces — Produces:**
- `func ExtractVideoID(input string) (string, error)`
- `type Headset struct { Name, Serial, IP string }`
- `type Config struct { Port int; TimeoutSec int; Package string; PlayCommands, StopCommands []string; Headsets []Headset }`
- `func DefaultConfig() Config`, `func LoadConfig(path string) (Config, error)`, `func (c Config) Save(path string) error`
- Command templates use `{{URL}}`, `{{ID}}`, `{{PKG}}`.

- [ ] **Step 1: Failing tests, `youtube_test.go`** — table test `TestExtractVideoID`: `https://www.youtube.com/watch?v=dwHBpykTloY&list=PL-x`, `https://youtu.be/dwHBpykTloY?si=abc`, `https://www.youtube.com/shorts/dwHBpykTloY`, `https://www.youtube.com/embed/dwHBpykTloY`, `https://m.youtube.com/watch?v=dwHBpykTloY`, bare `dwHBpykTloY`, and the same with surrounding spaces → all `dwHBpykTloY`. Errors for: `""`, `https://vimeo.com/123`, `https://www.youtube.com/playlist?list=PL-x`, `https://youtu.be/abc;rm -rf`, `https://evil.com/watch?v=dwHBpykTloY`.
- [ ] **Step 2: Failing tests, `config_test.go`** — `TestLoadMissingCreatesDefaults` (file created, `Port==8765`, `TimeoutSec==8`, `Package` per constraints, `PlayCommands` non-empty); `TestSaveLoadRoundTrip` with two headsets; `TestLoadCorruptDoesNotOverwrite` (write `{bad`, expect error, file bytes unchanged).
- [ ] **Step 3: Run** `go test ./...` — expect compile failure.
- [ ] **Step 4: Implement.** Defaults:

```
PlayCommands:
  setprop debug.oculus.guardian_pause 1
  input keyevent KEYCODE_WAKEUP
  am broadcast -a com.oculus.vrpowermanager.prox_close
  am start -a android.intent.action.VIEW -d '{{URL}}' {{PKG}}
StopCommands:
  am force-stop {{PKG}}
  am broadcast -a com.oculus.vrpowermanager.automation_disable
  setprop debug.oculus.guardian_pause 0
```
`{{URL}}` is always `https://www.youtube.com/watch?v={{ID}}`.
- [ ] **Step 5: Run** `go test ./...` — PASS. Commit.

### Task 2: adb runner and output parsing

**Files:** Create `adb.go`, `adb_test.go`

**Interfaces — Produces:**
- `type Runner interface { Run(ctx context.Context, args ...string) (string, error) }` (combined output)
- `type ExecRunner struct { Path string }` implementing it via `exec.CommandContext`
- `type AdbDevice struct { Serial, State string; USB bool }` — `USB` is true when serial is not `host:port`
- `func ParseDevices(out string) []AdbDevice`
- `func ParseWlanIP(out string) (string, error)` — from `ip -f inet addr show wlan0`
- `func ParseBattery(out string) (int, error)` — from `dumpsys battery`

- [ ] **Step 1: Failing tests** — `TestParseDevices` on output with header line, `2G0YC1ZF8B0123\tdevice`, `192.168.1.31:5555\tdevice`, `2G0YC1ZF8B0999\tunauthorized`, `192.168.1.32:5555\toffline`, blank and `* daemon started` lines → 4 devices with correct `State`/`USB`. `TestParseWlanIP` on `    inet 192.168.1.31/24 brd ... wlan0` → `192.168.1.31`; error on empty. `TestParseBattery` on text containing `  level: 87` → 87.
- [ ] **Step 2: Run** — FAIL. **Step 3: Implement.** **Step 4: Run** — PASS. Commit.

### Task 3: Fleet operations

**Files:** Create `fleet.go`, `fleet_test.go`

**Interfaces — Consumes:** Task 1 and 2 types. **Produces:**
- `type Fleet struct { ... }`, `func NewFleet(cfgPath string, cfg Config, r Runner) *Fleet`
- `type Result struct { Name string; OK bool; Message string }`
- `type Status struct { Name, IP string; Connected bool; Battery int }` (`Battery` -1 when unknown)
- `func (f *Fleet) Play(ctx context.Context, videoID string) []Result`
- `func (f *Fleet) Stop(ctx context.Context) []Result`
- `func (f *Fleet) Status(ctx context.Context) []Status` — runs `adb connect ip:5555` for headsets not listed as `device`, then battery
- `func (f *Fleet) AddUSB(ctx context.Context, name string) (Headset, error)` — exactly one USB device in state `device`; get serial + wlan IP; `adb -s <serial> tcpip 5555`; `adb connect ip:5555`; upsert by serial; save config
- `func (f *Fleet) Remove(serial string) error`
- Headset adb target is `<IP>:5555`. Each shell command is run as `adb -s <target> shell <rendered>` under `TimeoutSec`.

- [ ] **Step 1: Failing tests** with a `fakeRunner` (records calls, returns scripted output/error keyed by substring, can block until ctx done):
  - `TestPlaySendsRenderedCommandsToAll` — 2 headsets; every `PlayCommands` entry sent to each target in order; the `am start` call contains `https://www.youtube.com/watch?v=dwHBpykTloY` and the package.
  - `TestPlayOneHeadsetTimesOut` — runner blocks for target A, `TimeoutSec=1`; result A `OK=false` with Hebrew message, B `OK=true`; total time < 3s.
  - `TestPlayStopsAtFirstFailingCommandPerHeadset` — error on 2nd command for A → later commands not sent to A.
  - `TestAddUSBNoDevice`, `TestAddUSBTwoDevices`, `TestAddUSBUnauthorized` — distinct Hebrew errors (unauthorized: tells operator to put on the headset and approve "Allow USB debugging").
  - `TestAddUSBUpdatesExistingSerial` — existing serial with old IP → one entry, new IP, name kept when `name==""`.
  - `TestAddUSBDefaultName` — empty name → `משקפת N` (N = count+1).
  - `TestStatusReconnectsAndReportsBattery`.
- [ ] **Step 2: Run** — FAIL. **Step 3: Implement** (goroutine per headset, `sync.WaitGroup`, results in headset order; mutex around config). **Step 4: Run** `go test -race ./...` — PASS. Commit.

### Task 4: HTTP server and page

**Files:** Create `server.go`, `server_test.go`, `web/index.html`

**Interfaces — Consumes:** `Fleet`, `ExtractVideoID`. **Produces:** `func NewServer(f *Fleet) http.Handler`
- `GET /` embedded page; `GET /api/status` → `[]Status`
- `POST /api/play {"url":"..."}` → `[]Result`; 400 + `{"error":"..."}` (Hebrew) on bad link
- `POST /api/stop` → `[]Result`; `POST /api/headsets {"name":"..."}` → `Headset`; `DELETE /api/headsets/{serial}`
- Reject requests whose `Host` is not `127.0.0.1:<port>`/`localhost:<port>` and POST/DELETE without `Content-Type: application/json` (blocks cross-site form posts).

- [ ] **Step 1: Failing tests** (`httptest`, fake runner): `TestPlayBadURLReturns400AndSendsNothing`, `TestPlayGoodURL`, `TestStatusJSONShape`, `TestRejectsForeignHost`, `TestRejectsFormPost`.
- [ ] **Step 2: Run** — FAIL. **Step 3: Implement** handlers and page: link field (remembered in `localStorage`), big הפעל / עצור buttons, headset cards (name, IP, connected dot, battery) polled every 5s, per-headset result line after Play/Stop, "הוסף משקפת (מחוברת בכבל)" with optional name, remove button. Text is set via `textContent` only.
- [ ] **Step 4: Run** — PASS. Commit.

### Task 5: adb bootstrap, main, Windows build, operator guide

**Files:** Create `adbfetch.go`, `adbfetch_test.go`, `main.go`, `build.sh`, `README.md` (Hebrew), `testdata/fakeadb.sh`

**Interfaces — Produces:** `func EnsureADB(dir string, fetchURL string) (string, error)` — returns existing `<dir>/platform-tools/adb(.exe)`, else downloads the zip from `https://dl.google.com/android/repository/platform-tools-latest-windows.zip` and extracts it under `dir`, rejecting zip entries that escape `dir`.

- [ ] **Step 1: Failing tests** — `TestEnsureADBUsesExisting`; `TestEnsureADBDownloadsAndExtracts` against an `httptest` server serving a small zip; `TestEnsureADBRejectsZipSlip` (entry `../evil`).
- [ ] **Step 2: Implement** `adbfetch.go` and `main.go` (paths relative to the executable; flags `-config`, `-adb`, `-no-browser`; open browser with `rundll32 url.dll,FileProtocolHandler` on Windows; on port in use, print Hebrew message and open the existing page).
- [ ] **Step 3: Run** `go test -race ./... && go vet ./...` — PASS.
- [ ] **Step 4: End-to-end on Linux** — run the binary with `-adb testdata/fakeadb.sh -no-browser` (script logs its args, emulates `devices`, `connect`, `shell`); `curl` status, play with the real link, stop; assert the log contains the expected `am start` line for each configured headset. Load the page in Chromium via Playwright, click הפעל, screenshot.
- [ ] **Step 5: Build** `GOOS=windows GOARCH=amd64 go build -ldflags "-s -w" -o dist/vr-control.exe .`; confirm file exists.
- [ ] **Step 6: Write `README.md`** in Hebrew: one-time headset prep (developer mode, YouTube VR installed and opened once, hand tracking off, USB approve "always allow"), adding headsets, daily use, what to redo after a headset reboot (plug USB, press add), first-headset test checklist and which `config.json` line to change if playback does not auto-start, troubleshooting. Commit.
