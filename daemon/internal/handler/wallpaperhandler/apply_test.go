package wallpaperhandler

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"waypaper-engine/daemon/internal/backend"
	"waypaper-engine/daemon/internal/monitor"
	"waypaper-engine/daemon/internal/store"
	"waypaper-engine/daemon/internal/testutil"
)

func TestApplyEndpoints_ApplyOnlyToTheirMonitors(t *testing.T) {
	var applied []string
	var logged []string
	img := store.Image{ID: 1, Path: "/a.jpg", MediaType: "image"}
	images := &testutil.MockImageStore{
		GetByIDFn: func(context.Context, int) (*store.Image, error) { return &img, nil },
		CountFn:   func(context.Context) (int, error) { return 1, nil },
		GetAllFn: func(context.Context, store.ImageQueryOpts) (*store.PaginatedResult[store.Image], error) {
			return &store.PaginatedResult[store.Image]{Data: []store.Image{img}}, nil
		},
	}
	history := &testutil.MockHistoryStore{
		AppendFn: func(_ context.Context, entry store.ImageHistoryEntry) (*store.ImageHistoryEntry, error) {
			logged = append(logged, entry.Source.Type)
			return &entry, nil
		},
		GetRecentFn: func(context.Context, store.HistoryQueryOpts) ([]store.ImageHistoryEntry, error) {
			return []store.ImageHistoryEntry{
				{ID: 2, ImageID: 1, Monitors: []string{"A"}, Mode: "individual"},
				{ID: 1, ImageID: 1, Monitors: []string{"B"}, Mode: "clone"},
			}, nil
		},
	}
	screen := &testutil.MockBackend{
		CapabilitiesFn: func() backend.Capabilities {
			return backend.Capabilities{ContentKinds: []backend.ContentKind{backend.KindForMedia("image")}}
		},
		ApplyFn: func(_ context.Context, snap backend.Snapshot) error {
			for _, out := range snap.Outputs {
				applied = append(applied, out.Monitor.Name)
			}
			return nil
		},
	}
	monitors := &testutil.MockMonitorManager{
		GetMonitorByNameFn: func(_ context.Context, name string) (monitor.Monitor, error) {
			return monitor.Monitor{Name: name}, nil
		},
	}
	h := NewWallpaperHandler(images, history, &testutil.MockMonitorStateStore{},
		testutil.NewRegistry(t, screen),
		monitors, nil, &testutil.MockBus{}, &testutil.MockConfigManager{})

	tests := []struct {
		name     string
		handle   http.HandlerFunc
		body     string
		monitors []string
		logged   []string
		response SetWallpaperResponse
	}{
		{"set", h.Set, `{"image_id":1,"monitor":"A"}`, []string{"A"}, []string{"manual"},
			SetWallpaperResponse{Status: "set", ImageID: 1, Monitor: "A", Mode: monitor.ModeIndividual}},
		{"random", h.Random, `{"monitors":["A","B"]}`, []string{"A", "B"}, []string{"random"},
			SetWallpaperResponse{Status: "set", ImageID: 1, Monitor: "*", Mode: monitor.ModeIndividual}},
		{"previous", h.HistoryPrevious, ``, []string{"B"}, nil,
			SetWallpaperResponse{Status: "set", ImageID: 1, Monitor: "B", Mode: monitor.ModeClone}},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			applied, logged = nil, nil
			req := httptest.NewRequest(http.MethodPost, "/wallpaper", strings.NewReader(tt.body))
			w := httptest.NewRecorder()

			tt.handle(w, req)

			require.Equal(t, http.StatusOK, w.Code, w.Body.String())
			var response SetWallpaperResponse
			require.NoError(t, json.Unmarshal(w.Body.Bytes(), &response))
			assert.Equal(t, tt.response, response)
			assert.ElementsMatch(t, tt.monitors, applied)
			assert.Equal(t, tt.logged, logged)
		})
	}
}
