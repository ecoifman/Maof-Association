package main

import (
	"context"
	"errors"
	"fmt"
	"regexp"
	"sort"
	"strings"
	"sync"
	"time"
)

// App is an installed app or game the operator saved for launching.
type App struct {
	Package string `json:"package"`
	Name    string `json:"name"`
}

// InstalledApp is a package found on the headsets and on how many of them.
type InstalledApp struct {
	Package string `json:"package"`
	Count   int    `json:"count"`
}

// Session is the app currently launched on the fleet. Package is empty when
// nothing is running; RemainingSec is -1 when there is no time limit.
type Session struct {
	Package      string `json:"package"`
	Name         string `json:"name"`
	RemainingSec int    `json:"remaining_sec"`
	// VideoID is the video sent to the whole fleet, when no app is running.
	VideoID string `json:"video_id"`
}

type session struct {
	app   App
	ends  time.Time // zero: no limit
	timer *time.Timer
}

// Only a name matching this may be placed in a shell line.
var packageRe = regexp.MustCompile(`^[A-Za-z][A-Za-z0-9_]*(\.[A-Za-z0-9_]+)+$`)

// launchAppLine starts an app by its launcher activity; VR-only apps expose a
// VR category instead of the ordinary launcher one.
const launchAppLine = `c=$(cmd package resolve-activity --brief -a android.intent.action.MAIN -c android.intent.category.LAUNCHER {{APP}} | tail -n 1); ` +
	`case "$c" in */*) ;; *) c=$(cmd package resolve-activity --brief -a android.intent.action.MAIN -c com.oculus.intent.category.VR {{APP}} | tail -n 1) ;; esac; ` +
	`case "$c" in */*) am start -n "$c" ;; *) echo "Error: {{APP}} is not installed on this headset" ;; esac`

// Apps is the operator's saved list.
func (f *Fleet) Apps() []App {
	f.mu.Lock()
	defer f.mu.Unlock()
	return append([]App{}, f.cfg.Apps...)
}

// AddApp saves an app for launching. An empty name falls back to the package.
func (f *Fleet) AddApp(pkg, name string) (App, error) {
	pkg = strings.TrimSpace(pkg)
	if !packageRe.MatchString(pkg) || len(pkg) > 200 {
		return App{}, errors.New("שם האפליקציה לא תקין. בחר אפליקציה מהרשימה")
	}
	f.mu.Lock()
	defer f.mu.Unlock()
	for _, a := range f.cfg.Apps {
		if a.Package == pkg {
			return App{}, fmt.Errorf("האפליקציה כבר ברשימה בשם \"%s\"", a.Name)
		}
	}
	if name = strings.TrimSpace(name); name == "" {
		name = pkg
	}
	a := App{Package: pkg, Name: name}
	f.cfg.Apps = append(f.cfg.Apps, a)
	return a, f.cfg.Save(f.cfgPath)
}

// RemoveApp deletes an app from the saved list.
func (f *Fleet) RemoveApp(pkg string) error {
	f.mu.Lock()
	defer f.mu.Unlock()
	for i, a := range f.cfg.Apps {
		if a.Package == pkg {
			f.cfg.Apps = append(f.cfg.Apps[:i:i], f.cfg.Apps[i+1:]...)
			return f.cfg.Save(f.cfgPath)
		}
	}
	return errors.New("האפליקציה לא נמצאה ברשימה")
}

