package main

import (
	"context"
	"encoding/json"
	"errors"
	"net/url"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"sync"
	"testing"
	"time"
)

func TestFileNameValidation(t *testing.T) {
	good := []string{
		"a.mp4", "Ocean 360.mp4", "סרט על הים.mp4", "trip_2 (final).mkv", "clip-1.webm", "A.MOV", "7.mp4", "a.b.c.mp4",
		strings.Repeat("a", 116) + ".mp4",
	}
	for _, n := range good {
		if !validFileName(n) {
			t.Errorf("rejected %q", n)
		}
	}
	bad := []string{
		"", ".mp4", "a", "a.txt", "a.mp4.exe", "a.mp4 ", " a.mp4", "-a.mp4", ".hidden.mp4", "(a).mp4",
		"a;rm -rf /.mp4", "../x.mp4", "..\\x.mp4", "a/b.mp4", `a\b.mp4`, "$(x).mp4", "a$(reboot).mp4", "a`id`.mp4",
		"a'b.mp4", `a"b.mp4`, "a|b.mp4", "a&b.mp4", "a>b.mp4", "a<b.mp4", "a*.mp4", "a?.mp4", "a~.mp4", "a#.mp4",
		"a%20.mp4", "a{b}.mp4", "a[b].mp4", "a!.mp4", "a=b.mp4", "a,b.mp4", "a:b.mp4", "a\nb.mp4", "a.mp4\n", "a\tb.mp4",
		"a\x00.mp4", "é.mp4", "a\u202eb.mp4", "a\u05b0.mp4",
		strings.Repeat("a", 117) + ".mp4",
	}
	for _, n := range bad {
		if validFileName(n) {
			t.Errorf("accepted %q", n)
		}
	}
}

// Whatever the name, a value that passed validation cannot leave its quotes.
func TestFileVarsQuoteThePath(t *testing.T) {
	got := fileVars("my film (1).mp4").Replace("am start -d file://{{FILE}} -t video/mp4")
	want := "am start -d file://'/sdcard/Movies/VRControl/my film (1).mp4' -t video/mp4"
	if got != want {
		t.Errorf("got %q", got)
	}
}

// deviceFiles is a runner that keeps, per headset, the files pushed to it.
type deviceFiles struct {
	*fakeRunner
	mu    sync.Mutex
	sizes map[string]map[string]int64 // target -> file name -> size
	push  func(ctx context.Context, target string) (string, error)
	down  string // a headset that does not answer
}

func newDeviceFiles() *deviceFiles {
	d := &deviceFiles{fakeRunner: &fakeRunner{}, sizes: map[string]map[string]int64{}}
	d.handler = func(ctx context.Context, j string) (string, error) { return "", nil }
	return d
}

func (d *deviceFiles) put(target, name string, size int64) {
	d.mu.Lock()
	defer d.mu.Unlock()
	if d.sizes[target] == nil {
		d.sizes[target] = map[string]int64{}
	}
	d.sizes[target][name] = size
}

func (d *deviceFiles) size(target, name string) (int64, bool) {
	d.mu.Lock()
	defer d.mu.Unlock()
	n, ok := d.sizes[target][name]
	return n, ok
}

// quotedName takes the file name out of a shell line that holds the quoted path.
func quotedName(line string) string {
	_, rest, _ := strings.Cut(line, "'"+deviceDir+"/")
	name, _, _ := strings.Cut(rest, "'")
	return name
}

