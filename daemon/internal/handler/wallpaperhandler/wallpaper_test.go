package wallpaperhandler

import (
	"encoding/json"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"waypaper-engine/daemon/internal/monitor"
)

func TestSetWallpaperResponse_WireFormat(t *testing.T) {
	for _, status := range []string{"set", "superseded"} {
		got, err := json.Marshal(SetWallpaperResponse{
			Status:  status,
			ImageID: 42,
			Monitor: "DP-1",
			Mode:    monitor.ModeIndividual,
		})
		require.NoError(t, err)
		want := `{"status":"` + status + `","image_id":42,"monitor":"DP-1","mode":"` + string(monitor.ModeIndividual) + `"}`
		assert.JSONEq(t, want, string(got))
	}
}

func TestClearHistoryResponse_WireFormat(t *testing.T) {
	got, err := json.Marshal(ClearHistoryResponse{Status: "cleared"})
	require.NoError(t, err)
	assert.JSONEq(t, `{"status":"cleared"}`, string(got))
}
