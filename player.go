package main

import (
	"context"
	"crypto/rand"
	"encoding/json"
	"errors"
	"math"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"sync"
	"time"
)

// The VR Control player is a page of this program (web/player.html) that a
// headset's own browser opens through `adb reverse`, at
// http://localhost:<port>/player?t=<token>. The page shows the film in VR and
// is driven from here: commands go to it as Server-Sent Events, and it
// reports its playback and where the viewer is looking about once a second.

// How a film is projected: all around the viewer, all around with a picture
// per eye (top half left, bottom half right), or on a flat screen in front.
var layouts = []string{"mono360", "stereo_tb360", "flat"}

func validLayout(l string) bool { return slices.Contains(layouts, l) }

// layoutOf is the layout remembered for a file; mono360 when none was chosen.
func layoutOf(c Config, name string) string {
	if l := c.FileLayouts[name]; validLayout(l) {
		return l
	}
	return layouts[0]
}

// tokenRe is the only shape of token that may be placed in a shell line.
var tokenRe = regexp.MustCompile(`^[a-z0-9]{16}$`)

// newToken makes the random name a headset's page is known by.
func newToken() string {
	const alphabet = "abcdefghijklmnopqrstuvwxyz0123456789"
	out := make([]byte, 0, 16)
	buf := make([]byte, 32)
	for len(out) < 16 {
		rand.Read(buf) // never fails (crypto/rand, Go 1.24)
		for _, b := range buf {
			if b < 252 && len(out) < 16 { // 252 = 7*36: no letter is favoured
				out = append(out, alphabet[b%36])
			}
		}
	}
	return string(out)
}

// playerURL is the page's address as the headset sees it, through the
// reverse tunnel. Built from the port and a validated token only.
func playerURL(port int, token string) (string, bool) {
	if !tokenRe.MatchString(token) || port < 1 || port > 65535 {
		return "", false
	}
	return "http://localhost:" + strconv.Itoa(port) + "/player?t=" + token, true
}

// playerVars fills {{URL}} with the quoted address.
func playerVars(port int, token string) (*strings.Replacer, bool) {
	u, ok := playerURL(port, token)
	if !ok {
		return nil, false
	}
	return strings.NewReplacer("{{URL}}", "'"+u+"'"), true
}

// playerClient is one headset's player page.
type playerClient struct {
	serial, token string
	ch            chan []byte // events for the open page; nil when none is open
	// The page's last report.
	at         time.Time
	state      string // idle, loading, ready, playing, paused, ended, error
	pos, dur   float64
	inVR       bool
	yaw, pitch float64
	gen        int  // the load the report is about
	started    bool // was told to play the show's current load
	held       bool // paused on its own by the operator
}

// lookAt is a direction in degrees: yaw 0 is the middle of the picture and
// grows to the right (-180..180); pitch grows upward (-90..90).
type lookAt struct {
	Yaw   float64 `json:"yaw"`
	Pitch float64 `json:"pitch"`
}

// playerShow is the film the player is showing, and the clock every page
// follows: at refAt the film is at refPos.
type playerShow struct {
	name, layout string
	gen          int
	phase        string // loading, playing, paused
	waiting      bool   // Play is still waiting for the pages to be ready
	refPos       float64
	refAt        time.Time
	dur          float64 // as the pages report it; 0 while unknown
	look         *lookAt
	ended        map[string]bool // per headset serial: ran to the end
}

// position is where the film should be at the given moment.
func (sh *playerShow) position(now time.Time) float64 {
	p := sh.refPos
	if sh.phase == "playing" {
		p += now.Sub(sh.refAt).Seconds()
	}
	if sh.dur > 0 && p > sh.dur {
		p = sh.dur
	}
	return max(p, 0)
}

// joinLead is how far ahead a page that joins or resumes is told to start.
const joinLead = 500 * time.Millisecond

func playerReady(state string) bool {
	return state == "ready" || state == "playing" || state == "paused"
}

