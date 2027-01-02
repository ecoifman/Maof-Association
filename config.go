package main

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"os"
	"slices"
)

// Headset is one Quest registered with the program.
type Headset struct {
	Name   string `json:"name"`
	Serial string `json:"serial"`
	IP     string `json:"ip"`
	// Group is an optional short name shared by headsets that are run together.
	Group string `json:"group,omitempty"`
}

// Config is stored as config.json next to the executable. The command lists
// are shell lines run on each headset; {{URL}}, {{ID}} and {{PKG}} are filled in.
type Config struct {
	Port         int      `json:"port"`
	TimeoutSec   int      `json:"timeout_sec"`
	Package      string   `json:"package"`
	PlayCommands []string `json:"play_commands"`
	StopCommands []string `json:"stop_commands"`
	// ReleaseCommands hand a headset back for ordinary use.
	ReleaseCommands []string  `json:"release_commands"`
	Headsets        []Headset `json:"headsets"`
	Playlist        []Video   `json:"playlist"`
	// LaunchCommands open an app ({{APP}} is its package); AppStopCommands close it.
	LaunchCommands  []string `json:"launch_commands"`
	AppStopCommands []string `json:"app_stop_commands"`
	Apps            []App    `json:"apps"`
	// PushTimeoutSec limits copying one video file to one headset. Files are
	// gigabytes, so it is far longer than TimeoutSec.
	PushTimeoutSec int `json:"push_timeout_sec"`
	// FilePlayCommands open a video file that was copied to the headset;
	// FileStopCommands leave its player and turn the screen off. {{FILE}} is
	// the file's full path on the headset, already inside single quotes: write
	// it without quotes of your own.
	FilePlayCommands []string `json:"file_play_commands"`
	FileStopCommands []string `json:"file_stop_commands"`
	// PlayerCommands open the VR Control player page in the headset's browser;
	// PlayerStopCommands close it and turn the screen off. {{URL}} is the
	// page's address on the headset, already inside single quotes: write it
	// without quotes of your own.
	PlayerCommands     []string `json:"player_commands"`
	PlayerStopCommands []string `json:"player_stop_commands"`
	// FileLayouts remembers, per file name, how the film is projected in the
	// VR Control player: mono360, stereo_tb360 or flat.
	FileLayouts map[string]string `json:"file_layouts"`
}

// Video is one entry of the operator's saved list.
type Video struct {
	ID   string `json:"id"`
	Name string `json:"name"`
}

// launchLine names the activity explicitly: YouTube VR has two activities that
// accept a watch link, and without -n the headset shows a chooser that is
// invisible in VR (found on a Quest 3S, Dec 2026).
const launchLine = "am start -n {{PKG}}/com.google.android.apps.youtube.vr.activities.YouTubeVrActivity -a android.intent.action.VIEW -d '{{URL}}'"

// firstBuildLaunchLine is what the first build wrote into config.json.
const firstBuildLaunchLine = "am start -a android.intent.action.VIEW -d '{{URL}}' {{PKG}}"

// screenOnStopCommands is what earlier builds wrote: Stop left the viewer
// looking at the headset's home screen.
var screenOnStopCommands = []string{
	"am force-stop {{PKG}}",
	"am broadcast -a com.oculus.vrpowermanager.automation_disable",
	"setprop debug.oculus.guardian_pause 0",
}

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
		// Stop turns the screen off so the viewer never sees the home screen.
		StopCommands: []string{
			"am force-stop {{PKG}}",
			"input keyevent KEYCODE_SLEEP",
			"setprop debug.oculus.guardian_pause 0",
		},
		ReleaseCommands: []string{
			"am broadcast -a com.oculus.vrpowermanager.automation_disable",
			"input keyevent KEYCODE_WAKEUP",
		},
		Headsets: []Headset{},
		Playlist: []Video{},
		LaunchCommands: []string{
			"input keyevent KEYCODE_WAKEUP",
			"am broadcast -a com.oculus.vrpowermanager.prox_close",
			launchAppLine,
		},
		AppStopCommands: []string{"am force-stop {{APP}}"},
		Apps:            []App{},
		PushTimeoutSec:  1800,
		FilePlayCommands: []string{
			fileCheckLine,
			"setprop debug.oculus.guardian_pause 1",
			"input keyevent KEYCODE_WAKEUP",
			"am broadcast -a com.oculus.vrpowermanager.prox_close",
			"am start -a android.intent.action.VIEW -d file://{{FILE}} -t video/mp4",
		},
		// Like StopCommands, but the player is left with the home key: which
		// app plays the file is the headset's choice, so there is no package
		// to force-stop.
		FileStopCommands: []string{
			"input keyevent KEYCODE_HOME",
			"input keyevent KEYCODE_SLEEP",
			"setprop debug.oculus.guardian_pause 0",
		},
		PlayerCommands: []string{
			"setprop debug.oculus.guardian_pause 1",
			"input keyevent KEYCODE_WAKEUP",
			"am broadcast -a com.oculus.vrpowermanager.prox_close",
			"am start -a android.intent.action.VIEW -d {{URL}} com.oculus.browser",
			// The page puts the keyboard focus on its Start button; Enter
			// presses it, which lets the page enter VR by itself. Not yet
			// confirmed on a real headset.
			"sleep 3; input keyevent KEYCODE_ENTER",
		},
		PlayerStopCommands: []string{
			"am force-stop com.oculus.browser",
			"input keyevent KEYCODE_SLEEP",
			"setprop debug.oculus.guardian_pause 0",
		},
		FileLayouts: map[string]string{},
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
	if len(onDisk.StopCommands) > 0 && !slices.Equal(onDisk.StopCommands, screenOnStopCommands) {
		c.StopCommands = onDisk.StopCommands
	}
	if len(onDisk.ReleaseCommands) > 0 {
		c.ReleaseCommands = onDisk.ReleaseCommands
	}
	if len(onDisk.LaunchCommands) > 0 {
		c.LaunchCommands = onDisk.LaunchCommands
	}
	if len(onDisk.AppStopCommands) > 0 {
		c.AppStopCommands = onDisk.AppStopCommands
	}
	if onDisk.PushTimeoutSec > 0 {
		c.PushTimeoutSec = onDisk.PushTimeoutSec
	}
	if len(onDisk.FilePlayCommands) > 0 {
		c.FilePlayCommands = onDisk.FilePlayCommands
	}
	if len(onDisk.FileStopCommands) > 0 {
		c.FileStopCommands = onDisk.FileStopCommands
	}
	if len(onDisk.PlayerCommands) > 0 {
		c.PlayerCommands = onDisk.PlayerCommands
	}
	if len(onDisk.PlayerStopCommands) > 0 {
		c.PlayerStopCommands = onDisk.PlayerStopCommands
	}
	for name, layout := range onDisk.FileLayouts {
		if validFileName(name) && validLayout(layout) {
			c.FileLayouts[name] = layout
		}
	}
	if onDisk.Apps != nil {
		c.Apps = onDisk.Apps
	}
	if onDisk.Playlist != nil {
		c.Playlist = onDisk.Playlist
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
