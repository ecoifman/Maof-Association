package main

import (
	"bufio"
	"bytes"
	"context"
	"flag"
	"fmt"
	"io"
	"net"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"time"
)

func main() {
	if err := run(); err != nil {
		fmt.Println()
		fmt.Println("ERROR:", err)
		fmt.Println()
		fmt.Print("Press Enter to close...")
		bufio.NewReader(os.Stdin).ReadString('\n')
		os.Exit(1)
	}
}

func run() error {
	exe, err := os.Executable()
	if err != nil {
		return err
	}
	dir := filepath.Dir(exe)
	cfgPath := flag.String("config", filepath.Join(dir, "config.json"), "path of config.json")
	adbPath := flag.String("adb", "", "path of adb (default: downloaded next to the program)")
	noBrowser := flag.Bool("no-browser", false, "do not open the browser")
	flag.Parse()

	cfg, err := LoadConfig(*cfgPath)
	if err != nil {
		return err
	}
	url := fmt.Sprintf("http://127.0.0.1:%d/", cfg.Port)

	ln, err := net.Listen("tcp", fmt.Sprintf("127.0.0.1:%d", cfg.Port))
	if err != nil {
		if isOurPage(url) {
			// Already running: just bring up its page.
			if !*noBrowser {
				openBrowser(url)
			}
			return nil
		}
		return fmt.Errorf("port %d is used by another program. Change \"port\" in %s and start again (%v)", cfg.Port, *cfgPath, err)
	}

	if *adbPath == "" {
		if _, serr := os.Stat(filepath.Join(dir, "platform-tools", adbName)); serr != nil {
			fmt.Println("First run: downloading Google's adb tool (about 7 MB)...")
		}
		p, err := EnsureADB(dir, platformToolsURL)
		if err != nil {
			return fmt.Errorf("could not get adb: %v\nCheck the internet connection, or download platform-tools from\nhttps://developer.android.com/tools/releases/platform-tools and unzip it next to this program", err)
		}
		*adbPath = p
	}
	runner := ExecRunner{Path: *adbPath}
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	if out, err := runner.Run(ctx, "start-server"); err != nil {
		cancel()
		return fmt.Errorf("adb did not start: %v %s", err, out)
	}
	cancel()

	fleet := NewFleet(*cfgPath, cfg, runner)
	os.MkdirAll(fleet.videosDir(), 0o755) // where the operator drops video files
	fmt.Println("VR Control is running.")
	fmt.Println("Control page:", url)
	fmt.Println("Keep this window open. Close it to quit.")
	if !*noBrowser {
		openBrowser(url)
	}
	srv := &http.Server{Handler: NewServer(fleet, cfg.Port), ReadHeaderTimeout: 10 * time.Second}
	return srv.Serve(ln)
}

// isOurPage reports whether the control page of a running copy answers at url.
func isOurPage(url string) bool {
	c := &http.Client{Timeout: 2 * time.Second}
	resp, err := c.Get(url)
	if err != nil {
		return false
	}
	defer resp.Body.Close()
	b, _ := io.ReadAll(io.LimitReader(resp.Body, 1<<20))
	return resp.StatusCode == http.StatusOK && bytes.Contains(b, []byte(pageMarker))
}

func openBrowser(url string) {
	var cmd *exec.Cmd
	switch runtime.GOOS {
	case "windows":
		cmd = exec.Command("rundll32", "url.dll,FileProtocolHandler", url)
	case "darwin":
		cmd = exec.Command("open", url)
	default:
		cmd = exec.Command("xdg-open", url)
	}
	cmd.Start()
}