func event(name string, v any) []byte {
	b, _ := json.Marshal(v)
	return []byte("event: " + name + "\ndata: " + string(b) + "\n\n")
}

// send queues an event for the open page; false when no page is open.
// Called with f.mu held.
func (cl *playerClient) send(name string, v any) bool {
	if cl.ch == nil {
		return false
	}
	select {
	case cl.ch <- event(name, v):
		return true
	default: // the page stopped reading
		return false
	}
}

type playMsg struct {
	At       int64   `json:"at"` // server time in ms at which to start
	Position float64 `json:"position"`
}

type loadMsg struct {
	Name   string `json:"name"`
	Layout string `json:"layout"`
	Gen    int    `json:"gen"`
}

type posMsg struct {
	Position float64 `json:"position"`
}

// clientLocked returns the headset's client, giving it a token the first time.
func (f *Fleet) clientLocked(serial string) *playerClient {
	cl := f.clients[serial]
	if cl == nil {
		cl = &playerClient{serial: serial, token: newToken(), state: "idle"}
		f.clients[serial] = cl
		f.tokens[cl.token] = serial
	}
	return cl
}

// PlayerToken is the token of a headset's page.
func (f *Fleet) PlayerToken(serial string) string {
	f.mu.Lock()
	defer f.mu.Unlock()
	return f.clientLocked(serial).token
}

// dropClient forgets a removed headset's page. Called with f.mu held.
func (f *Fleet) dropClient(serial string) {
	if cl := f.clients[serial]; cl != nil {
		if cl.ch != nil {
			close(cl.ch)
		}
		delete(f.tokens, cl.token)
		delete(f.clients, serial)
	}
	delete(f.inShow, serial)
}

// closeShow ends the player's show and blacks out its pages. Called with
// f.mu held.
func (f *Fleet) closeShow() {
	if f.show == nil {
		return
	}
	for serial := range f.inShow {
		if cl := f.clients[serial]; cl != nil {
			cl.send("stop", struct{}{})
		}
	}
	f.show = nil
	clear(f.inShow)
}

// playerConnect opens the event stream of the page that holds the token. A
// page that was already open for the headset is cut off.
func (f *Fleet) playerConnect(token string) (chan []byte, bool) {
	f.mu.Lock()
	defer f.mu.Unlock()
	serial, ok := f.tokens[token]
	if !ok {
		return nil, false
	}
	cl := f.clients[serial]
	if cl.ch != nil {
		close(cl.ch)
	}
	cl.ch = make(chan []byte, 64)
	cl.state, cl.inVR, cl.gen, cl.started, cl.at = "idle", false, 0, false, time.Time{}
	cl.send("hello", map[string]int64{"now": time.Now().UnixMilli()})
	if sh := f.show; sh != nil && f.inShow[serial] {
		cl.send("load", loadMsg{sh.name, sh.layout, sh.gen})
		if sh.look != nil {
			cl.send("look", sh.look)
		}
	}
	return cl.ch, true
}

func (f *Fleet) playerDisconnect(token string, ch chan []byte) {
	f.mu.Lock()
	defer f.mu.Unlock()
	if cl := f.clients[f.tokens[token]]; cl != nil && cl.ch == ch {
		close(ch)
		cl.ch = nil
	}
}

// PlayerReport is what a page sends about once a second.
type PlayerReport struct {
	Token       string  `json:"token"`
	State       string  `json:"state"`
	CurrentTime float64 `json:"currentTime"`
	Duration    float64 `json:"duration"`
	InVR        bool    `json:"inVR"`
	Yaw         float64 `json:"yaw"`
	Pitch       float64 `json:"pitch"`
	Gen         int     `json:"gen"`
}

// PlayerRef answers a report: where the film should be right now, so the
// page can correct its drift. Phase is idle, loading, playing or paused.
type PlayerRef struct {
	Now      int64   `json:"now"`
	Phase    string  `json:"phase"`
	Position float64 `json:"position"`
	Gen      int     `json:"gen"`
}

