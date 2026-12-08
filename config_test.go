package main

import (
	"os"
	"path/filepath"
	"reflect"
	"testing"
)

func TestLoadMissingCreatesDefaults(t *testing.T) {
	p := filepath.Join(t.TempDir(), "config.json")
	c, err := LoadConfig(p)
	if err != nil {
		t.Fatal(err)
	}
	if c.Port != 8765 || c.TimeoutSec != 8 || c.Package != "com.google.android.apps.youtube.vr.oculus" {
		t.Errorf("unexpected defaults: %+v", c)
	}
	if len(c.PlayCommands) == 0 || len(c.StopCommands) == 0 {
		t.Errorf("default commands missing: %+v", c)
	}
	if _, err := os.Stat(p); err != nil {
		t.Errorf("config file was not created: %v", err)
	}
}

func TestSaveLoadRoundTrip(t *testing.T) {
	p := filepath.Join(t.TempDir(), "config.json")
	c := DefaultConfig()
	c.Headsets = []Headset{{Name: "משקפת 1", Serial: "A1", IP: "192.168.1.31"}, {Name: "משקפת 2", Serial: "B2", IP: "192.168.1.32"}}
	if err := c.Save(p); err != nil {
		t.Fatal(err)
	}
	got, err := LoadConfig(p)
	if err != nil {
		t.Fatal(err)
	}
	if !reflect.DeepEqual(got, c) {
		t.Errorf("round trip mismatch:\n got %+v\nwant %+v", got, c)
	}
}

func TestLoadCorruptDoesNotOverwrite(t *testing.T) {
	p := filepath.Join(t.TempDir(), "config.json")
	os.WriteFile(p, []byte("{bad"), 0o644)
	if _, err := LoadConfig(p); err == nil {
		t.Fatal("want error for corrupt config")
	}
	b, _ := os.ReadFile(p)
	if string(b) != "{bad" {
		t.Errorf("corrupt config was overwritten: %q", b)
	}
}

func TestLoadFillsMissingFieldsWithDefaults(t *testing.T) {
	p := filepath.Join(t.TempDir(), "config.json")
	os.WriteFile(p, []byte(`{"headsets":[{"name":"x","serial":"S","ip":"10.0.0.2"}]}`), 0o644)
	c, err := LoadConfig(p)
	if err != nil {
		t.Fatal(err)
	}
	if c.Port != 8765 || c.TimeoutSec != 8 || len(c.PlayCommands) == 0 || len(c.Headsets) != 1 {
		t.Errorf("defaults not filled: %+v", c)
	}
}

func TestLoadAcceptsNotepadBOM(t *testing.T) {
	p := filepath.Join(t.TempDir(), "config.json")
	os.WriteFile(p, append([]byte{0xEF, 0xBB, 0xBF}, []byte(`{"timeout_sec":20}`)...), 0o644)
	c, err := LoadConfig(p)
	if err != nil || c.TimeoutSec != 20 {
		t.Errorf("got %+v, %v", c, err)
	}
}

const oldPlayLine = "am start -a android.intent.action.VIEW -d '{{URL}}' {{PKG}}"
const newPlayLine = "am start -n {{PKG}}/com.google.android.apps.youtube.vr.activities.YouTubeVrActivity -a android.intent.action.VIEW -d '{{URL}}'"

func TestDefaultPlayCommandTargetsTheYouTubeVrActivity(t *testing.T) {
	c := DefaultConfig()
	if got := c.PlayCommands[len(c.PlayCommands)-1]; got != newPlayLine {
		t.Errorf("got %q", got)
	}
}

// A config.json written by the first build holds the launch line that the
// headset answered with an invisible chooser; loading must replace it.
func TestLoadUpgradesFirstBuildLaunchLine(t *testing.T) {
	p := filepath.Join(t.TempDir(), "config.json")
	os.WriteFile(p, []byte(`{"play_commands":["input keyevent KEYCODE_WAKEUP","`+oldPlayLine+`"],"headsets":[{"name":"VR3","serial":"S","ip":"10.100.102.15"}]}`), 0o644)
	c, err := LoadConfig(p)
	if err != nil {
		t.Fatal(err)
	}
	if len(c.PlayCommands) != 2 || c.PlayCommands[0] != "input keyevent KEYCODE_WAKEUP" || c.PlayCommands[1] != newPlayLine {
		t.Errorf("commands: %q", c.PlayCommands)
	}
	if len(c.Headsets) != 1 || c.Headsets[0].Name != "VR3" {
		t.Errorf("headsets lost: %+v", c.Headsets)
	}
}
