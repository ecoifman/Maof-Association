#!/bin/sh
# Builds dist/vr-control.exe for 64-bit Windows.
#
# The control page, web/index.html, and the VR Control player page,
# web/player.html, are build products that are checked in, so this script
# needs no Node. Their source is in ui/ (Vite + React + Tailwind; three.js for
# the player). After changing anything in ui/, regenerate them and commit them:
#   (cd ui && npm install && npm run build)   # writes web/index.html and web/player.html
set -e
mkdir -p dist
GOOS=windows GOARCH=amd64 CGO_ENABLED=0 go build -o dist/vr-control.exe .
ls -la dist/vr-control.exe
