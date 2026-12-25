package store_test

import (
	"context"
	"errors"
	"sync"
	"testing"
	"time"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"waypaper-engine/daemon/internal/store"
	"waypaper-engine/daemon/internal/testutil"
)

func TestImageStore_CreateAndGetByID(t *testing.T) {
	db := testutil.OpenTestDB(t)
	is := db.ImageStore()
	ctx := context.Background()

	img1 := testutil.SampleImage(0)
	img1.Name = "first.jpg"
	img2 := testutil.SampleImage(0)
	img2.Name = "second.jpg"

	created, err := is.Create(ctx, []store.Image{img1, img2})
	require.NoError(t, err)
	require.Len(t, created, 2)
	assert.Equal(t, 1, created[0].ID)
	assert.Equal(t, 2, created[1].ID)

	got, err := is.GetByID(ctx, 1)
	require.NoError(t, err)
	assert.Equal(t, "first.jpg", got.Name)

	got, err = is.GetByID(ctx, 2)
	require.NoError(t, err)
	assert.Equal(t, "second.jpg", got.Name)
}

func TestImageStore_GetAll_Pagination(t *testing.T) {
	db := testutil.OpenTestDB(t)
	is := db.ImageStore()
	ctx := context.Background()

	imgs := make([]store.Image, 10)
	for i := range imgs {
		imgs[i] = testutil.SampleImage(0)
		imgs[i].Name = "img_" + string(rune('a'+i)) + ".jpg"
		imgs[i].Checksum = "sha256:pag" + string(rune('a'+i))
	}
	_, err := is.Create(ctx, imgs)
	require.NoError(t, err)

	page1, err := is.GetAll(ctx, store.ImageQueryOpts{Page: 1, PerPage: 3})
	require.NoError(t, err)
	assert.Len(t, page1.Data, 3)
	assert.Equal(t, 10, page1.Pagination.TotalItems)
	assert.Equal(t, 4, page1.Pagination.TotalPages)

	page4, err := is.GetAll(ctx, store.ImageQueryOpts{Page: 4, PerPage: 3})
	require.NoError(t, err)
	assert.Len(t, page4.Data, 1)
}

func TestImageStore_GetAll_PaletteSimilarTo_NotFound(t *testing.T) {
	db := testutil.OpenTestDB(t)
	is := db.ImageStore()
	bad := 999
	_, err := is.GetAll(context.Background(), store.ImageQueryOpts{
		Page:             1,
		PerPage:          50,
		PaletteSimilarTo: &bad,
	})
	require.Error(t, err)
	assert.True(t, errors.Is(err, store.ErrNotFound))
}

func TestImageStore_Create_KeepsMediaDetails(t *testing.T) {
	db := testutil.OpenTestDB(t)
	is := db.ImageStore()
	ctx := context.Background()

	img := testutil.SampleImage(0)
	img.Name = "Fluid Web"
	img.MediaType = "web"
	img.Duration = 12.5
	img.Format = "html"
	img.Path = "/cache/pkg/index.html"
	img.PreviewPath = "/cache/pkg/preview.gif"
	img.WebMeta = &store.WebMeta{
		PackageRoot:  "/cache/pkg",
		ManifestPath: "/cache/pkg/waypaper.json",
		EntryPath:    "/cache/pkg/index.html",
		Title:        "Colorful Fluid",
	}
	created, err := is.Create(ctx, []store.Image{img})
	require.NoError(t, err)
	id := created[0].ID

	got, err := is.GetByID(ctx, id)
	require.NoError(t, err)
	assert.Equal(t, "/cache/pkg/preview.gif", got.PreviewPath)
	assert.Equal(t, 12.5, got.Duration)
	require.NotNil(t, got.WebMeta)
	assert.Equal(t, "/cache/pkg", got.WebMeta.PackageRoot)
	assert.Equal(t, "Colorful Fluid", got.WebMeta.Title)
}

func TestImageStore_Update(t *testing.T) {
	db := testutil.OpenTestDB(t)
	is := db.ImageStore()
	ctx := context.Background()

	img := testutil.SampleImage(0)
	img.Name = "original.jpg"
	created, err := is.Create(ctx, []store.Image{img})
	require.NoError(t, err)
	id := created[0].ID

	updated, err := is.Update(ctx, id, map[string]any{"name": "renamed.jpg"})
	require.NoError(t, err)
	assert.Equal(t, "renamed.jpg", updated.Name)
	assert.Equal(t, img.Width, updated.Width)
	assert.Equal(t, img.Height, updated.Height)
	assert.Equal(t, img.MediaType, updated.MediaType)
}

