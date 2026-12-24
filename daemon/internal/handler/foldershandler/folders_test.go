package foldershandler

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"waypaper-engine/daemon/internal/handler/imageshandler"
	"waypaper-engine/daemon/internal/store"
	"waypaper-engine/daemon/internal/testutil"
)

func TestFolderHandler_List(t *testing.T) {
	fs := &testutil.MockFolderStore{
		GetAllFn: func(_ context.Context, parentID *int) ([]store.Folder, error) {
			return []store.Folder{
				testutil.SampleFolder(1, "Landscapes"),
				testutil.SampleFolder(2, "Portraits"),
			}, nil
		},
	}
	h := NewFolderHandler(fs, &testutil.MockImageStore{}, &testutil.MockBus{}, nil)

	w := httptest.NewRecorder()
	r := httptest.NewRequest(http.MethodGet, "/folders", nil)
	h.List(w, r)

	assert.Equal(t, http.StatusOK, w.Code)

	var body map[string][]store.Folder
	require.NoError(t, json.NewDecoder(w.Body).Decode(&body))
	assert.Len(t, body["data"], 2)
}

func TestFolderHandler_List_Search(t *testing.T) {
	fs := &testutil.MockFolderStore{
		SearchFn: func(_ context.Context, query string) ([]store.Folder, error) {
			return []store.Folder{testutil.SampleFolder(1, "Landscapes")}, nil
		},
	}
	h := NewFolderHandler(fs, &testutil.MockImageStore{}, &testutil.MockBus{}, nil)

	w := httptest.NewRecorder()
	r := httptest.NewRequest(http.MethodGet, "/folders?search=land", nil)
	h.List(w, r)

	assert.Equal(t, http.StatusOK, w.Code)

	var body map[string][]store.Folder
	require.NoError(t, json.NewDecoder(w.Body).Decode(&body))
	assert.Len(t, body["data"], 1)
}

func TestFolderHandler_Get_Found(t *testing.T) {
	fs := &testutil.MockFolderStore{
		GetByIDFn: func(_ context.Context, id int) (*store.Folder, error) {
			f := testutil.SampleFolder(id, "Photos")
			return &f, nil
		},
	}
	h := NewFolderHandler(fs, &testutil.MockImageStore{}, &testutil.MockBus{}, nil)

	w := httptest.NewRecorder()
	r := httptest.NewRequest(http.MethodGet, "/folders/1", nil)
	r = testutil.WithChiURLParams(r, map[string]string{"id": "1"})
	h.Get(w, r)

	assert.Equal(t, http.StatusOK, w.Code)

	var folder store.Folder
	require.NoError(t, json.NewDecoder(w.Body).Decode(&folder))
	assert.Equal(t, 1, folder.ID)
}

func TestFolderHandler_Get_NotFound(t *testing.T) {
	fs := &testutil.MockFolderStore{
		GetByIDFn: func(_ context.Context, id int) (*store.Folder, error) {
			return nil, store.ErrNotFound
		},
	}
	h := NewFolderHandler(fs, &testutil.MockImageStore{}, &testutil.MockBus{}, nil)

	w := httptest.NewRecorder()
	r := httptest.NewRequest(http.MethodGet, "/folders/999", nil)
	r = testutil.WithChiURLParams(r, map[string]string{"id": "999"})
	h.Get(w, r)

	assert.Equal(t, http.StatusNotFound, w.Code)
}

func TestFolderHandler_GetPath(t *testing.T) {
	fs := &testutil.MockFolderStore{
		GetPathFn: func(_ context.Context, id int) ([]store.Folder, error) {
			return []store.Folder{
				testutil.SampleFolder(1, "Root"),
				testutil.SampleFolder(2, "Sub"),
				testutil.SampleFolder(3, "Deep"),
			}, nil
		},
	}
	h := NewFolderHandler(fs, &testutil.MockImageStore{}, &testutil.MockBus{}, nil)

	w := httptest.NewRecorder()
	r := httptest.NewRequest(http.MethodGet, "/folders/3/path", nil)
	r = testutil.WithChiURLParams(r, map[string]string{"id": "3"})
	h.GetPath(w, r)

	assert.Equal(t, http.StatusOK, w.Code)

	var body map[string][]store.Folder
	require.NoError(t, json.NewDecoder(w.Body).Decode(&body))
	assert.Len(t, body["data"], 3)
}

func TestFolderHandler_Create(t *testing.T) {
	fs := &testutil.MockFolderStore{
		CreateFn: func(_ context.Context, folder store.Folder) (*store.Folder, error) {
			created := testutil.SampleFolder(10, folder.Name)
			return &created, nil
		},
	}
	h := NewFolderHandler(fs, &testutil.MockImageStore{}, &testutil.MockBus{}, nil)

	w := httptest.NewRecorder()
	r := httptest.NewRequest(http.MethodPost, "/folders",
		strings.NewReader(`{"name":"Photos"}`))
	h.Create(w, r)

	assert.Equal(t, http.StatusCreated, w.Code)

	var folder store.Folder
	require.NoError(t, json.NewDecoder(w.Body).Decode(&folder))
	assert.Equal(t, "Photos", folder.Name)
}

func TestFolderHandler_Create_EmptyName(t *testing.T) {
	h := NewFolderHandler(&testutil.MockFolderStore{}, &testutil.MockImageStore{}, &testutil.MockBus{}, nil)

	w := httptest.NewRecorder()
	r := httptest.NewRequest(http.MethodPost, "/folders",
		strings.NewReader(`{"name":""}`))
	h.Create(w, r)

	assert.Equal(t, http.StatusBadRequest, w.Code)
}

