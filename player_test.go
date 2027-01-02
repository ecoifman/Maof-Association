package main

import (
	"bufio"
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"sync"
	"testing"
	"time"
)

// argvRunner also keeps every adb invocation as the separate arguments it got.
type argvRunner struct {
	*fakeRunner
	mu   sync.Mutex
	argv [][]string
}

func (a *argvRunner) Run(ctx context.Context, args ...string) (string, error) {
	a.mu.Lock()
	a.argv = append(a.argv, slices.Clone(args))
	a.mu.Unlock()
	return a.fakeRunner.Run(ctx, args...)
}

func (a *argvRunner) hasArgv(want ...string) bool {
	a.mu.Lock()
	defer a.mu.Unlock()
	return slices.ContainsFunc(a.argv, func(got []string) bool { return slices.Equal(got, want) })
}

// newPlayerFleet is a fleet with the film in its videos folder and short waits.
func newPlayerFleet(t *testing.T, r Runner, hs ...Headset) *Fleet {
	t.Helper()
	f := newFilesFleet(t, r, map[string]string{film: "0123456789", "b.webm": "xx"}, hs...)
	f.readyWait = 3 * time.Second
	f.lead = 300 * time.Millisecond
	return f
}

// page stands in for the player page of one headset.
type page struct {
	t     *testing.T
	f     *Fleet
	token string
	ch    chan []byte
}

func openPage(t *testing.T, f *Fleet, serial string) *page {
	t.Helper()
	p := &page{t: t, f: f, token: f.PlayerToken(serial)}
	ch, ok := f.playerConnect(p.token)
	if !ok {
		t.Fatal("the page's token was refused")
	}
	p.ch = ch
	if name, _ := p.next(); name != "hello" {
		t.Fatalf("first event %q, want hello", name)
	}
	return p
}

// next is the page's next event; name is empty when none comes in time.
func (p *page) next() (string, map[string]any) {
	p.t.Helper()
	select {
	case msg, open := <-p.ch:
		if !open {
			return "closed", nil
		}
		head, data, _ := strings.Cut(strings.TrimSpace(string(msg)), "\ndata: ")
		var v map[string]any
		json.Unmarshal([]byte(data), &v)
		return strings.TrimPrefix(head, "event: "), v
	case <-time.After(2 * time.Second):
		return "", nil
	}
}

// quiet reports whether no event is waiting for the page.
func (p *page) quiet() bool {
	select {
	case <-p.ch:
		return false
	case <-time.After(60 * time.Millisecond):
		return true
	}
}

func (p *page) report(state string, gen int, inVR bool) PlayerRef {
	p.t.Helper()
	ref, ok := p.f.Report(PlayerReport{Token: p.token, State: state, Gen: gen, InVR: inVR, Duration: 60})
	if !ok {
		p.t.Fatal("report refused")
	}
	return ref
}

// ready answers a load the way the page does once the film can play.
func (p *page) ready() int {
	p.t.Helper()
	name, v := p.next()
	if name != "load" {
		p.t.Fatalf("event %q, want load", name)
	}
	gen := int(v["gen"].(float64))
	p.report("ready", gen, true)
	return gen
}

// playInBackground runs PlayerPlay and hands back its results.
func playInBackground(f *Fleet, tg Target) chan []Result {
	done := make(chan []Result, 1)
	go func() {
		res, _ := f.PlayerPlay(context.Background(), film, "mono360", tg)
		done <- res
	}()
	return done
}

// startShow brings up a show on the given headsets with all pages ready.
func startShow(t *testing.T, f *Fleet, serials ...string) []*page {
	t.Helper()
	var pages []*page
	for _, s := range serials {
		pages = append(pages, openPage(t, f, s))
	}
	done := playInBackground(f, Target{})
	for _, p := range pages {
		p.ready()
	}
	for _, r := range <-done {
		if !r.OK {
			t.Fatalf("play failed: %+v", r)
		}
	}
	for _, p := range pages {
		if name, _ := p.next(); name != "play" {
			t.Fatalf("event %q, want play", name)
		}
	}
	return pages
}

