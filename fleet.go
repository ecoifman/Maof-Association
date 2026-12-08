package main

import (
	"context"
	"errors"
	"fmt"
	"slices"
	"strings"
	"sync"
	"time"
)

const adbPort = "5555"

// Result is the outcome of Play or Stop on one headset.
type Result struct {
	Name    string `json:"name"`
	OK      bool   `json:"ok"`
	Message string `json:"message"`
}

// Status is the live state of one headset.
type Status struct {
	Name      string `json:"name"`
	Serial    string `json:"serial"`
	IP        string `json:"ip"`
	Connected bool   `json:"connected"`
	Battery   int    `json:"battery"` // -1 when unknown
	// Foreground is the package of the app in front. While an app session
	// runs, Viewing is in_app or left_app instead of the video states.
	Foreground string `json:"foreground"`
	// Viewing is playing, paused, buffering, stopped, open, closed or finished
	// (the video ran to its end and the screen was turned off); empty
	// when the headset is not connected. PositionSec is -1 when unknown.
	Viewing     string `json:"viewing"`
	PositionSec int    `json:"position_sec"`
}

// Fleet runs commands on every registered headset in parallel.
type Fleet struct {
	mu      sync.Mutex
	cfgPath string
	cfg     Config
	r       Runner
	settle  time.Duration // wait after `adb tcpip` while adbd restarts
	// Per headset serial, since the last Play or Stop.
	played   map[string]bool // seen playing
	finished map[string]bool // ran to the end; screen turned off
	session  *session        // app launched on the fleet, if any
	minute   time.Duration   // length of a session minute; shortened in tests
	video    string          // id of the video sent to the whole fleet, if any
}

func NewFleet(cfgPath string, cfg Config, r Runner) *Fleet {
	return &Fleet{cfgPath: cfgPath, cfg: cfg, r: r, settle: 2 * time.Second,
		played: map[string]bool{}, finished: map[string]bool{}, minute: time.Minute}
}

func target(h Headset) string { return h.IP + ":" + adbPort }

func (f *Fleet) snapshot() Config {
	f.mu.Lock()
	defer f.mu.Unlock()
	c := f.cfg
	c.Headsets = append([]Headset(nil), f.cfg.Headsets...)
	c.Playlist = append([]Video(nil), f.cfg.Playlist...)
	return c
}

// run executes one adb invocation under the configured timeout.
func (f *Fleet) run(ctx context.Context, timeoutSec int, args ...string) (string, error) {
	ctx, cancel := context.WithTimeout(ctx, time.Duration(timeoutSec)*time.Second)
	defer cancel()
	return f.r.Run(ctx, args...)
}

func firstLine(s string) string {
	s = strings.TrimSpace(s)
	if i := strings.IndexAny(s, "\r\n"); i >= 0 {
		s = s[:i]
	}
	return s
}

func deviceError(out string) string {
	for _, line := range strings.Split(out, "\n") {
		l := strings.TrimSpace(line)
		if strings.HasPrefix(l, "Error:") || strings.HasPrefix(l, "Error type") || strings.HasPrefix(l, "error:") {
			return l
		}
	}
	return ""
}

const msgStale = "הכתובת של המשקפת השתנתה. חבר אותה בכבל ולחץ \"הוסף משקפת\""

// connectFailed recognises adb's wording for a headset that is reachable but
// no longer accepts network debugging (typically after a reboot).
func connectFailed(out string) bool {
	l := strings.ToLower(out)
	for _, w := range []string{"cannot connect", "failed to connect", "unable to connect", "refused"} {
		if strings.Contains(l, w) {
			return true
		}
	}
	return false
}

const msgNoAnswer = "המשקפת לא עונה (כבויה, לא ברשת, או שצריך לחבר אותה שוב בכבל)"

func failure(out string, err error) string {
	if errors.Is(err, context.DeadlineExceeded) || errors.Is(err, context.Canceled) {
		return msgNoAnswer
	}
	if l := firstLine(out); l != "" {
		if connectFailed(l) || strings.Contains(l, "not found") || strings.Contains(l, "offline") || strings.Contains(l, "closed") {
			return msgNoAnswer
		}
		return "שגיאה: " + l
	}
	return "שגיאה: " + err.Error()
}

