package main

import (
	"archive/zip"
	"bytes"
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"time"
)

const platformToolsURL = "https://dl.google.com/android/repository/platform-tools-latest-windows.zip"

const maxToolsSize = 200 << 20

// EnsureADB returns the path of adb under dir/platform-tools, downloading and
// unpacking Google's platform-tools archive from fetchURL when it is missing.
func EnsureADB(dir, fetchURL string) (string, error) {
	adb := filepath.Join(dir, "platform-tools", adbName)
	if _, err := os.Stat(adb); err == nil {
		return adb, nil
	}
	client := &http.Client{Timeout: 5 * time.Minute}
	resp, err := client.Get(fetchURL)
	if err != nil {
		return "", fmt.Errorf("download failed: %w", err)
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return "", fmt.Errorf("download failed: HTTP %d", resp.StatusCode)
	}
	data, err := io.ReadAll(io.LimitReader(resp.Body, maxToolsSize+1))
	if err != nil {
		return "", fmt.Errorf("download failed: %w", err)
	}
	if len(data) > maxToolsSize {
		return "", fmt.Errorf("download failed: archive too large")
	}
	zr, err := zip.NewReader(bytes.NewReader(data), int64(len(data)))
	if err != nil {
		return "", fmt.Errorf("bad archive: %w", err)
	}
	// Validate every entry before writing anything.
	found := false
	for _, f := range zr.File {
		if !filepath.IsLocal(filepath.FromSlash(f.Name)) || strings.Contains(f.Name, `\`) {
			return "", fmt.Errorf("bad archive: unsafe path %q", f.Name)
		}
		if f.Name == "platform-tools/"+adbName {
			found = true
		}
	}
	if !found {
		return "", fmt.Errorf("bad archive: %s not found in it", adbName)
	}
	// Unpack beside the final location and move it into place only when
	// complete, so an interrupted run never looks like a finished install.
	tmp := filepath.Join(dir, "platform-tools.partial")
	os.RemoveAll(tmp)
	defer os.RemoveAll(tmp)
	for _, f := range zr.File {
		dst := filepath.Join(tmp, filepath.FromSlash(f.Name))
		if f.FileInfo().IsDir() {
			if err := os.MkdirAll(dst, 0o755); err != nil {
				return "", err
			}
			continue
		}
		if !f.Mode().IsRegular() {
			continue // no symlinks or devices
		}
		if err := os.MkdirAll(filepath.Dir(dst), 0o755); err != nil {
			return "", err
		}
		if err := extract(f, dst); err != nil {
			return "", err
		}
	}
	final := filepath.Join(dir, "platform-tools")
	os.RemoveAll(final) // leftovers of an older, incomplete install
	if err := os.Rename(filepath.Join(tmp, "platform-tools"), final); err != nil {
		return "", err
	}
	return adb, nil
}

func extract(f *zip.File, dst string) error {
	rc, err := f.Open()
	if err != nil {
		return err
	}
	defer rc.Close()
	out, err := os.OpenFile(dst, os.O_CREATE|os.O_WRONLY|os.O_TRUNC, 0o755)
	if err != nil {
		return err
	}
	if _, err := io.Copy(out, io.LimitReader(rc, maxToolsSize)); err != nil {
		out.Close()
		return err
	}
	return out.Close()
}