func TestTokensAreRandomStableAndMapped(t *testing.T) {
	f := newPlayerFleet(t, &fakeRunner{}, hA, hB)
	a, b := f.PlayerToken("SA"), f.PlayerToken("SB")
	if !tokenRe.MatchString(a) || !tokenRe.MatchString(b) || a == b {
		t.Fatalf("tokens %q %q", a, b)
	}
	if f.PlayerToken("SA") != a {
		t.Error("the token changed")
	}
	if _, ok := f.Report(PlayerReport{Token: a}); !ok {
		t.Error("a known token was refused")
	}
	for _, bad := range []string{"", "SA", strings.ToUpper(a), a + "x", a[:15], "aaaaaaaaaaaaaaaa"} {
		if _, ok := f.Report(PlayerReport{Token: bad}); ok {
			t.Errorf("token %q was accepted", bad)
		}
		if _, ok := f.playerConnect(bad); ok {
			t.Errorf("token %q opened a stream", bad)
		}
	}
	for i := 0; i < 200; i++ {
		if tok := newToken(); !tokenRe.MatchString(tok) {
			t.Fatalf("bad token %q", tok)
		}
	}
}

// Only the port and a token of the strict shape reach the shell line, inside
// single quotes.
func TestPlayerURLIsQuotedAndBuiltFromAValidToken(t *testing.T) {
	vars, ok := playerVars(8765, "abc123abc123abcd")
	if !ok {
		t.Fatal("valid token refused")
	}
	got := vars.Replace(DefaultConfig().PlayerCommands[3])
	want := "am start -a android.intent.action.VIEW -d 'http://localhost:8765/player?t=abc123abc123abcd' com.oculus.browser"
	if got != want {
		t.Errorf("got %q", got)
	}
	for _, bad := range []string{"", "abc", "ABC123ABC123ABCD", "abc123abc123abc'", "abc123abc;reboot", "abc123abc123abcde", "abc123abc123 bcd", "abc123abc123abc\n"} {
		if _, ok := playerVars(8765, bad); ok {
			t.Errorf("token %q was accepted", bad)
		}
	}
	if _, ok := playerVars(0, "abc123abc123abcd"); ok {
		t.Error("port 0 was accepted")
	}
}

func TestMediaServesOnlyValidNamesWithRanges(t *testing.T) {
	f := newPlayerFleet(t, &fakeRunner{}, hA)
	os.WriteFile(filepath.Join(filepath.Dir(f.videosDir()), "secret.mp4"), []byte("secret"), 0o644)
	h := NewServer(f, 8765)
	w := do(h, "GET", "/media/Ocean%20360%20(1).mp4", "", okHost, "")
	if w.Code != 200 || w.Body.String() != "0123456789" || w.Header().Get("Content-Type") != "video/mp4" || w.Header().Get("Accept-Ranges") != "bytes" {
		t.Fatalf("code %d type %q body %q", w.Code, w.Header().Get("Content-Type"), w.Body)
	}
	req := httptest.NewRequest("GET", "/media/Ocean%20360%20(1).mp4", nil)
	req.Host = okHost
	req.Header.Set("Range", "bytes=2-5")
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	if rec.Code != 206 || rec.Body.String() != "2345" || rec.Header().Get("Content-Range") != "bytes 2-5/10" {
		t.Errorf("range: code %d body %q range %q", rec.Code, rec.Body, rec.Header().Get("Content-Range"))
	}
	if w := do(h, "GET", "/media/b.webm", "", okHost, ""); w.Code != 200 || w.Header().Get("Content-Type") != "video/webm" {
		t.Errorf("webm: code %d type %q", w.Code, w.Header().Get("Content-Type"))
	}
	for path, code := range map[string]int{
		"/media/..%2Fsecret.mp4":     400,
		"/media/..%2Fconfig.json":    400,
		"/media/%2E%2E%5Csecret.mp4": 400,
		"/media/a%27b.mp4":           400,
		"/media/notes.txt":           400,
		"/media/missing.mp4":         404,
	} {
		if w := do(h, "GET", path, "", okHost, ""); w.Code != code {
			t.Errorf("%s: code %d, want %d", path, w.Code, code)
		}
	}
	if w := do(h, "GET", "/media/b.webm", "", "evil.example:8765", ""); w.Code != 403 {
		t.Errorf("foreign host: code %d", w.Code)
	}
}

func TestPlayerPageIsServedAndIsNotTheOperatorPage(t *testing.T) {
	h := newTestServer(t, &fakeRunner{}, hA)
	for _, host := range []string{okHost, "localhost:8765"} {
		w := do(h, "GET", "/player?t=abc123abc123abcd", "", host, "")
		if w.Code != 200 || !strings.HasPrefix(w.Header().Get("Content-Type"), "text/html") {
			t.Fatalf("%s: code %d", host, w.Code)
		}
		if strings.Contains(w.Body.String(), pageMarker) {
			t.Error("the player page carries the operator page's marker")
		}
	}
}