func (d *deviceFiles) Run(ctx context.Context, args ...string) (string, error) {
	d.fakeRunner.Run(ctx, args...)
	if len(args) < 3 || args[0] != "-s" {
		return "", nil
	}
	tg := args[1]
	if tg == d.down {
		return "error: closed", errors.New("exit status 1")
	}
	switch args[2] {
	case "push":
		if d.push != nil {
			if out, err := d.push(ctx, tg); err != nil {
				return out, err
			}
		}
		st, err := os.Stat(args[3])
		if err != nil {
			return "adb: error: cannot stat '" + args[3] + "': No such file or directory", errors.New("exit status 1")
		}
		d.put(tg, strings.TrimPrefix(args[4], deviceDir+"/"), st.Size())
		return args[3] + ": 1 file pushed, 0 skipped.", nil
	case "shell":
		line := args[3]
		switch {
		case line == listFilesCommand:
			d.mu.Lock()
			defer d.mu.Unlock()
			out := ""
			for name, n := range d.sizes[tg] {
				out += strconv.FormatInt(n, 10) + "/./" + name + "\n"
			}
			return out + "@@done\n", nil
		case strings.HasPrefix(line, "stat -c %s "):
			if n, ok := d.size(tg, quotedName(line)); ok {
				return strconv.FormatInt(n, 10) + "\n", nil
			}
			return "none\n", nil
		case strings.HasPrefix(line, "rm -f "):
			d.mu.Lock()
			delete(d.sizes[tg], quotedName(line))
			d.mu.Unlock()
		case strings.HasPrefix(line, "[ -f "):
			if _, ok := d.size(tg, quotedName(line)); !ok {
				return "Error: the file is not on this headset - send it first\n", nil
			}
		}
	}
	return "", nil
}

