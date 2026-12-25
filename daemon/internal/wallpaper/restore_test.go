package wallpaper_test

import (
	"context"
	"sync/atomic"
	"testing"
	"testing/synctest"
	"time"

	"github.com/stretchr/testify/assert"

	"waypaper-engine/daemon/internal/backend"
	"waypaper-engine/daemon/internal/monitor"
	"waypaper-engine/daemon/internal/store"
	"waypaper-engine/daemon/internal/testutil"
	"waypaper-engine/daemon/internal/wallpaper"
)

// TestRestore_ExtendGroup_VideoUsesClone verifies that a video image persisted
// in extend mode is restored using clone semantics (same path on both monitors)
// since the Apply flow degrades non-image extend to clone.
func restoreInto(active *testutil.MockBackend, saved *testutil.MockMonitorStateStore, t *testing.T) {
	t.Helper()
	active.CapabilitiesFn = func() backend.Capabilities {
		return backend.Capabilities{ContentKinds: []backend.ContentKind{backend.KindStaticImage}}
	}
	saved.GetAllFn = func(context.Context) ([]store.MonitorState, error) {
		return []store.MonitorState{
			{MonitorName: "A", ImageID: 1, Mode: string(monitor.ModeClone), Backend: "previous"},
			{MonitorName: "B", ImageID: 1, Mode: string(monitor.ModeClone), Backend: "previous"},
		}, nil
	}
	monitors := &testutil.MockMonitorManager{GetMonitorsFn: func(context.Context) ([]monitor.Monitor, error) {
		return []monitor.Monitor{{Name: "A"}, {Name: "B"}}, nil
	}}
	images := &testutil.MockImageStore{GetByIDFn: func(_ context.Context, id int) (*store.Image, error) {
		return &store.Image{ID: id, MediaType: "image", Path: "/dev/null"}, nil
	}}
	wallpaper.Restore(context.Background(), saved, testutil.NewRegistry(t, active), &testutil.MockConfigManager{}, monitors, images, nil, nil)
}

func TestRestore_NeverAppliesTwiceAtOnce(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		var running, applied, overlapped atomic.Int32
		for range 8 {
			go restoreInto(&testutil.MockBackend{
				NameFn: func() string { return "gateprobe" },
				ApplyFn: func(context.Context, backend.Snapshot) error {
					if running.Add(1) > 1 {
						overlapped.Add(1)
					}
					time.Sleep(time.Second)
					running.Add(-1)
					applied.Add(1)
					return nil
				},
			}, &testutil.MockMonitorStateStore{}, t)
		}
		time.Sleep(time.Minute)
		synctest.Wait()

		assert.Positive(t, applied.Load())
		assert.Zero(t, overlapped.Load())
	})
}

// GET /wallpaper/current hides rows of other backends, so a restore must record its own.
func TestRestore_RecordsTheBackendInUse(t *testing.T) {
	saved := map[string]store.MonitorState{}

	restoreInto(&testutil.MockBackend{NameFn: func() string { return "wal-qt" }}, &testutil.MockMonitorStateStore{
		SetFn: func(_ context.Context, state store.MonitorState) error {
			saved[state.MonitorName] = state
			return nil
		},
	}, t)

	for _, name := range []string{"A", "B"} {
		assert.Equal(t, "wal-qt", saved[name].Backend)
		assert.Equal(t, 1, saved[name].ImageID)
	}
}

func TestRestore_WithoutActiveBackendDoesNothing(t *testing.T) {
	assert.NotPanics(t, func() {
		wallpaper.Restore(context.Background(), &testutil.MockMonitorStateStore{}, backend.NewRegistry(),
			&testutil.MockConfigManager{}, &testutil.MockMonitorManager{}, &testutil.MockImageStore{}, nil, nil)
	})
}
