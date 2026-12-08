package main

import (
	"context"
	"strings"
	"testing"
)

func TestPlayOnOneHeadsetLeavesTheOthersAlone(t *testing.T) {
	r := &fakeRunner{}
	f, _ := newTestFleet(t, r, hA, hB)
	res := f.Play(context.Background(), vid, "SB")
	if len(res) != 1 || res[0].Name != "B" || !res[0].OK {
		t.Fatalf("%+v", res)
	}
	if len(r.shellCalls("10.0.0.1:5555")) != 0 || len(r.shellCalls("10.0.0.2:5555")) == 0 {
		t.Errorf("A=%v B=%v", r.shellCalls("10.0.0.1:5555"), r.shellCalls("10.0.0.2:5555"))
	}
}

func TestStopOnOneHeadsetKeepsTheSessionRunning(t *testing.T) {
	r := appsRunner()
	f, _ := newTestFleet(t, r, hA, hB)
	f.AddApp(game, "g")
	f.LaunchApp(context.Background(), game, 30)
	res := f.StopApp(context.Background(), "SA")
	if len(res) != 1 || f.Session().Package != game {
		t.Errorf("%+v session=%+v", res, f.Session())
	}
	if r.has("10.0.0.2:5555 shell am force-stop") {
		t.Error("closed the app on a headset that was not asked for")
	}
	// Relaunching on one headset does not restart the clock.
	before := f.Session().RemainingSec
	f.LaunchApp(context.Background(), game, 5, "SA")
	if got := f.Session().RemainingSec; got < before-2 || got > before {
		t.Errorf("timer changed: %d -> %d", before, got)
	}
}

func TestSessionRemembersTheVideoUntilStop(t *testing.T) {
	f, _ := newTestFleet(t, &fakeRunner{}, hA)
	ctx := context.Background()
	f.Play(ctx, vid)
	if f.Session().VideoID != vid {
		t.Errorf("%+v", f.Session())
	}
	f.Stop(ctx, "SA") // one headset only: the show goes on
	if f.Session().VideoID != vid {
		t.Error("stopping one headset cleared the video")
	}
	f.Stop(ctx)
	if f.Session().VideoID != "" {
		t.Error("video still marked after stop")
	}
}

func TestEndpointsAcceptSerials(t *testing.T) {
	r := &fakeRunner{}
	h := newTestServer(t, r, hA, hB)
	w := do(h, "POST", "/api/play", `{"url":"`+vid+`","serials":["SB"]}`, okHost, "application/json")
	if w.Code != 200 || strings.Count(w.Body.String(), `"name"`) != 1 || len(r.shellCalls("10.0.0.1:5555")) != 0 {
		t.Errorf("%d %s", w.Code, w.Body)
	}
	w = do(h, "POST", "/api/stop", `{"serials":["SA"]}`, okHost, "application/json")
	if w.Code != 200 || len(r.shellCalls("10.0.0.1:5555")) == 0 {
		t.Errorf("%d %s", w.Code, w.Body)
	}
}
