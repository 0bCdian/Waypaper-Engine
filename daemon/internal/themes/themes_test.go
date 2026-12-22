package themes_test

import (
	"os"
	"path/filepath"
	"testing"
	"time"

	"waypaper-engine/daemon/internal/themes"
)

func write(t *testing.T, dir, name, body string) {
	t.Helper()
	if err := os.WriteFile(filepath.Join(dir, name), []byte(body), 0o644); err != nil {
		t.Fatal(err)
	}
}

func TestList_ParsesJSONSortedAndSkipsTheRest(t *testing.T) {
	dir := t.TempDir()
	write(t, dir, "zebra.json", `{"name":"spoofed","category":"light","tokens":{"border":"2px"}}`)
	write(t, dir, "alpha.json", `{"displayName":"Alpha","category":"dark","palette":{"accent":"#112233"}}`)
	write(t, dir, "broken.json", `{`)
	write(t, dir, "uncategorised.json", `{"displayName":"Nope"}`)
	write(t, dir, "ignored.css", `:root{}`)

	got, err := themes.List(dir)
	if err != nil {
		t.Fatalf("List error: %v", err)
	}
	if len(got) != 2 {
		t.Fatalf("expected 2 themes, got %d: %v", len(got), got)
	}
	a, z := got[0], got[1]
	if a.Name != "alpha" || a.DisplayName != "Alpha" || a.Category != "dark" || a.Source != "user" || a.Palette["accent"] != "#112233" {
		t.Errorf("unexpected alpha: %+v", a)
	}
	if z.Name != "zebra" || z.DisplayName != "zebra" || z.Category != "light" || z.Tokens["border"] != "2px" {
		t.Errorf("unexpected zebra: %+v", z)
	}
}

func TestList_ReturnsEmptyWhenDirMissing(t *testing.T) {
	got, err := themes.List(filepath.Join(t.TempDir(), "doesnotexist"))
	if err != nil {
		t.Fatalf("List error: %v", err)
	}
	if got == nil || len(got) != 0 {
		t.Errorf("expected empty slice, got %v", got)
	}
}

func TestWatch_ReportsAtomicReplace(t *testing.T) {
	dir := filepath.Join(t.TempDir(), "themes")
	changed := make(chan struct{}, 8)
	if err := themes.Watch(t.Context(), dir, func() { changed <- struct{}{} }); err != nil {
		t.Fatal(err)
	}
	write(t, dir, "x.json.tmp", `{}`)
	if err := os.Rename(filepath.Join(dir, "x.json.tmp"), filepath.Join(dir, "x.json")); err != nil {
		t.Fatal(err)
	}
	select {
	case <-changed:
	case <-time.After(5 * time.Second):
		t.Fatal("no change reported")
	}
}
