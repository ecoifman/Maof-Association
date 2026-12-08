package main

import (
	"context"
	"errors"
	"path/filepath"
	"strings"
	"sync"
	"testing"
	"time"
)

type fakeRunner struct {
	mu      sync.Mutex
	calls   []string
	handler func(ctx context.Context, joined string) (string, error)
}

func (f *fakeRunner) Run(ctx context.Context, args ...string) (string, error) {
	j := strings.Join(args, " ")
	f.mu.Lock()
	f.calls = append(f.calls, j)
	f.mu.Unlock()
	if f.handler != nil {
		return f.handler(ctx, j)
	}
	return "", nil
}

func (f *fakeRunner) shellCalls(target string) []string {
	f.mu.Lock()
	defer f.mu.Unlock()
	var out []string
	p := "-s " + target + " shell "
	for _, c := range f.calls {
		if strings.HasPrefix(c, p) {
			out = append(out, strings.TrimPrefix(c, p))
		}
	}
	return out
}

func (f *fakeRunner) has(sub string) bool {
	f.mu.Lock()
	defer f.mu.Unlock()
	for _, c := range f.calls {
		if strings.Contains(c, sub) {
			return true
		}
	}
	return false
}

func newTestFleet(t *testing.T, r Runner, hs ...Headset) (*Fleet, string) {
	t.Helper()
	p := filepath.Join(t.TempDir(), "config.json")
	c := DefaultConfig()
	c.TimeoutSec = 1
	c.Headsets = hs
	f := NewFleet(p, c, r)
	f.settle = 0
	return f, p
}

var (
	hA = Headset{Name: "A", Serial: "SA", IP: "10.0.0.1"}
	hB = Headset{Name: "B", Serial: "SB", IP: "10.0.0.2"}
)

const vid = "dwHBpykTloY"

func TestPlaySendsRenderedCommandsToAll(t *testing.T) {
	r := &fakeRunner{}
	f, _ := newTestFleet(t, r, hA, hB)
	res := f.Play(context.Background(), vid)
	if len(res) != 2 || !res[0].OK || !res[1].OK || res[0].Name != "A" || res[1].Name != "B" {
		t.Fatalf("results: %+v", res)
	}
	want := []string{
		"setprop debug.oculus.guardian_pause 1",
		"input keyevent KEYCODE_WAKEUP",
		"am broadcast -a com.oculus.vrpowermanager.prox_close",
		"am start -n com.google.android.apps.youtube.vr.oculus/com.google.android.apps.youtube.vr.activities.YouTubeVrActivity -a android.intent.action.VIEW -d 'https://www.youtube.com/watch?v=dwHBpykTloY'",
	}
	for _, target := range []string{"10.0.0.1:5555", "10.0.0.2:5555"} {
		got := r.shellCalls(target)
		if strings.Join(got, "\n") != strings.Join(want, "\n") {
			t.Errorf("%s got:\n%s\nwant:\n%s", target, strings.Join(got, "\n"), strings.Join(want, "\n"))
		}
	}
}

func TestPlayOneHeadsetTimesOut(t *testing.T) {
	r := &fakeRunner{handler: func(ctx context.Context, j string) (string, error) {
		if strings.Contains(j, "10.0.0.1:5555") {
			<-ctx.Done()
			return "", ctx.Err()
		}
		return "", nil
	}}
	f, _ := newTestFleet(t, r, hA, hB)
	start := time.Now()
	res := f.Play(context.Background(), vid)
	if d := time.Since(start); d > 3*time.Second {
		t.Errorf("took %v", d)
	}
	if res[0].OK || !strings.Contains(res[0].Message, "לא עונה") {
		t.Errorf("A should fail with a not-responding message: %+v", res[0])
	}
	if !res[1].OK {
		t.Errorf("B should succeed: %+v", res[1])
	}
}

func TestPlayStopsAtFirstFailingCommandPerHeadset(t *testing.T) {
	r := &fakeRunner{handler: func(ctx context.Context, j string) (string, error) {
		if strings.Contains(j, "10.0.0.1:5555") && strings.Contains(j, "KEYCODE_WAKEUP") {
			return "error: closed", errors.New("exit status 1")
		}
		return "", nil
	}}
	f, _ := newTestFleet(t, r, hA, hB)
	res := f.Play(context.Background(), vid)
	if res[0].OK || !res[1].OK {
		t.Fatalf("results: %+v", res)
	}
	if n := len(r.shellCalls("10.0.0.1:5555")); n != 2 {
		t.Errorf("A got %d shell calls, want 2", n)
	}
	if n := len(r.shellCalls("10.0.0.2:5555")); n != 4 {
		t.Errorf("B got %d shell calls, want 4", n)
	}
}

