# VR Control — design (short)

## Intent
One operator at a Windows PC presses **Play** and the same YouTube video starts on
6 Meta Quest 3S headsets at once, full immersive VR, wirelessly. Viewers only watch.
First content: NatGeo "First-Ever 3D VR Filmed in Space" (3D 360°, third-party),
managed in the "Maof Content" YouTube playlist, so content is expected to change.

## Goals
- Paste a YouTube link, press Play, all headsets open it. Stop closes it on all.
- See per-headset status (connected / not, battery).
- Headset boundary (Guardian) is switched off on every Play.
- No installs on the PC beyond one `.exe` (it fetches Google's `adb` itself).

## Non-goals
- Frame-accurate sync (a few seconds' spread is accepted).
- Software lock of the headset. Lock is physical: no controllers handed out,
  hand tracking off. (User accepted.)
- Downloading YouTube content. Anti-goal: anything that breaks YouTube ToS.

## Approaches
1. **Remote-control the official YouTube VR app over ADB-on-WiFi** — chosen.
   Only route that plays 3D 360° from any YouTube link. Costs: loose sync,
   possible ads, one-time USB prep per headset, redo USB step after a headset reboot.
2. Own player app + licensed local file — exact sync and real lock, but needs a
   file and licence per video. Rejected: content is on YouTube and changes.
3. Own app embedding the YouTube iframe — rejected: no stereoscopic 360°.

## Design (my calls)
- Single Go executable for Windows, serves a Hebrew RTL page on `127.0.0.1` only
  and opens the browser. Shells out to `adb.exe`.
- `config.json` next to the exe: headset list (name, serial, ip) and the exact
  shell commands for play/stop, so findings from the first-headset test can be
  applied without a rebuild.
- "Add headset" flow: headset on USB → app reads its WiFi IP, switches it to
  TCP mode, connects, saves it.
- Play, per headset in parallel: pause Guardian → wake + keep screen on →
  open `https://www.youtube.com/watch?v=<id>` in
  `com.google.android.apps.youtube.vr.oculus`.
- Video id is extracted and validated (`[A-Za-z0-9_-]{11}`) before it reaches a
  shell; nothing else from the pasted text is used.
- Per-headset result shown in the page; one failing headset never blocks the rest.

## Unverified until tested on a real headset
- That the VIEW intent starts playback without a click inside YouTube VR.
- Exact Guardian-off and keep-awake commands on the current Quest OS.
These are config values, not code.

## Left to the builder
Code layout, test doubles for adb, page styling.
