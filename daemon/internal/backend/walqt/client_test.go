package walqt

import (
	"context"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"
	"waypaper-engine/daemon/internal/backend/walqt/walqtclient"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func newTestControlClient(srv *httptest.Server) *controlClient {
	gen, _ := walqtclient.NewClient(srv.URL, walqtclient.WithHTTPClient(srv.Client()))
	genLoad, _ := walqtclient.NewClient(srv.URL, walqtclient.WithHTTPClient(srv.Client()))
	return &controlClient{
		gen:         gen,
		genLoad:     genLoad,
		loadTimeout: 5 * time.Second,
	}
}

func TestControlClientParallaxMove_Success(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		require.Equal(t, http.MethodPost, r.Method)
		require.Equal(t, "/wallpaper/parallax-move", r.URL.Path)
		raw, err := io.ReadAll(r.Body)
		require.NoError(t, err)
		var payload map[string]any
		require.NoError(t, json.Unmarshal(raw, &payload))
		assert.Equal(t, "DP-1", payload["name"])
		assert.Equal(t, "right", payload["direction"])
		_ = json.NewEncoder(w).Encode(map[string]any{"ok": true})
	}))
	t.Cleanup(srv.Close)

	c := newTestControlClient(srv)
	require.NoError(t, c.parallaxMove(context.Background(), "DP-1", "right"))
}