func TestPlayReportsAmStartError(t *testing.T) {
	r := &fakeRunner{handler: func(ctx context.Context, j string) (string, error) {
		if strings.Contains(j, "am start") {
			return "Starting: Intent { ... }\nError: Activity not started, unable to resolve Intent", nil
		}
		return "", nil
	}}
	f, _ := newTestFleet(t, r, hA)
	res := f.Play(context.Background(), vid)
	if res[0].OK || !strings.Contains(res[0].Message, "Activity not started") {
		t.Errorf("want failure carrying the device error: %+v", res[0])
	}
}

func TestPlayNoHeadsets(t *testing.T) {
	f, _ := newTestFleet(t, &fakeRunner{})
	if res := f.Play(context.Background(), vid); len(res) != 0 {
		t.Errorf("want empty, got %+v", res)
	}
}

func TestStopSendsStopCommands(t *testing.T) {
	r := &fakeRunner{}
	f, _ := newTestFleet(t, r, hA)
	res := f.Stop(context.Background())
	if !res[0].OK {
		t.Fatalf("%+v", res)
	}
	got := r.shellCalls("10.0.0.1:5555")
	if len(got) != 3 || got[0] != "am force-stop com.google.android.apps.youtube.vr.oculus" {
		t.Errorf("stop calls: %v", got)
	}
}

func usbHandler(devices, ip string) func(context.Context, string) (string, error) {
	return func(ctx context.Context, j string) (string, error) {
		switch {
		case j == "devices":
			return "List of devices attached\n" + devices, nil
		case strings.Contains(j, "addr show wlan0"):
			return ip, nil
		case strings.HasPrefix(j, "connect "):
			return "connected to " + strings.TrimPrefix(j, "connect "), nil
		}
		return "", nil
	}
}

func TestAddUSBNoDevice(t *testing.T) {
	f, _ := newTestFleet(t, &fakeRunner{handler: usbHandler("10.0.0.9:5555\tdevice\n", "")})
	if _, err := f.AddUSB(context.Background(), ""); err == nil || !strings.Contains(err.Error(), "כבל") {
		t.Errorf("got %v", err)
	}
}

func TestAddUSBTwoDevices(t *testing.T) {
	f, _ := newTestFleet(t, &fakeRunner{handler: usbHandler("S1\tdevice\nS2\tdevice\n", "")})
	if _, err := f.AddUSB(context.Background(), ""); err == nil || !strings.Contains(err.Error(), "אחת") {
		t.Errorf("got %v", err)
	}
}

func TestAddUSBUnauthorized(t *testing.T) {
	f, _ := newTestFleet(t, &fakeRunner{handler: usbHandler("S1\tunauthorized\n", "")})
	if _, err := f.AddUSB(context.Background(), ""); err == nil || !strings.Contains(err.Error(), "USB debugging") {
		t.Errorf("got %v", err)
	}
}

func TestAddUSBNoWifi(t *testing.T) {
	f, _ := newTestFleet(t, &fakeRunner{handler: usbHandler("S1\tdevice\n", "")})
	if _, err := f.AddUSB(context.Background(), ""); err == nil || !strings.Contains(err.Error(), "WiFi") {
		t.Errorf("got %v", err)
	}
}

func TestAddUSBNewHeadsetSavedWithDefaultName(t *testing.T) {
	r := &fakeRunner{handler: usbHandler("S1\tdevice\n", "    inet 10.0.0.7/24 brd 10.0.0.255 scope global wlan0")}
	f, p := newTestFleet(t, r, hA)
	h, err := f.AddUSB(context.Background(), "")
	if err != nil {
		t.Fatal(err)
	}
	if h.Name != "משקפת 1" || h.Serial != "S1" || h.IP != "10.0.0.7" {
		t.Errorf("headset: %+v", h)
	}
	if !r.has("-s S1 tcpip 5555") || !r.has("connect 10.0.0.7:5555") {
		t.Errorf("missing tcpip/connect calls: %v", r.calls)
	}
	c, _ := LoadConfig(p)
	if len(c.Headsets) != 2 || c.Headsets[1] != h {
		t.Errorf("not saved: %+v", c.Headsets)
	}
}

