package main

import (
	"fmt"
	"io"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func runAgainstFakeDaemon(t *testing.T, args ...string) (*http.Request, string) {
	t.Helper()
	// Not t.TempDir: its long paths do not fit a Unix socket address.
	dir, err := os.MkdirTemp("", "cli")
	require.NoError(t, err)
	t.Cleanup(func() { _ = os.RemoveAll(dir) })

	socket := filepath.Join(dir, "daemon.sock")
	config := filepath.Join(dir, "config.toml")
	require.NoError(t, os.WriteFile(config, fmt.Appendf(nil, "[daemon]\nsocket_path = %q\n", socket), 0o600))
	listener, err := net.Listen("unix", socket)
	require.NoError(t, err)

	var request *http.Request
	var body []byte
	server := &http.Server{Handler: http.HandlerFunc(func(_ http.ResponseWriter, r *http.Request) {
		request = r
		body, _ = io.ReadAll(r.Body)
	})}
	go func() { _ = server.Serve(listener) }()
	t.Cleanup(func() { _ = server.Close() })

	cli := buildCLI()
	cli.SetArgs(append(args, "--config", config))
	require.NoError(t, cli.Execute())
	return request, string(body)
}

func TestPlaylistFlagsAreSentAsConfiguration(t *testing.T) {
	_, body := runAgainstFakeDaemon(t, "playlist", "create", "Night", "--type", "timer", "--interval", "1800", "--order", "random")
	assert.JSONEq(t, `{"name":"Night","configuration":{"type":"timer","interval":1800,"order":"random"}}`, body)

	_, body = runAgainstFakeDaemon(t, "playlist", "update", "1", "--interval", "60")
	assert.JSONEq(t, `{"configuration":{"interval":60}}`, body)
}

func TestFolderDeleteModeIsAQueryParameter(t *testing.T) {
	request, _ := runAgainstFakeDaemon(t, "folders", "delete", "1", "--mode", "delete_all")
	assert.Equal(t, "delete_all", request.URL.Query().Get("mode"))
}

func TestSearchIsEscaped(t *testing.T) {
	request, _ := runAgainstFakeDaemon(t, "images", "list", "--search", "a b&c")
	assert.Equal(t, "a b&c", request.URL.Query().Get("search"))
}

func TestMoveImagesToRootSendsNoFolder(t *testing.T) {
	_, body := runAgainstFakeDaemon(t, "folders", "move-images", "--image-ids", "1", "--folder-id", "0")
	assert.JSONEq(t, `{"image_ids":[1]}`, body)
}
