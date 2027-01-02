// Copies the two single-file builds to ../web/, the pages the Go program
// embeds, after checking each is really self-contained:
//   index.html   the control page
//   player.html  the VR Control player that a headset's browser opens
import { readFileSync, writeFileSync } from 'node:fs'

const MARKER = '<meta name="app" content="vr-control">'

function publish(from, to, check) {
  const html = readFileSync(new URL(from, import.meta.url), 'utf8')
  check(html)
  const external = html.match(/<(?:script|link|img)[^>]+(?:src|href)="(?!data:)[^"]+"/g)
  if (external) throw new Error(to + ' is not self-contained: ' + external.join(', '))
  writeFileSync(new URL('../../web/' + to, import.meta.url), html)
  console.log('wrote web/' + to + ', ' + (Buffer.byteLength(html) / 1024).toFixed(0) + ' kB')
}

publish('../dist/index.html', 'index.html', html => {
  if (!html.includes(MARKER)) throw new Error('the app marker ' + MARKER + ' is missing; server.go depends on it')
})
publish('../dist/player/player.html', 'player.html', html => {
  // A second copy of the program must not take the player for the control page.
  if (html.includes('name="app" content="vr-control"')) throw new Error('the player page must not carry the app marker')
})