func TestImageStore_Delete(t *testing.T) {
	db := testutil.OpenTestDB(t)
	is := db.ImageStore()
	ctx := context.Background()

	imgs := make([]store.Image, 3)
	for i := range imgs {
		imgs[i] = testutil.SampleImage(0)
		imgs[i].Name = "del_" + string(rune('a'+i)) + ".jpg"
		imgs[i].Checksum = "sha256:del_" + string(rune('a'+i))
	}
	created, err := is.Create(ctx, imgs)
	require.NoError(t, err)

	deleted, err := is.Delete(ctx, []int{created[0].ID, created[1].ID})
	require.NoError(t, err)
	assert.Equal(t, 2, deleted)

	count, err := is.Count(ctx)
	require.NoError(t, err)
	assert.Equal(t, 1, count)
}

func TestImageStore_GetAllTags(t *testing.T) {
	db := testutil.OpenTestDB(t)
	is := db.ImageStore()
	ctx := context.Background()

	img1 := testutil.SampleImage(0)
	img1.Tags = []string{"nature", "sunset"}
	img1.Checksum = "sha256:tags1"

	img2 := testutil.SampleImage(0)
	img2.Tags = []string{"nature", "ocean"}
	img2.Checksum = "sha256:tags2"

	_, err := is.Create(ctx, []store.Image{img1, img2})
	require.NoError(t, err)

	tags, err := is.GetAllTags(ctx)
	require.NoError(t, err)
	assert.Len(t, tags, 3)
	assert.ElementsMatch(t, []string{"nature", "sunset", "ocean"}, tags)
}

func TestFolderStore_GetAll_ParentFilter(t *testing.T) {
	db := testutil.OpenTestDB(t)
	fs := db.FolderStore()
	ctx := context.Background()

	root, err := fs.Create(ctx, store.Folder{Name: "Root"})
	require.NoError(t, err)

	parentID := root.ID
	_, err = fs.Create(ctx, store.Folder{Name: "Child", ParentID: &parentID})
	require.NoError(t, err)

	// GetAll(nil) returns root-level folders (those without a parent)
	rootFolders, err := fs.GetAll(ctx, nil)
	require.NoError(t, err)
	assert.Len(t, rootFolders, 1)
	assert.Equal(t, "Root", rootFolders[0].Name)

	// GetAll with parent ID returns children of that folder
	children, err := fs.GetAll(ctx, &parentID)
	require.NoError(t, err)
	assert.Len(t, children, 1)
	assert.Equal(t, "Child", children[0].Name)
}

func TestFolderStore_GetPath(t *testing.T) {
	db := testutil.OpenTestDB(t)
	fs := db.FolderStore()
	ctx := context.Background()

	grandparent, err := fs.Create(ctx, store.Folder{Name: "Grandparent"})
	require.NoError(t, err)

	gpID := grandparent.ID
	parent, err := fs.Create(ctx, store.Folder{Name: "Parent", ParentID: &gpID})
	require.NoError(t, err)

	pID := parent.ID
	child, err := fs.Create(ctx, store.Folder{Name: "Child", ParentID: &pID})
	require.NoError(t, err)

	path, err := fs.GetPath(ctx, child.ID)
	require.NoError(t, err)
	require.Len(t, path, 3)
	assert.Equal(t, "Grandparent", path[0].Name)
	assert.Equal(t, "Parent", path[1].Name)
	assert.Equal(t, "Child", path[2].Name)
}

func TestFolderStore_Update(t *testing.T) {
	db := testutil.OpenTestDB(t)
	fs := db.FolderStore()
	ctx := context.Background()

	created, err := fs.Create(ctx, store.Folder{Name: "Old Name"})
	require.NoError(t, err)

	updated, err := fs.Update(ctx, created.ID, map[string]any{"name": "New Name"})
	require.NoError(t, err)
	assert.Equal(t, "New Name", updated.Name)
}

