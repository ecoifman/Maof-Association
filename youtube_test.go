package main

import "testing"

func TestExtractVideoID(t *testing.T) {
	good := []string{
		"https://www.youtube.com/watch?v=dwHBpykTloY&list=PL-x",
		"https://youtu.be/dwHBpykTloY?si=abc",
		"https://www.youtube.com/shorts/dwHBpykTloY",
		"https://www.youtube.com/embed/dwHBpykTloY",
		"https://m.youtube.com/watch?v=dwHBpykTloY",
		"youtube.com/watch?v=dwHBpykTloY",
		"dwHBpykTloY",
		"  https://youtu.be/dwHBpykTloY  \n",
	}
	for _, in := range good {
		id, err := ExtractVideoID(in)
		if err != nil || id != "dwHBpykTloY" {
			t.Errorf("ExtractVideoID(%q) = %q, %v; want dwHBpykTloY", in, id, err)
		}
	}
	bad := []string{
		"",
		"   ",
		"https://vimeo.com/123",
		"https://www.youtube.com/playlist?list=PL-x",
		"https://youtu.be/abc;rm -rf",
		"https://evil.com/watch?v=dwHBpykTloY",
		"https://www.youtube.com/watch?v=dwHBpykTloY'$(reboot)",
		"https://youtube.com.evil.com/watch?v=dwHBpykTloY",
		"dwHBpykTlo",
	}
	for _, in := range bad {
		if id, err := ExtractVideoID(in); err == nil {
			t.Errorf("ExtractVideoID(%q) = %q, nil; want error", in, id)
		}
	}
}
