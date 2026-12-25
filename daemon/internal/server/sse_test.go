package server

import (
	"context"
	"encoding/json"
	"net/http/httptest"
	"strings"
	"testing"
	"testing/synctest"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"waypaper-engine/daemon/internal/events"
)

type streamedEvent struct {
	name string
	data map[string]any
}

func parseStream(t *testing.T, body string) []streamedEvent {
	t.Helper()
	var parsed []streamedEvent
	for frame := range strings.SplitSeq(strings.TrimSuffix(body, "\n\n"), "\n\n") {
		name, data, found := strings.Cut(frame, "\ndata: ")
		if !found {
			continue
		}
		event := streamedEvent{name: strings.TrimPrefix(name, "event: ")}
		require.NoError(t, json.Unmarshal([]byte(data), &event.data))
		parsed = append(parsed, event)
	}
	return parsed
}

func TestSSEBroker_StreamsEvents(t *testing.T) {
	tests := []struct {
		query string
		want  []string
	}{
		{"", []string{"wallpaper_changed", "playlist_started", "processing_started"}},
		{"?types=*", []string{"wallpaper_changed", "playlist_started", "processing_started"}},
		{"?types=playlist_started", []string{"playlist_started"}},
		{"?types=+playlist_started+,processing_started", []string{"playlist_started", "processing_started"}},
	}
	for _, tt := range tests {
		t.Run(tt.query, func(t *testing.T) {
			synctest.Test(t, func(t *testing.T) {
				ctx, cancel := context.WithCancel(t.Context())
				bus := events.NewBus()
				defer bus.Close()
				w := httptest.NewRecorder()
				go NewSSEBroker(bus).ServeHTTP(w, httptest.NewRequest("GET", "/events"+tt.query, nil).WithContext(ctx))
				synctest.Wait()

				bus.Publish(events.Event{Type: events.WallpaperChanged, Data: map[string]any{"image_id": 42}})
				bus.Publish(events.Event{Type: events.PlaylistStarted, Data: map[string]any{"image_id": 42}})
				bus.Publish(events.Event{Type: events.ProcessingStarted})
				synctest.Wait()
				cancel()
				synctest.Wait()

				assert.Equal(t, "text/event-stream", w.Header().Get("Content-Type"))
				assert.Equal(t, "no-cache", w.Header().Get("Cache-Control"))
				var names []string
				for _, event := range parseStream(t, w.Body.String()) {
					names = append(names, event.name)
					assert.Contains(t, event.data, "timestamp")
					if event.name != "processing_started" {
						assert.EqualValues(t, 42, event.data["image_id"])
					}
				}
				assert.Equal(t, tt.want, names)
			})
		})
	}
}

func TestSSEBroker_BusCloseEndsStream(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		bus := events.NewBus()
		ended := false
		go func() {
			NewSSEBroker(bus).ServeHTTP(httptest.NewRecorder(), httptest.NewRequest("GET", "/events", nil))
			ended = true
		}()
		synctest.Wait()

		bus.Close()
		synctest.Wait()

		assert.True(t, ended)
	})
}
