package backend_test

import (
	"testing"

	"context"
	"encoding/json"

	"github.com/spf13/viper"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"waypaper-engine/daemon/internal/backend"
	"waypaper-engine/daemon/internal/config"
)

type stubBackend struct {
	name      string
	available bool
	caps      backend.Capabilities
}

func (s *stubBackend) Name() string                                      { return s.name }
func (s *stubBackend) IsAvailable() bool                                 { return s.available }
func (s *stubBackend) Capabilities() backend.Capabilities                { return s.caps }
func (s *stubBackend) Initialize(_ context.Context) error                { return nil }
func (s *stubBackend) Shutdown(_ context.Context) error                  { return nil }
func (s *stubBackend) Apply(_ context.Context, _ backend.Snapshot) error { return nil }
func (s *stubBackend) RegisterDefaults(_ *viper.Viper)                   {}
func (s *stubBackend) ValidateConfig(_ json.RawMessage) error            { return nil }

func newStubRegistry(t *testing.T, active string, bs ...*stubBackend) *backend.Registry {
	t.Helper()
	reg := backend.NewRegistry()
	for _, b := range bs {
		require.NoError(t, reg.Register(b))
	}
	require.NoError(t, reg.SetActive(active))
	return reg
}

var (
	awww = &stubBackend{
		name: "awww", available: true,
		caps: backend.Capabilities{ContentKinds: []backend.ContentKind{backend.KindStaticImage, backend.KindGIF}},
	}
	utauri = &stubBackend{
		name: "wal-qt", available: true,
		caps: backend.Capabilities{ContentKinds: []backend.ContentKind{backend.KindStaticImage, backend.KindGIF, backend.KindVideo, backend.KindWebWallpaper}},
	}
	mpv = &stubBackend{
		name: "mpvpaper", available: true,
		caps: backend.Capabilities{ContentKinds: []backend.ContentKind{backend.KindVideo}},
	}
	unavailFeh = &stubBackend{
		name: "feh", available: false,
		caps: backend.Capabilities{ContentKinds: []backend.ContentKind{backend.KindStaticImage}},
	}
)

func TestPickBackend(t *testing.T) {
	priorities := config.AutoPriorities{
		Image: []string{"feh", "nonexistent", "awww", "wal-qt"},
		Video: []string{"awww", "mpvpaper", "wal-qt"},
	}
	tests := []struct {
		mode, mediaType, want, wantErr string
	}{
		{mode: "fixed", mediaType: "video", want: "awww"},
		{mode: "auto", mediaType: "image", want: "awww"},
		{mode: "auto", mediaType: "gif", want: "awww"},
		{mode: "auto", mediaType: "video", want: "mpvpaper"},
		{mode: "auto", mediaType: "web", wantErr: "no priority list configured for media category"},
	}
	for _, tt := range tests {
		t.Run(tt.mode+" "+tt.mediaType, func(t *testing.T) {
			reg := newStubRegistry(t, "awww", awww, utauri, mpv, unavailFeh)

			got, err := backend.PickBackend(reg, tt.mode, tt.mediaType, priorities)

			if tt.wantErr != "" {
				require.ErrorContains(t, err, tt.wantErr)
				return
			}
			require.NoError(t, err)
			assert.Equal(t, tt.want, got)
		})
	}
}

func TestPickBackend_NoneSupportsTheMedia(t *testing.T) {
	reg := newStubRegistry(t, "awww", awww)

	_, err := backend.PickBackend(reg, "auto", "video", config.AutoPriorities{Video: []string{"awww"}})

	require.ErrorContains(t, err, "no available backend supports")
}