// each runs the command list on every headset in parallel. A headset stops at
// its first failing command; other headsets are unaffected.
func (f *Fleet) each(ctx context.Context, commands []string, vars *strings.Replacer, okMsg string, serials ...string) []Result {
	c := f.snapshot()
	if len(serials) > 0 {
		var chosen []Headset
		for _, h := range c.Headsets {
			if slices.Contains(serials, h.Serial) {
				chosen = append(chosen, h)
			}
		}
		c.Headsets = chosen
	}
	res := make([]Result, len(c.Headsets))
	var wg sync.WaitGroup
	for i, h := range c.Headsets {
		wg.Add(1)
		go func(i int, h Headset) {
			defer wg.Done()
			res[i] = f.runOn(ctx, c, h, commands, vars, okMsg)
		}(i, h)
	}
	wg.Wait()
	return res
}

// runOn runs the command list on one headset, stopping at the first failure.
func (f *Fleet) runOn(ctx context.Context, c Config, h Headset, commands []string, vars *strings.Replacer, okMsg string) Result {
	if h.IP == "" {
		return Result{Name: h.Name, Message: msgStale}
	}
	if out, err := f.run(ctx, c.TimeoutSec, "connect", target(h)); err != nil {
		return Result{Name: h.Name, Message: failure(out, err)}
	} else if connectFailed(out) {
		return Result{Name: h.Name, Message: msgNoAnswer}
	}
	for _, cmd := range commands {
		line := vars.Replace(cmd)
		out, err := f.run(ctx, c.TimeoutSec, "-s", target(h), "shell", line)
		if err != nil {
			msg := failure(out, err)
			if msg != msgNoAnswer {
				msg += " (בפקודה: " + line + ")"
			}
			return Result{Name: h.Name, Message: msg}
		}
		if e := deviceError(out); e != "" {
			return Result{Name: h.Name, Message: "המשקפת החזירה שגיאה: " + e + " (בפקודה: " + line + ")"}
		}
	}
	return Result{Name: h.Name, OK: true, Message: okMsg}
}

// forget clears what was learned about viewing since the last Play or Stop,
// for the given headsets or for all of them.
func (f *Fleet) forget(serials ...string) {
	f.mu.Lock()
	defer f.mu.Unlock()
	if len(serials) == 0 {
		clear(f.played)
		clear(f.finished)
	}
	for _, s := range serials {
		delete(f.played, s)
		delete(f.finished, s)
	}
}

func (f *Fleet) setVideo(id string) {
	f.mu.Lock()
	f.video = id
	f.mu.Unlock()
}

// Play opens the video on every headset. videoID must already be validated.
// With serials it acts on those headsets only.
func (f *Fleet) Play(ctx context.Context, videoID string, serials ...string) []Result {
	c := f.snapshot()
	f.forget(serials...)
	if len(serials) == 0 {
		f.endSession()
		f.setVideo(videoID)
	}
	return f.each(ctx, c.PlayCommands, f.playVars(c, videoID), "הסרטון נשלח", serials...)
}

func (f *Fleet) playVars(c Config, videoID string) *strings.Replacer {
	return strings.NewReplacer(
		"{{URL}}", "https://www.youtube.com/watch?v="+videoID,
		"{{ID}}", videoID,
		"{{PKG}}", c.Package,
	)
}

// Stop closes the player and turns the screen off on every headset.
func (f *Fleet) Stop(ctx context.Context, serials ...string) []Result {
	c := f.snapshot()
	f.forget(serials...)
	if len(serials) == 0 {
		f.endSession()
		f.setVideo("")
	}
	return f.each(ctx, c.StopCommands, strings.NewReplacer("{{PKG}}", c.Package), "נעצר", serials...)
}

// Release hands the headsets back for ordinary use: screen on, and sleeping
// by itself again when taken off.
func (f *Fleet) Release(ctx context.Context) []Result {
	c := f.snapshot()
	f.forget()
	f.endSession()
	f.setVideo("")
	return f.each(ctx, c.ReleaseCommands, strings.NewReplacer("{{PKG}}", c.Package), "חזרה למצב רגיל")
}

