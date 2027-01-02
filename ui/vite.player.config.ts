import { defineConfig } from 'vite'
import { viteSingleFile } from 'vite-plugin-singlefile'

// The VR Control player: the page a headset's browser opens. Like the control
// page it is built into ONE file, ../web/player.html, with three.js bundled
// in. Nothing may be fetched from the network at run time.
export default defineConfig({
  plugins: [viteSingleFile()],
  build: {
    outDir: 'dist/player',
    assetsInlineLimit: 100_000_000,
    cssCodeSplit: false,
    rollupOptions: { input: 'player.html' },
  },
})
