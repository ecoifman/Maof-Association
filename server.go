package main

import (
	"context"
	"embed"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"mime"
	"net/http"
	"net/url"
	"strings"
	"sync"
	"time"
)

//go:embed web/index.html
var webFS embed.FS

// The VR Control player: the page a headset's browser opens.
//
//go:embed web/player.html
var playerFS embed.FS

// pageMarker identifies our control page to a second copy of the program.
const pageMarker = `name="app" content="vr-control"`

type server struct {
	f    *Fleet
	port int
	op   sync.Mutex // one Play/Stop/Add at a time
}

// NewServer returns the local control page and its JSON API.
func NewServer(f *Fleet, port int) http.Handler {
	s := &server{f: f, port: port}
	mux := http.NewServeMux()
	mux.HandleFunc("GET /{$}", s.page)
	mux.HandleFunc("GET /api/status", s.status)
	mux.HandleFunc("POST /api/play", s.play)
	mux.HandleFunc("POST /api/restart", s.restart)
	mux.HandleFunc("POST /api/stop", s.stop)
	mux.HandleFunc("POST /api/release", s.release)
	mux.HandleFunc("GET /api/playlist", s.playlist)
	mux.HandleFunc("POST /api/playlist", s.addVideo)
	mux.HandleFunc("DELETE /api/playlist/{id}", s.removeVideo)
	mux.HandleFunc("GET /api/apps", s.apps)
	mux.HandleFunc("POST /api/apps", s.addApp)
	mux.HandleFunc("DELETE /api/apps/{pkg}", s.removeApp)
	mux.HandleFunc("POST /api/apps/launch", s.launchApp)
	mux.HandleFunc("POST /api/apps/stop", s.stopApp)
	mux.HandleFunc("GET /api/screen/{serial}", s.screen)
	mux.HandleFunc("POST /api/headsets", s.add)
	mux.HandleFunc("DELETE /api/headsets/{serial}", s.remove)
	mux.HandleFunc("PUT /api/headsets/{serial}/group", s.setGroup)
	mux.HandleFunc("GET /api/files", s.files)
	mux.HandleFunc("POST /api/files/send", s.sendFile)
	mux.HandleFunc("POST /api/files/play", s.playFile)
	mux.HandleFunc("POST /api/files/stop", s.stopFile)
	mux.HandleFunc("DELETE /api/files/{name}", s.deleteFile)
	mux.HandleFunc("GET /player", s.playerPage)
	mux.HandleFunc("GET /media/{name}", s.media)
	mux.HandleFunc("GET /api/player/events", s.playerEvents)
	mux.HandleFunc("GET /api/player/time", s.playerTime)
	mux.HandleFunc("POST /api/player/report", s.playerReport)
	mux.HandleFunc("GET /api/player/state", s.playerState)
	mux.HandleFunc("POST /api/player/play", s.playerPlay)
	mux.HandleFunc("POST /api/player/pause", s.playerPause)
	mux.HandleFunc("POST /api/player/resume", s.playerResume)
	mux.HandleFunc("POST /api/player/restart", s.playerRestart)
	mux.HandleFunc("POST /api/player/stop", s.playerStop)
	mux.HandleFunc("POST /api/player/look", s.playerLook)
	return s.guard(mux)
}

// guard keeps other web pages and other machines from driving the headsets:
// the Host must be this local server, and state-changing requests must be
// JSON (which a cross-site form cannot send without a preflight).
func (s *server) guard(next http.Handler) http.Handler {
	allowed := map[string]bool{
		fmt.Sprintf("127.0.0.1:%d", s.port): true,
		fmt.Sprintf("localhost:%d", s.port): true,
	}
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if !allowed[r.Host] {
			writeErr(w, http.StatusForbidden, "גישה נדחתה")
			return
		}
		if r.Method != http.MethodGet {
			mt, _, _ := mime.ParseMediaType(r.Header.Get("Content-Type"))
			if mt != "application/json" {
				writeErr(w, http.StatusUnsupportedMediaType, "בקשה לא נתמכת")
				return
			}
		}
		next.ServeHTTP(w, r)
	})
}

