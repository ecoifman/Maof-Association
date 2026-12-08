package main

import (
	"context"
	"embed"
	"encoding/json"
	"errors"
	"fmt"
	"mime"
	"net/http"
	"sync"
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

func (s *server) start(w http.ResponseWriter, r *http.Request, action func(context.Context, string) []Result) {
	var body struct {
		URL string `json:"url"`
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
	writeJSON(w, http.StatusOK, action(r.Context(), id))
}

func (s *server) stop(w http.ResponseWriter, r *http.Request) {
	s.op.Lock()
	defer s.op.Unlock()
	writeJSON(w, http.StatusOK, s.f.Stop(r.Context()))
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