// newFilesFleet is a fleet whose videos folder holds the given files.
func newFilesFleet(t *testing.T, r Runner, files map[string]string, hs ...Headset) *Fleet {
	t.Helper()
	f, _ := newTestFleet(t, r, hs...)
	dir := f.videosDir()
	if err := os.MkdirAll(dir, 0o755); err != nil {
		t.Fatal(err)
	}
	for name, body := range files {
		if err := os.WriteFile(filepath.Join(dir, name), []byte(body), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	return f
}

const film = "Ocean 360 (1).mp4"

var tA, tB = "10.0.0.1:5555", "10.0.0.2:5555"

func TestVideosFolderIsNextToTheConfigAndCreated(t *testing.T) {
	f, p := newTestFleet(t, &fakeRunner{})
	fl, err := f.Files(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	want := filepath.Join(filepath.Dir(p), "videos")
	if fl.Dir != want || len(fl.Files) != 0 || fl.Files == nil {
		t.Errorf("%+v, want dir %s", fl, want)
	}
	if st, err := os.Stat(want); err != nil || !st.IsDir() {
		t.Errorf("folder was not created: %v", err)
	}
}

func TestFilesListsTheFolderAndWhoHoldsEachFile(t *testing.T) {
	d := newDeviceFiles()
	f := newFilesFleet(t, d, map[string]string{
		film: "12345", "b.mkv": "xx", "bad;name.mp4": "x", "notes.txt": "x", ".hidden.mp4": "x", "desktop.ini": "x",
	}, hA, hB, Headset{Name: "C", Serial: "SC"})
	os.Mkdir(filepath.Join(f.videosDir(), "folder.mp4"), 0o755)
	d.put(tA, film, 5)
	d.put(tB, film, 5)
	d.put(tB, "b.mkv", 1) // half-copied: a different size does not count
	fl, err := f.Files(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	if strings.Join(fl.Headsets, ",") != "SA,SB" {
		t.Errorf("headsets that answered: %v", fl.Headsets)
	}
	got := map[string]FileInfo{}
	for _, fi := range fl.Files {
		got[fi.Name] = fi
	}
	if len(got) != 4 {
		t.Fatalf("%+v", fl.Files)
	}
	if fi := got[film]; fi.Size != 5 || fi.Problem != "" || strings.Join(fi.On, ",") != "SA,SB" {
		t.Errorf("%+v", fi)
	}
	if fi := got["b.mkv"]; fi.Problem != "" || len(fi.On) != 0 || fi.On == nil {
		t.Errorf("%+v", fi)
	}
	if got["bad;name.mp4"].Problem != "name" || got["notes.txt"].Problem != "type" {
		t.Errorf("%+v", fl.Files)
	}
}

// A headset that does not answer is not counted as lacking the file.
func TestFilesLeavesOutHeadsetsThatDoNotAnswer(t *testing.T) {
	d := newDeviceFiles()
	f := newFilesFleet(t, d, map[string]string{film: "12345"}, hA, hB)
	d.put(tA, film, 5)
	d.down = tB
	fl, _ := f.Files(context.Background())
	if strings.Join(fl.Headsets, ",") != "SA" || strings.Join(fl.Files[0].On, ",") != "SA" {
		t.Errorf("%+v", fl)
	}
}

func TestSendFilePushesWithSeparateArgumentsAndSkipsWhoHasIt(t *testing.T) {
	d := newDeviceFiles()
	f := newFilesFleet(t, d, map[string]string{film: "12345"}, hA, hB)
	d.put(tB, film, 5) // B already holds it at the same size
	res, err := f.SendFile(context.Background(), film)
	if err != nil || len(res) != 2 || !res[0].OK || !res[1].OK {
		t.Fatalf("%+v %v", res, err)
	}
	if res[0].Message != "הקובץ נשלח" || res[1].Message != "הקובץ כבר נמצא במשקפת" {
		t.Errorf("%+v", res)
	}
	local := filepath.Join(f.videosDir(), film)
	if !d.has("-s " + tA + " push " + local + " " + deviceDir + "/" + film) {
		t.Errorf("no push to A: %v", d.calls)
	}
	if d.has("-s " + tB + " push") {
		t.Error("pushed to a headset that already has the file")
	}
	if n, ok := d.size(tA, film); !ok || n != 5 {
		t.Errorf("A holds %d %v", n, ok)
	}
	for _, c := range d.calls {
		if strings.Contains(c, "shell") && strings.Contains(c, local) {
			t.Errorf("the path on this computer reached a shell line: %s", c)
		}
	}
}

// A copy of another size (an interrupted one) is replaced.
func TestSendFileReplacesAPartialCopy(t *testing.T) {
	d := newDeviceFiles()
	f := newFilesFleet(t, d, map[string]string{film: "12345"}, hA)
	d.put(tA, film, 2)
	res, _ := f.SendFile(context.Background(), film)
	if n, _ := d.size(tA, film); !res[0].OK || n != 5 || !d.has("push") {
		t.Errorf("%+v size %d", res, n)
	}
}

func TestSendFileGoesToTheChosenHeadsetsOnly(t *testing.T) {
	d := newDeviceFiles()
	f := newFilesFleet(t, d, map[string]string{film: "12345"}, hA, hB)
	res, err := f.SendFile(context.Background(), film, "SB")
	if err != nil || len(res) != 1 || res[0].Name != "B" || !res[0].OK {
		t.Fatalf("%+v %v", res, err)
	}
	if d.has(tA) {
		t.Errorf("A was touched: %v", d.calls)
	}
}

func TestSendFileRefusesBadAndMissingNames(t *testing.T) {
	d := newDeviceFiles()
	f := newFilesFleet(t, d, map[string]string{film: "12345", "bad;name.mp4": "x"}, hA)
	for _, n := range []string{"bad;name.mp4", "a;rm -rf /.mp4", "../config.json", "../x.mp4", "$(x).mp4", "missing.mp4", "notes.txt"} {
		if res, err := f.SendFile(context.Background(), n); err == nil {
			t.Errorf("%q: accepted, %+v", n, res)
		}
	}
	if len(d.calls) != 0 {
		t.Errorf("adb was called: %v", d.calls)
	}
}

func TestSendFileReportsAFailedCopyPerHeadset(t *testing.T) {
	d := newDeviceFiles()
	d.push = func(ctx context.Context, tg string) (string, error) {
		if tg == tA {
			return "adb: error: failed to copy 'x' to 'y': remote No space left on device\n", errors.New("exit status 1")
		}
		return "", nil
	}
	f := newFilesFleet(t, d, map[string]string{film: "12345"}, hA, hB)
	res, _ := f.SendFile(context.Background(), film)
	if res[0].OK || !strings.HasPrefix(res[0].Message, "ההעתקה נכשלה: ") || !strings.Contains(res[0].Message, "No space left") {
		t.Errorf("A: %+v", res[0])
	}
	if !res[1].OK {
		t.Errorf("B: %+v", res[1])
	}
}

// Copying has its own, long, time limit: a push that outlasts the ordinary
// timeout still completes, and one that outlasts the push timeout is stopped.
func TestSendFileUsesThePushTimeout(t *testing.T) {
	d := newDeviceFiles()
	d.push = func(ctx context.Context, tg string) (string, error) {
		select {
		case <-time.After(1500 * time.Millisecond): // TimeoutSec is 1 in tests
			return "", nil
		case <-ctx.Done():
			return "", ctx.Err()
		}
	}
	f := newFilesFleet(t, d, map[string]string{film: "12345"}, hA)
	f.cfg.PushTimeoutSec = 30
	if res, _ := f.SendFile(context.Background(), film); !res[0].OK {
		t.Errorf("slow copy was cut off: %+v", res[0])
	}
	d.put(tA, film, 0)
	f.cfg.PushTimeoutSec = 1
	res, _ := f.SendFile(context.Background(), film)
	if res[0].OK || !strings.Contains(res[0].Message, "יותר מדי זמן") {
		t.Errorf("%+v", res[0])
	}
}

var filePlayWant = []string{
	`[ -f '/sdcard/Movies/VRControl/Ocean 360 (1).mp4' ] || echo "Error: the file is not on this headset - send it first"`,
	"setprop debug.oculus.guardian_pause 1",
	"input keyevent KEYCODE_WAKEUP",
	"am broadcast -a com.oculus.vrpowermanager.prox_close",
	"am start -a android.intent.action.VIEW -d file://'/sdcard/Movies/VRControl/Ocean 360 (1).mp4' -t video/mp4",
}

func TestPlayFileRunsTheTemplatedCommandsOnTheTargetedHeadsetsOnly(t *testing.T) {
	d := newDeviceFiles()
	f := newFilesFleet(t, d, nil, hA, hB)
	d.put(tA, film, 5)
	d.put(tB, film, 5)
	res, err := f.PlayFile(context.Background(), film, Target{Serials: []string{"SB"}})
	if err != nil || len(res) != 1 || res[0].Name != "B" || !res[0].OK || res[0].Message != "הקובץ הופעל" {
		t.Fatalf("%+v %v", res, err)
	}
	if got := d.shellCalls(tB); strings.Join(got, "\n") != strings.Join(filePlayWant, "\n") {
		t.Errorf("B got:\n%s", strings.Join(got, "\n"))
	}
	if len(d.shellCalls(tA)) != 0 {
		t.Errorf("A got %v", d.shellCalls(tA))
	}
	if f.Session().File != "" {
		t.Error("one headset changed what the fleet is showing")
	}
}

func TestPlayFileOnTheWholeFleetSetsTheSession(t *testing.T) {
	d := newDeviceFiles()
	f := newFilesFleet(t, d, nil, hA, hB)
	d.put(tA, film, 5)
	d.put(tB, film, 5)
	ctx := context.Background()
	f.AddApp(game, "g")
	f.LaunchApp(ctx, game, 30)
	res, _ := f.PlayFile(ctx, film, Target{})
	if len(res) != 2 || !res[0].OK || !res[1].OK {
		t.Fatalf("%+v", res)
	}
	if s := f.Session(); s.File != film || s.Package != "" || s.VideoID != "" {
		t.Errorf("%+v", s)
	}
	f.Play(ctx, vid) // a YouTube video takes the file's place
	if s := f.Session(); s.File != "" || s.VideoID != vid {
		t.Errorf("%+v", s)
	}
	f.PlayFile(ctx, film, Target{})
	f.StopFile(ctx, Target{Serials: []string{"SA"}}) // one headset only: the show goes on
	if f.Session().File != film {
		t.Error("stopping one headset cleared the file")
	}
	f.StopFile(ctx, Target{})
	if f.Session().File != "" {
		t.Error("file still marked after stop")
	}
}

func TestPlayFileDoesNotWakeAHeadsetThatLacksTheFile(t *testing.T) {
	d := newDeviceFiles()
	f := newFilesFleet(t, d, nil, hA, hB)
	d.put(tB, film, 5)
	res, _ := f.PlayFile(context.Background(), film, Target{})
	if res[0].OK || res[0].Message != "הקובץ לא נמצא במשקפת. שלח אותו למשקפות ונסה שוב" || !res[1].OK {
		t.Errorf("%+v", res)
	}
	if n := len(d.shellCalls(tA)); n != 1 {
		t.Errorf("A got %d shell calls, want only the check", n)
	}
}

func TestPlayFileRefusesNamesThatCouldLeaveTheQuotes(t *testing.T) {
	r := &fakeRunner{}
	f, _ := newTestFleet(t, r, hA)
	for _, n := range []string{"a;rm -rf /.mp4", "../x.mp4", "$(x).mp4", "a'b.mp4", `a"b.mp4`, "a`id`.mp4", "a\nb.mp4"} {
		if _, err := f.PlayFile(context.Background(), n, Target{}); err == nil {
			t.Errorf("played %q", n)
		}
		if _, err := f.DeleteFile(context.Background(), n); err == nil {
			t.Errorf("deleted %q", n)
		}
	}
	if len(r.calls) != 0 || f.Session().File != "" {
		t.Errorf("adb was called: %v", r.calls)
	}
}

func TestStopFileLeavesThePlayerAndTurnsTheScreenOff(t *testing.T) {
	r := &fakeRunner{}
	f, _ := newTestFleet(t, r, hA, hB)
	res := f.StopFile(context.Background(), Target{Serials: []string{"SA"}})
	if len(res) != 1 || !res[0].OK {
		t.Fatalf("%+v", res)
	}
	want := "input keyevent KEYCODE_HOME\ninput keyevent KEYCODE_SLEEP\nsetprop debug.oculus.guardian_pause 0"
	if got := strings.Join(r.shellCalls(tA), "\n"); got != want {
		t.Errorf("got:\n%s", got)
	}
	if r.has("force-stop") || len(r.shellCalls(tB)) != 0 {
		t.Errorf("%v", r.calls)
	}
}

func TestDeleteFileRemovesItFromTheHeadsetsNotFromTheComputer(t *testing.T) {
	d := newDeviceFiles()
	f := newFilesFleet(t, d, map[string]string{film: "12345"}, hA, hB)
	d.put(tA, film, 5)
	d.put(tB, film, 5)
	res, err := f.DeleteFile(context.Background(), film, "SA")
	if err != nil || len(res) != 1 || !res[0].OK {
		t.Fatalf("%+v %v", res, err)
	}
	if !d.has("-s " + tA + " shell rm -f '/sdcard/Movies/VRControl/Ocean 360 (1).mp4'") {
		t.Errorf("%v", d.calls)
	}
	if _, ok := d.size(tA, film); ok {
		t.Error("still on A")
	}
	if _, ok := d.size(tB, film); !ok {
		t.Error("removed from a headset that was not asked for")
	}
	if _, err := os.Stat(filepath.Join(f.videosDir(), film)); err != nil {
		t.Errorf("the copy on this computer is gone: %v", err)
	}
}

// While a file plays, the tile shows the playback of whatever app is in front.
func TestStatusReadsThePlayerOfAFile(t *testing.T) {
	player := "com.oculus.tv"
	r := &fakeRunner{handler: func(ctx context.Context, j string) (string, error) {
		switch {
		case j == "devices":
			return "List of devices attached\n10.0.0.1:5555\tdevice\n10.0.0.2:5555\tdevice\n", nil
		case strings.Contains(j, "dumpsys media_session") && strings.Contains(j, tA):
			return statusOut("  ResumedActivity: ActivityRecord{1 u0 "+player+"/.Main t9}",
				"      package="+player+"\n      state=PlaybackState {state=3, position=60000, buffered position=0, speed=1.0, updated=455000, actions=1}"), nil
		case strings.Contains(j, "dumpsys media_session"):
			return statusOut("  ResumedActivity: ActivityRecord{1 u0 com.oculus.vrshell/.Home t9}", "0 sessions"), nil
		}
		return "", nil
	}}
	f, _ := newTestFleet(t, r, hA, hB)
	ctx := context.Background()
	if st := f.Status(ctx); st[0].Viewing != "closed" {
		t.Fatalf("before: %q", st[0].Viewing)
	}
	f.PlayFile(ctx, film, Target{})
	st := f.Status(ctx)
	if st[0].Viewing != "playing" || st[0].PositionSec < 60 || st[1].Viewing != "closed" {
		t.Errorf("A=%q %d B=%q", st[0].Viewing, st[0].PositionSec, st[1].Viewing)
	}
	f.StopFile(ctx, Target{})
	if st := f.Status(ctx); st[0].Viewing != "closed" {
		t.Errorf("after stop: %q", st[0].Viewing)
	}
}

func TestFilesEndpoints(t *testing.T) {
	d := newDeviceFiles()
	f := newFilesFleet(t, d, map[string]string{film: "12345", "bad;name.mp4": "x"}, hA, hB)
	h := NewServer(f, 8765)
	js := "application/json"

	w := do(h, "GET", "/api/files", "", okHost, "")
	var fl FileList
	if json.Unmarshal(w.Body.Bytes(), &fl); w.Code != 200 || fl.Dir != f.videosDir() || len(fl.Files) != 2 || len(fl.Headsets) != 2 {
		t.Fatalf("%d %s", w.Code, w.Body)
	}

	for _, n := range []string{"bad;name.mp4", "a;rm -rf /.mp4", "../x.mp4", "$(x).mp4", "a'b.mp4", "a`id`.mp4"} {
		body, _ := json.Marshal(map[string]string{"name": n})
		for _, p := range []string{"/api/files/send", "/api/files/play"} {
			if w := do(h, "POST", p, string(body), okHost, js); w.Code != 400 {
				t.Errorf("%s %q: %d", p, n, w.Code)
			}
		}
		if w := do(h, "DELETE", "/api/files/"+url.PathEscape(n), "{}", okHost, js); w.Code != 400 && w.Code != 404 {
			t.Errorf("delete %q: %d", n, w.Code)
		}
	}
	if len(d.calls) != 2 { // only the two listings
		t.Fatalf("adb was called for a refused name: %v", d.calls)
	}

	send := `{"name":"` + film + `","serials":["SB"]}`
	if w := do(h, "POST", "/api/files/send", send, okHost, js); w.Code != 200 || strings.Count(w.Body.String(), `"name"`) != 1 || d.has(tA+" push") {
		t.Errorf("send: %d %s", w.Code, w.Body)
	}
	if w := do(h, "POST", "/api/files/send", `{"name":"missing.mp4"}`, okHost, js); w.Code != 400 {
		t.Errorf("missing file: %d", w.Code)
	}
	w = do(h, "GET", "/api/files", "", okHost, "")
	json.Unmarshal(w.Body.Bytes(), &fl)
	for _, fi := range fl.Files {
		if fi.Name == film && strings.Join(fi.On, ",") != "SB" {
			t.Errorf("%+v", fi)
		}
	}
	if w := do(h, "POST", "/api/files/play", send, okHost, js); w.Code != 200 || !d.has(tB+" shell am start -a android.intent.action.VIEW") || d.has(tA+" shell") && len(d.shellCalls(tA)) > 2 {
		t.Errorf("play: %d %s", w.Code, w.Body)
	}
	if w := do(h, "POST", "/api/files/stop", `{"serials":["SB"]}`, okHost, js); w.Code != 200 || !d.has(tB+" shell input keyevent KEYCODE_HOME") {
		t.Errorf("stop: %d %s", w.Code, w.Body)
	}
	if w := do(h, "DELETE", "/api/files/"+url.PathEscape(film)+"?serials=SB", "{}", okHost, js); w.Code != 200 || !d.has(tB+" shell rm -f ") {
		t.Errorf("delete: %d %s", w.Code, w.Body)
	}
	if _, ok := d.size(tB, film); ok {
		t.Error("still on B")
	}
	// A form post cannot start a copy.
	if w := do(h, "POST", "/api/files/send", send, okHost, "text/plain"); w.Code != 415 {
		t.Errorf("form post: %d", w.Code)
	}
}

func TestFileEndpointsNeedHeadsets(t *testing.T) {
	h := newTestServer(t, &fakeRunner{})
	if w := do(h, "POST", "/api/files/play", `{"name":"a.mp4"}`, okHost, "application/json"); w.Code != 400 {
		t.Errorf("%d %s", w.Code, w.Body)
	}
}
