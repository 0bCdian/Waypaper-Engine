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

func defaultPriorities() config.AutoPriorities {
	return config.AutoPriorities{
		Image: []string{"awww", "wal-qt"},
		Video: []string{"mpvpaper", "wal-qt"},
		Web:   []string{"wal-qt"},
	}
}

func TestPickBackend_FixedMode(t *testing.T) {
	reg := newStubRegistry(t, "awww", awww, utauri)
	name, err := backend.PickBackend(reg, "fixed", "video", defaultPriorities())
	require.NoError(t, err)
	assert.Equal(t, "awww", name)
}

func TestPickBackend_Auto_Image(t *testing.T) {
	reg := newStubRegistry(t, "awww", awww, utauri, mpv)
	name, err := backend.PickBackend(reg, "auto", "image", defaultPriorities())
	require.NoError(t, err)
	assert.Equal(t, "awww", name)
}

func TestPickBackend_Auto_Video(t *testing.T) {
	reg := newStubRegistry(t, "awww", awww, utauri, mpv)
	name, err := backend.PickBackend(reg, "auto", "video", defaultPriorities())
	require.NoError(t, err)
	assert.Equal(t, "mpvpaper", name)
}

func TestPickBackend_Auto_Web(t *testing.T) {
	reg := newStubRegistry(t, "awww", awww, utauri, mpv)
	name, err := backend.PickBackend(reg, "auto", "web", defaultPriorities())
	require.NoError(t, err)
	assert.Equal(t, "wal-qt", name)
}

func TestPickBackend_Auto_GIF_UsesImagePriority(t *testing.T) {
	reg := newStubRegistry(t, "awww", awww, utauri, mpv)
	name, err := backend.PickBackend(reg, "auto", "gif", defaultPriorities())
	require.NoError(t, err)
	assert.Equal(t, "awww", name)
}

func TestPickBackend_Auto_SkipsUnavailable(t *testing.T) {
	reg := newStubRegistry(t, "wal-qt", unavailFeh, utauri)
	prio := config.AutoPriorities{Image: []string{"feh", "wal-qt"}}
	name, err := backend.PickBackend(reg, "auto", "image", prio)
	require.NoError(t, err)
	assert.Equal(t, "wal-qt", name)
}

func TestPickBackend_Auto_SkipsUnregistered(t *testing.T) {
	reg := newStubRegistry(t, "awww", awww)
	prio := config.AutoPriorities{Image: []string{"nonexistent", "awww"}}
	name, err := backend.PickBackend(reg, "auto", "image", prio)
	require.NoError(t, err)
	assert.Equal(t, "awww", name)
}

func TestPickBackend_Auto_NoCompatible(t *testing.T) {
	reg := newStubRegistry(t, "awww", awww)
	prio := config.AutoPriorities{Video: []string{"awww"}}
	_, err := backend.PickBackend(reg, "auto", "video", prio)
	require.Error(t, err)
	assert.Contains(t, err.Error(), "no available backend supports")
}

func TestPickBackend_Auto_EmptyPriorityList(t *testing.T) {
	reg := newStubRegistry(t, "awww", awww)
	prio := config.AutoPriorities{Web: []string{}}
	_, err := backend.PickBackend(reg, "auto", "web", prio)
	require.Error(t, err)
	assert.Contains(t, err.Error(), "no priority list")
}

func TestPickBackend_Auto_MissingCategory(t *testing.T) {
	reg := newStubRegistry(t, "awww", awww)
	prio := config.AutoPriorities{Image: []string{"awww"}}
	_, err := backend.PickBackend(reg, "auto", "web", prio)
	require.Error(t, err)
	assert.Contains(t, err.Error(), "no priority list configured for media category")
}
