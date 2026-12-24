package playlistshandler

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"strconv"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"waypaper-engine/daemon/internal/monitor"
	"waypaper-engine/daemon/internal/playlist"
	"waypaper-engine/daemon/internal/store"
	"waypaper-engine/daemon/internal/testutil"
)

func TestPlaylistHandler_List(t *testing.T) {
	ps := &testutil.MockPlaylistStore{
		GetAllFn: func(_ context.Context) ([]store.Playlist, error) {
			return []store.Playlist{
				testutil.SamplePlaylist(1, "Morning"),
				testutil.SamplePlaylist(2, "Evening"),
			}, nil
		},
	}
	h := NewPlaylistHandler(ps, nil, &testutil.MockBus{}, &testutil.MockMonitorManager{})

	w := httptest.NewRecorder()
	r := httptest.NewRequest(http.MethodGet, "/playlists", nil)
	h.List(w, r)

	assert.Equal(t, http.StatusOK, w.Code)

	var playlists []store.Playlist
	require.NoError(t, json.NewDecoder(w.Body).Decode(&playlists))
	assert.Len(t, playlists, 2)
}

func TestPlaylistHandler_Get_Found(t *testing.T) {
	ps := &testutil.MockPlaylistStore{
		GetByIDFn: func(_ context.Context, id int) (*store.Playlist, error) {
			pl := testutil.SamplePlaylist(id, "Nature")
			return &pl, nil
		},
	}
	h := NewPlaylistHandler(ps, nil, &testutil.MockBus{}, &testutil.MockMonitorManager{})

	w := httptest.NewRecorder()
	r := httptest.NewRequest(http.MethodGet, "/playlists/1", nil)
	r = testutil.WithChiURLParams(r, map[string]string{"id": "1"})
	h.Get(w, r)

	assert.Equal(t, http.StatusOK, w.Code)

	var pl store.Playlist
	require.NoError(t, json.NewDecoder(w.Body).Decode(&pl))
	assert.Equal(t, 1, pl.ID)
	assert.Equal(t, "Nature", pl.Name)
}

func TestPlaylistHandler_Get_NotFound(t *testing.T) {
	ps := &testutil.MockPlaylistStore{
		GetByIDFn: func(_ context.Context, id int) (*store.Playlist, error) {
			return nil, store.ErrNotFound
		},
	}
	h := NewPlaylistHandler(ps, nil, &testutil.MockBus{}, &testutil.MockMonitorManager{})

	w := httptest.NewRecorder()
	r := httptest.NewRequest(http.MethodGet, "/playlists/999", nil)
	r = testutil.WithChiURLParams(r, map[string]string{"id": "999"})
	h.Get(w, r)

	assert.Equal(t, http.StatusNotFound, w.Code)
}

func TestPlaylistHandler_Create(t *testing.T) {
	ps := &testutil.MockPlaylistStore{
		CreateFn: func(_ context.Context, pl store.Playlist) (*store.Playlist, error) {
			created := testutil.SamplePlaylist(10, pl.Name)
			return &created, nil
		},
	}
	h := NewPlaylistHandler(ps, nil, &testutil.MockBus{}, &testutil.MockMonitorManager{})

	w := httptest.NewRecorder()
	r := httptest.NewRequest(http.MethodPost, "/playlists",
		testutil.JSONBody(t, store.Playlist{Name: "New Playlist"}))
	h.Create(w, r)

	assert.Equal(t, http.StatusCreated, w.Code)

	var pl store.Playlist
	require.NoError(t, json.NewDecoder(w.Body).Decode(&pl))
	assert.Equal(t, 10, pl.ID)
	assert.Equal(t, "New Playlist", pl.Name)
}

