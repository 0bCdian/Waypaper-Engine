// Package themes manages user-provided theme JSON files from the
// XDG config directory (~/.config/waypaper-engine/themes/).
package themes

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"log/slog"
	"os"
	"path/filepath"
	"strings"
	"time"

	"github.com/fsnotify/fsnotify"

	"waypaper-engine/daemon/internal/system"
)

const (
	extension   = ".json"
	settleDelay = 100 * time.Millisecond
)

// Theme is a single user-provided theme.
type Theme struct {
	Name        string            `json:"name"`
	DisplayName string            `json:"displayName"`
	Category    string            `json:"category" ts:"'light' | 'dark'"`
	Source      string            `json:"source" ts:"'user'"`
	SourceURL   string            `json:"sourceUrl,omitempty"`
	Palette     map[string]string `json:"palette,omitempty"`
	Tokens      map[string]string `json:"tokens,omitempty"`
}

// List parses every *.json file in dir, sorted by name. A missing directory is
// treated as "no themes"; unreadable or malformed files are logged and skipped.
func List(dir string) ([]Theme, error) {
	entries, err := os.ReadDir(dir)
	if err != nil {
		if errors.Is(err, fs.ErrNotExist) {
			return []Theme{}, nil
		}
		return nil, fmt.Errorf("read themes dir: %w", err)
	}

	out := make([]Theme, 0, len(entries))
	for _, e := range entries {
		if e.IsDir() || !strings.HasSuffix(e.Name(), extension) {
			continue
		}
		t, err := read(filepath.Join(dir, e.Name()))
		if err != nil {
			slog.Warn("themes: skipping file", "file", e.Name(), "error", err)
			continue
		}
		out = append(out, t)
	}
	return out, nil
}

func read(path string) (Theme, error) {
	raw, err := os.ReadFile(path)
	if err != nil {
		return Theme{}, err
	}
	var t Theme
	if err := json.Unmarshal(raw, &t); err != nil {
		return Theme{}, err
	}
	t.Name = strings.TrimSuffix(filepath.Base(path), extension)
	t.Source = "user"
	if t.DisplayName == "" {
		t.DisplayName = t.Name
	}
	if t.Category != "light" && t.Category != "dark" {
		return Theme{}, fmt.Errorf(`category must be "light" or "dark", got %q`, t.Category)
	}
	return t, nil
}

func Watch(ctx context.Context, dir string, onChange func()) error {
	if err := system.EnsureDir(dir); err != nil {
		return fmt.Errorf("ensure themes dir: %w", err)
	}
	watcher, err := fsnotify.NewWatcher()
	if err != nil {
		return fmt.Errorf("create themes watcher: %w", err)
	}
	if err := watcher.Add(dir); err != nil {
		_ = watcher.Close()
		return fmt.Errorf("watch themes dir: %w", err)
	}

	go func() {
		defer watcher.Close()
		var settled <-chan time.Time
		for {
			select {
			case <-ctx.Done():
				return
			case event, ok := <-watcher.Events:
				if !ok {
					return
				}
				if strings.HasSuffix(event.Name, extension) {
					settled = time.After(settleDelay)
				}
			case err, ok := <-watcher.Errors:
				if !ok {
					return
				}
				slog.Warn("themes: watcher error", "error", err)
			case <-settled:
				settled = nil
				onChange()
			}
		}
	}()
	return nil
}
