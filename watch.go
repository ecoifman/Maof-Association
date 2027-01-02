package main

import (
	"bytes"
	"context"
	"errors"
	"image"
	"image/jpeg"
	"image/png"
	"regexp"
	"strconv"
	"strings"
)

// Playback is the media-session state an app publishes on the headset.
type Playback struct {
	State      int     // android.media.session.PlaybackState code
	PositionMs int64   // position at the moment of UpdatedMs
	UpdatedMs  int64   // device time since boot when the state was published
	Speed      float64 // 1.0 while playing
}

var playbackRe = regexp.MustCompile(`state=PlaybackState \{state=(\d+), position=(-?\d+), buffered position=-?\d+, speed=(-?[\d.]+), updated=(\d+)`)

// ParsePlayback finds the session owned by pkg in `dumpsys media_session`.
func ParsePlayback(dump, pkg string) (Playback, bool) {
	owner := ""
	for _, line := range strings.Split(dump, "\n") {
		l := strings.TrimSpace(line)
		if v, ok := strings.CutPrefix(l, "package="); ok {
			owner = v
			continue
		}
		if owner != pkg {
			continue
		}
		m := playbackRe.FindStringSubmatch(l)
		if m == nil {
			continue
		}
		var pb Playback
		pb.State, _ = strconv.Atoi(m[1])
		pb.PositionMs, _ = strconv.ParseInt(m[2], 10, 64)
		pb.Speed, _ = strconv.ParseFloat(m[3], 64)
		pb.UpdatedMs, _ = strconv.ParseInt(m[4], 10, 64)
		return pb, true
	}
	return Playback{}, false
}

// viewingState turns what the headset reports into one of: playing, paused,
// buffering, stopped, open (app in front, no playback info), closed.
// The position is in seconds, -1 when unknown.
func viewingState(pb Playback, hasPb, appOpen bool, uptimeMs int64) (string, int) {
	if !appOpen {
		return "closed", -1
	}
	if !hasPb {
		return "open", -1
	}
	pos := pb.PositionMs
	switch pb.State {
	case 2:
		return "paused", int(pos / 1000)
	case 6, 8:
		return "buffering", int(pos / 1000)
	case 0, 1, 7:
		return "stopped", int(pos / 1000)
	}
	// Playing: the published position is only refreshed on changes, so
	// advance it by the device time that has passed since.
	if uptimeMs > pb.UpdatedMs && pb.UpdatedMs > 0 {
		pos += int64(float64(uptimeMs-pb.UpdatedMs) * pb.Speed)
	}
	return "playing", int(pos / 1000)
}

// statusCommand gathers everything the page shows about a headset in one
// round trip. Sections are separated by @@ lines.
const statusCommand = "dumpsys battery | grep level; echo @@; cat /proc/uptime; echo @@; dumpsys activity activities | grep ResumedActivity; echo @@; dumpsys media_session"

// parseStatus fills battery and viewing fields from statusCommand output.
func parseStatus(out, pkg string, s *Status) {
	sec := strings.Split(out, "\n@@\n")
	if n, err := ParseBattery(sec[0]); err == nil {
		s.Battery = n
	}
	var uptimeMs int64
	appOpen, hasPb := false, false
	var pb Playback
	if len(sec) > 1 {
		if f := strings.Fields(sec[1]); len(f) > 0 {
			if up, err := strconv.ParseFloat(f[0], 64); err == nil {
				uptimeMs = int64(up * 1000)
			}
		}
	}
	if len(sec) > 2 {
		appOpen = strings.Contains(sec[2], " "+pkg+"/")
		s.Foreground = foregroundPackage(sec[2])
	}
	if len(sec) > 3 {
		pb, hasPb = ParsePlayback(sec[3], pkg)
	}
	s.Viewing, s.PositionSec = viewingState(pb, hasPb, appOpen, uptimeMs)
}

var pngMagic = []byte("\x89PNG\r\n\x1a\n")

// Thumbnail converts a headset screenshot (PNG) into a small JPEG. A capture
// that holds both eyes side by side is cut down to the left eye.
func Thumbnail(shot []byte, maxW int) ([]byte, error) {
	i := bytes.Index(shot, pngMagic)
	if i < 0 {
		return nil, errors.New("the headset did not return an image")
	}
	src, err := png.Decode(bytes.NewReader(shot[i:]))
	if err != nil {
		return nil, err
	}
	b := src.Bounds()
	if b.Dx()*10 >= b.Dy()*16 { // wider than 1.6:1 means two eyes
		b.Max.X = b.Min.X + b.Dx()/2
	}
	w, h := b.Dx(), b.Dy()
	if w > maxW {
		h = h * maxW / w
		w = maxW
	}
	if w < 1 || h < 1 {
		return nil, errors.New("empty image")
	}
	dst := image.NewRGBA(image.Rect(0, 0, w, h))
	for y := 0; y < h; y++ {
		sy := b.Min.Y + (2*y+1)*b.Dy()/(2*h)
		for x := 0; x < w; x++ {
			sx := b.Min.X + (2*x+1)*b.Dx()/(2*w)
			dst.Set(x, y, src.At(sx, sy))
		}
	}
	var buf bytes.Buffer
	if err := jpeg.Encode(&buf, dst, &jpeg.Options{Quality: 70}); err != nil {
		return nil, err
	}
	return buf.Bytes(), nil
}

var errUnknownHeadset = errors.New("המשקפת לא נמצאה ברשימה")

// Screenshot returns a small JPEG of what the headset is showing.
func (f *Fleet) Screenshot(ctx context.Context, serial string) ([]byte, error) {
	c := f.snapshot()
	for _, h := range c.Headsets {
		if h.Serial != serial {
			continue
		}
		if h.IP == "" {
			return nil, errors.New(msgStale)
		}
		out, err := f.run(ctx, c.TimeoutSec, "-s", target(h), "exec-out", "screencap", "-p")
		if err != nil {
			return nil, errors.New(failure("", err))
		}
		return Thumbnail([]byte(out), 480)
	}
	return nil, errUnknownHeadset
}

// Restart closes the player and opens the video again from its beginning,
// leaving the boundary off and the screens awake.
func (f *Fleet) Restart(ctx context.Context, videoID string, serials ...string) []Result {
	return f.restart(ctx, videoID, Target{Serials: serials})
}

func (f *Fleet) restart(ctx context.Context, videoID string, t Target) []Result {
	c := f.snapshot()
	f.forget(t.Serials...)
	if t.whole() {
		f.endSession()
		f.setShow(videoID, "", t)
	}
	cmds := append([]string{"am force-stop {{PKG}}"}, c.PlayCommands...)
	return f.each(ctx, cmds, f.playVars(c, videoID), "הסרטון הופעל מההתחלה", t.Serials...)
}