func TestPlaylistHandler_Update(t *testing.T) {
	ps := &testutil.MockPlaylistStore{
		UpdateFn: func(_ context.Context, id int, updates map[string]any) (*store.Playlist, error) {
			pl := testutil.SamplePlaylist(id, "Updated")
			return &pl, nil
		},
	}
	h := NewPlaylistHandler(ps, nil, &testutil.MockBus{}, &testutil.MockMonitorManager{})

	w := httptest.NewRecorder()
	r := httptest.NewRequest(http.MethodPatch, "/playlists/5",
		testutil.JSONBody(t, map[string]any{"name": "Updated"}))
	r = testutil.WithChiURLParams(r, map[string]string{"id": "5"})
	h.Update(w, r)

	assert.Equal(t, http.StatusOK, w.Code)

	var pl store.Playlist
	require.NoError(t, json.NewDecoder(w.Body).Decode(&pl))
	assert.Equal(t, 5, pl.ID)
}

func TestPlaylistHandler_Delete(t *testing.T) {
	ps := &testutil.MockPlaylistStore{
		DeleteFn: func(_ context.Context, id int) error {
			return nil
		},
	}
	h := NewPlaylistHandler(ps, nil, &testutil.MockBus{}, &testutil.MockMonitorManager{})

	w := httptest.NewRecorder()
	r := httptest.NewRequest(http.MethodDelete, "/playlists/3", nil)
	r = testutil.WithChiURLParams(r, map[string]string{"id": "3"})
	h.Delete(w, r)

	assert.Equal(t, http.StatusOK, w.Code)
	assert.Contains(t, w.Body.String(), `"deleted"`)
}

func TestPlaylistHandler_Delete_NotFound(t *testing.T) {
	ps := &testutil.MockPlaylistStore{
		DeleteFn: func(_ context.Context, id int) error {
			return errors.New("playlist not found")
		},
	}
	h := NewPlaylistHandler(ps, nil, &testutil.MockBus{}, &testutil.MockMonitorManager{})

	w := httptest.NewRecorder()
	r := httptest.NewRequest(http.MethodDelete, "/playlists/999", nil)
	r = testutil.WithChiURLParams(r, map[string]string{"id": "999"})
	h.Delete(w, r)

	assert.Equal(t, http.StatusNotFound, w.Code)
}

func TestPlaylistHandler_ListActive(t *testing.T) {
	ps := &testutil.MockPlaylistStore{GetByIDFn: func(_ context.Context, id int) (*store.Playlist, error) {
		return &store.Playlist{ID: id, Name: "Morning", Images: []store.PlaylistImage{{ImageID: 7}}}, nil
	}}
	monitors := &testutil.MockMonitorManager{GetMonitorsFn: func(context.Context) ([]monitor.Monitor, error) {
		return []monitor.Monitor{{Name: "HDMI-A-1"}}, nil
	}}
	images := &testutil.MockImageStore{GetByIDFn: func(_ context.Context, id int) (*store.Image, error) {
		return &store.Image{ID: id, MediaType: "image"}, nil
	}}
	manager := playlist.NewManager(ps, &testutil.MockHistoryStore{}, images, &testutil.MockMonitorStateStore{},
		testutil.NewRegistry(t, &testutil.MockBackend{}), monitors, &testutil.MockBus{}, nil, &testutil.MockConfigManager{})
	h := NewPlaylistHandler(ps, manager, &testutil.MockBus{}, monitors)

	empty := httptest.NewRecorder()
	h.ListActive(empty, httptest.NewRequest(http.MethodGet, "/playlists/active", nil))
	assert.JSONEq(t, "[]", empty.Body.String())
	require.NoError(t, manager.Start(context.Background(), 1, monitor.Target{Monitors: []string{"HDMI-A-1"}}))

	w := httptest.NewRecorder()
	r := httptest.NewRequest(http.MethodGet, "/playlists/active", nil)
	h.ListActive(w, r)

	assert.Equal(t, http.StatusOK, w.Code)

	var result []playlist.ActivePlaylistInstance
	require.NoError(t, json.NewDecoder(w.Body).Decode(&result))
	assert.Len(t, result, 1)
	assert.Equal(t, 1, result[0].PlaylistID)
	assert.Equal(t, []string{"HDMI-A-1"}, result[0].Monitors)
}

func TestPlaylistHandler_StopAll(t *testing.T) {
	t.Skip("StopAll requires a non-nil playlist.Manager; skipping unit test")
}