// watchEnd turns a headset's screen off once the video it was playing has
// ended, so the viewer does not see what YouTube offers next.
func (f *Fleet) watchEnd(ctx context.Context, c Config, h Headset, s *Status) {
	f.mu.Lock()
	if s.Viewing == "playing" {
		f.played[h.Serial] = true
	}
	ended := s.Viewing == "stopped" && f.played[h.Serial]
	if ended {
		f.played[h.Serial] = false
		f.finished[h.Serial] = true
	}
	done := f.finished[h.Serial] && (ended || s.Viewing == "closed")
	f.mu.Unlock()
	if ended {
		f.runOn(ctx, c, h, c.StopCommands, strings.NewReplacer("{{PKG}}", c.Package), "")
	}
	if done {
		s.Viewing = "finished"
	}
}

// Playlist is the operator's saved list of videos.
func (f *Fleet) Playlist() []Video {
	return f.snapshot().Playlist
}

// AddVideo saves a video to the list. id must already be validated.
func (f *Fleet) AddVideo(id, name string) (Video, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	used := map[string]bool{}
	for _, v := range f.cfg.Playlist {
		if v.ID == id {
			return Video{}, fmt.Errorf("הסרטון כבר ברשימה בשם \"%s\"", v.Name)
		}
		used[v.Name] = true
	}
	name = strings.TrimSpace(name)
	for n := 1; name == ""; n++ {
		if cand := fmt.Sprintf("סרטון %d", n); !used[cand] {
			name = cand
		}
	}
	v := Video{ID: id, Name: name}
	f.cfg.Playlist = append(f.cfg.Playlist, v)
	return v, f.cfg.Save(f.cfgPath)
}

// RemoveVideo deletes a video from the list.
func (f *Fleet) RemoveVideo(id string) error {
	f.mu.Lock()
	defer f.mu.Unlock()
	for i, v := range f.cfg.Playlist {
		if v.ID == id {
			f.cfg.Playlist = append(f.cfg.Playlist[:i:i], f.cfg.Playlist[i+1:]...)
			return f.cfg.Save(f.cfgPath)
		}
	}
	return errors.New("הסרטון לא נמצא ברשימה")
}

// Status reports connection and battery for every headset, trying to
// reconnect those that adb does not currently list as connected.
func (f *Fleet) Status(ctx context.Context) []Status {
	c := f.snapshot()
	online := map[string]bool{}
	if out, err := f.run(ctx, c.TimeoutSec, "devices"); err == nil {
		for _, d := range ParseDevices(out) {
			online[d.Serial] = d.State == "device"
		}
	}
	st := make([]Status, len(c.Headsets))
	var wg sync.WaitGroup
	for i, h := range c.Headsets {
		wg.Add(1)
		go func(i int, h Headset) {
			defer wg.Done()
			s := Status{Name: h.Name, Serial: h.Serial, IP: h.IP, Battery: -1, PositionSec: -1}
			if h.IP == "" {
				st[i] = s
				return
			}
			s.Connected = online[target(h)]
			if !s.Connected {
				// Short timeout: this runs on every refresh of the page.
				out, err := f.run(ctx, min(c.TimeoutSec, 3), "connect", target(h))
				s.Connected = err == nil && strings.Contains(out, "connected to") && !strings.Contains(out, "failed")
			}
			if s.Connected {
				out, err := f.run(ctx, c.TimeoutSec, "-s", target(h), "shell", statusCommand)
				if err != nil {
					s.Connected = false
				} else {
					parseStatus(out, c.Package, &s)
					if app := f.Session().Package; app != "" {
						s.Viewing, s.PositionSec = "left_app", -1
						if s.Foreground == app {
							s.Viewing = "in_app"
						}
					} else {
						f.watchEnd(ctx, c, h, &s)
					}
				}
			}
			st[i] = s
		}(i, h)
	}
	wg.Wait()
	return st
}