func TestFolderHandler_Update_RejectsMoveInsideItself(t *testing.T) {
	fs := &testutil.MockFolderStore{
		GetPathFn: func(_ context.Context, _ int) ([]store.Folder, error) {
			return []store.Folder{testutil.SampleFolder(1, "Parent"), testutil.SampleFolder(2, "Child")}, nil
		},
		UpdateFn: func(_ context.Context, id int, _ map[string]any) (*store.Folder, error) {
			f := testutil.SampleFolder(id, "Moved")
			return &f, nil
		},
	}
	h := NewFolderHandler(fs, &testutil.MockImageStore{}, &testutil.MockBus{}, nil)

	for id, want := range map[string]int{"1": http.StatusBadRequest, "2": http.StatusBadRequest, "3": http.StatusOK} {
		w := httptest.NewRecorder()
		r := httptest.NewRequest(http.MethodPatch, "/folders/"+id, strings.NewReader(`{"parent_id":2}`))
		h.Update(w, testutil.WithChiURLParams(r, map[string]string{"id": id}))
		assert.Equal(t, want, w.Code, "folder %s", id)
	}
}

func TestFolderHandler_Delete(t *testing.T) {
	fs := &testutil.MockFolderStore{
		GetByIDFn: func(_ context.Context, id int) (*store.Folder, error) {
			f := testutil.SampleFolder(id, "ToDelete")
			return &f, nil
		},
		GetAllFn: func(_ context.Context, parentID *int) ([]store.Folder, error) {
			return []store.Folder{}, nil
		},
		DeleteFn: func(_ context.Context, id int) error {
			return nil
		},
	}
	imgStore := &testutil.MockImageStore{
		GetAllFn: func(_ context.Context, opts store.ImageQueryOpts) (*store.PaginatedResult[store.Image], error) {
			return &store.PaginatedResult[store.Image]{Data: []store.Image{}}, nil
		},
	}
	h := NewFolderHandler(fs, imgStore, &testutil.MockBus{}, nil)

	w := httptest.NewRecorder()
	r := httptest.NewRequest(http.MethodDelete, "/folders/1", nil)
	r = testutil.WithChiURLParams(r, map[string]string{"id": "1"})
	h.Delete(w, r)

	assert.Equal(t, http.StatusOK, w.Code)

	var body map[string]any
	require.NoError(t, json.NewDecoder(w.Body).Decode(&body))
	assert.Equal(t, true, body["deleted"])
}

func TestFolderHandler_DeleteAllCleansUpImages(t *testing.T) {
	file := filepath.Join(t.TempDir(), "a.mp4")
	preview := filepath.Join(t.TempDir(), "a-preview.mp4")
	for _, path := range []string{file, preview} {
		require.NoError(t, os.WriteFile(path, nil, 0o600))
	}
	image := store.Image{ID: 3, Path: file, PreviewPath: preview}

	images := []store.Image{image}
	imgStore := &testutil.MockImageStore{
		GetAllFn: func(context.Context, store.ImageQueryOpts) (*store.PaginatedResult[store.Image], error) {
			return &store.PaginatedResult[store.Image]{Data: images}, nil
		},
		GetByIDFn: func(context.Context, int) (*store.Image, error) { return &image, nil },
		DeleteFn: func(_ context.Context, ids []int) (int, error) {
			images = nil
			return len(ids), nil
		},
	}
	var updated []int
	playlistStore := &testutil.MockPlaylistStore{
		GetAllFn: func(context.Context) ([]store.Playlist, error) {
			return []store.Playlist{{ID: 7, Images: []store.PlaylistImage{{ImageID: 3}}}}, nil
		},
		UpdateFn: func(_ context.Context, id int, _ map[string]any) (*store.Playlist, error) {
			updated = append(updated, id)
			return nil, nil
		},
	}
	deleter := imageshandler.NewImageHandler(imgStore, &testutil.MockMonitorStateStore{}, &testutil.MockHistoryStore{},
		playlistStore, nil, &testutil.MockBus{}, nil, func(context.Context, int) error { return nil })
	folderStore := &testutil.MockFolderStore{
		GetByIDFn: func(context.Context, int) (*store.Folder, error) { return &store.Folder{ID: 1}, nil },
		GetAllFn:  func(context.Context, *int) ([]store.Folder, error) { return nil, nil },
		DeleteFn:  func(context.Context, int) error { return nil },
	}
	h := NewFolderHandler(folderStore, imgStore, &testutil.MockBus{}, deleter.DeleteImages)

	w := httptest.NewRecorder()
	r := httptest.NewRequest(http.MethodDelete, "/folders/1?mode=delete_all", nil)
	h.Delete(w, testutil.WithChiURLParams(r, map[string]string{"id": "1"}))

	assert.Equal(t, http.StatusOK, w.Code)
	assert.Equal(t, []int{7}, updated)
	assert.NoFileExists(t, file)
	assert.NoFileExists(t, preview)
}

func TestFolderHandler_MoveImages(t *testing.T) {
	imgStore := &testutil.MockImageStore{
		UpdateFn: func(_ context.Context, id int, updates map[string]any) (*store.Image, error) {
			img := testutil.SampleImage(id)
			return &img, nil
		},
	}
	h := NewFolderHandler(&testutil.MockFolderStore{}, imgStore, &testutil.MockBus{}, nil)

	w := httptest.NewRecorder()
	folderID := 5
	r := httptest.NewRequest(http.MethodPost, "/folders/move-images",
		testutil.JSONBody(t, map[string]any{"image_ids": []int{1, 2, 3}, "folder_id": folderID}))
	h.MoveImages(w, r)

	assert.Equal(t, http.StatusOK, w.Code)

	var body map[string]any
	require.NoError(t, json.NewDecoder(w.Body).Decode(&body))
	assert.Equal(t, float64(3), body["moved"])
}