func finite(v, lo, hi float64) float64 {
	if math.IsNaN(v) || math.IsInf(v, 0) {
		return 0
	}
	return min(max(v, lo), hi)
}

var playerStates = []string{"idle", "loading", "ready", "playing", "paused", "ended", "error"}

// Report records a page's report and starts, joins or darkens the headset as
// the show requires. False when the token is not one of ours.
func (f *Fleet) Report(rep PlayerReport) (PlayerRef, bool) {
	now := time.Now()
	f.mu.Lock()
	serial, ok := f.tokens[rep.Token]
	if !ok {
		f.mu.Unlock()
		return PlayerRef{}, false
	}
	cl := f.clients[serial]
	cl.at = now
	cl.state = "idle"
	if slices.Contains(playerStates, rep.State) {
		cl.state = rep.State
	}
	cl.pos, cl.dur = finite(rep.CurrentTime, 0, 1e6), finite(rep.Duration, 0, 1e6)
	cl.inVR = rep.InVR
	cl.yaw, cl.pitch = finite(rep.Yaw, -180, 180), finite(rep.Pitch, -90, 90)
	cl.gen = rep.Gen

	ref := PlayerRef{Now: now.UnixMilli(), Phase: "idle"}
	var ended *Headset
	if sh := f.show; sh != nil && f.inShow[serial] {
		ref.Gen = sh.gen
		if rep.Gen == sh.gen {
			sh.dur = max(sh.dur, cl.dur)
			ready := playerReady(cl.state)
			switch {
			case cl.state == "ended":
				if !sh.ended[serial] {
					sh.ended[serial] = true
					f.finished[serial] = true
					for _, h := range f.cfg.Headsets {
						if h.Serial == serial {
							ended = &h
						}
					}
				}
			case ready && sh.phase == "loading" && !sh.waiting:
				// Nobody was ready when Play gave up waiting: the first
				// page that is ready starts the show.
				f.startShow(sh, now)
			case ready && sh.phase == "playing" && !cl.started && !cl.held:
				at := now.Add(joinLead)
				cl.started = cl.send("play", playMsg{at.UnixMilli(), sh.position(at)})
			case ready && sh.phase == "paused" && !cl.started:
				cl.send("seek", posMsg{sh.position(now)})
				cl.started = cl.send("pause", struct{}{})
			}
		}
		ref.Phase, ref.Position = sh.phase, sh.position(now)
		if cl.held && ref.Phase == "playing" {
			ref.Phase = "paused"
		}
		if sh.ended[serial] {
			ref.Phase = "idle"
		}
	}
	c := f.cfg
	f.mu.Unlock()
	if ended != nil {
		// Like the end of a YouTube video: the screen goes dark by itself.
		go f.darken(context.Background(), c, *ended, "")
	}
	return ref, true
}

// startShow sets the show's clock and tells every ready page to start at the
// same moment, a little in the future. Called with f.mu held.
func (f *Fleet) startShow(sh *playerShow, now time.Time) {
	at := now.Add(f.lead)
	sh.phase, sh.refPos, sh.refAt = "playing", 0, at
	for serial := range f.inShow {
		if cl := f.clients[serial]; cl != nil && cl.gen == sh.gen && playerReady(cl.state) && !cl.started {
			cl.started = cl.send("play", playMsg{at.UnixMilli(), 0})
		}
	}
}

// darken closes the player on one headset, turns its screen off and takes
// the tunnel down.
func (f *Fleet) darken(ctx context.Context, c Config, h Headset, okMsg string) Result {
	res := f.runOn(ctx, c, h, c.PlayerStopCommands, strings.NewReplacer(), okMsg)
	if h.IP != "" {
		port := "tcp:" + strconv.Itoa(c.Port)
		f.run(ctx, c.TimeoutSec, "-s", target(h), "reverse", "--remove", port)
	}
	return res
}

