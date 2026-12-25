package backend_test

import (
	"testing"
	"waypaper-engine/daemon/internal/backend"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestRegistry_RegisterDuplicate(t *testing.T) {
	reg := backend.NewRegistry()
	b := &stubBackend{name: "dup", available: true}

	require.NoError(t, reg.Register(b))
	err := reg.Register(b)
	require.Error(t, err)
	assert.Contains(t, err.Error(), "already registered")
}

func TestRegistry_SetActive_Unavailable(t *testing.T) {
	reg := backend.NewRegistry()
	b := &stubBackend{name: "feh", available: false}

	require.NoError(t, reg.Register(b))
	err := reg.SetActive("feh")
	require.Error(t, err)
	assert.Contains(t, err.Error(), "not available")
}

func TestRegistry_Available(t *testing.T) {
	reg := backend.NewRegistry()
	require.NoError(t, reg.Register(&stubBackend{name: "beta", available: true}))
	require.NoError(t, reg.Register(&stubBackend{name: "alpha", available: false}))

	infos := reg.Available()
	require.Len(t, infos, 2)
	assert.Equal(t, "alpha", infos[0].Name)
	assert.False(t, infos[0].Available)
	assert.Equal(t, "beta", infos[1].Name)
	assert.True(t, infos[1].Available)
}
