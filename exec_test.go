//go:build !windows

package main

import (
	"context"
	"os"
	"path/filepath"
	"testing"
	"time"
)

// A timed-out adb call must return promptly even when adb left a child
// process holding its output pipe open (as the adb server daemon does).
func TestExecRunnerTimeoutReturnsPromptlyDespiteChildHoldingPipe(t *testing.T) {
	script := filepath.Join(t.TempDir(), "adb")
	os.WriteFile(script, []byte("#!/bin/sh\nsleep 20\n"), 0o755)
	ctx, cancel := context.WithTimeout(context.Background(), 300*time.Millisecond)
	defer cancel()
	start := time.Now()
	_, err := ExecRunner{Path: script}.Run(ctx, "connect", "x")
	if err == nil {
		t.Error("want timeout error")
	}
	if d := time.Since(start); d > 3*time.Second {
		t.Errorf("Run returned after %v; want about 0.3s", d)
	}
}