// InstalledApps lists what the operator installed on the headsets, most
// widely installed first.
func (f *Fleet) InstalledApps(ctx context.Context) []InstalledApp {
	c := f.snapshot()
	count := map[string]int{}
	var mu sync.Mutex
	var wg sync.WaitGroup
	for _, h := range c.Headsets {
		if h.IP == "" {
			continue
		}
		wg.Add(1)
		go func(h Headset) {
			defer wg.Done()
			out, err := f.run(ctx, min(c.TimeoutSec, 4), "-s", target(h), "shell", "pm list packages -3")
			if err != nil {
				return
			}
			mu.Lock()
			defer mu.Unlock()
			for _, line := range strings.Split(out, "\n") {
				if p, ok := strings.CutPrefix(strings.TrimSpace(line), "package:"); ok && packageRe.MatchString(p) {
					count[p]++
				}
			}
		}(h)
	}
	wg.Wait()
	list := make([]InstalledApp, 0, len(count))
	for p, n := range count {
		list = append(list, InstalledApp{Package: p, Count: n})
	}
	sort.Slice(list, func(i, j int) bool {
		if list[i].Count != list[j].Count {
			return list[i].Count > list[j].Count
		}
		return list[i].Package < list[j].Package
	})
	return list
}

func appVars(pkg string) *strings.Replacer { return strings.NewReplacer("{{APP}}", pkg) }

// LaunchApp opens a saved app on every headset. With minutes > 0 it is closed
// again when the time is up. The boundary is left on: games need it.
// With serials it reopens the app on those headsets and leaves the clock alone.
func (f *Fleet) LaunchApp(ctx context.Context, pkg string, minutes int, serials ...string) ([]Result, error) {
	var app App
	for _, a := range f.Apps() {
		if a.Package == pkg {
			app = a
		}
	}
	if app.Package == "" {
		return nil, errors.New("האפליקציה לא ברשימה. הוסף אותה קודם")
	}
	c := f.snapshot()
	if len(serials) > 0 {
		return f.each(ctx, c.LaunchCommands, appVars(pkg), "האפליקציה הופעלה", serials...), nil
	}
	f.forget()
	f.endSession()
	f.setVideo("")
	res := f.each(ctx, c.LaunchCommands, appVars(pkg), "האפליקציה הופעלה")

	s := &session{app: app}
	f.mu.Lock()
	if minutes > 0 {
		d := time.Duration(minutes) * f.minute
		s.ends = time.Now().Add(d)
		s.timer = time.AfterFunc(d, func() {
			f.mu.Lock()
			current := f.session == s
			f.mu.Unlock()
			if current {
				f.StopApp(context.Background())
			}
		})
	}
	f.session = s
	f.mu.Unlock()
	return res, nil
}

// endSession forgets the running session and returns its app.
func (f *Fleet) endSession() (App, bool) {
	f.mu.Lock()
	defer f.mu.Unlock()
	s := f.session
	if s == nil {
		return App{}, false
	}
	if s.timer != nil {
		s.timer.Stop()
	}
	f.session = nil
	return s.app, true
}

// StopApp closes the launched app on every headset and ends the session.
// With serials it closes it on those headsets only; the session goes on.
func (f *Fleet) StopApp(ctx context.Context, serials ...string) []Result {
	c := f.snapshot()
	if len(serials) > 0 {
		pkg := f.Session().Package
		if pkg == "" {
			return []Result{}
		}
		return f.each(ctx, c.AppStopCommands, appVars(pkg), "האפליקציה נסגרה", serials...)
	}
	app, ok := f.endSession()
	if !ok {
		return []Result{}
	}
	return f.each(ctx, c.AppStopCommands, appVars(app.Package), "האפליקציה נסגרה")
}

// Session describes what is launched right now.
func (f *Fleet) Session() Session {
	f.mu.Lock()
	defer f.mu.Unlock()
	if f.session == nil {
		return Session{RemainingSec: -1, VideoID: f.video}
	}
	s := Session{Package: f.session.app.Package, Name: f.session.app.Name, RemainingSec: -1}
	if !f.session.ends.IsZero() {
		s.RemainingSec = max(0, int(time.Until(f.session.ends).Round(time.Second)/time.Second))
	}
	return s
}

var resumedRe = regexp.MustCompile(`ResumedActivity: ActivityRecord\{\S+ \S+ ([A-Za-z0-9_.]+)/`)

// foregroundPackage reads the app in front from the ResumedActivity lines.
func foregroundPackage(section string) string {
	if m := resumedRe.FindStringSubmatch(section); m != nil {
		return m[1]
	}
	return ""
}
