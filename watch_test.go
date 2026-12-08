package main

import (
	"bytes"
	"context"
	"image"
	"image/color"
	"image/jpeg"
	"image/png"
	"strings"
	"testing"
)

const pkgYT = "com.google.android.apps.youtube.vr.oculus"

const mediaDump = `MEDIA SESSION SERVICE (dumpsys media_session)

2 sessions listed.
  Sessions Stack - have 2 sessions:
    Other com.oculus.browser/Other (userId=0)
      ownerPid=1, ownerUid=1, userId=0
      package=com.oculus.browser
      active=true
      state=PlaybackState {state=2, position=999000, buffered position=0, speed=0.0, updated=100, actions=1, custom actions=[], active item id=-1, error=null}
    YouTube VR com.google.android.apps.youtube.vr.oculus/YouTube VR (userId=0)
      ownerPid=4242, ownerUid=10077, userId=0
      package=com.google.android.apps.youtube.vr.oculus
      launchIntent=null
      active=true
      flags=3
      state=PlaybackState {state=3, position=60000, buffered position=0, speed=1.0, updated=500000, actions=379, custom actions=[], active item id=-1, error=null}
      metadata: size=5, description=First-Ever 3D VR Filmed in Space, National Geographic, null
`

func TestParsePlaybackPicksTheYouTubeSession(t *testing.T) {
	pb, ok := ParsePlayback(mediaDump, pkgYT)
	if !ok || pb.State != 3 || pb.PositionMs != 60000 || pb.UpdatedMs != 500000 || pb.Speed != 1.0 {
		t.Errorf("got %+v, %v", pb, ok)
	}
}

func TestParsePlaybackNoSessionForPackage(t *testing.T) {
	if _, ok := ParsePlayback("0 sessions listed.\n", pkgYT); ok {
		t.Error("want ok=false")
	}
	if _, ok := ParsePlayback(strings.ReplaceAll(mediaDump, pkgYT, "com.other.app"), pkgYT); ok {
		t.Error("another app's session must not count")
	}
}

func TestViewingState(t *testing.T) {
	// playing: position advances by the device time elapsed since the update
	st, pos := viewingState(Playback{State: 3, PositionMs: 60000, UpdatedMs: 500000, Speed: 1}, true, true, 530000)
	if st != "playing" || pos != 90 {
		t.Errorf("playing: %q %d", st, pos)
	}
	st, pos = viewingState(Playback{State: 2, PositionMs: 125000, UpdatedMs: 1, Speed: 0}, true, true, 999999)
	if st != "paused" || pos != 125 {
		t.Errorf("paused: %q %d", st, pos)
	}
	if st, _ := viewingState(Playback{State: 6}, true, true, 0); st != "buffering" {
		t.Errorf("buffering: %q", st)
	}
	if st, _ := viewingState(Playback{State: 1, PositionMs: 5000}, true, true, 0); st != "stopped" {
		t.Errorf("stopped: %q", st)
	}
	// app open but no session info available
	if st, pos := viewingState(Playback{}, false, true, 0); st != "open" || pos != -1 {
		t.Errorf("open: %q %d", st, pos)
	}
	// app not in front: whatever the stale session says, nobody is watching
	if st, _ := viewingState(Playback{State: 3}, true, false, 0); st != "closed" {
		t.Errorf("closed: %q", st)
	}
}

func statusOut(resumed, media string) string {
	return "  level: 55\n@@\n530.00 1000.00\n@@\n" + resumed + "\n@@\n" + media
}

func TestStatusReportsViewingStatePerHeadset(t *testing.T) {
	r := &fakeRunner{handler: func(ctx context.Context, j string) (string, error) {
		switch {
		case j == "devices":
			return "List of devices attached\n10.0.0.1:5555\tdevice\n10.0.0.2:5555\tdevice\n", nil
		case strings.Contains(j, "10.0.0.1:5555 shell"):
			return statusOut("  ResumedActivity: ActivityRecord{1 u0 "+pkgYT+"/com.google.android.apps.youtube.vr.activities.YouTubeVrActivity t9}", mediaDump), nil
		case strings.Contains(j, "10.0.0.2:5555 shell"):
			return statusOut("  ResumedActivity: ActivityRecord{2 u0 com.oculus.vrshell/.HomeActivity t1}", "0 sessions listed."), nil
		}
		return "", nil
	}}
	f, _ := newTestFleet(t, r, hA, hB)
	st := f.Status(context.Background())
	if st[0].Viewing != "playing" || st[0].PositionSec != 90 || st[0].Battery != 55 {
		t.Errorf("A: %+v", st[0])
	}
	if st[1].Viewing != "closed" || st[1].PositionSec != -1 {
		t.Errorf("B: %+v", st[1])
	}
}