func TestFolderStore_Delete(t *testing.T) {
	db := testutil.OpenTestDB(t)
	fs := db.FolderStore()
	ctx := context.Background()

	created, err := fs.Create(ctx, store.Folder{Name: "Doomed"})
	require.NoError(t, err)

	err = fs.Delete(ctx, created.ID)
	require.NoError(t, err)

	_, err = fs.GetByID(ctx, created.ID)
	require.Error(t, err)
	assert.Contains(t, err.Error(), "not found")
}

func TestFolderStore_Search(t *testing.T) {
	db := testutil.OpenTestDB(t)
	fs := db.FolderStore()
	ctx := context.Background()

	_, err := fs.Create(ctx, store.Folder{Name: "Photos"})
	require.NoError(t, err)
	_, err = fs.Create(ctx, store.Folder{Name: "Videos"})
	require.NoError(t, err)

	results, err := fs.Search(ctx, "photo")
	require.NoError(t, err)
	require.Len(t, results, 1)
	assert.Equal(t, "Photos", results[0].Name)
}

func TestPlaylistStore_SavePlaybackState(t *testing.T) {
	db := testutil.OpenTestDB(t)
	ps := db.PlaylistStore()
	ctx := context.Background()

	created, err := ps.Create(ctx, testutil.SamplePlaylist(0, "WithPlayback"))
	require.NoError(t, err)

	pb := &store.PlaylistPlayback{
		WasRunning:   true,
		CurrentIndex: 2,
		Paused:       true,
		Monitors:     []string{"DP-1"},
		Extend:       true,
		TimerIndices: []int{1, 0},
	}
	err = ps.SavePlaybackState(ctx, created.ID, pb)
	require.NoError(t, err)

	got, err := ps.GetByID(ctx, created.ID)
	require.NoError(t, err)
	require.NotNil(t, got.Playback)
	assert.True(t, got.Playback.WasRunning)
	assert.Equal(t, 2, got.Playback.CurrentIndex)
	assert.True(t, got.Playback.Paused)
	assert.Equal(t, []string{"DP-1"}, got.Playback.Monitors)
	assert.True(t, got.Playback.Extend)
	assert.Equal(t, []int{1, 0}, got.Playback.TimerIndices)

	err = ps.SavePlaybackState(ctx, created.ID, nil)
	require.NoError(t, err)
	got, err = ps.GetByID(ctx, created.ID)
	require.NoError(t, err)
	assert.Nil(t, got.Playback)
}

func TestPlaylistStore_Delete(t *testing.T) {
	db := testutil.OpenTestDB(t)
	ps := db.PlaylistStore()
	ctx := context.Background()

	created, err := ps.Create(ctx, testutil.SamplePlaylist(0, "Ephemeral"))
	require.NoError(t, err)

	err = ps.Delete(ctx, created.ID)
	require.NoError(t, err)

	_, err = ps.GetByID(ctx, created.ID)
	require.Error(t, err)
}

func newHistoryEntry(imageID int, monitors []string) store.ImageHistoryEntry {
	return store.ImageHistoryEntry{
		ImageID:   imageID,
		ImageName: "wallpaper.jpg",
		Monitors:  monitors,
		Mode:      "individual",
		SetAt:     time.Now(),
		Source:    store.HistorySource{Type: "manual"},
		Backend:   "awww",
	}
}

func TestHistoryStore_AppendAndGetRecent(t *testing.T) {
	db := testutil.OpenTestDB(t)
	hs := db.HistoryStore()
	ctx := context.Background()

	for i := 1; i <= 3; i++ {
		_, err := hs.Append(ctx, newHistoryEntry(i, []string{"HDMI-A-1"}))
		require.NoError(t, err)
	}

	entries, err := hs.GetRecent(ctx, store.HistoryQueryOpts{Limit: 50})
	require.NoError(t, err)
	require.Len(t, entries, 3)

	// Newest first (highest ID first)
	assert.Greater(t, entries[0].ID, entries[1].ID)
	assert.Greater(t, entries[1].ID, entries[2].ID)

	limited, err := hs.GetRecent(ctx, store.HistoryQueryOpts{Limit: 2})
	require.NoError(t, err)
	assert.Equal(t, entries[:2], limited)
}

