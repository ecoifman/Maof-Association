package main

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"os"
)

// Headset is one Quest registered with the program.
type Headset struct {
	Name   string `json:"name"`
	Serial string `json:"serial"`
	IP     string `json:"ip"`
}

// Config is stored as config.json next to the executable. The command lists
// are shell lines run on each headset; {{URL}}, {{ID}} and {{PKG}} are filled in.
type Config struct {
	Port         int       `json:"port"`
	TimeoutSec   int       `json:"timeout_sec"`
	Package      string    `json:"package"`
	PlayCommands []string  `json:"play_commands"`
	StopCommands []string  `json:"stop_commands"`
	Headsets     []Headset `json:"headsets"`
}

// launchLine names the activity explicitly: YouTube VR has two activities that
// accept a watch link, and without -n the headset shows a chooser that is
// invisible in VR (found on a Quest 3S, Dec 2026).
const launchLine = "am start -n {{PKG}}/com.google.android.apps.youtube.vr.activities.YouTubeVrActivity -a android.intent.action.VIEW -d '{{URL}}'"

// firstBuildLaunchLine is what the first build wrote into config.json.
const firstBuildLaunchLine = "am start -a android.intent.action.VIEW -d '{{URL}}' {{PKG}}"

func DefaultConfig() Config {
	return Config{
		Port:       8765,
		TimeoutSec: 8,
		Package:    "com.google.android.apps.youtube.vr.oculus",
		PlayCommands: []string{
			"setprop debug.oculus.guardian_pause 1",
			"input keyevent KEYCODE_WAKEUP",
			"am broadcast -a com.oculus.vrpowermanager.prox_close",
			launchLine,
		},
		StopCommands: []string{
			"am force-stop {{PKG}}",
			"am broadcast -a com.oculus.vrpowermanager.automation_disable",
			"setprop debug.oculus.guardian_pause 0",
		},
		Headsets: []Headset{},
	}
}

// LoadConfig reads the config, creating it with defaults when it does not
// exist. A file that exists but cannot be parsed is an error and is left as is.
func LoadConfig(path string) (Config, error) {
	c := DefaultConfig()
	b, err := os.ReadFile(path)
	if errors.Is(err, fs.ErrNotExist) {
		return c, c.Save(path)
	}
	if err != nil {
		return c, err
	}
	b = bytes.TrimPrefix(b, []byte{0xEF, 0xBB, 0xBF}) // Notepad may add a BOM
	var onDisk Config
	if err := json.Unmarshal(b, &onDisk); err != nil {
		// Shown in the console window, which cannot render Hebrew.
		return c, fmt.Errorf("the settings file %s is damaged (%v). Fix it, or delete it to start fresh", path, err)
	}
	if onDisk.Port != 0 {
		c.Port = onDisk.Port
	}
	if onDisk.TimeoutSec > 0 {
		c.TimeoutSec = onDisk.TimeoutSec
	}
	if onDisk.Package != "" {
		c.Package = onDisk.Package
	}
	if len(onDisk.PlayCommands) > 0 {
		c.PlayCommands = onDisk.PlayCommands
		for i, cmd := range c.PlayCommands {
			if cmd == firstBuildLaunchLine {
				c.PlayCommands[i] = launchLine
			}
		}
	}
	if len(onDisk.StopCommands) > 0 {
		c.StopCommands = onDisk.StopCommands
	}
	if onDisk.Headsets != nil {
		c.Headsets = onDisk.Headsets
	}
	return c, nil
}

// Save writes the config atomically.
func (c Config) Save(path string) error {
	b, err := json.MarshalIndent(c, "", "  ")
	if err != nil {
		return err
	}
	tmp := path + ".tmp"
	if err := os.WriteFile(tmp, b, 0o644); err != nil {
		return err
	}
	return os.Rename(tmp, path)
}
