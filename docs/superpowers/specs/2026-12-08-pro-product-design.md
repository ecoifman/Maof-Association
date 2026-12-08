# VR fleet controller — commercial product (short design)

## Intent
Turn the Maof in-house tool into a product that can be sold: one operator
controls many consumer Quest headsets at once — films, games, any app — with
no enterprise device management. Start with a trial version and grow.

## Why there is room
- ArborXR / ManageXR: about $85–180 per headset per year, enrolment through
  Meta Horizon Managed Services, built for IT departments.
- Meta stopped selling commercial Quest SKUs in Feb 2026; HMS is in
  maintenance until Jan 2030. Buyers of plain consumer headsets (schools,
  NGOs, events, small arcades) have no simple, cheap controller.
- VR Sync / Showtime VR: synced video only, licence per device.

## Goals
- Launch, time and close any installed app on all headsets or a group.
- Synced film playback with nothing on screen but the film (own player).
- Live view of every headset; who is in, who left, who finished.
- Trial, licence per headset count, website, online payment.

## Non-goals / limits found on a real Quest 3S
- No control inside third-party apps (multiplayer lobbies, YouTube windows).
- Hand tracking cannot be switched off from outside (needs root).
- No hard kiosk lock; that needs Meta-partner MDM.
- YouTube stays as a separate, best-effort mode.

## Approaches
1. **Grow the existing PC controller (ADB) feature by feature** — chosen for
   stage 1. Works on real headsets today; every stage is testable by the owner.
2. Headset companion app first (own player, auto-connect) — needed for the
   product, but cannot be tested here without a headset; it is stage 2.
3. Become an MDM — rejected: requires Meta partnership.

## Stages
1. App control in the PC controller: saved apps, launch/close on all, session
   timer, "left the app" indicator. (this change)
2. Headset companion app: auto-connect without cable, synced file player.
3. Licensing and trial (licence server, per-headset count).
4. Website and payment. Open: merchant of record (Paddle / Lemon Squeezy)
   versus an Israeli gateway — needs the owner's accountant.

## Decisions still with the owner
First customers, price, product name, private repository.