func writeJSON(w http.ResponseWriter, code int, v any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(code)
	json.NewEncoder(w).Encode(v)
}

func writeErr(w http.ResponseWriter, code int, msg string) {
	writeJSON(w, code, map[string]string{"error": msg})
}

func (s *server) page(w http.ResponseWriter, r *http.Request) {
	b, _ := webFS.ReadFile("web/index.html")
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	w.Write(b)
}

func (s *server) status(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, http.StatusOK, s.f.Status(r.Context()))
}

func (s *server) play(w http.ResponseWriter, r *http.Request) {
	s.start(w, r, s.f.play)
}

func (s *server) restart(w http.ResponseWriter, r *http.Request) {
	s.start(w, r, s.f.restart)
}

func (s *server) screen(w http.ResponseWriter, r *http.Request) {
	img, err := s.f.Screenshot(r.Context(), r.PathValue("serial"))
	if errors.Is(err, errUnknownHeadset) {
		writeErr(w, http.StatusNotFound, err.Error())
		return
	}
	if err != nil {
		writeErr(w, http.StatusBadGateway, err.Error())
		return
	}
	w.Header().Set("Content-Type", "image/jpeg")
	w.Header().Set("Cache-Control", "no-store")
	w.Write(img)
}

// cleanSerials drops anything that is not a registered-looking serial.
func cleanSerials(in []string) []string {
	var out []string
	for _, s := range in {
		if s != "" && len(s) <= 64 {
			out = append(out, s)
		}
	}
	return out
}

// targetBody is the part of a request that says which headsets it is for:
// serials alone for single headsets, serials with the name of their group
// when the group was chosen as the audience on the page.
type targetBody struct {
	Serials []string `json:"serials"`
	Group   string   `json:"group"`
}

func (b targetBody) target() Target {
	t := Target{Serials: cleanSerials(b.Serials)}
	if g := strings.TrimSpace(b.Group); len(t.Serials) > 0 && len([]rune(g)) <= 40 {
		t.Group = g
	}
	return t
}

const msgNoHeadsets = "עדיין לא נוספו משקפות. חבר משקפת בכבל ולחץ \"הוסף משקפת\""

func (s *server) start(w http.ResponseWriter, r *http.Request, action func(context.Context, string, Target) []Result) {
	var body struct {
		URL string `json:"url"`
		targetBody
	}
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 4096)).Decode(&body); err != nil {
		writeErr(w, http.StatusBadRequest, "בקשה לא תקינה")
		return
	}
	id, err := ExtractVideoID(body.URL)
	if err != nil {
		writeErr(w, http.StatusBadRequest, err.Error())
		return
	}
	if s.f.Count() == 0 {
		writeErr(w, http.StatusBadRequest, msgNoHeadsets)
		return
	}
	s.op.Lock()
	defer s.op.Unlock()
	writeJSON(w, http.StatusOK, action(r.Context(), id, body.target()))
}

func (s *server) stop(w http.ResponseWriter, r *http.Request) {
	var body targetBody
	json.NewDecoder(http.MaxBytesReader(w, r.Body, 4096)).Decode(&body)
	s.op.Lock()
	defer s.op.Unlock()
	writeJSON(w, http.StatusOK, s.f.stop(r.Context(), body.target()))
}

func (s *server) setGroup(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Group string `json:"group"`
	}
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 4096)).Decode(&body); err != nil {
		writeErr(w, http.StatusBadRequest, "בקשה לא תקינה")
		return
	}
	h, err := s.f.SetGroup(r.PathValue("serial"), body.Group)
	if errors.Is(err, errUnknownHeadset) {
		writeErr(w, http.StatusNotFound, err.Error())
		return
	}
	if err != nil {
		writeErr(w, http.StatusBadRequest, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, h)
}

