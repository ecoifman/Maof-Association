package main

import (
	"context"
	"errors"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"sync"
	"unicode"
	"unicode/utf8"
)

// deviceDir is where video files are kept on a headset.
const deviceDir = "/sdcard/Movies/VRControl"

// fileNameRe is the only shape of file name that may be placed in a shell
// line: English and Hebrew letters, digits, space, dot, dash, underscore and
// parentheses, starting with a letter or a digit and ending with a video
// extension. Nothing in it can end the single quotes it is put in.
var fileNameRe = regexp.MustCompile(`^[A-Za-z0-9א-ת][A-Za-z0-9א-ת ._()-]*\.(?i:mp4|mkv|webm|mov)$`)

var videoExtRe = regexp.MustCompile(`\.(?i:mp4|mkv|webm|mov)$`)

func validFileName(name string) bool {
	return utf8.RuneCountInString(name) <= 120 && fileNameRe.MatchString(name)
}

var errBadFileName = errors.New("שם הקובץ לא נתמך. שנה את שם הקובץ בתיקייה videos")

// devicePath is the file's place on a headset. Only for validated names.
func devicePath(name string) string { return deviceDir + "/" + name }

// fileVars fills {{FILE}} with the quoted path. name must already be validated.
func fileVars(name string) *strings.Replacer {
	return strings.NewReplacer("{{FILE}}", "'"+devicePath(name)+"'")
}

// fileCheckLine keeps a headset that never received the file from waking up
// to an error window.
const fileCheckLine = `[ -f {{FILE}} ] || echo "Error: ` + fileMissingMark + ` - send it first"`

const fileMissingMark = "the file is not on this headset"

// listFilesCommand prints "size/./name" for every file in deviceDir, then a
// marker that tells a complete answer from a broken connection.
const listFilesCommand = "cd " + deviceDir + " 2>/dev/null && stat -c '%s/%n' ./* 2>/dev/null; echo @@done"

// FileInfo is one file of the videos folder on this computer.
type FileInfo struct {
	Name string `json:"name"`
	Size int64  `json:"size"`
	// Problem is empty for a file that can be sent; "name" when the name
	// holds characters that are not accepted; "type" when it is not a video.
	Problem string `json:"problem"`
	// On lists the serials of the headsets that hold the file at its full size.
	On []string `json:"on"`
	// Layout is how the VR Control player projects the file.
	Layout string `json:"layout"`
}

// FileList is the videos folder and which headsets answered about it.
type FileList struct {
	Dir      string     `json:"dir"`
	Files    []FileInfo `json:"files"`
	Headsets []string   `json:"headsets"`
}

// videosDir is the folder next to config.json that the operator copies video
// files into.
func (f *Fleet) videosDir() string {
	dir := filepath.Join(filepath.Dir(f.cfgPath), "videos")
	if abs, err := filepath.Abs(dir); err == nil {
		dir = abs
	}
	return dir
}

// localFiles lists the videos folder, creating it when missing.
func (f *Fleet) localFiles() ([]FileInfo, error) {
	dir := f.videosDir()
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return nil, err
	}
	entries, err := os.ReadDir(dir)
	if err != nil {
		return nil, err
	}
	list := []FileInfo{}
	for _, e := range entries {
		name := e.Name()
		if strings.HasPrefix(name, ".") || strings.EqualFold(name, "desktop.ini") || strings.EqualFold(name, "thumbs.db") {
			continue
		}
		info, err := e.Info()
		if err != nil || !info.Mode().IsRegular() {
			continue
		}
		fi := FileInfo{Name: name, Size: info.Size(), On: []string{}}
		switch {
		case !videoExtRe.MatchString(name):
			fi.Problem = "type"
		case !validFileName(name):
			fi.Problem = "name"
		}
		list = append(list, fi)
		if len(list) == 500 {
			break
		}
	}
	return list, nil
}

// localFile finds a sendable file by its exact name.
func (f *Fleet) localFile(name string) (FileInfo, error) {
	if !validFileName(name) {
		return FileInfo{}, errBadFileName
	}
	list, err := f.localFiles()
	if err != nil {
		return FileInfo{}, errors.New("לא ניתן לקרוא את התיקייה videos: " + err.Error())
	}
	for _, fi := range list {
		if fi.Name == name {
			return fi, nil
		}
	}
	return FileInfo{}, errors.New("הקובץ לא נמצא בתיקייה videos במחשב")
}

