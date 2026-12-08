//go:build windows

package main

import (
	"os/exec"
	"syscall"
)

const adbName = "adb.exe"

// hideWindow stops a console window flashing for every adb call.
func hideWindow(cmd *exec.Cmd) {
	cmd.SysProcAttr = &syscall.SysProcAttr{HideWindow: true, CreationFlags: 0x08000000}
}
