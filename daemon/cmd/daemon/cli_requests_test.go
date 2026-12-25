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
	"waypaper-engine/daemon/internal/handler/httpjson"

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
		switch r.Method + " " + r.URL.Path {
		case "GET /playlists":
			_, _ = io.WriteString(w, `[{"id":3,"name":"Evening"},{"id":4,"name":"3"}]`)
		case "GET /config":
			_, _ = io.WriteString(w, `{"app":{"theme":"dark","notifications":true},"backend":{"type":"feh","awww":{"fps":60}}}`)
		case "POST /backends/nope/activate":
			httpjson.WriteError(w, http.StatusInternalServerError, "no such backend")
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
		{"set /pics/a.jpg -m DP-1,DP-2 --mode extend", sentRequest{"POST", "/wallpaper/set", `{"path":"/pics/a.jpg","monitors":["DP-1","DP-2"],"mode":"extend"}`}},
		{"random", sentRequest{"POST", "/wallpaper/random", `{"mode":"individual"}`}},
		{"next", sentRequest{"POST", "/wallpaper/history/next", ""}},
		{"playlist start evening -m DP-1 --extend", sentRequest{"POST", "/playlists/3/start", `{"monitors":["DP-1"],"extend":true}`}},
		{"playlist pause 4", sentRequest{"POST", "/playlists/4/pause", ""}},
		{"playlist pause 3", sentRequest{"POST", "/playlists/4/pause", ""}},
		{"config set app.theme 80", sentRequest{"PATCH", "/config", `{"app":{"theme":"80"}}`}},
		{"config set app.notifications false", sentRequest{"PATCH", "/config", `{"app":{"notifications":false}}`}},
		{"config set backend.awww.fps 30", sentRequest{"PATCH", "/config/backends/awww", `{"fps":30}`}},
		{"config set backend.type awww", sentRequest{"POST", "/backends/awww/activate", ""}},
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
	for _, command := range []string{"nxt", "next now", "playlist bogus", "playlist start", "playlist stop Mornings",
		"config set app.theem nord", "config set app.notifications maybe", "config set app {}"} {
		_, err := runAgainstFakeDaemon(t, strings.Fields(command)...)
		assert.Error(t, err, command)
	}
}

func TestErrorsShowTheDaemonsMessage(t *testing.T) {
	_, err := runAgainstFakeDaemon(t, "backends", "activate", "nope")
	assert.EqualError(t, err, "no such backend")
}