// PlayerStatus is what a headset's player page last reported. AgeMs is how
// long ago that was, -1 when it has not reported yet.
type PlayerStatus struct {
	Connected bool    `json:"connected"`
	InVR      bool    `json:"in_vr"`
	State     string  `json:"state"`
	Position  float64 `json:"position"`
	Duration  float64 `json:"duration"`
	Yaw       float64 `json:"yaw"`
	Pitch     float64 `json:"pitch"`
	AgeMs     int64   `json:"age_ms"`
}

func (cl *playerClient) status(now time.Time) PlayerStatus {
	ps := PlayerStatus{Connected: cl.ch != nil, State: cl.state, Position: cl.pos, Duration: cl.dur, Yaw: cl.yaw, Pitch: cl.pitch, AgeMs: -1}
	if !cl.at.IsZero() {
		ps.AgeMs = now.Sub(cl.at).Milliseconds()
	}
	// A page that went quiet is not known to be in VR any more.
	ps.InVR = cl.inVR && ps.Connected && ps.AgeMs >= 0 && ps.AgeMs < 5000
	return ps
}

// playerStatus is the page's report for a headset that is part of the show.
func (f *Fleet) playerStatus(serial string) (PlayerStatus, bool) {
	f.mu.Lock()
	defer f.mu.Unlock()
	if f.show == nil || !f.inShow[serial] {
		return PlayerStatus{}, false
	}
	return f.clientLocked(serial).status(time.Now()), true
}

// playerViewing turns a page's report into the headset's viewing state.
func (f *Fleet) playerViewing(serial string, ps PlayerStatus) (string, int) {
	f.mu.Lock()
	finished := f.finished[serial]
	f.mu.Unlock()
	switch {
	case finished || ps.Connected && ps.State == "ended":
		return "finished", -1
	case !ps.Connected:
		return "closed", -1
	case !ps.InVR:
		return "waiting_start", -1
	case ps.State == "playing":
		return "playing", int(ps.Position)
	case ps.State == "paused":
		return "paused", int(ps.Position)
	case ps.State == "loading" || ps.State == "ready":
		return "buffering", -1
	}
	return "closed", -1
}

// PlayerViewer is one headset of the show, for the director's panel.
type PlayerViewer struct {
	Serial string `json:"serial"`
	Name   string `json:"name"`
	PlayerStatus
}

// PlayerState is the show as the director's panel draws it. Phase is
// loading, playing, paused or ended; Now is this computer's clock in ms.
type PlayerState struct {
	Active   bool           `json:"active"`
	Name     string         `json:"name"`
	Layout   string         `json:"layout"`
	Phase    string         `json:"phase"`
	Position float64        `json:"position"`
	Duration float64        `json:"duration"`
	Now      int64          `json:"now"`
	Look     *lookAt        `json:"look"`
	Headsets []PlayerViewer `json:"headsets"`
}

func (f *Fleet) PlayerState() PlayerState {
	now := time.Now()
	f.mu.Lock()
	defer f.mu.Unlock()
	st := PlayerState{Now: now.UnixMilli(), Headsets: []PlayerViewer{}}
	sh := f.show
	if sh == nil {
		return st
	}
	st.Active, st.Name, st.Layout, st.Phase = true, sh.name, sh.layout, sh.phase
	st.Position, st.Duration, st.Look = sh.position(now), sh.dur, sh.look
	if sh.phase == "playing" && sh.dur > 0 && st.Position >= sh.dur {
		st.Phase = "ended"
	}
	for _, h := range f.cfg.Headsets {
		if f.inShow[h.Serial] {
			st.Headsets = append(st.Headsets, PlayerViewer{h.Serial, h.Name, f.clientLocked(h.Serial).status(now)})
		}
	}
	return st
}

const (
	msgPlayerStarted  = "הסרט הופעל בנגן"
	msgPlayerRestart  = "הסרט הופעל מההתחלה"
	msgPlayerNotReady = "הנגן לא נפתח במשקפת בזמן. נסה שוב במשקפת הזו"
	msgPlayerBadFile  = "המשקפת לא הצליחה לנגן את הקובץ. ייתכן שסוג הקובץ לא נתמך בנגן"
	msgPlayerClosed   = "הנגן לא פתוח במשקפת"
)

