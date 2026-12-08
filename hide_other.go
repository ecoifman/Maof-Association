//go:build !windows

package main

import "os/exec"

const adbName = "adb"

func hideWindow(cmd *exec.Cmd) {}