func TestStatusViewingEmptyWhenDisconnected(t *testing.T) {
	r := &fakeRunner{handler: func(ctx context.Context, j string) (string, error) {
		if strings.HasPrefix(j, "connect") {
			return "failed to connect", nil
		}
		return "", nil
	}}
	f, _ := newTestFleet(t, r, hA)
	if st := f.Status(context.Background()); st[0].Viewing != "" || st[0].PositionSec != -1 {
		t.Errorf("%+v", st[0])
	}
}

func TestRestartClosesTheAppThenPlays(t *testing.T) {
	r := &fakeRunner{}
	f, _ := newTestFleet(t, r, hA)
	res := f.Restart(context.Background(), vid)
	if !res[0].OK {
		t.Fatalf("%+v", res)
	}
	got := r.shellCalls("10.0.0.1:5555")
	if len(got) != 5 || got[0] != "am force-stop "+pkgYT || !strings.Contains(got[4], "watch?v="+vid) {
		t.Errorf("calls: %q", got)
	}
	for _, c := range got {
		if strings.Contains(c, "guardian_pause 0") || strings.Contains(c, "automation_disable") {
			t.Errorf("restart must not re-enable the boundary or screen sleep: %q", c)
		}
	}
}

func testPNG(w, h int, at func(x, y int) color.Color) string {
	img := image.NewRGBA(image.Rect(0, 0, w, h))
	for y := 0; y < h; y++ {
		for x := 0; x < w; x++ {
			img.Set(x, y, at(x, y))
		}
	}
	var buf bytes.Buffer
	png.Encode(&buf, img)
	return buf.String()
}

func TestThumbnailKeepsOneEyeAndShrinks(t *testing.T) {
	// two eyes side by side: left red, right blue, 2000x1000
	src := testPNG(2000, 1000, func(x, y int) color.Color {
		if x < 1000 {
			return color.RGBA{220, 20, 20, 255}
		}
		return color.RGBA{20, 20, 220, 255}
	})
	out, err := Thumbnail([]byte(src), 480)
	if err != nil {
		t.Fatal(err)
	}
	img, err := jpeg.Decode(bytes.NewReader(out))
	if err != nil {
		t.Fatal(err)
	}
	b := img.Bounds()
	if b.Dx() != 480 || b.Dy() != 480 {
		t.Errorf("size %dx%d, want 480x480 (one eye)", b.Dx(), b.Dy())
	}
	for _, p := range []image.Point{{10, 240}, {240, 240}, {470, 240}} {
		r, _, bl, _ := img.At(p.X, p.Y).RGBA()
		if r>>8 < 150 || bl>>8 > 100 {
			t.Errorf("pixel %v is not from the left eye: r=%d b=%d", p, r>>8, bl>>8)
		}
	}
}

func TestThumbnailSingleViewIsNotCropped(t *testing.T) {
	src := testPNG(800, 600, func(x, y int) color.Color { return color.RGBA{0, 200, 0, 255} })
	out, err := Thumbnail([]byte(src), 480)
	if err != nil {
		t.Fatal(err)
	}
	img, _ := jpeg.Decode(bytes.NewReader(out))
	if b := img.Bounds(); b.Dx() != 480 || b.Dy() != 360 {
		t.Errorf("size %dx%d, want 480x360", b.Dx(), b.Dy())
	}
}

func TestThumbnailRejectsNonImage(t *testing.T) {
	if _, err := Thumbnail([]byte("error: device offline"), 480); err == nil {
		t.Error("want error")
	}
}

func TestScreenshotBySerial(t *testing.T) {
	src := testPNG(64, 48, func(x, y int) color.Color { return color.RGBA{9, 9, 9, 255} })
	r := &fakeRunner{handler: func(ctx context.Context, j string) (string, error) {
		if j == "-s 10.0.0.1:5555 exec-out screencap -p" {
			return src, nil
		}
		return "", nil
	}}
	f, _ := newTestFleet(t, r, hA)
	out, err := f.Screenshot(context.Background(), "SA")
	if err != nil {
		t.Fatal(err)
	}
	if _, err := jpeg.Decode(bytes.NewReader(out)); err != nil {
		t.Errorf("not a jpeg: %v", err)
	}
	if _, err := f.Screenshot(context.Background(), "nope"); err == nil {
		t.Error("want error for unknown serial")
	}
}
