package system

import (
	"os"
	"path/filepath"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestClaimUniquePath(t *testing.T) {
	path := filepath.Join(t.TempDir(), "file.png")
	mkdir := func(name string) error { return os.Mkdir(name, 0o755) }

	for _, want := range []string{"file.png", "file_1.png", "file_2.png"} {
		got, err := ClaimUniquePath(path, mkdir)
		require.NoError(t, err)
		assert.Equal(t, want, filepath.Base(got))
	}
}

func TestClaimUniquePath_ReturnsOtherErrors(t *testing.T) {
	_, err := ClaimUniquePath(filepath.Join(t.TempDir(), "missing", "file.png"), func(name string) error {
		return os.Mkdir(name, 0o755)
	})

	assert.ErrorIs(t, err, os.ErrNotExist)
}

func TestRuntimeDir_Fallback(t *testing.T) {
	t.Setenv("XDG_RUNTIME_DIR", "")

	got := RuntimeDir()

	assert.Contains(t, got, "waypaper-engine-")
}

func TestExpandPath(t *testing.T) {
	t.Setenv("HOME", "/home/me")
	t.Setenv("TEST_WP_DIR", "/tmp/test")

	for path, want := range map[string]string{
		"":                 "",
		"~":                "/home/me",
		"~/foo":            "/home/me/foo",
		"$TEST_WP_DIR/sub": "/tmp/test/sub",
		"/foo/bar/../baz":  "/foo/baz",
	} {
		assert.Equal(t, want, ExpandPath(path), path)
	}
}