// parseDeviceFiles reads listFilesCommand output into name -> size. ok is
// false when the answer is not complete.
func parseDeviceFiles(out string) (map[string]int64, bool) {
	sizes := map[string]int64{}
	done := false
	for _, line := range strings.Split(out, "\n") {
		line = strings.TrimRight(line, "\r")
		if line == "@@done" {
			done = true
			continue
		}
		size, name, found := strings.Cut(line, "/./")
		if !found {
			continue
		}
		if n, err := strconv.ParseInt(size, 10, 64); err == nil {
			sizes[name] = n
		}
	}
	return sizes, done
}

// Files lists the videos folder and, per file, the headsets that hold it.
func (f *Fleet) Files(ctx context.Context) (FileList, error) {
	fl := FileList{Dir: f.videosDir(), Files: []FileInfo{}, Headsets: []string{}}
	list, err := f.localFiles()
	if err != nil {
		return fl, errors.New("לא ניתן לקרוא את התיקייה videos: " + err.Error())
	}
	fl.Files = list
	c := f.snapshot()
	for i := range fl.Files {
		fl.Files[i].Layout = layoutOf(c, fl.Files[i].Name)
	}
	var mu sync.Mutex
	var wg sync.WaitGroup
	for _, h := range c.Headsets {
		if h.IP == "" {
			continue
		}
		wg.Add(1)
		go func(h Headset) {
			defer wg.Done()
			out, err := f.run(ctx, min(c.TimeoutSec, 4), "-s", target(h), "shell", listFilesCommand)
			if err != nil {
				return
			}
			sizes, ok := parseDeviceFiles(out)
			if !ok {
				return
			}
			mu.Lock()
			defer mu.Unlock()
			fl.Headsets = append(fl.Headsets, h.Serial)
			for i := range fl.Files {
				fi := &fl.Files[i]
				if n, has := sizes[fi.Name]; has && n == fi.Size && fi.Problem == "" {
					fi.On = append(fi.On, h.Serial)
				}
			}
		}(h)
	}
	wg.Wait()
	slices.Sort(fl.Headsets)
	for i := range fl.Files {
		slices.Sort(fl.Files[i].On)
	}
	return fl, nil
}

// deviceSize is the size of the file on the headset, -1 when it is not there.
// name must already be validated.
func (f *Fleet) deviceSize(ctx context.Context, c Config, h Headset, name string) (int64, error) {
	out, err := f.run(ctx, c.TimeoutSec, "-s", target(h), "shell", "stat -c %s '"+devicePath(name)+"' 2>/dev/null || echo none")
	if err != nil {
		return -1, errors.New(failure(out, err))
	}
	if n, err := strconv.ParseInt(strings.TrimSpace(out), 10, 64); err == nil {
		return n, nil
	}
	return -1, nil
}

// pushError picks adb's own explanation out of what `adb push` printed.
func pushError(out string) string {
	for _, line := range strings.Split(out, "\n") {
		if l := strings.TrimSpace(line); strings.HasPrefix(l, "adb: error:") {
			return strings.TrimSpace(strings.TrimPrefix(l, "adb: error:"))
		}
	}
	return firstLine(out)
}

// SendFile copies a file of the videos folder to every headset, or to the
// given ones. A headset that already holds it at the same size is skipped.
func (f *Fleet) SendFile(ctx context.Context, name string, serials ...string) ([]Result, error) {
	fi, err := f.localFile(name)
	if err != nil {
		return nil, err
	}
	local := filepath.Join(f.videosDir(), fi.Name)
	return f.eachDo(serials, func(c Config, h Headset) Result {
		return f.sendOn(ctx, c, h, local, fi)
	}), nil
}