func TestAddUSBUpdatesExistingSerial(t *testing.T) {
	r := &fakeRunner{handler: usbHandler("SA\tdevice\n", "    inet 10.0.0.50/24 wlan0")}
	f, p := newTestFleet(t, r, hA, hB)
	h, err := f.AddUSB(context.Background(), "")
	if err != nil {
		t.Fatal(err)
	}
	if h.Name != "A" || h.IP != "10.0.0.50" {
		t.Errorf("headset: %+v", h)
	}
	c, _ := LoadConfig(p)
	if len(c.Headsets) != 2 || c.Headsets[0].IP != "10.0.0.50" {
		t.Errorf("config: %+v", c.Headsets)
	}
}

func TestAddUSBConnectFails(t *testing.T) {
	r := &fakeRunner{handler: func(ctx context.Context, j string) (string, error) {
		if strings.HasPrefix(j, "connect ") {
			return "failed to connect to '10.0.0.7:5555': Connection refused", nil
		}
		return usbHandler("S1\tdevice\n", "    inet 10.0.0.7/24 wlan0")(ctx, j)
	}}
	f, p := newTestFleet(t, r)
	if _, err := f.AddUSB(context.Background(), ""); err == nil {
		t.Fatal("want error when wifi connect fails")
	}
	if c, _ := LoadConfig(p); len(c.Headsets) != 0 {
		t.Errorf("headset saved despite failure: %+v", c.Headsets)
	}
}

func TestRemove(t *testing.T) {
	f, p := newTestFleet(t, &fakeRunner{}, hA, hB)
	if err := f.Remove("SA"); err != nil {
		t.Fatal(err)
	}
	c, _ := LoadConfig(p)
	if len(c.Headsets) != 1 || c.Headsets[0].Serial != "SB" {
		t.Errorf("config: %+v", c.Headsets)
	}
	if err := f.Remove("nope"); err == nil {
		t.Error("want error for unknown serial")
	}
}

func TestStatusReconnectsAndReportsBattery(t *testing.T) {
	r := &fakeRunner{handler: func(ctx context.Context, j string) (string, error) {
		switch {
		case j == "devices":
			return "List of devices attached\n10.0.0.1:5555\tdevice\n10.0.0.2:5555\toffline\n", nil
		case j == "connect 10.0.0.2:5555":
			return "failed to connect to 10.0.0.2:5555", nil
		case strings.Contains(j, "dumpsys battery"):
			return "  level: 64\n", nil
		}
		return "", nil
	}}
	f, _ := newTestFleet(t, r, hA, hB)
	st := f.Status(context.Background())
	if len(st) != 2 {
		t.Fatalf("%+v", st)
	}
	if !st[0].Connected || st[0].Battery != 64 || st[0].Name != "A" || st[0].IP != "10.0.0.1" || st[0].Serial != "SA" {
		t.Errorf("A: %+v", st[0])
	}
	if st[1].Connected || st[1].Battery != -1 {
		t.Errorf("B: %+v", st[1])
	}
	if !r.has("connect 10.0.0.2:5555") {
		t.Error("did not try to reconnect B")
	}
	if r.has("connect 10.0.0.1:5555") {
		t.Error("reconnected A needlessly")
	}
}

func TestAddUSBDefaultNameSkipsNamesInUse(t *testing.T) {
	r := &fakeRunner{handler: usbHandler("S9\tdevice\n", "    inet 10.0.0.7/24 wlan0")}
	f, _ := newTestFleet(t, r, Headset{Name: "משקפת 1", Serial: "X1", IP: "10.0.0.1"}, Headset{Name: "משקפת 3", Serial: "X3", IP: "10.0.0.3"})
	h, err := f.AddUSB(context.Background(), "")
	if err != nil {
		t.Fatal(err)
	}
	if h.Name != "משקפת 2" {
		t.Errorf("name %q, want the first free default", h.Name)
	}
}

func TestAddUSBRejectsNameUsedByAnotherHeadset(t *testing.T) {
	r := &fakeRunner{handler: usbHandler("S9\tdevice\n", "    inet 10.0.0.7/24 wlan0")}
	f, p := newTestFleet(t, r, hA)
	if _, err := f.AddUSB(context.Background(), " A "); err == nil || !strings.Contains(err.Error(), "שם") {
		t.Errorf("got %v", err)
	}
	if c, _ := LoadConfig(p); len(c.Headsets) > 1 {
		t.Errorf("saved despite duplicate name: %+v", c.Headsets)
	}
	if r.has("tcpip") {
		t.Error("headset was switched to network mode before the name was checked")
	}
}

