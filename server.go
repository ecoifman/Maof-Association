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
	s.start(w, r, s.f.Play)
}

func (s *server) restart(w http.ResponseWriter, r *http.Request) {
	s.start(w, r, s.f.Restart)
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

func (s *server) start(w http.ResponseWriter, r *http.Request, action func(context.Context, string, ...string) []Result) {
	var body struct {
		URL     string   `json:"url"`
		Serials []string `json:"serials"`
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
		writeErr(w, http.StatusBadRequest, "עדיין לא נוספו משקפות. חבר משקפת בכבל ולחץ \"הוסף משקפת\"")
		return
	}
	s.op.Lock()
	defer s.op.Unlock()
	writeJSON(w, http.StatusOK, action(r.Context(), id, cleanSerials(body.Serials)...))
}

func (s *server) stop(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Serials []string `json:"serials"`
	}
	json.NewDecoder(http.MaxBytesReader(w, r.Body, 4096)).Decode(&body)
	s.op.Lock()
	defer s.op.Unlock()
	writeJSON(w, http.StatusOK, s.f.Stop(r.Context(), cleanSerials(body.Serials)...))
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
		Package string   `json:"package"`
		Minutes int      `json:"minutes"`
		Serials []string `json:"serials"`
	}
	json.NewDecoder(http.MaxBytesReader(w, r.Body, 4096)).Decode(&body)
	if body.Minutes < 0 || body.Minutes > 600 {
		writeErr(w, http.StatusBadRequest, "משך ההפעלה צריך להיות בין 1 ל-600 דקות, או ריק לזמן בלתי מוגבל")
		return
	}
	if s.f.Count() == 0 {
		writeErr(w, http.StatusBadRequest, "עדיין לא נוספו משקפות. חבר משקפת בכבל ולחץ \"הוסף משקפת\"")
		return
	}
	s.op.Lock()
	defer s.op.Unlock()
	res, err := s.f.LaunchApp(r.Context(), body.Package, body.Minutes, cleanSerials(body.Serials)...)
	if err != nil {
		writeErr(w, http.StatusBadRequest, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, res)
}

func (s *server) stopApp(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Serials []string `json:"serials"`
	}
	json.NewDecoder(http.MaxBytesReader(w, r.Body, 4096)).Decode(&body)
	s.op.Lock()
	defer s.op.Unlock()
	writeJSON(w, http.StatusOK, s.f.StopApp(r.Context(), cleanSerials(body.Serials)...))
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