func TestEventsAndReportNeedAKnownToken(t *testing.T) {
	f := newPlayerFleet(t, &fakeRunner{}, hA)
	h := NewServer(f, 8765)
	tok := f.PlayerToken("SA")
	for _, path := range []string{"/api/player/events", "/api/player/events?t=", "/api/player/events?t=aaaaaaaaaaaaaaaa", "/api/player/events?t=SA"} {
		if w := do(h, "GET", path, "", okHost, ""); w.Code != 403 {
			t.Errorf("%s: code %d", path, w.Code)
		}
	}
	if w := do(h, "POST", "/api/player/report", `{"token":"aaaaaaaaaaaaaaaa","state":"playing"}`, okHost, "application/json"); w.Code != 403 {
		t.Errorf("unknown token: code %d", w.Code)
	}
	if w := do(h, "POST", "/api/player/report", `{"state":"playing"}`, okHost, "application/json"); w.Code != 403 {
		t.Errorf("no token: code %d", w.Code)
	}
	if w := do(h, "POST", "/api/player/report", `{"token":"`+tok+`"}`, okHost, "text/plain"); w.Code != 415 {
		t.Errorf("not JSON: code %d", w.Code)
	}
	w := do(h, "POST", "/api/player/report", `{"token":"`+tok+`","state":"idle","currentTime":1.5,"duration":60,"inVR":true,"yaw":12,"pitch":-3}`, "localhost:8765", "application/json")
	var ref PlayerRef
	json.Unmarshal(w.Body.Bytes(), &ref)
	if w.Code != 200 || ref.Now == 0 || ref.Phase != "idle" {
		t.Errorf("code %d: %s", w.Code, w.Body)
	}
	w = do(h, "GET", "/api/player/time", "", okHost, "")
	var now struct{ Now int64 }
	json.Unmarshal(w.Body.Bytes(), &now)
	if d := time.Now().UnixMilli() - now.Now; w.Code != 200 || d < 0 || d > 5000 {
		t.Errorf("time: code %d %s", w.Code, w.Body)
	}
}

// The stream greets the page, carries commands, and ends when another page
// takes the headset's place.
func TestEventStream(t *testing.T) {
	f := newPlayerFleet(t, &fakeRunner{}, hA)
	srv := httptest.NewServer(NewServer(f, 8765))
	defer srv.Close()
	tok := f.PlayerToken("SA")
	open := func() (*bufio.Reader, func()) {
		req, _ := http.NewRequest("GET", srv.URL+"/api/player/events?t="+tok, nil)
		req.Host = okHost
		res, err := http.DefaultClient.Do(req)
		if err != nil {
			t.Fatal(err)
		}
		if res.StatusCode != 200 || res.Header.Get("Content-Type") != "text/event-stream" {
			t.Fatalf("code %d type %q", res.StatusCode, res.Header.Get("Content-Type"))
		}
		return bufio.NewReader(res.Body), func() { res.Body.Close() }
	}
	first, closeFirst := open()
	defer closeFirst()
	if line, _ := first.ReadString('\n'); line != "event: hello\n" {
		t.Fatalf("got %q", line)
	}
	if line, _ := first.ReadString('\n'); !strings.HasPrefix(line, `data: {"now":`) {
		t.Fatalf("got %q", line)
	}
	first.ReadString('\n')
	f.mu.Lock()
	f.clients["SA"].send("stop", struct{}{})
	f.mu.Unlock()
	if line, _ := first.ReadString('\n'); line != "event: stop\n" {
		t.Fatalf("got %q", line)
	}
	_, closeSecond := open()
	defer closeSecond()
	first.ReadString('\n')
	first.ReadString('\n')
	if _, err := first.ReadString('\n'); err == nil {
		t.Error("the first stream stayed open after a second page connected")
	}
}

