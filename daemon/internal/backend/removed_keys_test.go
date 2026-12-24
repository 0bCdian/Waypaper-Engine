package backend_test

import (
	"os"
	"path/filepath"
	"testing"

	"waypaper-engine/daemon/internal/backend"
	backendawww "waypaper-engine/daemon/internal/backend/awww"
	backendwalqt "waypaper-engine/daemon/internal/backend/walqt"
	"waypaper-engine/daemon/internal/config"

	"github.com/spf13/viper"
	"github.com/stretchr/testify/require"
)

func TestConfigWithRemovedKeysStillLoads(t *testing.T) {
	path := filepath.Join(t.TempDir(), "config.toml")
	require.NoError(t, os.WriteFile(path, []byte(`
[backend]
type = "wal-qt"
transition_duration_seconds = 2.5

[backend.awww]
transition-type = "fade"

[backend.wal-qt]
expected_service = "wal-qt"
expected_api_version = "0"
fill_color = "000000ff"
`), 0o600))

	cfg, err := config.NewViperManager(path)
	require.NoError(t, err)
	t.Cleanup(func() { _ = cfg.Close() })

	backends := []backend.Backend{backendawww.New(), backendwalqt.New()}
	require.NoError(t, cfg.EnsureDefaultsPersisted(func(v *viper.Viper) {
		for _, b := range backends {
			b.RegisterDefaults(v)
		}
	}))
	_, err = cfg.GetConfig()
	require.NoError(t, err)

	for _, b := range backends {
		raw, err := cfg.GetBackendConfig(b.Name())
		require.NoError(t, err)
		require.NoError(t, b.ValidateConfig(raw))
		require.NoError(t, cfg.SetBackendConfig(b.Name(), raw))
	}
}
