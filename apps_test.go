package main

import (
	"context"
	"encoding/json"
	"strings"
	"testing"
	"time"
)

const game = "com.beatgames.beatsaber"

func appsRunner() *fakeRunner {
	return &fakeRunner{handler: func(ctx context.Context, j string) (string, error) {
		switch {
		case j == "devices":
			return "List of devices attached\n10.0.0.1:5555\tdevice\n10.0.0.2:5555\tdevice\n", nil
		case strings.Contains(j, "10.0.0.1:5555 shell pm list packages -3"):
			return "package:" + game + "\npackage:com.other.app\n", nil
		case strings.Contains(j, "10.0.0.2:5555 shell pm list packages -3"):
			return "package:" + game + "\n", nil
		case strings.Contains(j, "dumpsys media_session"):
			fg := game
			if strings.Contains(j, "10.0.0.2") {
				fg = "com.oculus.vrshell"
			}
			return statusOut("  ResumedActivity: ActivityRecord{1 u0 "+fg+"/.Main t9}", "0 sessions"), nil
		}
		return "", nil
	}}
}

func TestInstalledAppsCountsHeadsetsPerPackage(t *testing.T) {
	f, _ := newTestFleet(t, appsRunner(), hA, hB)
	got := f.InstalledApps(context.Background())
	if len(got) != 2 || got[0] != (InstalledApp{Package: game, Count: 2}) || got[1] != (InstalledApp{Package: "com.other.app", Count: 1}) {
		t.Errorf("%+v", got)
	}
}

func TestAddAppSavedAndRejectsBadPackage(t *testing.T) {
	f, p := newTestFleet(t, &fakeRunner{})
	if _, err := f.AddApp("x; rm -rf /", "bad"); err == nil {
		t.Error("accepted a package name with shell characters")
	}
	a, err := f.AddApp(game, "")
	if err != nil || a.Name != game {
		t.Fatalf("%+v %v", a, err)
	}
	if _, err := f.AddApp(game, "again"); err == nil {
		t.Error("accepted a duplicate")
	}
	c, _ := LoadConfig(p)
	if len(c.Apps) != 1 || c.Apps[0].Package != game {
		t.Errorf("%+v", c.Apps)
	}
	if f.RemoveApp(game) != nil || len(f.Apps()) != 0 {
		t.Error("remove failed")
	}
}

func TestLaunchAppStartsItOnEveryHeadsetAndKeepsTheBoundary(t *testing.T) {
	r := appsRunner()
	f, _ := newTestFleet(t, r, hA, hB)
	f.AddApp(game, "Beat Saber")
	res, err := f.LaunchApp(context.Background(), game, 0)
	if err != nil || !res[0].OK || !res[1].OK {
		t.Fatalf("%+v %v", res, err)
	}
	for _, tg := range []string{"10.0.0.1:5555", "10.0.0.2:5555"} {
		calls := strings.Join(r.shellCalls(tg), "\n")
		if !strings.Contains(calls, game) || !strings.Contains(calls, "am start") || strings.Contains(calls, "guardian_pause 1") {
			t.Errorf("%s: %s", tg, calls)
		}
	}
	if s := f.Session(); s.Package != game || s.Name != "Beat Saber" || s.RemainingSec != -1 {
		t.Errorf("%+v", s)
	}
}

func TestLaunchAppThatIsNotOnTheListIsRefused(t *testing.T) {
	r := &fakeRunner{}
	f, _ := newTestFleet(t, r, hA)
	if _, err := f.LaunchApp(context.Background(), game, 0); err == nil || r.has("am start") {
		t.Error("launched an app that was never added")
	}
}

func TestSessionTimerClosesTheAppOnEveryHeadset(t *testing.T) {
	r := appsRunner()
	f, _ := newTestFleet(t, r, hA, hB)
	f.minute = 20 * time.Millisecond
	f.AddApp(game, "Beat Saber")
	f.LaunchApp(context.Background(), game, 2)
	if s := f.Session(); s.RemainingSec < 0 {
		t.Fatalf("no countdown: %+v", s)
	}
	deadline := time.Now().Add(2 * time.Second)
	for time.Now().Before(deadline) && !r.has("10.0.0.2:5555 shell am force-stop "+game) {
		time.Sleep(10 * time.Millisecond)
	}
	if f.Session().Package != "" || !r.has("10.0.0.2:5555 shell am force-stop "+game) {
		t.Errorf("session %+v, stopped=%v", f.Session(), r.has("am force-stop "+game))
	}
}

func TestStopAppEndsSessionAndCancelsTimer(t *testing.T) {
	r := appsRunner()
	f, _ := newTestFleet(t, r, hA)
	f.AddApp(game, "g")
	f.LaunchApp(context.Background(), game, 30)
	res := f.StopApp(context.Background())
	if !res[0].OK || f.Session().Package != "" || !r.has("am force-stop "+game) {
		t.Errorf("%+v %+v", res, f.Session())
	}
}

func TestStatusShowsWhoLeftTheApp(t *testing.T) {
	f, _ := newTestFleet(t, appsRunner(), hA, hB)
	f.AddApp(game, "g")
	f.LaunchApp(context.Background(), game, 0)
	st := f.Status(context.Background())
	if st[0].Viewing != "in_app" || st[1].Viewing != "left_app" {
		t.Errorf("A=%q B=%q", st[0].Viewing, st[1].Viewing)
	}
}

func TestAppsEndpoints(t *testing.T) {
	r := appsRunner()
	h := newTestServer(t, r, hA, hB)
	js := "application/json"
	if w := do(h, "POST", "/api/apps", `{"package":"`+game+`","name":"Beat Saber"}`, okHost, js); w.Code != 200 {
		t.Fatalf("add: %d %s", w.Code, w.Body)
	}
	if w := do(h, "POST", "/api/apps", `{"package":"a b"}`, okHost, js); w.Code != 400 {
		t.Errorf("bad package: %d", w.Code)
	}
	w := do(h, "GET", "/api/apps", "", okHost, "")
	var body struct {
		Apps      []App          `json:"apps"`
		Installed []InstalledApp `json:"installed"`
		Session   Session        `json:"session"`
	}
	json.Unmarshal(w.Body.Bytes(), &body)
	if len(body.Apps) != 1 || len(body.Installed) != 2 || body.Session.Package != "" {
		t.Errorf("%s", w.Body)
	}
	if w := do(h, "POST", "/api/apps/launch", `{"package":"`+game+`","minutes":5}`, okHost, js); w.Code != 200 || !r.has("am start") {
		t.Errorf("launch: %d %s", w.Code, w.Body)
	}
	if w := do(h, "POST", "/api/apps/launch", `{"package":"com.not.added"}`, okHost, js); w.Code != 400 {
		t.Errorf("unknown app: %d", w.Code)
	}
	if w := do(h, "POST", "/api/apps/stop", `{}`, okHost, js); w.Code != 200 {
		t.Errorf("stop: %d", w.Code)
	}
	if w := do(h, "DELETE", "/api/apps/"+game, `{}`, okHost, js); w.Code != 200 {
		t.Errorf("delete: %d", w.Code)
	}
}
