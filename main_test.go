package main

import (
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestIsOurPage(t *testing.T) {
	f, _ := newTestFleet(t, &fakeRunner{})
	inner := NewServer(f, 8765)
	ours := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		r.Host = "127.0.0.1:8765"
		inner.ServeHTTP(w, r)
	}))
	defer ours.Close()
	other := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { w.Write([]byte("<html>some other app</html>")) }))
	defer other.Close()
	if !isOurPage(ours.URL + "/") {
		t.Error("our own page not recognised")
	}
	if isOurPage(other.URL + "/") {
		t.Error("another program's page mistaken for ours")
	}
	if isOurPage("http://127.0.0.1:1/") {
		t.Error("unreachable address reported as ours")
	}
}