func TestStatusUsesShortTimeoutForUnreachableHeadset(t *testing.T) {
	r := &fakeRunner{handler: func(ctx context.Context, j string) (string, error) {
		if strings.HasPrefix(j, "connect ") {
			<-ctx.Done()
			return "", ctx.Err()
		}
		return "", nil
	}}
	f, _ := newTestFleet(t, r, hA)
	f.cfg.TimeoutSec = 30
	start := time.Now()
	st := f.Status(context.Background())
	if d := time.Since(start); d > 5*time.Second {
		t.Errorf("status took %v", d)
	}
	if st[0].Connected {
		t.Error("should be disconnected")
	}
}

func TestPlayConnectionRefusedShowsHebrewGuidance(t *testing.T) {
	for _, text := range []string{
		"cannot connect to 10.0.0.1:5555: No connection could be made because the target machine actively refused it. (10061)",
		"failed to connect to '10.0.0.1:5555': Connection refused",
	} {
		r := &fakeRunner{handler: func(ctx context.Context, j string) (string, error) {
			if strings.HasPrefix(j, "connect ") {
				return text, errors.New("exit status 1")
			}
			return "", nil
		}}
		f, _ := newTestFleet(t, r, hA)
		res := f.Play(context.Background(), vid)
		if res[0].OK || !strings.Contains(res[0].Message, "לא עונה") {
			t.Errorf("%q → %+v", text, res[0])
		}
	}
}

func TestPlayConnectFailureWithExitZeroIsReported(t *testing.T) {
	r := &fakeRunner{handler: func(ctx context.Context, j string) (string, error) {
		if strings.HasPrefix(j, "connect ") {
			return "failed to connect to '10.0.0.1:5555': Connection refused", nil
		}
		return "", nil
	}}
	f, _ := newTestFleet(t, r, hA)
	res := f.Play(context.Background(), vid)
	if res[0].OK || !strings.Contains(res[0].Message, "לא עונה") {
		t.Errorf("%+v", res[0])
	}
	if len(r.shellCalls("10.0.0.1:5555")) != 0 {
		t.Error("commands were sent to a headset that did not connect")
	}
}

func TestFailureMessageNamesTheFailingCommand(t *testing.T) {
	r := &fakeRunner{handler: func(ctx context.Context, j string) (string, error) {
		if strings.Contains(j, "am start") {
			return "Error: Activity not started, unable to resolve Intent", nil
		}
		return "", nil
	}}
	f, _ := newTestFleet(t, r, hA)
	res := f.Play(context.Background(), vid)
	if !strings.Contains(res[0].Message, "am start -n com.google.android.apps.youtube.vr.oculus/") {
		t.Errorf("message does not name the command: %q", res[0].Message)
	}
}

// B was re-added after DHCP gave it A's old address: A must not look alive.
func TestAddUSBTakingAnotherHeadsetsIPMarksThatOneStale(t *testing.T) {
	r := &fakeRunner{handler: usbHandler("SB\tdevice\n10.0.0.1:5555\tdevice\n", "    inet 10.0.0.1/24 wlan0")}
	f, p := newTestFleet(t, r, hA, hB)
	if _, err := f.AddUSB(context.Background(), ""); err != nil {
		t.Fatal(err)
	}
	c, _ := LoadConfig(p)
	if c.Headsets[0].IP != "" || c.Headsets[1].IP != "10.0.0.1" {
		t.Fatalf("config: %+v", c.Headsets)
	}
	st := f.Status(context.Background())
	if st[0].Connected || !st[1].Connected {
		t.Errorf("status: %+v", st)
	}
	r.mu.Lock()
	r.calls = nil
	r.mu.Unlock()
	res := f.Play(context.Background(), vid)
	if res[0].OK || !strings.Contains(res[0].Message, "כבל") || !res[1].OK {
		t.Errorf("play: %+v", res)
	}
	if n := len(r.shellCalls("10.0.0.1:5555")); n != 4 {
		t.Errorf("video sent %d commands to 10.0.0.1, want 4 (once)", n)
	}
}