func (f *Fleet) sendOn(ctx context.Context, c Config, h Headset, local string, fi FileInfo) Result {
	if h.IP == "" {
		return Result{Name: h.Name, Message: msgStale}
	}
	if out, err := f.run(ctx, c.TimeoutSec, "connect", target(h)); err != nil {
		return Result{Name: h.Name, Message: failure(out, err)}
	} else if connectFailed(out) {
		return Result{Name: h.Name, Message: msgNoAnswer}
	}
	if out, err := f.run(ctx, c.TimeoutSec, "-s", target(h), "shell", "mkdir -p "+deviceDir); err != nil {
		return Result{Name: h.Name, Message: failure(out, err)}
	}
	size, err := f.deviceSize(ctx, c, h, fi.Name)
	if err != nil {
		return Result{Name: h.Name, Message: err.Error()}
	}
	if size == fi.Size {
		return Result{Name: h.Name, OK: true, Message: "הקובץ כבר נמצא במשקפת"}
	}
	// Not a shell line: adb gets the two paths as separate arguments.
	out, err := f.run(ctx, c.PushTimeoutSec, "-s", target(h), "push", local, devicePath(fi.Name))
	switch {
	case errors.Is(err, context.DeadlineExceeded):
		return Result{Name: h.Name, Message: "ההעתקה נמשכה יותר מדי זמן ונעצרה. נסה לשלוח שוב"}
	case errors.Is(err, context.Canceled):
		return Result{Name: h.Name, Message: "ההעתקה בוטלה"}
	case err != nil:
		if l := pushError(out); l != "" {
			return Result{Name: h.Name, Message: "ההעתקה נכשלה: " + l}
		}
		return Result{Name: h.Name, Message: "ההעתקה נכשלה: " + err.Error()}
	}
	if size, err = f.deviceSize(ctx, c, h, fi.Name); err != nil {
		return Result{Name: h.Name, Message: err.Error()}
	}
	if size != fi.Size {
		if l := pushError(out); strings.Contains(out, "adb: error:") {
			return Result{Name: h.Name, Message: "ההעתקה נכשלה: " + l}
		}
		return Result{Name: h.Name, Message: "ההעתקה לא הושלמה. נסה לשלוח שוב"}
	}
	return Result{Name: h.Name, OK: true, Message: "הקובץ נשלח"}
}

// PlayFile opens a file that was sent to the headsets in their own video
// player. Only a validated name reaches the shell line.
func (f *Fleet) PlayFile(ctx context.Context, name string, t Target) ([]Result, error) {
	if !validFileName(name) {
		return nil, errBadFileName
	}
	c := f.snapshot()
	f.forget(t.Serials...)
	if t.whole() {
		f.endSession()
		f.setShow("", name, t)
	}
	f.mu.Lock()
	for _, h := range c.Headsets {
		if len(t.Serials) == 0 || slices.Contains(t.Serials, h.Serial) {
			f.files[h.Serial] = name
		}
	}
	f.mu.Unlock()
	res := f.each(ctx, c.FilePlayCommands, fileVars(name), "הקובץ הופעל", t.Serials...)
	for i := range res {
		// fileCheckLine answered: say it in the operator's words.
		if !res[i].OK && strings.Contains(res[i].Message, fileMissingMark) {
			res[i].Message = "הקובץ לא נמצא במשקפת. שלח אותו למשקפות ונסה שוב"
		}
	}
	return res, nil
}

// playsFile reports whether the headset was last told to play a file.
func (f *Fleet) playsFile(serial string) bool {
	f.mu.Lock()
	defer f.mu.Unlock()
	return f.files[serial] != ""
}

// StopFile leaves the video player and turns the screen off.
func (f *Fleet) StopFile(ctx context.Context, t Target) []Result {
	c := f.snapshot()
	f.forget(t.Serials...)
	if f.covers(t) {
		f.endSession()
		f.setShow("", "", Target{})
	}
	return f.each(ctx, c.FileStopCommands, strings.NewReplacer("{{PKG}}", c.Package), "נעצר", t.Serials...)
}

// DeleteFile removes the file from the headsets. The copy on this computer stays.
func (f *Fleet) DeleteFile(ctx context.Context, name string, serials ...string) ([]Result, error) {
	if !validFileName(name) {
		return nil, errBadFileName
	}
	return f.each(ctx, []string{"rm -f {{FILE}}"}, fileVars(name), "הקובץ נמחק מהמשקפת", serials...), nil
}

// SetGroup puts a headset in a group; an empty name takes it out of its group.
func (f *Fleet) SetGroup(serial, group string) (Headset, error) {
	group = strings.TrimSpace(group)
	if utf8.RuneCountInString(group) > 40 {
		return Headset{}, errors.New("שם הקבוצה ארוך מדי (עד 40 תווים)")
	}
	if strings.ContainsFunc(group, unicode.IsControl) {
		return Headset{}, errors.New("שם הקבוצה לא תקין")
	}
	f.mu.Lock()
	defer f.mu.Unlock()
	for i := range f.cfg.Headsets {
		if f.cfg.Headsets[i].Serial == serial {
			f.cfg.Headsets[i].Group = group
			return f.cfg.Headsets[i], f.cfg.Save(f.cfgPath)
		}
	}
	return Headset{}, errUnknownHeadset
}