// AddUSB registers the single headset currently plugged in by cable: reads
// its WiFi address, switches it to network debugging and connects to it.
// A headset whose serial is already known is updated in place.
func (f *Fleet) AddUSB(ctx context.Context, name string) (Headset, error) {
	c := f.snapshot()
	out, err := f.run(ctx, c.TimeoutSec, "devices")
	if err != nil {
		return Headset{}, fmt.Errorf("לא ניתן להפעיל את adb: %s", failure(out, err))
	}
	var ready, unauthorized []AdbDevice
	for _, d := range ParseDevices(out) {
		if !d.USB {
			continue
		}
		switch d.State {
		case "device":
			ready = append(ready, d)
		case "unauthorized":
			unauthorized = append(unauthorized, d)
		}
	}
	switch {
	case len(ready) == 0 && len(unauthorized) > 0:
		return Headset{}, errors.New("המשקפת מחוברת אבל לא אישרה את המחשב. חבוש אותה, סמן \"Always allow from this computer\" ואשר את החלון \"Allow USB debugging\", ואז נסה שוב")
	case len(ready) == 0:
		return Headset{}, errors.New("לא נמצאה משקפת מחוברת בכבל USB. ודא שהמשקפת דולקת, במצב מפתח, ומחוברת בכבל שמעביר נתונים")
	case len(ready) > 1:
		return Headset{}, errors.New("מחוברות כמה משקפות בכבל. השאר רק אחת מחוברת ונסה שוב")
	}
	serial := ready[0].Serial
	name = strings.TrimSpace(name)
	for _, h := range c.Headsets {
		if name != "" && h.Name == name && h.Serial != serial {
			return Headset{}, fmt.Errorf("כבר יש משקפת בשם \"%s\". בחר שם אחר", name)
		}
	}

	out, err = f.run(ctx, c.TimeoutSec, "-s", serial, "shell", "ip -f inet addr show wlan0")
	if err != nil {
		return Headset{}, errors.New(failure(out, err))
	}
	ip, err := ParseWlanIP(out)
	if err != nil {
		return Headset{}, errors.New("המשקפת לא מחוברת ל-WiFi. חבר אותה לאותה רשת של המחשב ונסה שוב")
	}
	if out, err = f.run(ctx, c.TimeoutSec, "-s", serial, "tcpip", adbPort); err != nil {
		return Headset{}, errors.New(failure(out, err))
	}

	h := Headset{Serial: serial, IP: ip}
	connected := false
	for attempt := 0; attempt < 3 && !connected; attempt++ {
		select {
		case <-time.After(f.settle):
		case <-ctx.Done():
			return Headset{}, ctx.Err()
		}
		out, err = f.run(ctx, c.TimeoutSec, "connect", target(h))
		connected = err == nil && strings.Contains(out, "connected to") && !strings.Contains(out, "failed")
	}
	if !connected {
		return Headset{}, fmt.Errorf("המשקפת נמצאה (%s) אבל החיבור האלחוטי נכשל. ודא שהמחשב והמשקפת על אותה רשת WiFi ושהרשת לא חוסמת תקשורת בין מכשירים", ip)
	}

	f.mu.Lock()
	defer f.mu.Unlock()
	// An address now held by this headset no longer belongs to any other.
	for i := range f.cfg.Headsets {
		if f.cfg.Headsets[i].Serial != serial && f.cfg.Headsets[i].IP == ip {
			f.cfg.Headsets[i].IP = ""
		}
	}
	for i := range f.cfg.Headsets {
		if f.cfg.Headsets[i].Serial == serial {
			f.cfg.Headsets[i].IP = ip
			if name != "" {
				f.cfg.Headsets[i].Name = name
			}
			return f.cfg.Headsets[i], f.cfg.Save(f.cfgPath)
		}
	}
	used := map[string]bool{}
	for _, x := range f.cfg.Headsets {
		used[x.Name] = true
	}
	for n := 1; name == ""; n++ {
		if cand := fmt.Sprintf("משקפת %d", n); !used[cand] {
			name = cand
		}
	}
	h.Name = name
	f.cfg.Headsets = append(f.cfg.Headsets, h)
	return h, f.cfg.Save(f.cfgPath)
}

// Remove forgets a headset.
func (f *Fleet) Remove(serial string) error {
	f.mu.Lock()
	defer f.mu.Unlock()
	for i, h := range f.cfg.Headsets {
		if h.Serial == serial {
			f.cfg.Headsets = append(f.cfg.Headsets[:i:i], f.cfg.Headsets[i+1:]...)
			return f.cfg.Save(f.cfgPath)
		}
	}
	return errors.New("המשקפת לא נמצאה ברשימה")
}

// Count is the number of registered headsets.
func (f *Fleet) Count() int {
	f.mu.Lock()
	defer f.mu.Unlock()
	return len(f.cfg.Headsets)
}
