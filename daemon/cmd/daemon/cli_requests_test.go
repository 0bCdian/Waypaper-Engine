package main

import (
	"fmt"
	"io"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

type sentRequest struct{ method, path, body string }

// runAgainstFakeDaemon runs the CLI and returns the last request it sent.
func runAgainstFakeDaemon(t *testing.T, args ...string) (sentRequest, error) {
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

	var last sentRequest
	server := &http.Server{Handler: http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		body, _ := io.ReadAll(r.Body)
		last = sentRequest{r.Method, r.URL.Path, string(body)}
		if r.Method == http.MethodGet && r.URL.Path == "/playlists" {
			_, _ = io.WriteString(w, `[{"id":3,"name":"Evening"},{"id":4,"name":"3"}]`)
		}
	})}
	go func() { _ = server.Serve(listener) }()
	t.Cleanup(func() { _ = server.Close() })

	cli := buildCLI()
	cli.SetArgs(append(args, "--config", config))
	err = cli.Execute()
	return last, err
}

func TestCommandsSendRequests(t *testing.T) {
	for _, tc := range []struct {
		command string
		want    sentRequest
	}{
		{"set 42 -m DP-1,DP-2 --mode extend", sentRequest{"POST", "/wallpaper/set", `{"image_id":42,"monitors":["DP-1","DP-2"],"mode":"extend"}`}},
		{"random", sentRequest{"POST", "/wallpaper/random", `{"mode":"individual"}`}},
		{"next", sentRequest{"POST", "/wallpaper/history/next", ""}},
		{"playlist start evening -m DP-1 --extend", sentRequest{"POST", "/playlists/3/start", `{"monitors":["DP-1"],"extend":true}`}},
		{"playlist pause 4", sentRequest{"POST", "/playlists/4/pause", ""}},
		{"playlist pause 3", sentRequest{"POST", "/playlists/4/pause", ""}},
		{"playlist prev", sentRequest{"POST", "/playlists/active/previous", ""}},
	} {
		t.Run(tc.command, func(t *testing.T) {
			got, err := runAgainstFakeDaemon(t, strings.Fields(tc.command)...)
			require.NoError(t, err)
			assert.Equal(t, tc.want, got)
		})
	}
}

func TestMistypedCommandsFail(t *testing.T) {
	for _, command := range []string{"nxt", "next now", "playlist bogus", "playlist start", "playlist stop Mornings"} {
		_, err := runAgainstFakeDaemon(t, strings.Fields(command)...)
		assert.Error(t, err, command)
	}
}