func TestPlayerPlayTargetsOnlyTheGivenHeadsets(t *testing.T) {
	r := &argvRunner{fakeRunner: &fakeRunner{}}
	f := newPlayerFleet(t, r, hA, hB)
	f.readyWait = 30 * time.Millisecond
	res, err := f.PlayerPlay(context.Background(), film, "flat", Target{Serials: []string{"SB"}, Group: "ב"})
	if err != nil || len(res) != 1 || res[0].Name != "B" {
		t.Fatalf("%v %+v", err, res)
	}
	if res[0].OK || res[0].Message != msgPlayerNotReady {
		t.Errorf("no page came up, yet: %+v", res[0])
	}
	if r.has(tA) {
		t.Errorf("the other headset was touched: %v", r.calls)
	}
	// The tunnel is set up with separate arguments, not through a shell.
	if !r.hasArgv("-s", tB, "reverse", "tcp:8765", "tcp:8765") {
		t.Errorf("no reverse call: %v", r.argv)
	}
	want := slices.Clone(DefaultConfig().PlayerCommands)
	want[3] = "am start -a android.intent.action.VIEW -d 'http://localhost:8765/player?t=" + f.PlayerToken("SB") + "' com.oculus.browser"
	if got := r.shellCalls(tB); !slices.Equal(got, want) {
		t.Errorf("shell lines:\n got %q\nwant %q", got, want)
	}
	// The serial itself never reaches adb.
	for _, c := range r.calls {
		if strings.Contains(c, "SB") {
			t.Errorf("serial in %q", c)
		}
	}
	if s := f.Session(); s.File != film || s.Mode != "player" || s.Layout != "flat" || s.Group != "ב" {
		t.Errorf("session %+v", s)
	}
}

func TestPlayerPlayRefusesWhatItCannotShow(t *testing.T) {
	r := &fakeRunner{}
	f := newPlayerFleet(t, r, hA, hB)
	f.readyWait = 0
	ctx := context.Background()
	if _, err := f.PlayerPlay(ctx, "missing.mp4", "mono360", Target{}); err == nil {
		t.Error("a missing file was accepted")
	}
	if _, err := f.PlayerPlay(ctx, "a;b.mp4", "mono360", Target{}); err != errBadFileName {
		t.Errorf("bad name: %v", err)
	}
	if _, err := f.PlayerPlay(ctx, film, "cube", Target{}); err != errBadLayout {
		t.Errorf("bad layout: %v", err)
	}
	if len(r.calls) != 0 {
		t.Errorf("adb was called: %v", r.calls)
	}
	if _, err := f.PlayerPlay(ctx, film, "", Target{Serials: []string{"SA"}, Group: "א"}); err != nil {
		t.Fatal(err)
	}
	// One show at a time: another audience, or another film on one headset.
	if _, err := f.PlayerPlay(ctx, film, "", Target{Serials: []string{"SB"}, Group: "ב"}); err != errOtherAudience {
		t.Errorf("other audience: %v", err)
	}
	if _, err := f.PlayerPlay(ctx, "b.webm", "", Target{Serials: []string{"SA"}}); err != errOtherShow {
		t.Errorf("other film: %v", err)
	}
	if _, err := f.PlayerPlay(ctx, film, "", Target{}); err != nil {
		t.Errorf("everyone takes in the group: %v", err)
	}
}

func TestSynchronizedStartWaitsForEveryPage(t *testing.T) {
	f := newPlayerFleet(t, &fakeRunner{}, hA, hB)
	a, b := openPage(t, f, "SA"), openPage(t, f, "SB")
	done := playInBackground(f, Target{})
	gen := a.ready()
	if name, v := b.next(); name != "load" || v["name"] != film || v["layout"] != "mono360" || int(v["gen"].(float64)) != gen {
		t.Fatalf("B got %q %v", name, v)
	}
	// A is ready, B is still loading: nobody starts.
	b.report("loading", gen, true)
	if !a.quiet() {
		t.Fatal("A was started before B was ready")
	}
	select {
	case res := <-done:
		t.Fatalf("Play returned before B was ready: %+v", res)
	default:
	}
	if st := f.PlayerState(); st.Phase != "loading" || st.Position != 0 {
		t.Errorf("state %+v", st)
	}
	before := time.Now().UnixMilli()
	b.report("ready", gen, true)
	res := <-done
	if len(res) != 2 || !res[0].OK || !res[1].OK || res[0].Message != msgPlayerStarted {
		t.Fatalf("results %+v", res)
	}
	na, va := a.next()
	nb, vb := b.next()
	if na != "play" || nb != "play" {
		t.Fatalf("events %q %q", na, nb)
	}
	at := int64(va["at"].(float64))
	if va["at"] != vb["at"] || va["position"] != 0.0 || vb["position"] != 0.0 {
		t.Errorf("not the same start: %v %v", va, vb)
	}
	if at < before+int64(f.lead/time.Millisecond) {
		t.Errorf("start %d is not %v ahead of %d", at, f.lead, before)
	}
	if st := f.PlayerState(); st.Phase != "playing" || !st.Active || st.Name != film || len(st.Headsets) != 2 {
		t.Errorf("state %+v", st)
	}
	// The answer to a report carries where the film should be.
	time.Sleep(f.lead + 100*time.Millisecond)
	if ref := a.report("playing", gen, true); ref.Phase != "playing" || ref.Position < 0.05 || ref.Position > 2 || ref.Gen != gen {
		t.Errorf("reference %+v", ref)
	}
	if !a.quiet() {
		t.Error("a page that is playing was told to start again")
	}
}