func (s *server) files(w http.ResponseWriter, r *http.Request) {
	fl, err := s.f.Files(r.Context())
	if err != nil {
		writeErr(w, http.StatusInternalServerError, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, fl)
}

// fileBody is a request about one file of the videos folder.
type fileBody struct {
	Name string `json:"name"`
	targetBody
}

// fileRequest reads a request about a file and refuses it when there is
// nothing to act on.
func (s *server) fileRequest(w http.ResponseWriter, r *http.Request) (fileBody, bool) {
	var body fileBody
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 4096)).Decode(&body); err != nil {
		writeErr(w, http.StatusBadRequest, "בקשה לא תקינה")
		return body, false
	}
	if !validFileName(body.Name) {
		writeErr(w, http.StatusBadRequest, errBadFileName.Error())
		return body, false
	}
	if s.f.Count() == 0 {
		writeErr(w, http.StatusBadRequest, msgNoHeadsets)
		return body, false
	}
	return body, true
}

func (s *server) sendFile(w http.ResponseWriter, r *http.Request) {
	body, ok := s.fileRequest(w, r)
	if !ok {
		return
	}
	s.op.Lock()
	defer s.op.Unlock()
	res, err := s.f.SendFile(r.Context(), body.Name, body.target().Serials...)
	if err != nil {
		writeErr(w, http.StatusBadRequest, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, res)
}

func (s *server) playFile(w http.ResponseWriter, r *http.Request) {
	body, ok := s.fileRequest(w, r)
	if !ok {
		return
	}
	s.op.Lock()
	defer s.op.Unlock()
	res, err := s.f.PlayFile(r.Context(), body.Name, body.target())
	if err != nil {
		writeErr(w, http.StatusBadRequest, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, res)
}

func (s *server) stopFile(w http.ResponseWriter, r *http.Request) {
	var body targetBody
	json.NewDecoder(http.MaxBytesReader(w, r.Body, 4096)).Decode(&body)
	s.op.Lock()
	defer s.op.Unlock()
	writeJSON(w, http.StatusOK, s.f.StopFile(r.Context(), body.target()))
}

func (s *server) deleteFile(w http.ResponseWriter, r *http.Request) {
	name := r.PathValue("name")
	if !validFileName(name) {
		writeErr(w, http.StatusBadRequest, errBadFileName.Error())
		return
	}
	var serials []string
	if q := r.URL.Query().Get("serials"); q != "" {
		serials = cleanSerials(strings.Split(q, ","))
	}
	s.op.Lock()
	defer s.op.Unlock()
	res, err := s.f.DeleteFile(r.Context(), name, serials...)
	if err != nil {
		writeErr(w, http.StatusBadRequest, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, res)
}

func (s *server) add(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Name string `json:"name"`
	}
	json.NewDecoder(http.MaxBytesReader(w, r.Body, 4096)).Decode(&body)
	if len([]rune(body.Name)) > 40 {
		writeErr(w, http.StatusBadRequest, "השם ארוך מדי")
		return
	}
	s.op.Lock()
	defer s.op.Unlock()
	h, err := s.f.AddUSB(r.Context(), body.Name)
	if err != nil {
		writeErr(w, http.StatusBadRequest, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, h)
}

func (s *server) remove(w http.ResponseWriter, r *http.Request) {
	if err := s.f.Remove(r.PathValue("serial")); err != nil {
		writeErr(w, http.StatusNotFound, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

func (s *server) release(w http.ResponseWriter, r *http.Request) {
	s.op.Lock()
	defer s.op.Unlock()
	writeJSON(w, http.StatusOK, s.f.Release(r.Context()))
}

func (s *server) playlist(w http.ResponseWriter, r *http.Request) {
	list := s.f.Playlist()
	if list == nil {
		list = []Video{}
	}
	writeJSON(w, http.StatusOK, list)
}

func (s *server) addVideo(w http.ResponseWriter, r *http.Request) {
	var body struct {
		URL  string `json:"url"`
		Name string `json:"name"`
	}
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 4096)).Decode(&body); err != nil {
		writeErr(w, http.StatusBadRequest, "בקשה לא תקינה")
		return
	}
	id, err := ExtractVideoID(body.URL)
	if err != nil {
		writeErr(w, http.StatusBadRequest, err.Error())
		return
	}
	name := strings.TrimSpace(body.Name)
	if name == "" {
		name = titleLookup(r.Context(), id)
	}
	if r := []rune(name); len(r) > 80 {
		name = string(r[:80])
	}
	v, err := s.f.AddVideo(id, name)
	if err != nil {
		writeErr(w, http.StatusBadRequest, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, v)
}

func (s *server) removeVideo(w http.ResponseWriter, r *http.Request) {
	if err := s.f.RemoveVideo(r.PathValue("id")); err != nil {
		writeErr(w, http.StatusNotFound, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

func (s *server) apps(w http.ResponseWriter, r *http.Request) {
	body := map[string]any{"apps": s.f.Apps(), "session": s.f.Session()}
	if r.URL.Query().Get("installed") != "0" {
		body["installed"] = s.f.InstalledApps(r.Context())
	}
	writeJSON(w, http.StatusOK, body)
}

func (s *server) addApp(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Package string `json:"package"`
		Name    string `json:"name"`
	}
	json.NewDecoder(http.MaxBytesReader(w, r.Body, 4096)).Decode(&body)
	if n := []rune(body.Name); len(n) > 80 {
		body.Name = string(n[:80])
	}
	a, err := s.f.AddApp(body.Package, body.Name)
	if err != nil {
		writeErr(w, http.StatusBadRequest, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, a)
}

func (s *server) removeApp(w http.ResponseWriter, r *http.Request) {
	if err := s.f.RemoveApp(r.PathValue("pkg")); err != nil {
		writeErr(w, http.StatusNotFound, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

func (s *server) launchApp(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Package string `json:"package"`
		Minutes int    `json:"minutes"`
		targetBody
	}
	json.NewDecoder(http.MaxBytesReader(w, r.Body, 4096)).Decode(&body)
	if body.Minutes < 0 || body.Minutes > 600 {
		writeErr(w, http.StatusBadRequest, "משך ההפעלה צריך להיות בין 1 ל-600 דקות, או ריק לזמן בלתי מוגבל")
		return
	}
	if s.f.Count() == 0 {
		writeErr(w, http.StatusBadRequest, msgNoHeadsets)
		return
	}
	s.op.Lock()
	defer s.op.Unlock()
	res, err := s.f.launchApp(r.Context(), body.Package, body.Minutes, body.target())
	if err != nil {
		writeErr(w, http.StatusBadRequest, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, res)
}

func (s *server) stopApp(w http.ResponseWriter, r *http.Request) {
	var body targetBody
	json.NewDecoder(http.MaxBytesReader(w, r.Body, 4096)).Decode(&body)
	s.op.Lock()
	defer s.op.Unlock()
	writeJSON(w, http.StatusOK, s.f.stopApp(r.Context(), body.target()))
}

// titleLookup asks YouTube for a video's title; empty when it cannot.
var titleLookup = fetchTitle

func fetchTitle(ctx context.Context, id string) string {
	ctx, cancel := context.WithTimeout(ctx, 4*time.Second)
	defer cancel()
	u := "https://www.youtube.com/oembed?format=json&url=" + url.QueryEscape("https://www.youtube.com/watch?v="+id)
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, u, nil)
	if err != nil {
		return ""
	}
	res, err := http.DefaultClient.Do(req)
	if err != nil {
		return ""
	}
	defer res.Body.Close()
	if res.StatusCode != http.StatusOK {
		return ""
	}
	var meta struct {
		Title string `json:"title"`
	}
	if json.NewDecoder(io.LimitReader(res.Body, 1<<16)).Decode(&meta) != nil {
		return ""
	}
	return strings.TrimSpace(meta.Title)
}
