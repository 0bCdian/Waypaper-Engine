package wallpaperhandler

import (
	"context"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/stretchr/testify/assert"

	"waypaper-engine/daemon/internal/backend"
	"waypaper-engine/daemon/internal/monitor"
	"waypaper-engine/daemon/internal/store"
	"waypaper-engine/daemon/internal/testutil"
)

func TestRandom_AppliesOnlyToTheListedMonitors(t *testing.T) {
	var applied []string
	images := &testutil.MockImageStore{
		CountFn: func(context.Context) (int, error) { return 1, nil },
		GetAllFn: func(context.Context, store.ImageQueryOpts) (*store.PaginatedResult[store.Image], error) {
			return &store.PaginatedResult[store.Image]{Data: []store.Image{{ID: 1, Path: "/a.jpg", MediaType: "image"}}}, nil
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
	h := NewWallpaperHandler(images, &testutil.MockHistoryStore{}, &testutil.MockMonitorStateStore{},
		&testutil.MockRegistry{ActiveFn: func() backend.Backend { return screen }},
		monitors, nil, &testutil.MockBus{}, &testutil.MockConfigManager{})
	req := httptest.NewRequest(http.MethodPost, "/wallpaper/random", strings.NewReader(`{"monitors":["A","B"]}`))
	w := httptest.NewRecorder()

	h.Random(w, req)

	assert.Equal(t, http.StatusOK, w.Code, w.Body.String())
	assert.ElementsMatch(t, []string{"A", "B"}, applied)
}