var (
	errNoShow        = errors.New("הנגן לא פועל עכשיו")
	errOtherShow     = errors.New("סרט אחר מוקרן עכשיו בנגן. עצור אותו קודם")
	errOtherAudience = errors.New("הנגן פועל עכשיו אצל קהל אחר. עצור אותו קודם")
	errBadLayout     = errors.New("צורת ההקרנה לא מוכרת")
)

// chosen is the headsets a target names, in the order of the list.
func chosen(c Config, serials []string) []Headset {
	if len(serials) == 0 {
		return c.Headsets
	}
	var hs []Headset
	for _, h := range c.Headsets {
		if slices.Contains(serials, h.Serial) {
			hs = append(hs, h)
		}
	}
	return hs
}

// PlayerPlay shows a file of the videos folder in the VR Control player: it
// opens the page on the headsets, has them load the film, and starts them all
// at the same moment once they are ready. Headsets that are not ready in time
// are reported as failed and join the show when their page comes up.
func (f *Fleet) PlayerPlay(ctx context.Context, name, layout string, t Target) ([]Result, error) {
	return f.playerPlay(ctx, name, layout, t, msgPlayerStarted)
}

func (f *Fleet) playerPlay(ctx context.Context, name, layout string, t Target, okMsg string) ([]Result, error) {
	if _, err := f.localFile(name); err != nil {
		return nil, err
	}
	if layout == "" {
		layout = layoutOf(f.snapshot(), name)
	}
	if !validLayout(layout) {
		return nil, errBadLayout
	}
	f.mu.Lock()
	cur := f.show
	f.mu.Unlock()
	// A single headset joins the running show; anything else starts a new one.
	fresh := t.whole() || cur == nil
	switch {
	case cur != nil && !fresh && cur.name != name:
		return nil, errOtherShow
	case cur != nil && fresh && !f.covers(t):
		return nil, errOtherAudience
	}
	if err := f.setLayout(name, layout); err != nil {
		return nil, err
	}
	c := f.snapshot()
	hs := chosen(c, t.Serials)

	f.mu.Lock()
	f.forgetViewing(t.Serials)
	sh := cur
	if fresh {
		// Not closeShow: pages that stay in the show keep what they loaded.
		f.show = nil
		clear(f.inShow)
	}
	f.mu.Unlock()
	if t.whole() {
		f.endSession()
		f.setShow("", name, t)
	}
	f.mu.Lock()
	if fresh {
		f.gen++
		sh = &playerShow{name: name, layout: layout, gen: f.gen, phase: "loading", waiting: true, ended: map[string]bool{}}
		if cur != nil && cur.name == name {
			sh.look = cur.look // the same film again: the mark stays
		}
		f.show = sh
		if !t.whole() {
			f.video, f.file, f.group, f.scope = "", name, "", slices.Clone(t.Serials)
		}
	}
	tokens := make([]string, len(hs))
	for i, h := range hs {
		cl := f.clientLocked(h.Serial)
		cl.started, cl.held = false, false
		delete(sh.ended, h.Serial)
		f.inShow[h.Serial] = true
		tokens[i] = cl.token
	}
	f.mu.Unlock()

	res := make([]Result, len(hs))
	var wg sync.WaitGroup
	for i, h := range hs {
		wg.Add(1)
		go func(i int, h Headset) {
			defer wg.Done()
			res[i] = f.openPlayer(ctx, c, h, tokens[i], okMsg)
		}(i, h)
	}
	wg.Wait()

	load := loadMsg{sh.name, sh.layout, sh.gen}
	f.mu.Lock()
	for _, h := range hs {
		// A load clears the page's mark; the show's mark follows it.
		if cl := f.clients[h.Serial]; cl.send("load", load) && sh.look != nil {
			cl.send("look", sh.look)
		}
	}
	f.mu.Unlock()

	// Wait for the pages that were opened to have the film ready.
	settled := func() bool {
		f.mu.Lock()
		defer f.mu.Unlock()
		for i, h := range hs {
			cl := f.clients[h.Serial]
			if res[i].OK && !(cl.gen == sh.gen && (playerReady(cl.state) || cl.state == "error")) {
				return false
			}
		}
		return true
	}
	for deadline := time.Now().Add(f.readyWait); !settled() && time.Now().Before(deadline) && ctx.Err() == nil; {
		time.Sleep(20 * time.Millisecond)
	}

	f.mu.Lock()
	defer f.mu.Unlock()
	anyReady := false
	for i, h := range hs {
		if !res[i].OK {
			continue
		}
		switch cl := f.clients[h.Serial]; {
		case cl.gen == sh.gen && cl.state == "error":
			res[i] = Result{Name: h.Name, Message: msgPlayerBadFile}
		case cl.gen == sh.gen && playerReady(cl.state):
			anyReady = true
		default:
			res[i] = Result{Name: h.Name, Message: msgPlayerNotReady}
		}
	}
	if f.show == sh && sh.waiting {
		sh.waiting = false
		if anyReady {
			f.startShow(sh, time.Now())
		}
	}
	return res, nil
}