func TestStartGoesAheadWithWhoeverIsReady(t *testing.T) {
	f := newPlayerFleet(t, &fakeRunner{}, hA, hB)
	f.readyWait = 150 * time.Millisecond
	a := openPage(t, f, "SA")
	done := playInBackground(f, Target{})
	gen := a.ready()
	res := <-done
	if !res[0].OK || res[1].OK || res[1].Message != msgPlayerNotReady {
		t.Fatalf("results %+v", res)
	}
	if name, _ := a.next(); name != "play" {
		t.Fatalf("A got %q", name)
	}
	// B's page comes up late: it loads the film and joins where the others are.
	time.Sleep(f.lead + 200*time.Millisecond)
	b := openPage(t, f, "SB")
	if b.ready() != gen {
		t.Fatal("B was given another load")
	}
	name, v := b.next()
	if name != "play" || v["position"].(float64) < 0.1 {
		t.Errorf("B got %q %v", name, v)
	}
}

// When nobody is ready in time, the first page that is ready starts the show.
func TestStartWaitsForTheFirstPageWhenNobodyWasReady(t *testing.T) {
	f := newPlayerFleet(t, &fakeRunner{}, hA)
	f.readyWait = 20 * time.Millisecond
	res, _ := f.PlayerPlay(context.Background(), film, "mono360", Target{})
	if res[0].OK {
		t.Fatalf("results %+v", res)
	}
	if st := f.PlayerState(); st.Phase != "loading" {
		t.Fatalf("phase %q", st.Phase)
	}
	a := openPage(t, f, "SA")
	a.ready()
	if name, v := a.next(); name != "play" || v["position"] != 0.0 {
		t.Errorf("A got %q %v", name, v)
	}
}

func TestAFileThePageCannotPlayIsReported(t *testing.T) {
	f := newPlayerFleet(t, &fakeRunner{}, hA)
	a := openPage(t, f, "SA")
	done := playInBackground(f, Target{})
	_, v := a.next()
	a.report("error", int(v["gen"].(float64)), true)
	if res := <-done; res[0].OK || res[0].Message != msgPlayerBadFile {
		t.Errorf("results %+v", res)
	}
}

func TestPauseResumeAndLook(t *testing.T) {
	f := newPlayerFleet(t, &fakeRunner{}, hA, hB)
	pages := startShow(t, f, "SA", "SB")
	a, b := pages[0], pages[1]
	gen := f.PlayerState().Headsets[0].AgeMs // touch the state
	_ = gen
	time.Sleep(f.lead + 150*time.Millisecond)

	res, err := f.PlayerPause(Target{})
	if err != nil || len(res) != 2 || !res[0].OK || !res[1].OK {
		t.Fatalf("%v %+v", err, res)
	}
	if name, v := a.next(); name != "pause" || v["position"].(float64) <= 0 {
		t.Errorf("A got %q %v", name, v)
	}
	b.next()
	frozen := f.PlayerState()
	time.Sleep(80 * time.Millisecond)
	if st := f.PlayerState(); st.Phase != "paused" || st.Position != frozen.Position {
		t.Errorf("the clock kept running: %+v then %+v", frozen, st)
	}

	if _, err := f.PlayerResume(Target{}); err != nil {
		t.Fatal(err)
	}
	na, va := a.next()
	nb, vb := b.next()
	if na != "resume" || nb != "resume" || va["at"] != vb["at"] || va["position"] != frozen.Position {
		t.Errorf("resume: %q %v, %q %v", na, va, nb, vb)
	}
	if st := f.PlayerState(); st.Phase != "playing" {
		t.Errorf("phase %q", st.Phase)
	}

	// One headset is held back; the show goes on for the other.
	if _, err := f.PlayerPause(Target{Serials: []string{"SB"}}); err != nil {
		t.Fatal(err)
	}
	if name, _ := b.next(); name != "pause" || !a.quiet() {
		t.Errorf("B got %q", name)
	}
	cur := f.show.gen
	if ref := b.report("paused", cur, true); ref.Phase != "paused" {
		t.Errorf("B's reference %+v", ref)
	}
	if ref := a.report("playing", cur, true); ref.Phase != "playing" {
		t.Errorf("A's reference %+v", ref)
	}
	f.PlayerResume(Target{Serials: []string{"SB"}})
	if name, _ := b.next(); name != "resume" {
		t.Errorf("B got %q", name)
	}

	if _, err := f.PlayerLook(Target{}, &lookAt{Yaw: 90, Pitch: -10}); err != nil {
		t.Fatal(err)
	}
	if name, v := a.next(); name != "look" || v["yaw"] != 90.0 || v["pitch"] != -10.0 {
		t.Errorf("A got %q %v", name, v)
	}
	if st := f.PlayerState(); st.Look == nil || st.Look.Yaw != 90 {
		t.Errorf("look %+v", st.Look)
	}
	// A page that opens now is told where to look.
	b2 := openPage(t, f, "SB")
	b2.next() // load
	if name, v := b2.next(); name != "look" || v["yaw"] != 90.0 {
		t.Errorf("late page got %q %v", name, v)
	}
	f.PlayerLook(Target{}, nil)
	if name, v := a.next(); name != "look" || v != nil {
		t.Errorf("A got %q %v", name, v)
	}
	if f.PlayerState().Look != nil {
		t.Error("the mark stayed")
	}
}

