package main

import (
	"encoding/json"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"time"
)

func (s *server) playerPage(w http.ResponseWriter, r *http.Request) {
	b, _ := playerFS.ReadFile("web/player.html")
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	w.Write(b)
}

// mediaType is the content type of a video file by its extension.
func mediaType(name string) string {
	switch strings.ToLower(filepath.Ext(name)) {
	case ".mp4":
		return "video/mp4"
	case ".webm":
		return "video/webm"
	case ".mkv":
		return "video/x-matroska"
	case ".mov":
		return "video/quicktime"
	}
	return "application/octet-stream"
}

// media serves a file of the videos folder to the player pages, in ranges.
// Only a validated name is looked up, so nothing outside the folder is read.
func (s *server) media(w http.ResponseWriter, r *http.Request) {
	name := r.PathValue("name")
	if !validFileName(name) {
		writeErr(w, http.StatusBadRequest, errBadFileName.Error())
		return
	}
	file, err := os.Open(filepath.Join(s.f.videosDir(), name))
	if err != nil {
		writeErr(w, http.StatusNotFound, "הקובץ לא נמצא בתיקייה videos במחשב")
		return
	}
	defer file.Close()
	info, err := file.Stat()
	if err != nil || !info.Mode().IsRegular() {
		writeErr(w, http.StatusNotFound, "הקובץ לא נמצא בתיקייה videos במחשב")
		return
	}
	w.Header().Set("Content-Type", mediaType(name))
	http.ServeContent(w, r, "", info.ModTime(), file)
}

// playerEvents is the stream of commands to one headset's page.
func (s *server) playerEvents(w http.ResponseWriter, r *http.Request) {
	token := r.URL.Query().Get("t")
	ch, ok := s.f.playerConnect(token)
	if !ok {
		writeErr(w, http.StatusForbidden, "גישה נדחתה")
		return
	}
	defer s.f.playerDisconnect(token, ch)
	w.Header().Set("Content-Type", "text/event-stream")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(http.StatusOK)
	rc := http.NewResponseController(w)
	rc.Flush()
	ping := time.NewTicker(15 * time.Second)
	defer ping.Stop()
	for {
		select {
		case msg, open := <-ch:
			if !open { // another page took this headset's place
				return
			}
			if _, err := w.Write(msg); err != nil {
				return
			}
		case <-ping.C:
			if _, err := w.Write([]byte(": ping\n\n")); err != nil {
				return
			}
		case <-r.Context().Done():
			return
		}
		if rc.Flush() != nil {
			return
		}
	}
}

// playerTime lets a page measure how far its clock is from this computer's.
func (s *server) playerTime(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, http.StatusOK, map[string]int64{"now": time.Now().UnixMilli()})
}

func (s *server) playerReport(w http.ResponseWriter, r *http.Request) {
	var rep PlayerReport
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 4096)).Decode(&rep); err != nil {
		writeErr(w, http.StatusBadRequest, "בקשה לא תקינה")
		return
	}
	ref, ok := s.f.Report(rep)
	if !ok {
		writeErr(w, http.StatusForbidden, "גישה נדחתה")
		return
	}
	writeJSON(w, http.StatusOK, ref)
}

func (s *server) playerState(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, http.StatusOK, s.f.PlayerState())
}

func (s *server) playerPlay(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Name   string `json:"name"`
		Layout string `json:"layout"`
		targetBody
	}
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 4096)).Decode(&body); err != nil {
		writeErr(w, http.StatusBadRequest, "בקשה לא תקינה")
		return
	}
	if !validFileName(body.Name) {
		writeErr(w, http.StatusBadRequest, errBadFileName.Error())
		return
	}
	if body.Layout != "" && !validLayout(body.Layout) {
		writeErr(w, http.StatusBadRequest, errBadLayout.Error())
		return
	}
	if s.f.Count() == 0 {
		writeErr(w, http.StatusBadRequest, msgNoHeadsets)
		return
	}
	s.op.Lock()
	defer s.op.Unlock()
	res, err := s.f.PlayerPlay(r.Context(), body.Name, body.Layout, body.target())
	s.results(w, res, err)
}

// results answers with the per-headset outcome, or with why nothing was done.
func (s *server) results(w http.ResponseWriter, res []Result, err error) {
	if err != nil {
		writeErr(w, http.StatusBadRequest, err.Error())
		return
	}
	if res == nil {
		res = []Result{}
	}
	writeJSON(w, http.StatusOK, res)
}

func (s *server) playerPause(w http.ResponseWriter, r *http.Request) {
	var body targetBody
	json.NewDecoder(http.MaxBytesReader(w, r.Body, 4096)).Decode(&body)
	s.op.Lock()
	defer s.op.Unlock()
	res, err := s.f.PlayerPause(body.target())
	s.results(w, res, err)
}

func (s *server) playerResume(w http.ResponseWriter, r *http.Request) {
	var body targetBody
	json.NewDecoder(http.MaxBytesReader(w, r.Body, 4096)).Decode(&body)
	s.op.Lock()
	defer s.op.Unlock()
	res, err := s.f.PlayerResume(body.target())
	s.results(w, res, err)
}

func (s *server) playerRestart(w http.ResponseWriter, r *http.Request) {
	var body targetBody
	json.NewDecoder(http.MaxBytesReader(w, r.Body, 4096)).Decode(&body)
	s.op.Lock()
	defer s.op.Unlock()
	res, err := s.f.PlayerRestart(r.Context(), body.target())
	s.results(w, res, err)
}

func (s *server) playerStop(w http.ResponseWriter, r *http.Request) {
	var body targetBody
	json.NewDecoder(http.MaxBytesReader(w, r.Body, 4096)).Decode(&body)
	s.op.Lock()
	defer s.op.Unlock()
	s.results(w, s.f.PlayerStop(r.Context(), body.target()), nil)
}

func (s *server) playerLook(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Yaw   *float64 `json:"yaw"`
		Pitch *float64 `json:"pitch"`
		Clear bool     `json:"clear"`
		targetBody
	}
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 4096)).Decode(&body); err != nil {
		writeErr(w, http.StatusBadRequest, "בקשה לא תקינה")
		return
	}
	var look *lookAt
	if !body.Clear {
		if body.Yaw == nil || body.Pitch == nil || *body.Yaw < -180 || *body.Yaw > 180 || *body.Pitch < -90 || *body.Pitch > 90 {
			writeErr(w, http.StatusBadRequest, "כיוון המבט לא תקין")
			return
		}
		look = &lookAt{Yaw: *body.Yaw, Pitch: *body.Pitch}
	}
	s.op.Lock()
	defer s.op.Unlock()
	res, err := s.f.PlayerLook(body.target(), look)
	s.results(w, res, err)
}
