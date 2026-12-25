package playlist

import (
	"context"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"waypaper-engine/daemon/internal/backend"
	"waypaper-engine/daemon/internal/store"
	"waypaper-engine/daemon/internal/testutil"
)

func imageOnlyCaps() backend.Capabilities {
	return backend.Capabilities{
		ContentKinds: []backend.ContentKind{backend.KindStaticImage, backend.KindGIF},
	}
}

func mixedPlaylist() *store.Playlist {
	return &store.Playlist{
		ID:   1,
		Name: "mixed",
		Images: []store.PlaylistImage{
			{ImageID: 1, MediaType: "image"},
			{ImageID: 2, MediaType: "video"},
			{ImageID: 3, MediaType: "web"},
			{ImageID: 4, MediaType: "image"},
			{ImageID: 5, MediaType: "video"},
		},
	}
}

func TestFindCompatibleIndex_FallbackToImageStore(t *testing.T) {
	pl := &store.Playlist{
		ID:   3,
		Name: "no-mediatype",
		Images: []store.PlaylistImage{
			{ImageID: 1, MediaType: ""},
			{ImageID: 2, MediaType: ""},
		},
	}
	imgStore := &testutil.MockImageStore{GetByIDFn: func(_ context.Context, id int) (*store.Image, error) {
		return &store.Image{ID: id, MediaType: map[int]string{1: "web", 2: "image"}[id]}, nil
	}}
	idx, skipped, _ := findCompatibleIndexWithWalk(context.Background(), pl, rowsInOrder(len(pl.Images)), 0, compatForward, imageOnlyCaps(), imgStore)
	assert.Equal(t, 1, idx)
	assert.Equal(t, 1, skipped)
}

func TestBackendSupportsMedia(t *testing.T) {
	caps := imageOnlyCaps()
	require.True(t, backend.SupportsMedia(caps, "image"))
	require.True(t, backend.SupportsMedia(caps, "gif"))
	require.True(t, backend.SupportsMedia(caps, "IMAGE"))
	require.True(t, backend.SupportsMedia(caps, ""))
	require.False(t, backend.SupportsMedia(caps, "video"))
	require.False(t, backend.SupportsMedia(caps, "web"))
}

func TestFindCompatibleIndex(t *testing.T) {
	images := mixedPlaylist().Images
	inOrder := rowsInOrder(len(images))
	tests := []struct {
		name        string
		images      []store.PlaylistImage
		order       []int
		from        int
		direction   compatWalk
		wantIndex   int
		wantSkipped int
	}{
		{"compatible already", images, inOrder, 0, compatForward, 0, 0},
		{"skips incompatible", images, inOrder, 1, compatForward, 3, 2},
		{"wraps around", images, inOrder, 4, compatForward, 0, 1},
		{"goes backward", images, inOrder, 2, compatBackward, 0, 2},
		{"follows the play order", images, []int{3, 1, 0, 2, 4}, 1, compatForward, 0, 1},
		{"none compatible", images[1:3], rowsInOrder(2), 0, compatForward, -1, 2},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			index, skipped, items := findCompatibleIndexWithWalk(context.Background(), &store.Playlist{Images: tt.images},
				tt.order, tt.from, tt.direction, imageOnlyCaps(), &testutil.MockImageStore{})

			assert.Equal(t, tt.wantIndex, index)
			assert.Equal(t, tt.wantSkipped, skipped)
			assert.Len(t, items, tt.wantSkipped)
		})
	}
}
