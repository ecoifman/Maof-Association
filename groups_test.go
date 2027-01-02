package main

import (
	"context"
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func TestSetGroupIsSavedTrimmedAndCleared(t *testing.T) {
	f, p := newTestFleet(t, &fakeRunner{}, hA, hB)
	h, err := f.SetGroup("SA", "  כיתה א  ")
	if err != nil || h.Group != "כיתה א" {
		t.Fatalf("%+v %v", h, err)
	}
	c, _ := LoadConfig(p)
	if c.Headsets[0].Group != "כיתה א" || c.Headsets[1].Group != "" {
		t.Errorf("%+v", c.Headsets)
	}
	if _, err := f.SetGroup("SA", strings.Repeat("א", 41)); err == nil {
		t.Error("accepted 41 characters")
	}
	if _, err := f.SetGroup("SA", strings.Repeat("א", 40)); err != nil {
		t.Errorf("refused 40 characters: %v", err)
	}
	if _, err := f.SetGroup("SA", "a\nb"); err == nil {
		t.Error("accepted a line break")
	}
	if _, err := f.SetGroup("nope", "x"); err != errUnknownHeadset {
		t.Errorf("unknown headset: %v", err)
	}
	if h, err := f.SetGroup("SA", " "); err != nil || h.Group != "" {
		t.Errorf("clear: %+v %v", h, err)
	}
	b, _ := os.ReadFile(p)
	if strings.Contains(string(b), `"group"`) {
		t.Errorf("an empty group was written: %s", b)
	}
}

func TestGroupEndpointAndStatus(t *testing.T) {
	h := newTestServer(t, &fakeRunner{}, hA, hB)
	js := "application/json"
	if w := do(h, "PUT", "/api/headsets/SB/group", `{"group":" Class A "}`, okHost, js); w.Code != 200 || !strings.Contains(w.Body.String(), `"group":"Class A"`) {
		t.Fatalf("%d %s", w.Code, w.Body)
	}
	var st []Status
	json.Unmarshal(do(h, "GET", "/api/status", "", okHost, "").Body.Bytes(), &st)
	if len(st) != 2 || st[0].Group != "" || st[1].Group != "Class A" {
		t.Errorf("%+v", st)
	}
	if w := do(h, "PUT", "/api/headsets/SB/group", `{"group":"`+strings.Repeat("x", 41)+`"}`, okHost, js); w.Code != 400 {
		t.Errorf("too long: %d", w.Code)
	}
	if w := do(h, "PUT", "/api/headsets/none/group", `{"group":"x"}`, okHost, js); w.Code != 404 {
		t.Errorf("unknown headset: %d", w.Code)
	}
	if w := do(h, "PUT", "/api/headsets/SB/group", `{"group":"x"}`, okHost, "text/plain"); w.Code != 415 {
		t.Errorf("not json: %d", w.Code)
	}
	if w := do(h, "PUT", "/api/headsets/SB/group", `{"group":""}`, okHost, js); w.Code != 200 || strings.Contains(w.Body.String(), "Class A") {
		t.Errorf("clear: %d %s", w.Code, w.Body)
	}
}

// A config.json written before groups and video files existed keeps loading,
// and gets the new defaults.
func TestLoadOldConfigGetsGroupAndFileDefaults(t *testing.T) {
	p := filepath.Join(t.TempDir(), "config.json")
	old := `{"port":9000,"timeout_sec":8,"package":"com.google.android.apps.youtube.vr.oculus",
	"play_commands":["input keyevent KEYCODE_WAKEUP"],"stop_commands":["am force-stop {{PKG}}","input keyevent KEYCODE_SLEEP"],
	"release_commands":["input keyevent KEYCODE_WAKEUP"],
	"headsets":[{"name":"VR3","serial":"S","ip":"10.100.102.15"}],"playlist":[{"id":"dwHBpykTloY","name":"x"}],
	"launch_commands":["x"],"app_stop_commands":["am force-stop {{APP}}"],"apps":[{"package":"a.b","name":"g"}]}`
	os.WriteFile(p, []byte(old), 0o644)
	c, err := LoadConfig(p)
	if err != nil {
		t.Fatal(err)
	}
	d := DefaultConfig()
	if c.Port != 9000 || len(c.Headsets) != 1 || c.Headsets[0].Name != "VR3" || c.Headsets[0].Group != "" || len(c.Playlist) != 1 || len(c.Apps) != 1 {
		t.Errorf("old values lost: %+v", c)
	}
	if c.PushTimeoutSec != 1800 || strings.Join(c.FilePlayCommands, "\n") != strings.Join(d.FilePlayCommands, "\n") ||
		strings.Join(c.FileStopCommands, "\n") != strings.Join(d.FileStopCommands, "\n") {
		t.Errorf("new defaults missing: %+v", c)
	}
	// What the operator changed in the file is kept.
	os.WriteFile(p, []byte(`{"push_timeout_sec":60,"file_play_commands":["a {{FILE}}"],"file_stop_commands":["b"],"headsets":[{"name":"x","serial":"S","ip":"1.2.3.4","group":"g"}]}`), 0o644)
	c, _ = LoadConfig(p)
	if c.PushTimeoutSec != 60 || c.FilePlayCommands[0] != "a {{FILE}}" || c.FileStopCommands[0] != "b" || c.Headsets[0].Group != "g" {
		t.Errorf("%+v", c)
	}
}

func TestDefaultFileCommands(t *testing.T) {
	c := DefaultConfig()
	if got := c.FilePlayCommands[len(c.FilePlayCommands)-1]; got != "am start -a android.intent.action.VIEW -d file://{{FILE}} -t video/mp4" {
		t.Errorf("play: %q", got)
	}
	stop := strings.Join(c.FileStopCommands, "\n")
	if stop != "input keyevent KEYCODE_HOME\ninput keyevent KEYCODE_SLEEP\nsetprop debug.oculus.guardian_pause 0" {
		t.Errorf("stop: %q", stop)
	}
}

var groupA = Target{Serials: []string{"SA"}, Group: "כיתה א"}

// A group chosen as the audience is "everyone" for that action: what plays is
// recorded for it, and only its headsets get commands.
func TestPlayOnAGroupRecordsTheShowForThatGroup(t *testing.T) {
	r := &fakeRunner{}
	f, _ := newTestFleet(t, r, hA, hB)
	ctx := context.Background()
	res := f.play(ctx, vid, groupA)
	if len(res) != 1 || res[0].Name != "A" || len(r.shellCalls(tB)) != 0 {
		t.Fatalf("%+v B=%v", res, r.shellCalls(tB))
	}
	if s := f.Session(); s.VideoID != vid || s.Group != "כיתה א" {
		t.Errorf("%+v", s)
	}
	f.stop(ctx, Target{Serials: []string{"SB"}, Group: "כיתה ב"}) // another group: the show goes on
	if f.Session().VideoID != vid {
		t.Error("stopping another group cleared the video")
	}
	f.stop(ctx, groupA)
	if s := f.Session(); s.VideoID != "" || s.Group != "" {
		t.Errorf("after stop: %+v", s)
	}
	// The whole fleet is playing; stopping one group leaves the rest running.
	f.Play(ctx, vid)
	f.stop(ctx, groupA)
	if f.Session().VideoID != vid {
		t.Error("stopping a group cleared the whole fleet's video")
	}
}

func TestLaunchAppOnAGroupTimesAndClosesThatGroupOnly(t *testing.T) {
	r := appsRunner()
	f, _ := newTestFleet(t, r, hA, hB)
	f.minute = 20 * time.Millisecond
	f.AddApp(game, "Beat Saber")
	ctx := context.Background()
	res, err := f.launchApp(ctx, game, 2, groupA)
	if err != nil || len(res) != 1 || !res[0].OK || r.has(tB+" shell") {
		t.Fatalf("%+v %v", res, err)
	}
	if s := f.Session(); s.Package != game || s.Group != "כיתה א" || s.RemainingSec < 0 {
		t.Fatalf("%+v", s)
	}
	// Only the group's headsets are judged by the app.
	st := f.Status(ctx)
	if st[0].Viewing != "in_app" || st[1].Viewing == "left_app" || st[1].Viewing == "in_app" {
		t.Errorf("A=%q B=%q", st[0].Viewing, st[1].Viewing)
	}
	deadline := time.Now().Add(2 * time.Second)
	for time.Now().Before(deadline) && f.Session().Package != "" {
		time.Sleep(10 * time.Millisecond)
	}
	time.Sleep(50 * time.Millisecond)
	if f.Session().Package != "" || !r.has(tA+" shell am force-stop "+game) || r.has(tB+" shell am force-stop") {
		t.Errorf("session %+v calls %v", f.Session(), r.calls)
	}
}

func TestCloseAppOnTheGroupThatRunsItEndsTheSession(t *testing.T) {
	r := appsRunner()
	f, _ := newTestFleet(t, r, hA, hB)
	f.AddApp(game, "g")
	ctx := context.Background()
	f.launchApp(ctx, game, 30, groupA)
	res := f.stopApp(ctx, groupA)
	if len(res) != 1 || !res[0].OK || f.Session().Package != "" || r.has(tB+" shell am force-stop") {
		t.Errorf("%+v %+v", res, f.Session())
	}
	// A group that is only part of the audience: the session goes on.
	f.LaunchApp(ctx, game, 30)
	f.stopApp(ctx, groupA)
	if f.Session().Package != game {
		t.Error("closing one group ended the whole fleet's session")
	}
}

func TestEndpointsTreatAGroupAsTheAudience(t *testing.T) {
	r := &fakeRunner{}
	h := newTestServer(t, r, hA, hB)
	js := "application/json"
	w := do(h, "POST", "/api/play", `{"url":"`+vid+`","serials":["SB"],"group":"Class B"}`, okHost, js)
	if w.Code != 200 || strings.Count(w.Body.String(), `"name"`) != 1 || len(r.shellCalls(tA)) != 0 {
		t.Fatalf("%d %s", w.Code, w.Body)
	}
	w = do(h, "GET", "/api/apps?installed=0", "", okHost, "")
	if !strings.Contains(w.Body.String(), `"video_id":"`+vid+`"`) || !strings.Contains(w.Body.String(), `"group":"Class B"`) {
		t.Errorf("%s", w.Body)
	}
	// A group name without serials is the whole fleet and names no group.
	do(h, "POST", "/api/play", `{"url":"`+vid+`","group":"Class B"}`, okHost, js)
	w = do(h, "GET", "/api/apps?installed=0", "", okHost, "")
	if !strings.Contains(w.Body.String(), `"group":""`) || len(r.shellCalls(tA)) == 0 {
		t.Errorf("%s", w.Body)
	}
}
