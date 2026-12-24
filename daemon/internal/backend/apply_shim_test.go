package backend_test

import (
	"context"
	"testing"

	"waypaper-engine/daemon/internal/backend"

	backendawww "waypaper-engine/daemon/internal/backend/awww"
	backendfeh "waypaper-engine/daemon/internal/backend/feh"
	backendhyprpaper "waypaper-engine/daemon/internal/backend/hyprpaper"
	backendmpvpaper "waypaper-engine/daemon/internal/backend/mpvpaper"
	backendswaybg "waypaper-engine/daemon/internal/backend/swaybg"
	backendwalqt "waypaper-engine/daemon/internal/backend/walqt"
)

func TestApplyEmptySnapshot(t *testing.T) {
	backends := []backend.Backend{
		backendawww.New(),
		backendfeh.New(),
		backendhyprpaper.New(),
		backendmpvpaper.New(),
		backendswaybg.New(),
		backendwalqt.New(),
	}
	for _, b := range backends {
		b := b
		t.Run(b.Name(), func(t *testing.T) {
			err := b.Apply(context.Background(), backend.Snapshot{})
			if err != nil {
				t.Errorf("%s.Apply(empty) returned error: %v", b.Name(), err)
			}
		})
	}
}