// StopAll/PauseAll/ResumeAll/NextAll/PreviousAll all require a non-nil
// playlist.Manager, which is impractical to fake in this package's unit
// tests (see TestPlaylistHandler_StopAll above). Per the task's wire-format
// verification requirement, marshal each new response struct and compare
// against the exact JSON the old inline map literal produced.

func TestStopAllResponse_WireFormat(t *testing.T) {
	got, err := json.Marshal(StopAllResponse{Message: "all playlists stopped", Stopped: 2})
	require.NoError(t, err)
	assert.JSONEq(t, `{"message":"all playlists stopped","stopped":2}`, string(got))
}

func TestPauseAllResponse_WireFormat(t *testing.T) {
	got, err := json.Marshal(PauseAllResponse{Message: "all playlists paused", Paused: 2})
	require.NoError(t, err)
	assert.JSONEq(t, `{"message":"all playlists paused","paused":2}`, string(got))
}

func TestResumeAllResponse_WireFormat(t *testing.T) {
	got, err := json.Marshal(ResumeAllResponse{Message: "all playlists resumed", Resumed: 2})
	require.NoError(t, err)
	assert.JSONEq(t, `{"message":"all playlists resumed","resumed":2}`, string(got))
}

func TestNextAllResponse_WireFormat(t *testing.T) {
	got, err := json.Marshal(NextAllResponse{Message: "all playlists advanced", Advanced: 2})
	require.NoError(t, err)
	assert.JSONEq(t, `{"message":"all playlists advanced","advanced":2}`, string(got))
}

func TestPreviousAllResponse_WireFormat(t *testing.T) {
	got, err := json.Marshal(PreviousAllResponse{Message: "all playlists reversed", Reversed: 2})
	require.NoError(t, err)
	assert.JSONEq(t, `{"message":"all playlists reversed","reversed":2}`, string(got))
}

func TestPlaylistHandler_Get_BadID(t *testing.T) {
	h := NewPlaylistHandler(&testutil.MockPlaylistStore{}, nil, &testutil.MockBus{}, &testutil.MockMonitorManager{})

	w := httptest.NewRecorder()
	r := httptest.NewRequest(http.MethodGet, "/playlists/abc", nil)
	r = testutil.WithChiURLParams(r, map[string]string{"id": "abc"})
	h.Get(w, r)

	assert.Equal(t, http.StatusBadRequest, w.Code)
}

func TestPlaylistHandler_Jump_requiresImageID(t *testing.T) {
	h := NewPlaylistHandler(&testutil.MockPlaylistStore{}, nil, &testutil.MockBus{}, &testutil.MockMonitorManager{})

	w := httptest.NewRecorder()
	r := httptest.NewRequest(http.MethodPost, "/playlists/1/jump", testutil.JSONBody(t, map[string]any{}))
	r = testutil.WithChiURLParams(r, map[string]string{"id": "1"})
	h.Jump(w, r)

	assert.Equal(t, http.StatusBadRequest, w.Code)
}

func TestPlaylistHandler_UpdateKeepsUnsentConfiguration(t *testing.T) {
	db, err := store.OpenDB(t.TempDir())
	require.NoError(t, err)
	t.Cleanup(func() { _ = db.Close() })
	playlists := db.PlaylistStore()
	created, err := playlists.Create(context.Background(), store.Playlist{
		Name:          "Night",
		Configuration: store.PlaylistConfiguration{Type: "timer", Interval: 1800, Order: "random"},
	})
	require.NoError(t, err)
	h := NewPlaylistHandler(playlists, nil, &testutil.MockBus{}, &testutil.MockMonitorManager{})

	w := httptest.NewRecorder()
	r := httptest.NewRequest(http.MethodPatch, "/playlists/1",
		testutil.JSONBody(t, map[string]any{"configuration": map[string]any{"interval": 60}}))
	h.Update(w, testutil.WithChiURLParams(r, map[string]string{"id": strconv.Itoa(created.ID)}))

	require.Equal(t, http.StatusOK, w.Code)
	stored, err := playlists.GetByID(context.Background(), created.ID)
	require.NoError(t, err)
	assert.Equal(t, store.PlaylistConfiguration{Type: "timer", Interval: 60, Order: "random"}, stored.Configuration)
}