func TestHistoryStore_DeleteUpTo_KeepsNewest(t *testing.T) {
	db := testutil.OpenTestDB(t)
	hs := db.HistoryStore()
	ctx := context.Background()

	var last *store.ImageHistoryEntry
	for i := 1; i <= 5; i++ {
		var err error
		last, err = hs.Append(ctx, newHistoryEntry(i, []string{"HDMI-A-1"}))
		require.NoError(t, err)
	}

	require.NoError(t, hs.DeleteUpTo(ctx, last.ID-2))

	entries, err := hs.GetRecent(ctx, store.HistoryQueryOpts{Limit: 10})
	require.NoError(t, err)
	require.Len(t, entries, 2)
	assert.Equal(t, last.ID, entries[0].ID)
	assert.Equal(t, last.ID-1, entries[1].ID)
}

func TestHistoryStore_GetRecent_MonitorFilter(t *testing.T) {
	db := testutil.OpenTestDB(t)
	hs := db.HistoryStore()
	ctx := context.Background()

	_, err := hs.Append(ctx, newHistoryEntry(1, []string{"HDMI-A-1"}))
	require.NoError(t, err)
	_, err = hs.Append(ctx, newHistoryEntry(2, []string{"DP-1"}))
	require.NoError(t, err)
	_, err = hs.Append(ctx, newHistoryEntry(3, []string{"HDMI-A-1"}))
	require.NoError(t, err)

	entries, err := hs.GetRecent(ctx, store.HistoryQueryOpts{Limit: 50, Monitor: "DP-1"})
	require.NoError(t, err)
	require.Len(t, entries, 1)
	assert.Equal(t, 2, entries[0].ImageID)
}

func TestHistoryStore_Clear(t *testing.T) {
	db := testutil.OpenTestDB(t)
	hs := db.HistoryStore()
	ctx := context.Background()

	for i := 1; i <= 3; i++ {
		_, err := hs.Append(ctx, newHistoryEntry(i, []string{"HDMI-A-1"}))
		require.NoError(t, err)
	}

	err := hs.Clear(ctx)
	require.NoError(t, err)

	entries, err := hs.GetRecent(ctx, store.HistoryQueryOpts{})
	require.NoError(t, err)
	assert.Empty(t, entries)
}

func newMonitorState(name string, imageID int) store.MonitorState {
	return store.MonitorState{
		MonitorName: name,
		ImageID:     imageID,
		ImageName:   "wallpaper.jpg",
		ImagePath:   "/tmp/wallpaper.jpg",
		Mode:        "individual",
		Backend:     "awww",
		SetAt:       time.Now(),
	}
}

func TestMonitorStateStore_Upsert(t *testing.T) {
	db := testutil.OpenTestDB(t)
	ms := db.MonitorStateStore()
	ctx := context.Background()

	err := ms.Set(ctx, newMonitorState("HDMI-A-1", 1))
	require.NoError(t, err)

	err = ms.Set(ctx, newMonitorState("HDMI-A-1", 99))
	require.NoError(t, err)

	got, err := ms.Get(ctx, "HDMI-A-1")
	require.NoError(t, err)
	require.NotNil(t, got)
	assert.Equal(t, 99, got.ImageID)
}

// Regression: Set was a non-atomic delete-then-insert with no unique index, so
// concurrent writers for the same monitor could leave two rows behind — which
// made restore emit two Outputs for one monitor and pick arbitrarily.
func TestMonitorStateStore_ConcurrentSetKeepsExactlyOneRow(t *testing.T) {
	db := testutil.OpenTestDB(t)
	ms := db.MonitorStateStore()
	ctx := context.Background()

	var wg sync.WaitGroup
	for i := range 40 {
		wg.Add(1)
		go func(n int) {
			defer wg.Done()
			_ = ms.Set(ctx, store.MonitorState{
				MonitorName: "DP-1",
				ImageID:     n + 1,
				ImageName:   "img",
				ImagePath:   "/tmp/img.png",
				Mode:        "individual",
				Backend:     "test",
				SetAt:       time.Now(),
			})
		}(i)
	}
	wg.Wait()

	all, err := ms.GetAll(ctx)
	require.NoError(t, err)

	count := 0
	for _, s := range all {
		if s.MonitorName == "DP-1" {
			count++
		}
	}
	assert.Equal(t, 1, count, "expected exactly one row for DP-1, got %d", count)
}

