package wallpaper

import (
	"context"
	"encoding/json"
	"os"
	"path/filepath"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"waypaper-engine/daemon/internal/backend"
	"waypaper-engine/daemon/internal/store"
)

func TestMergeConfigValues_DefaultsOnly(t *testing.T) {
	schema := []byte(`{"speed":{"type":"number","default":1.5},"flag":{"type":"bool","default":false}}`)
	got, err := mergeConfigValues(schema, nil)
	require.NoError(t, err)
	var m map[string]any
	require.NoError(t, json.Unmarshal(got, &m))
	assert.Equal(t, float64(1.5), m["speed"])
	assert.Equal(t, false, m["flag"])
}

func TestMergeConfigValues_Overrides(t *testing.T) {
	schema := []byte(`{"speed":{"type":"number","default":1},"tone":{"type":"string","default":"a"}}`)
	over := []byte(`{"speed":3,"tone":"b","unknown":99}`)
	got, err := mergeConfigValues(schema, over)
	require.NoError(t, err)
	var m map[string]any
	require.NoError(t, json.Unmarshal(got, &m))
	assert.Equal(t, float64(3), m["speed"])
	assert.Equal(t, "b", m["tone"])
	_, hasUnknown := m["unknown"]
	assert.False(t, hasUnknown, "undefined schema keys must be ignored")
}

func TestMergeConfigValues_EmptySchema(t *testing.T) {
	got, err := mergeConfigValues(nil, []byte(`{"x":1}`))
	require.NoError(t, err)
	assert.Equal(t, "{}", string(got))
}

func TestSyncWebImage_WritesManifestWithoutActiveBackend(t *testing.T) {
	tests := []struct {
		name      string
		overrides string
		want      map[string]any
	}{
		{"new overrides replace the old", `{"speed":3}`, map[string]any{"speed": float64(3)}},
		{"unreadable overrides do not block the capabilities", `[`, map[string]any{"speed": float64(1)}},
		{"empty overrides are removed", `{}`, nil},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			manifest := filepath.Join(t.TempDir(), "waypaper.json")
			require.NoError(t, os.WriteFile(manifest,
				[]byte(`{"title":"kept","wallpaper_config_overrides":{"speed":1}}`), 0o644))

			SyncWebImageToRenderer(context.Background(), backend.NewRegistry(), &store.Image{
				MediaType:                "web",
				WallpaperConfigOverrides: json.RawMessage(tt.overrides),
				WebMeta:                  &store.WebMeta{ManifestPath: manifest, Capabilities: store.WebCapabilities{AudioReactive: true}},
			})

			raw, err := os.ReadFile(manifest)
			require.NoError(t, err)
			var got struct {
				Title        string                `json:"title"`
				Capabilities store.WebCapabilities `json:"capabilities"`
				Overrides    map[string]any        `json:"wallpaper_config_overrides"`
			}
			require.NoError(t, json.Unmarshal(raw, &got))
			assert.Equal(t, "kept", got.Title)
			assert.Equal(t, store.WebCapabilities{AudioReactive: true}, got.Capabilities)
			assert.Equal(t, tt.want, got.Overrides)
		})
	}
}
