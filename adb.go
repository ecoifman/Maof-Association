package main

import (
	"context"
	"errors"
	"net"
	"os/exec"
	"regexp"
	"strconv"
	"strings"
	"time"
)

// Runner runs one adb invocation and returns its combined output.
type Runner interface {
	Run(ctx context.Context, args ...string) (string, error)
}

// ExecRunner runs the real adb binary.
type ExecRunner struct{ Path string }

func (e ExecRunner) Run(ctx context.Context, args ...string) (string, error) {
	cmd := exec.CommandContext(ctx, e.Path, args...)
	hideWindow(cmd)
	// Without this, a child that inherited the output pipe (the adb server
	// daemon does) keeps a timed-out call from ever returning.
	cmd.WaitDelay = 500 * time.Millisecond
	out, err := cmd.CombinedOutput()
	if ctx.Err() != nil {
		return string(out), ctx.Err()
	}
	if errors.Is(err, exec.ErrWaitDelay) {
		// adb itself exited cleanly; only the lingering pipe was cut off.
		err = nil
	}
	return string(out), err
}

// AdbDevice is one line of `adb devices`.
type AdbDevice struct {
	Serial string
	State  string
	USB    bool
}

func ParseDevices(out string) []AdbDevice {
	var ds []AdbDevice
	for _, line := range strings.Split(out, "\n") {
		line = strings.TrimSpace(line)
		if line == "" || strings.HasPrefix(line, "*") || strings.HasPrefix(line, "List of devices") {
			continue
		}
		f := strings.Fields(line)
		if len(f) < 2 {
			continue
		}
		_, _, err := net.SplitHostPort(f[0])
		ds = append(ds, AdbDevice{Serial: f[0], State: f[1], USB: err != nil})
	}
	return ds
}

var inetRe = regexp.MustCompile(`inet\s+(\d+\.\d+\.\d+\.\d+)`)

func ParseWlanIP(out string) (string, error) {
	m := inetRe.FindStringSubmatch(out)
	if m == nil || net.ParseIP(m[1]) == nil {
		return "", errors.New("no wlan address")
	}
	return m[1], nil
}

var levelRe = regexp.MustCompile(`(?m)^\s*level:\s*(\d+)`)

func ParseBattery(out string) (int, error) {
	m := levelRe.FindStringSubmatch(out)
	if m == nil {
		return -1, errors.New("no battery level")
	}
	return strconv.Atoi(m[1])
}
