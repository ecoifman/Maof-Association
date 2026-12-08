package main

import (
	"archive/zip"
	"bytes"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"testing"
)

func zipOf(t *testing.T, files map[string]string) []byte {
	t.Helper()
	var buf bytes.Buffer
	zw := zip.NewWriter(&buf)
	for name, body := range files {
		w, err := zw.Create(name)
		if err != nil {
			t.Fatal(err)
		}
		w.Write([]byte(body))
	}
	zw.Close()
	return buf.Bytes()
}

func serveZip(t *testing.T, b []byte) string {
	t.Helper()
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { w.Write(b) }))
	t.Cleanup(srv.Close)
	return srv.URL
}

func TestEnsureADBUsesExisting(t *testing.T) {
	dir := t.TempDir()
	p := filepath.Join(dir, "platform-tools", adbName)
	os.MkdirAll(filepath.Dir(p), 0o755)
	os.WriteFile(p, []byte("x"), 0o755)
	got, err := EnsureADB(dir, "http://127.0.0.1:1/unreachable")
	if err != nil || got != p {
		t.Errorf("got %q, %v", got, err)
	}
}

func TestEnsureADBDownloadsAndExtracts(t *testing.T) {
	dir := t.TempDir()
	url := serveZip(t, zipOf(t, map[string]string{
		"platform-tools/" + adbName:     "binary",
		"platform-tools/AdbWinApi.dll":  "dll",
		"platform-tools/sub/NOTICE.txt": "n",
	}))
	got, err := EnsureADB(dir, url)
	if err != nil {
		t.Fatal(err)
	}
	b, err := os.ReadFile(got)
	if err != nil || string(b) != "binary" {
		t.Errorf("adb content %q, %v", b, err)
	}
	if _, err := os.Stat(filepath.Join(dir, "platform-tools", "sub", "NOTICE.txt")); err != nil {
		t.Errorf("nested file missing: %v", err)
	}
}

func TestEnsureADBRejectsZipSlip(t *testing.T) {
	root := t.TempDir()
	dir := filepath.Join(root, "app")
	os.MkdirAll(dir, 0o755)
	url := serveZip(t, zipOf(t, map[string]string{
		"platform-tools/" + adbName: "binary",
		"../evil.txt":               "pwned",
	}))
	if _, err := EnsureADB(dir, url); err == nil {
		t.Error("want error for entry escaping the directory")
	}
	if _, err := os.Stat(filepath.Join(root, "evil.txt")); err == nil {
		t.Error("file was written outside the directory")
	}
}

func TestEnsureADBZipWithoutAdbIsError(t *testing.T) {
	dir := t.TempDir()
	url := serveZip(t, zipOf(t, map[string]string{"platform-tools/readme.txt": "x"}))
	if _, err := EnsureADB(dir, url); err == nil {
		t.Error("want error when the archive has no adb")
	}
}

func TestEnsureADBDownloadFailureIsError(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { w.WriteHeader(500) }))
	defer srv.Close()
	if _, err := EnsureADB(t.TempDir(), srv.URL); err == nil {
		t.Error("want error on HTTP 500")
	}
}

func orderedZip(t *testing.T, entries [][2]string) []byte {
	t.Helper()
	var buf bytes.Buffer
	zw := zip.NewWriter(&buf)
	for _, e := range entries {
		w, _ := zw.Create(e[0])
		w.Write([]byte(e[1]))
	}
	zw.Close()
	return buf.Bytes()
}

// Extraction that fails part-way must not leave an adb behind that makes the
// next run believe the tools are installed.
func TestEnsureADBFailedExtractionLeavesNothingInstalled(t *testing.T) {
	dir := t.TempDir()
	url := serveZip(t, orderedZip(t, [][2]string{
		{"platform-tools/" + adbName, "binary"},
		{"platform-tools/x", "a file"},
		{"platform-tools/x/y", "cannot be created: x is a file"},
	}))
	if _, err := EnsureADB(dir, url); err == nil {
		t.Fatal("want extraction error")
	}
	if _, err := os.Stat(filepath.Join(dir, "platform-tools", adbName)); err == nil {
		t.Error("partial install left in place")
	}
	good := serveZip(t, zipOf(t, map[string]string{"platform-tools/" + adbName: "binary"}))
	if _, err := EnsureADB(dir, good); err != nil {
		t.Errorf("retry after a failed extraction should work: %v", err)
	}
}