// openPlayer brings the page up on one headset: the tunnel that lets its
// browser reach this program at http://localhost:<port>, then PlayerCommands.
// A headset whose page is already showing in VR is left as it is.
func (f *Fleet) openPlayer(ctx context.Context, c Config, h Headset, token, okMsg string) Result {
	f.mu.Lock()
	live := f.clients[h.Serial].status(time.Now()).InVR
	f.mu.Unlock()
	if live {
		return Result{Name: h.Name, OK: true, Message: okMsg}
	}
	vars, ok := playerVars(c.Port, token)
	if !ok {
		return Result{Name: h.Name, Message: "שגיאה: כתובת הנגן לא תקינה"}
	}
	if res, ok := f.reach(ctx, c, h); !ok {
		return res
	}
	// Not a shell line: adb gets the two ports as separate arguments.
	port := "tcp:" + strconv.Itoa(c.Port)
	if out, err := f.run(ctx, c.TimeoutSec, "-s", target(h), "reverse", port, port); err != nil {
		return Result{Name: h.Name, Message: failure(out, err)}
	}
	return f.runLines(ctx, c, h, c.PlayerCommands, vars, okMsg)
}

// setLayout remembers how a file is projected. name must already be validated.
func (f *Fleet) setLayout(name, layout string) error {
	f.mu.Lock()
	defer f.mu.Unlock()
	if f.cfg.FileLayouts[name] == layout {
		return nil
	}
	m := cloneLayouts(f.cfg.FileLayouts)
	m[name] = layout
	// Files that left the videos folder are not remembered for ever.
	if len(m) > 200 {
		if list, err := f.localFiles(); err == nil {
			for n := range m {
				if !slices.ContainsFunc(list, func(fi FileInfo) bool { return fi.Name == n }) {
					delete(m, n)
				}
			}
		}
	}
	f.cfg.FileLayouts = m
	return f.cfg.Save(f.cfgPath)
}

// cloneLayouts copies the map, so snapshots taken earlier are not written to.
func cloneLayouts(m map[string]string) map[string]string {
	out := make(map[string]string, len(m)+1)
	for k, v := range m {
		out[k] = v
	}
	return out
}

// showTargets is the headsets of the show that a target names, and whether
// the target takes in the whole audience.
func (f *Fleet) showTargets(t Target) ([]Headset, bool, error) {
	all := f.covers(t)
	c := f.snapshot()
	f.mu.Lock()
	defer f.mu.Unlock()
	if f.show == nil {
		return nil, false, errNoShow
	}
	var hs []Headset
	for _, h := range chosen(c, t.Serials) {
		if f.inShow[h.Serial] {
			hs = append(hs, h)
		}
	}
	return hs, all, nil
}