func TestImageStore_LoadsRecordsWithRemovedFields(t *testing.T) {
	ctx := context.Background()
	is := testutil.OpenTestDB(t).ImageStore()
	created, err := is.Create(ctx, []store.Image{{Name: "old"}})
	require.NoError(t, err)

	_, err = is.Update(ctx, created[0].ID, map[string]any{
		"is_selected": true,
		"thumbnails":  map[string]any{"default": "/d.webp", "4k": "/4k.webp"},
	})
	require.NoError(t, err)
	got, err := is.GetByID(ctx, created[0].ID)

	require.NoError(t, err)
	assert.Equal(t, "old", got.Name)
	assert.Equal(t, map[string]string{"default": "/d.webp", "4k": "/4k.webp"}, got.Thumbnails)
}

func TestImageStore_GetAll_FiltersAndSorts(t *testing.T) {
	db := testutil.OpenTestDB(t)
	ctx := context.Background()
	folder, err := db.FolderStore().Create(ctx, store.Folder{Name: "Wallpapers"})
	require.NoError(t, err)
	created, err := db.ImageStore().Create(ctx, []store.Image{
		{Name: "gray", MediaType: "gif", Colors: []string{"#808080"}, Tags: []string{"city"}},
		{Name: "blue", MediaType: "image", Colors: []string{"#0000ff"}, Tags: []string{"Ocean"}, FolderID: &folder.ID},
		{Name: "muted red", MediaType: "video", Colors: []string{"#b06060"}},
		{Name: "vivid red", MediaType: "image", Colors: []string{"#ff0000"}, Tags: []string{"Spain", "nature"}},
	})
	require.NoError(t, err)
	vividRed := created[3].ID
	root, red, neutral := 0, 0, 99

	tests := []struct {
		name string
		opts store.ImageQueryOpts
		want []string
	}{
		{"no filter", store.ImageQueryOpts{}, []string{"blue", "gray", "muted red", "vivid red"}},
		{"search by name ignores case", store.ImageQueryOpts{Search: "RED"}, []string{"muted red", "vivid red"}},
		{"search by tag", store.ImageQueryOpts{Search: "ocean"}, []string{"blue"}},
		{"all tags must match, ignoring case", store.ImageQueryOpts{Tags: []string{"spain", "NATURE"}}, []string{"vivid red"}},
		{"no match", store.ImageQueryOpts{Tags: []string{"spain", "city"}}, []string{}},
		{"media type", store.ImageQueryOpts{MediaType: "video"}, []string{"muted red"}},
		{"folder", store.ImageQueryOpts{FolderID: &folder.ID}, []string{"blue"}},
		{"root folder", store.ImageQueryOpts{FolderID: &root}, []string{"gray", "muted red", "vivid red"}},
		{"folder and media type", store.ImageQueryOpts{FolderID: &folder.ID, MediaType: "video"}, []string{}},
		{"near a color", store.ImageQueryOpts{ColorsNear: []store.ColorNearConstraint{{Hex: "#fe0101", MaxDeltaE: 8}}}, []string{"vivid red"}},
		{"palette similar to an image", store.ImageQueryOpts{PaletteSimilarTo: &vividRed, PaletteSimilarMaxDeltaE: 80}, []string{"muted red", "vivid red"}},
		{"hue group", store.ImageQueryOpts{HueGroup: &red}, []string{"muted red", "vivid red"}},
		{"neutral hue group", store.ImageQueryOpts{HueGroup: &neutral}, []string{"gray"}},
		{"sort by hue keeps neutral last", store.ImageQueryOpts{SortBy: "hue"}, []string{"vivid red", "muted red", "blue", "gray"}},
		{"sort by hue descending keeps neutral last", store.ImageQueryOpts{SortBy: "hue", SortOrder: "desc"}, []string{"blue", "vivid red", "muted red", "gray"}},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			opts := tt.opts
			opts.Page, opts.PerPage = 1, 50
			if opts.SortBy == "" {
				opts.SortBy = "name"
			}
			if opts.SortOrder == "" {
				opts.SortOrder = "asc"
			}

			result, err := db.ImageStore().GetAll(ctx, opts)

			require.NoError(t, err)
			require.NotNil(t, result.Data, "no matches must encode as [] not null")
			names := []string{}
			for _, img := range result.Data {
				names = append(names, img.Name)
			}
			assert.Equal(t, tt.want, names)
			assert.Equal(t, len(tt.want), result.Pagination.TotalItems)
		})
	}
}