func TestPlayerActionsNeedAShow(t *testing.T) {
	f := newPlayerFleet(t, &fakeRunner{}, hA)
	h := NewServer(f, 8765)
	for _, path := range []string{"/api/player/pause", "/api/player/resume", "/api/player/restart"} {
		if w := do(h, "POST", path, `{}`, okHost, "application/json"); w.Code != 400 {
			t.Errorf("%s: code %d", path, w.Code)
		}
	}
	for body, code := range map[string]int{
		`{"yaw":10,"pitch":5}`:  400, // no show
		`{"yaw":181,"pitch":0}`: 400, `{"yaw":0,"pitch":-91}`: 400, `{"yaw":0}`: 400, `{}`: 400, `{"yaw":"x","pitch":0}`: 400,
	} {
		if w := do(h, "POST", "/api/player/look", body, okHost, "application/json"); w.Code != code {
			t.Errorf("look %s: code %d", body, w.Code)
		}
	}
	for body, code := range map[string]int{
		`{"name":"a;b.mp4"}`: 400, `{"name":"` + film + `","layout":"cube"}`: 400, `{"name":"missing.mp4"}`: 400, `{bad`: 400,
	} {
		if w := do(h, "POST", "/api/player/play", body, okHost, "application/json"); w.Code != code {
			t.Errorf("play %s: code %d", body, w.Code)
		}
	}
	if w := do(NewServer(newPlayerFleet(t, &fakeRunner{}), 8765), "POST", "/api/player/play", `{"name":"`+film+`"}`, okHost, "application/json"); w.Code != 400 {
		t.Errorf("no headsets: code %d", w.Code)
	}
}

func TestPlayerStopRunsTheStopCommandsAndEndsTheShow(t *testing.T) {
	r := &argvRunner{fakeRunner: &fakeRunner{}}
	f := newPlayerFleet(t, r, hA, hB)
	pages := startShow(t, f, "SA", "SB")
	r.fakeRunner.mu.Lock()
	r.calls = nil
	r.fakeRunner.mu.Unlock()
	res := f.PlayerStop(context.Background(), Target{})
	if len(res) != 2 || !res[0].OK || !res[1].OK {
		t.Fatalf("results %+v", res)
	}
	for _, tg := range []string{tA, tB} {
		if got := r.shellCalls(tg); !slices.Equal(got, DefaultConfig().PlayerStopCommands) {
			t.Errorf("%s: %q", tg, got)
		}
		if !r.hasArgv("-s", tg, "reverse", "--remove", "tcp:8765") {
			t.Errorf("%s: the tunnel was left up", tg)
		}
	}
	for _, p := range pages {
		if name, _ := p.next(); name != "stop" {
			t.Errorf("page got %q", name)
		}
	}
	if s := f.Session(); s.File != "" || s.Mode != "" {
		t.Errorf("session %+v", s)
	}
	if st := f.PlayerState(); st.Active {
		t.Errorf("state %+v", st)
	}
}

// Stopping one headset leaves the show running for the others.
func TestPlayerStopOnOneHeadsetKeepsTheShow(t *testing.T) {
	r := &fakeRunner{}
	f := newPlayerFleet(t, r, hA, hB)
	startShow(t, f, "SA", "SB")
	f.PlayerStop(context.Background(), Target{Serials: []string{"SB"}})
	if r.has("-s " + tA + " shell am force-stop") {
		t.Error("the other headset was stopped")
	}
	if st := f.PlayerState(); !st.Active || len(st.Headsets) != 1 || st.Headsets[0].Serial != "SA" {
		t.Errorf("state %+v", st)
	}
}