func sentResult(h Headset, sent bool, okMsg string) Result {
	if sent {
		return Result{Name: h.Name, OK: true, Message: okMsg}
	}
	return Result{Name: h.Name, Message: msgPlayerClosed}
}

// PlayerPause freezes the film. For the whole audience the show's clock
// stops; single headsets are held back and catch up when resumed.
func (f *Fleet) PlayerPause(t Target) ([]Result, error) {
	hs, all, err := f.showTargets(t)
	if err != nil {
		return nil, err
	}
	now := time.Now()
	f.mu.Lock()
	defer f.mu.Unlock()
	sh := f.show
	if sh == nil {
		return nil, errNoShow
	}
	if all && sh.phase == "playing" {
		sh.refPos, sh.phase = sh.position(now), "paused"
	}
	res := []Result{}
	for _, h := range hs {
		cl := f.clientLocked(h.Serial)
		cl.held = !all
		res = append(res, sentResult(h, cl.send("pause", posMsg{sh.position(now)}), "הושהה"))
	}
	return res, nil
}

// PlayerResume continues after a pause, everyone at the same moment.
func (f *Fleet) PlayerResume(t Target) ([]Result, error) {
	hs, all, err := f.showTargets(t)
	if err != nil {
		return nil, err
	}
	at := time.Now().Add(joinLead)
	f.mu.Lock()
	defer f.mu.Unlock()
	sh := f.show
	if sh == nil {
		return nil, errNoShow
	}
	if all && sh.phase == "paused" {
		sh.refAt, sh.phase = at, "playing"
	}
	res := []Result{}
	for _, h := range hs {
		cl := f.clientLocked(h.Serial)
		cl.held = false
		sent := cl.ch != nil
		if sh.phase == "playing" {
			sent = cl.send("resume", playMsg{at.UnixMilli(), sh.position(at)})
			cl.started = cl.started || sent
		}
		res = append(res, sentResult(h, sent, "ממשיך לנגן"))
	}
	return res, nil
}

// PlayerRestart starts the film over for the whole audience; a single headset
// has its page reopened and joins the others where they are.
func (f *Fleet) PlayerRestart(ctx context.Context, t Target) ([]Result, error) {
	f.mu.Lock()
	sh := f.show
	f.mu.Unlock()
	if sh == nil {
		return nil, errNoShow
	}
	return f.playerPlay(ctx, sh.name, sh.layout, t, msgPlayerRestart)
}

// PlayerLook marks a direction for the viewers to turn to; nil removes the mark.
func (f *Fleet) PlayerLook(t Target, look *lookAt) ([]Result, error) {
	hs, all, err := f.showTargets(t)
	if err != nil {
		return nil, err
	}
	f.mu.Lock()
	defer f.mu.Unlock()
	if f.show == nil {
		return nil, errNoShow
	}
	if all {
		f.show.look = look
	}
	msg := "סומן לאן להסתכל"
	if look == nil {
		msg = "הסימון הוסר"
	}
	res := []Result{}
	for _, h := range hs {
		res = append(res, sentResult(h, f.clientLocked(h.Serial).send("look", look), msg))
	}
	return res, nil
}

// PlayerStop blacks the pages out, closes the browser and turns the screens off.
func (f *Fleet) PlayerStop(ctx context.Context, t Target) []Result {
	c := f.snapshot()
	hs := chosen(c, t.Serials)
	f.mu.Lock()
	for _, h := range hs {
		if cl := f.clients[h.Serial]; cl != nil {
			cl.send("stop", struct{}{})
		}
	}
	f.mu.Unlock()
	f.forget(t.Serials...)
	if f.covers(t) {
		f.endSession()
		f.setShow("", "", Target{})
	}
	res := make([]Result, len(hs))
	var wg sync.WaitGroup
	for i, h := range hs {
		wg.Add(1)
		go func(i int, h Headset) {
			defer wg.Done()
			res[i] = f.darken(ctx, c, h, "נעצר")
		}(i, h)
	}
	wg.Wait()
	return res
}
