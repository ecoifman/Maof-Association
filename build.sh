#!/bin/sh
# Builds dist/vr-control.exe for 64-bit Windows.
#
# The control page, web/index.html, is a build product that is checked in, so
# this script needs no Node. Its source is in ui/ (Vite + React + Tailwind).
# After changing anything in ui/, regenerate the page and commit it:
#   (cd ui && npm install && npm run build)   # writes web/index.html
set -e
mkdir -p dist
GOOS=windows GOARCH=amd64 CGO_ENABLED=0 go build -o dist/vr-control.exe .
ls -la dist/vr-control.exe
