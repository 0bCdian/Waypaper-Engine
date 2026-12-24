package backendshandler

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"waypaper-engine/daemon/internal/backend"
	"waypaper-engine/daemon/internal/control"
	"waypaper-engine/daemon/internal/handler/httpjson"
	"waypaper-engine/daemon/internal/testutil"
)

func TestBackendHandler_List(t *testing.T) {
	reg := testutil.NewRegistry(t,
		&testutil.MockBackend{NameFn: func() string { return "awww" }},
		&testutil.MockBackend{NameFn: func() string { return "swaybg" }},
	)
	bus := &testutil.MockBus{}
	h := NewBackendHandler(reg, control.NewController(&testutil.MockConfigManager{}, reg, bus, nil))

	w := httptest.NewRecorder()
	r := httptest.NewRequest(http.MethodGet, "/backends", nil)
	h.List(w, r)

	assert.Equal(t, http.StatusOK, w.Code)

	var infos []backend.BackendInfo
	require.NoError(t, json.NewDecoder(w.Body).Decode(&infos))
	assert.Len(t, infos, 2)
	assert.Equal(t, "awww", infos[0].Name)
}

func TestBackendHandler_Activate_Success(t *testing.T) {
	reg := testutil.NewRegistry(t,
		&testutil.MockBackend{NameFn: func() string { return "awww" }},
		&testutil.MockBackend{NameFn: func() string { return "swaybg" }},
	)
	bus := &testutil.MockBus{}
	h := NewBackendHandler(reg, control.NewController(&testutil.MockConfigManager{}, reg, bus, nil))

	w := httptest.NewRecorder()
	r := httptest.NewRequest(http.MethodPost, "/backends/swaybg/activate", nil)
	r = testutil.WithChiURLParams(r, map[string]string{"name": "swaybg"})
	h.Activate(w, r)

	assert.Equal(t, http.StatusOK, w.Code)
	assert.JSONEq(t, `{"status":"activated","backend":"swaybg"}`, w.Body.String())
}

func TestBackendHandler_Activate_NotRegistered(t *testing.T) {
	reg := testutil.NewRegistry(t, &testutil.MockBackend{NameFn: func() string { return "awww" }})
	bus := &testutil.MockBus{}
	h := NewBackendHandler(reg, control.NewController(&testutil.MockConfigManager{}, reg, bus, nil))

	w := httptest.NewRecorder()
	r := httptest.NewRequest(http.MethodPost, "/backends/unknown/activate", nil)
	r = testutil.WithChiURLParams(r, map[string]string{"name": "unknown"})
	h.Activate(w, r)

	assert.Equal(t, http.StatusInternalServerError, w.Code)

	var apiErr httpjson.APIError
	require.NoError(t, json.NewDecoder(w.Body).Decode(&apiErr))
	assert.Contains(t, apiErr.Error, "not registered")
}

func TestBackendHandler_Activate_InitializeFailureRollsBack(t *testing.T) {
	prevBackend := &testutil.MockBackend{NameFn: func() string { return "awww" }}
	nextBackend := &testutil.MockBackend{
		NameFn: func() string { return "feh" },
		InitializeFn: func(_ context.Context) error {
			return errors.New("boom")
		},
	}

	reg := testutil.NewRegistry(t, prevBackend, nextBackend)

	bus := &testutil.MockBus{}
	h := NewBackendHandler(reg, control.NewController(&testutil.MockConfigManager{}, reg, bus, nil))

	w := httptest.NewRecorder()
	r := httptest.NewRequest(http.MethodPost, "/backends/feh/activate", nil)
	r = testutil.WithChiURLParams(r, map[string]string{"name": "feh"})
	h.Activate(w, r)

	assert.Equal(t, http.StatusInternalServerError, w.Code)
	assert.Equal(t, "awww", reg.Active().Name(), "active backend should be rolled back")

	var apiErr httpjson.APIError
	require.NoError(t, json.NewDecoder(w.Body).Decode(&apiErr))
	assert.Contains(t, apiErr.Error, "activate backend feh")
}