func TestEndOfFilmDarkensThatHeadsetOnce(t *testing.T) {
	r := &fakeRunner{}
	r.handler = func(ctx context.Context, j string) (string, error) {
		if strings.HasPrefix(j, "connect ") {
			return "connected to " + strings.TrimPrefix(j, "connect "), nil
		}
		return "", nil
	}
	f := newPlayerFleet(t, r, hA, hB)
	pages := startShow(t, f, "SA", "SB")
	gen := f.show.gen
	if ref := pages[0].report("ended", gen, true); ref.Phase != "idle" {
		t.Errorf("reference %+v", ref)
	}
	pages[0].report("ended", gen, true)
	pages[1].report("playing", gen, true)
	stops := func(tg string) int {
		n := 0
		for _, c := range r.shellCalls(tg) {
			if c == "am force-stop com.oculus.browser" {
				n++
			}
		}
		return n
	}
	for deadline := time.Now().Add(2 * time.Second); stops(tA) == 0 && time.Now().Before(deadline); {
		time.Sleep(10 * time.Millisecond)
	}
	time.Sleep(50 * time.Millisecond)
	if stops(tA) != 1 || stops(tB) != 0 {
		t.Fatalf("stop commands: A %d, B %d", stops(tA), stops(tB))
	}
	if got := r.shellCalls(tA); !slices.Equal(got[len(got)-3:], DefaultConfig().PlayerStopCommands) {
		t.Errorf("A ran %q", got)
	}
	st := f.Status(context.Background())
	if st[0].Viewing != "finished" || st[1].Viewing != "playing" || st[0].Player == nil {
		t.Errorf("viewing %q %q", st[0].Viewing, st[1].Viewing)
	}
	// An end that belongs to an earlier load is not this show's end.
	pages[1].report("ended", gen-1, true)
	time.Sleep(50 * time.Millisecond)
	if stops(tB) != 0 {
		t.Error("B was darkened by a stale report")
	}
}

func TestStatusCarriesThePlayerReport(t *testing.T) {
	r := &fakeRunner{}
	r.handler = func(ctx context.Context, j string) (string, error) {
		if strings.HasPrefix(j, "connect ") {
			return "connected to " + strings.TrimPrefix(j, "connect "), nil
		}
		return "", nil
	}
	f := newPlayerFleet(t, r, hA, hB)
	if st := f.Status(context.Background()); st[0].Player != nil {
		t.Error("a player report outside a show")
	}
	pages := startShow(t, f, "SA", "SB")
	gen := f.show.gen
	f.Report(PlayerReport{Token: pages[0].token, State: "playing", Gen: gen, InVR: true, CurrentTime: 12.6, Duration: 60, Yaw: 30, Pitch: -5})
	f.Report(PlayerReport{Token: pages[1].token, State: "playing", Gen: gen, InVR: false, CurrentTime: 12.6, Duration: 60})
	st := f.Status(context.Background())
	p := st[0].Player
	if p == nil || !p.Connected || !p.InVR || p.State != "playing" || p.Position != 12.6 || p.Duration != 60 || p.Yaw != 30 || p.Pitch != -5 || p.AgeMs < 0 {
		t.Errorf("player %+v", p)
	}
	if st[0].Viewing != "playing" || st[0].PositionSec != 12 {
		t.Errorf("A: %q %d", st[0].Viewing, st[0].PositionSec)
	}
	// The page is open but the viewer has not entered VR.
	if st[1].Viewing != "waiting_start" {
		t.Errorf("B: %q", st[1].Viewing)
	}
	f.Report(PlayerReport{Token: pages[0].token, State: "paused", Gen: gen, InVR: true})
	f.playerDisconnect(pages[1].token, pages[1].ch)
	st = f.Status(context.Background())
	if st[0].Viewing != "paused" || st[1].Viewing != "closed" || st[1].Player.Connected {
		t.Errorf("%q %q", st[0].Viewing, st[1].Viewing)
	}
	b, _ := json.Marshal(st[0])
	if !strings.Contains(string(b), `"player":{"connected":true,"in_vr":true,"state":"paused"`) {
		t.Errorf("JSON %s", b)
	}
}

