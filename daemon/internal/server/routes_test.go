package server

import (
	"context"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/stretchr/testify/assert"
)

func TestRouter_ActivePlaylistsWaitForStartupRestore(t *testing.T) {
	ctx, cancel := context.WithCancel(context.Background())
	cancel()
	w := httptest.NewRecorder()
	req := httptest.NewRequest(http.MethodGet, "/playlists/active", nil).WithContext(ctx)

	NewRouter(Handlers{BackendReady: make(chan struct{})}, nil).ServeHTTP(w, req)

	assert.Equal(t, http.StatusOK, w.Code, "the handler ran before the restore finished")
	assert.Empty(t, w.Body.String())
}
