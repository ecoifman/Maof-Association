package main

import (
	"context"
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestAddVideoIsSavedAndListed(t *testing.T) {
	f, p := newTestFleet(t, &fakeRunner{})
	v, err := f.AddVideo(vid, "חלל")
	if err != nil || v.ID != vid || v.Name != "חלל" {
		t.Fatalf("%+v %v", v, err)
	}
	c, err := LoadConfig(p)
	if err != nil || len(c.Playlist) != 1 || c.Playlist[0] != v {
		t.Fatalf("saved: %+v %v", c.Playlist, err)
	}
	if got := f.Playlist(); len(got) != 1 || got[0] != v {
		t.Errorf("listed: %+v", got)
	}
}

func TestAddVideoWithoutNameGetsFirstUnusedNumber(t *testing.T) {
	f, _ := newTestFleet(t, &fakeRunner{})
	f.AddVideo(vid, "סרטון 1")
	v, err := f.AddVideo("aaaaaaaaaaa", "  ")
	if err != nil || v.Name != "סרטון 2" {
		t.Errorf("%+v %v", v, err)
	}
}

func TestAddVideoTwiceIsRejected(t *testing.T) {
	f, _ := newTestFleet(t, &fakeRunner{})
	f.AddVideo(vid, "a")
	if _, err := f.AddVideo(vid, "b"); err == nil || !strings.Contains(err.Error(), "כבר") {
		t.Errorf("want duplicate error, got %v", err)
	}
	if len(f.Playlist()) != 1 {
		t.Errorf("list grew")
	}
}

func TestRemoveVideo(t *testing.T) {
	f, p := newTestFleet(t, &fakeRunner{})
	f.AddVideo(vid, "a")
	if err := f.RemoveVideo(vid); err != nil {
		t.Fatal(err)
	}
	if err := f.RemoveVideo(vid); err == nil {
		t.Error("removing a missing video must fail")
	}
	c, _ := LoadConfig(p)
	if len(c.Playlist) != 0 {
		t.Errorf("%+v", c.Playlist)
	}
}

func TestLoadUpgradesStopCommandsThatLeftTheScreenOn(t *testing.T) {
	p := filepath.Join(t.TempDir(), "config.json")
	c := DefaultConfig()
	c.StopCommands = append([]string(nil), screenOnStopCommands...)
	c.Save(p)
	got, err := LoadConfig(p)
	if err != nil {
		t.Fatal(err)
	}
	if strings.Join(got.StopCommands, "\n") != strings.Join(DefaultConfig().StopCommands, "\n") {
		t.Errorf("%q", got.StopCommands)
	}
}

func TestLoadKeepsCustomStopCommands(t *testing.T) {
	p := filepath.Join(t.TempDir(), "config.json")
	os.WriteFile(p, []byte(`{"stop_commands":["am force-stop {{PKG}}"]}`), 0o644)
	got, _ := LoadConfig(p)
	if len(got.StopCommands) != 1 {
		t.Errorf("%q", got.StopCommands)
	}
}

func TestStopDarkensTheScreen(t *testing.T) {
	r := &fakeRunner{}
	f, _ := newTestFleet(t, r, hA)
	f.Stop(context.Background())
	calls := strings.Join(r.shellCalls("10.0.0.1:5555"), "\n")
	if !strings.Contains(calls, "KEYCODE_SLEEP") || strings.Contains(calls, "automation_disable") {
		t.Errorf("%s", calls)
	}
}

func TestReleaseReturnsHeadsetsToNormalUse(t *testing.T) {
	r := &fakeRunner{}
	f, _ := newTestFleet(t, r, hA)
	res := f.Release(context.Background())
	calls := strings.Join(r.shellCalls("10.0.0.1:5555"), "\n")
	if !res[0].OK || !strings.Contains(calls, "automation_disable") || !strings.Contains(calls, "KEYCODE_WAKEUP") {
		t.Errorf("%+v\n%s", res, calls)
	}
}

// endingFleet has one headset whose reported playback state the test steers.
func endingFleet(t *testing.T, state *string) (*Fleet, *fakeRunner) {
	resumed := "  ResumedActivity: ActivityRecord{1 u0 " + pkgYT + "/x t9}"
	r := &fakeRunner{handler: func(ctx context.Context, j string) (string, error) {
		switch {
		case j == "devices":
			return "List of devices attached\n10.0.0.1:5555\tdevice\n", nil
		case strings.Contains(j, "dumpsys media_session"):
			return statusOut(resumed, strings.Replace(mediaDump, "{state=3, position=60000", "{state="+*state+", position=60000", 1)), nil
		}
		return "", nil
	}}
	f, _ := newTestFleet(t, r, hA)
	return f, r
}

func TestScreenGoesDarkWhenTheVideoEnds(t *testing.T) {
	state := "3"
	f, r := endingFleet(t, &state)
	ctx := context.Background()
	f.Play(ctx, vid)
	if st := f.Status(ctx); st[0].Viewing != "playing" {
		t.Fatalf("%+v", st[0])
	}
	if r.has("KEYCODE_SLEEP") {
		t.Fatal("darkened while playing")
	}
	state = "1"
	st := f.Status(ctx)
	if st[0].Viewing != "finished" || !r.has("KEYCODE_SLEEP") || !r.has("am force-stop") {
		t.Errorf("%+v sleep=%v", st[0], r.has("KEYCODE_SLEEP"))
	}
}

func TestFinishedIsRememberedUntilTheNextPlay(t *testing.T) {
	state := "3"
	f, r := endingFleet(t, &state)
	ctx := context.Background()
	f.Play(ctx, vid)
	f.Status(ctx)
	state = "1"
	f.Status(ctx)
	// The app is now closed on the headset.
	r.handler = func(ctx context.Context, j string) (string, error) {
		if j == "devices" {
			return "List of devices attached\n10.0.0.1:5555\tdevice\n", nil
		}
		if strings.Contains(j, "dumpsys media_session") {
			return statusOut("  ResumedActivity: ActivityRecord{2 u0 com.oculus.vrshell/.Home t1}", "0 sessions"), nil
		}
		return "", nil
	}
	if st := f.Status(ctx); st[0].Viewing != "finished" {
		t.Errorf("after close: %+v", st[0])
	}
	f.Play(ctx, vid)
	if st := f.Status(ctx); st[0].Viewing != "closed" {
		t.Errorf("after new play: %+v", st[0])
	}
}

func TestVideoThatNeverPlayedIsNotDarkened(t *testing.T) {
	state := "1" // loading: stopped before playback begins
	f, r := endingFleet(t, &state)
	ctx := context.Background()
	f.Play(ctx, vid)
	if st := f.Status(ctx); st[0].Viewing != "stopped" || r.has("KEYCODE_SLEEP") {
		t.Errorf("%+v", st[0])
	}
}

func TestPlaylistEndpoints(t *testing.T) {
	old := titleLookup
	titleLookup = func(ctx context.Context, id string) string { return "כותרת מיוטיוב" }
	defer func() { titleLookup = old }()
	h := newTestServer(t, &fakeRunner{})

	w := do(h, "POST", "/api/playlist", `{"url":"https://youtu.be/`+vid+`"}`, okHost, "application/json")
	var v Video
	json.Unmarshal(w.Body.Bytes(), &v)
	if w.Code != 200 || v.ID != vid || v.Name != "כותרת מיוטיוב" {
		t.Fatalf("%d %s", w.Code, w.Body)
	}
	w = do(h, "POST", "/api/playlist", `{"url":"https://vimeo.com/1"}`, okHost, "application/json")
	if w.Code != 400 {
		t.Errorf("bad link: %d", w.Code)
	}
	w = do(h, "GET", "/api/playlist", "", okHost, "")
	var list []Video
	json.Unmarshal(w.Body.Bytes(), &list)
	if len(list) != 1 || list[0].ID != vid {
		t.Errorf("%s", w.Body)
	}
	if w = do(h, "DELETE", "/api/playlist/"+vid, "{}", okHost, "application/json"); w.Code != 200 {
		t.Errorf("delete: %d", w.Code)
	}
	w = do(h, "GET", "/api/playlist", "", okHost, "")
	if strings.TrimSpace(w.Body.String()) != "[]" {
		t.Errorf("empty list must be [], got %s", w.Body)
	}
}

func TestPlaylistNameGivenByOperatorWins(t *testing.T) {
	old := titleLookup
	titleLookup = func(ctx context.Context, id string) string {
		t.Error("looked up a title that was not needed")
		return ""
	}
	defer func() { titleLookup = old }()
	h := newTestServer(t, &fakeRunner{})
	w := do(h, "POST", "/api/playlist", `{"url":"`+vid+`","name":"שלי"}`, okHost, "application/json")
	if !strings.Contains(w.Body.String(), "שלי") {
		t.Errorf("%s", w.Body)
	}
}

func TestReleaseEndpoint(t *testing.T) {
	r := &fakeRunner{}
	h := newTestServer(t, r, hA)
	if w := do(h, "POST", "/api/release", "{}", okHost, "application/json"); w.Code != 200 || !r.has("automation_disable") {
		t.Errorf("%d", w.Code)
	}
}
