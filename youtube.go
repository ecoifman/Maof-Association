package main

import (
	"errors"
	"net/url"
	"regexp"
	"strings"
)

var videoIDRe = regexp.MustCompile(`^[A-Za-z0-9_-]{11}$`)

var errBadLink = errors.New("זה לא נראה כמו קישור לסרטון YouTube. הדבק קישור כמו https://www.youtube.com/watch?v=... או https://youtu.be/...")

// ExtractVideoID returns the 11-character video id from a YouTube link or a
// bare id. Only the validated id is ever returned; nothing else from the
// input may reach a device shell.
func ExtractVideoID(input string) (string, error) {
	s := strings.TrimSpace(input)
	if s == "" {
		return "", errors.New("לא הוזן קישור לסרטון")
	}
	if videoIDRe.MatchString(s) {
		return s, nil
	}
	if !strings.Contains(s, "://") {
		s = "https://" + s
	}
	u, err := url.Parse(s)
	if err != nil || (u.Scheme != "https" && u.Scheme != "http") {
		return "", errBadLink
	}
	host := strings.TrimPrefix(strings.ToLower(u.Hostname()), "www.")
	host = strings.TrimPrefix(host, "m.")
	var id string
	switch host {
	case "youtu.be":
		id = strings.Trim(u.Path, "/")
	case "youtube.com", "music.youtube.com", "youtube-nocookie.com":
		p := strings.Trim(u.Path, "/")
		switch {
		case p == "watch":
			id = u.Query().Get("v")
		case strings.HasPrefix(p, "shorts/"), strings.HasPrefix(p, "embed/"), strings.HasPrefix(p, "live/"), strings.HasPrefix(p, "v/"):
			id = p[strings.Index(p, "/")+1:]
		}
	default:
		return "", errBadLink
	}
	if !videoIDRe.MatchString(id) {
		return "", errBadLink
	}
	return id, nil
}
