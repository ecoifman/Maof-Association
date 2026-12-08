package main

import (
	"context"
	"encoding/json"
	"image/color"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func newTestServer(t *testing.T, r *fakeRunner, hs ...Headset) http.Handler {
	t.Helper()
	f, _ := newTestFleet(t, r, hs...)
	return NewServer(f, 8765)
}

func do(h http.Handler, method, path, body, host, ctype string) *httptest.ResponseRecorder {
	req := httptest.NewRequest(method, path, strings.NewReader(body))
	req.Host = host
	if ctype != "" {
		req.Header.Set("Content-Type", ctype)
	}
	w := httptest.NewRecorder()
	h.ServeHTTP(w, req)
	return w
}

const okHost = "127.0.0.1:8765"

func TestPlayBadURLReturns400AndSendsNothing(t *testing.T) {
	r := &fakeRunner{}
	h := newTestServer(t, r, hA)
	w := do(h, "POST", "/api/play", `{"url":"https://vimeo.com/1"}`, okHost, "application/json")
	if w.Code != 400 {
		t.Fatalf("code %d", w.Code)
	}
	var e struct{ Error string }
	json.Unmarshal(w.Body.Bytes(), &e)
	if e.Error == "" {
		t.Errorf("no error message: %s", w.Body)
	}
	if len(r.calls) != 0 {
		t.Errorf("adb was called: %v", r.calls)
	}
}

func TestPlayGoodURL(t *testing.T) {
	r := &fakeRunner{}
	h := newTestServer(t, r, hA, hB)
	w := do(h, "POST", "/api/play", `{"url":"https://youtu.be/dwHBpykTloY?si=x"}`, okHost, "application/json")
	if w.Code != 200 {
		t.Fatalf("code %d: %s", w.Code, w.Body)
	}
	var res []Result
	json.Unmarshal(w.Body.Bytes(), &res)
	if len(res) != 2 || !res[0].OK {
		t.Errorf("results: %s", w.Body)
	}
	if !r.has("watch?v=dwHBpykTloY") {
		t.Error("video was not sent")
	}
}

func TestPlayWithNoHeadsetsIsAnError(t *testing.T) {
	h := newTestServer(t, &fakeRunner{})
	w := do(h, "POST", "/api/play", `{"url":"dwHBpykTloY"}`, okHost, "application/json")
	if w.Code != 400 {
		t.Errorf("code %d: %s", w.Code, w.Body)
	}
}

func TestStatusJSONShape(t *testing.T) {
	h := newTestServer(t, &fakeRunner{}, hA)
	w := do(h, "GET", "/api/status", "", okHost, "")
	if w.Code != 200 {
		t.Fatalf("code %d", w.Code)
	}
	var st []map[string]any
	if err := json.Unmarshal(w.Body.Bytes(), &st); err != nil || len(st) != 1 {
		t.Fatalf("body %s", w.Body)
	}
	for _, k := range []string{"name", "serial", "ip", "connected", "battery"} {
		if _, ok := st[0][k]; !ok {
			t.Errorf("missing key %q in %v", k, st[0])
		}
	}
}

func TestStatusEmptyIsArrayNotNull(t *testing.T) {
	h := newTestServer(t, &fakeRunner{})
	w := do(h, "GET", "/api/status", "", okHost, "")
	if strings.TrimSpace(w.Body.String()) != "[]" {
		t.Errorf("body %q", w.Body)
	}
}

func TestRejectsForeignHost(t *testing.T) {
	h := newTestServer(t, &fakeRunner{}, hA)
	for _, host := range []string{"evil.com", "127.0.0.1:9999", "192.168.1.5:8765"} {
		if w := do(h, "GET", "/api/status", "", host, ""); w.Code != 403 {
			t.Errorf("host %s: code %d", host, w.Code)
		}
	}
	if w := do(h, "GET", "/api/status", "", "localhost:8765", ""); w.Code != 200 {
		t.Errorf("localhost: code %d", w.Code)
	}
}

func TestRejectsFormPost(t *testing.T) {
	r := &fakeRunner{}
	h := newTestServer(t, r, hA)
	w := do(h, "POST", "/api/stop", "", okHost, "application/x-www-form-urlencoded")
	if w.Code != 415 {
		t.Errorf("code %d", w.Code)
	}
	if len(r.calls) != 0 {
		t.Errorf("adb was called: %v", r.calls)
	}
}

func TestRemoveHeadset(t *testing.T) {
	h := newTestServer(t, &fakeRunner{}, hA, hB)
	if w := do(h, "DELETE", "/api/headsets/SA", "", okHost, "application/json"); w.Code != 200 {
		t.Fatalf("code %d: %s", w.Code, w.Body)
	}
	w := do(h, "GET", "/api/status", "", okHost, "")
	if strings.Contains(w.Body.String(), `"SA"`) {
		t.Errorf("still listed: %s", w.Body)
	}
}

func TestAddHeadsetErrorIsReported(t *testing.T) {
	h := newTestServer(t, &fakeRunner{handler: usbHandler("", "")})
	w := do(h, "POST", "/api/headsets", `{"name":""}`, okHost, "application/json")
	if w.Code != 400 || !strings.Contains(w.Body.String(), "כבל") {
		t.Errorf("code %d body %s", w.Code, w.Body)
	}
}

func TestServesPage(t *testing.T) {
	h := newTestServer(t, &fakeRunner{})
	w := do(h, "GET", "/", "", okHost, "")
	if w.Code != 200 || !strings.Contains(w.Body.String(), `dir="rtl"`) || !strings.Contains(w.Body.String(), "הפעל") {
		t.Errorf("code %d", w.Code)
	}
}

func TestRestartEndpoint(t *testing.T) {
	r := &fakeRunner{}
	h := newTestServer(t, r, hA)
	w := do(h, "POST", "/api/restart", `{"url":"https://youtu.be/dwHBpykTloY"}`, okHost, "application/json")
	if w.Code != 200 || !r.has("am force-stop") || !r.has("watch?v=dwHBpykTloY") {
		t.Errorf("code %d body %s calls %v", w.Code, w.Body, r.calls)
	}
	if w := do(h, "POST", "/api/restart", `{"url":"nope"}`, okHost, "application/json"); w.Code != 400 {
		t.Errorf("bad link: code %d", w.Code)
	}
}

func TestScreenEndpoint(t *testing.T) {
	src := testPNG(64, 48, func(x, y int) color.Color { return color.RGBA{9, 9, 9, 255} })
	r := &fakeRunner{handler: func(ctx context.Context, j string) (string, error) {
		if strings.Contains(j, "screencap") {
			return src, nil
		}
		return "", nil
	}}
	h := newTestServer(t, r, hA)
	w := do(h, "GET", "/api/screen/SA", "", okHost, "")
	if w.Code != 200 || w.Header().Get("Content-Type") != "image/jpeg" || w.Body.Len() == 0 {
		t.Errorf("code %d type %q len %d", w.Code, w.Header().Get("Content-Type"), w.Body.Len())
	}
	if w := do(h, "GET", "/api/screen/unknown", "", okHost, ""); w.Code != 404 {
		t.Errorf("unknown serial: code %d", w.Code)
	}
}