func TestRestartStartsTheFilmOverForEveryone(t *testing.T) {
	r := &fakeRunner{}
	f := newPlayerFleet(t, r, hA, hB)
	pages := startShow(t, f, "SA", "SB")
	first := f.show.gen
	f.PlayerLook(Target{}, &lookAt{Yaw: 40})
	for _, p := range pages {
		p.next()
	}
	done := make(chan []Result, 1)
	go func() {
		res, _ := f.PlayerRestart(context.Background(), Target{})
		done <- res
	}()
	for _, p := range pages {
		if p.ready() == first {
			t.Fatal("the restart did not ask for a new load")
		}
		// The same film: the mark stays, and is sent again after the load.
		if name, v := p.next(); name != "look" || v["yaw"] != 40.0 {
			t.Fatalf("got %q %v", name, v)
		}
	}
	if res := <-done; !res[0].OK || res[0].Message != msgPlayerRestart {
		t.Fatalf("%+v", res)
	}
	for _, p := range pages {
		if name, v := p.next(); name != "play" || v["position"] != 0.0 {
			t.Errorf("got %q %v", name, v)
		}
	}
	// Pages that are showing in VR are not opened a second time.
	n := 0
	for _, c := range r.calls {
		if strings.Contains(c, "am start") {
			n++
		}
	}
	if n != 2 {
		t.Errorf("the page was opened %d times, want 2", n)
	}
}

// Anything else that takes over the headsets ends the player's show.
func TestOtherActionsEndTheShow(t *testing.T) {
	f := newPlayerFleet(t, &fakeRunner{}, hA)
	pages := startShow(t, f, "SA")
	f.Play(context.Background(), vid)
	if name, _ := pages[0].next(); name != "stop" {
		t.Errorf("page got %q", name)
	}
	if s := f.Session(); s.Mode != "" || s.VideoID != vid {
		t.Errorf("session %+v", s)
	}
}

func TestLayoutIsRememberedPerFile(t *testing.T) {
	f := newPlayerFleet(t, &fakeRunner{}, hA)
	f.readyWait = 0
	if _, err := f.PlayerPlay(context.Background(), film, "stereo_tb360", Target{}); err != nil {
		t.Fatal(err)
	}
	c, err := LoadConfig(f.cfgPath)
	if err != nil || c.FileLayouts[film] != "stereo_tb360" {
		t.Fatalf("%v %+v", err, c.FileLayouts)
	}
	fl, _ := f.Files(context.Background())
	for _, fi := range fl.Files {
		want := "mono360"
		if fi.Name == film {
			want = "stereo_tb360"
		}
		if fi.Layout != want {
			t.Errorf("%s: layout %q", fi.Name, fi.Layout)
		}
	}
	// No layout given: the remembered one.
	f.PlayerPlay(context.Background(), film, "", Target{})
	if s := f.Session(); s.Layout != "stereo_tb360" {
		t.Errorf("session %+v", s)
	}
}

func TestConfigUpgradeAddsThePlayerSettings(t *testing.T) {
	p := filepath.Join(t.TempDir(), "config.json")
	os.WriteFile(p, []byte(`{"port":9000,"file_play_commands":["x"],"headsets":[{"name":"x","serial":"S","ip":"10.0.0.2"}]}`), 0o644)
	c, err := LoadConfig(p)
	if err != nil {
		t.Fatal(err)
	}
	d := DefaultConfig()
	if !slices.Equal(c.PlayerCommands, d.PlayerCommands) || !slices.Equal(c.PlayerStopCommands, d.PlayerStopCommands) || c.FileLayouts == nil {
		t.Errorf("%+v", c)
	}
	if len(d.PlayerCommands) != 5 || !strings.Contains(d.PlayerCommands[3], "-d {{URL}} com.oculus.browser") || strings.Contains(d.PlayerCommands[3], "'") {
		t.Errorf("default player commands %q", d.PlayerCommands)
	}
	os.WriteFile(p, []byte(`{"player_commands":["am start -d {{URL}}"],"player_stop_commands":["input keyevent KEYCODE_HOME"],
		"file_layouts":{"a.mp4":"flat","b.mp4":"cube","c;d.mp4":"flat"}}`), 0o644)
	c, err = LoadConfig(p)
	if err != nil {
		t.Fatal(err)
	}
	if len(c.PlayerCommands) != 1 || len(c.PlayerStopCommands) != 1 || len(c.FileLayouts) != 1 || c.FileLayouts["a.mp4"] != "flat" {
		t.Errorf("%+v", c)
	}
}

func TestRemovingAHeadsetForgetsItsToken(t *testing.T) {
	f := newPlayerFleet(t, &fakeRunner{}, hA)
	tok := f.PlayerToken("SA")
	f.Remove("SA")
	if _, ok := f.Report(PlayerReport{Token: tok}); ok {
		t.Error("the token outlived the headset")
	}
}
