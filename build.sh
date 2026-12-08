#!/bin/sh
# Builds dist/vr-control.exe for 64-bit Windows.
set -e
mkdir -p dist
GOOS=windows GOARCH=amd64 CGO_ENABLED=0 go build -trimpath -ldflags "-s -w" -o dist/vr-control.exe .
ls -la dist/vr-control.exe
