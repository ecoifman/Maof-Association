// Copies the single-file build to ../web/index.html, the one page the Go
// program embeds, after checking it is really self-contained.
import { readFileSync, writeFileSync } from 'node:fs'

const html = readFileSync(new URL('../dist/index.html', import.meta.url), 'utf8')
if (!html.includes('<meta name="app" content="vr-control">')) {
  throw new Error('the app marker <meta name="app" content="vr-control"> is missing; server.go depends on it')
}
const external = html.match(/<(?:script|link|img)[^>]+(?:src|href)="(?!data:)[^"]+"/g)
if (external) throw new Error('the page is not self-contained: ' + external.join(', '))
writeFileSync(new URL('../../web/index.html', import.meta.url), html)
console.log('wrote web/index.html, ' + (Buffer.byteLength(html) / 1024).toFixed(0) + ' kB')
