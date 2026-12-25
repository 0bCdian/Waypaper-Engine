package store_test

import (
	"context"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"waypaper-engine/daemon/internal/store"
	"waypaper-engine/daemon/internal/testutil"
)

func TestPurgeImageReferences_RemovesOnlyTheDeletedImage(t *testing.T) {
	ctx := context.Background()
	db := testutil.OpenTestDB(t)
	const deleted, kept = 1, 2
	for monitorName, imageID := range map[string]int{"DP-1": deleted, "DP-2": kept} {
		require.NoError(t, db.MonitorStateStore().Set(ctx, newMonitorState(monitorName, imageID)))
		_, err := db.HistoryStore().Append(ctx, newHistoryEntry(imageID, []string{monitorName}))
		require.NoError(t, err)
	}
	affected, err := db.PlaylistStore().Create(ctx, store.Playlist{Images: []store.PlaylistImage{{ImageID: deleted}, {ImageID: kept}}})
	require.NoError(t, err)
	_, err = db.PlaylistStore().Create(ctx, store.Playlist{Images: []store.PlaylistImage{{ImageID: kept}}})
	require.NoError(t, err)

	result, err := store.PurgeImageReferences(ctx, deleted, db.MonitorStateStore(), db.HistoryStore(), db.PlaylistStore())

	require.NoError(t, err)
	assert.Equal(t, []string{"DP-1"}, result.MonitorStatesPurged)
	assert.Equal(t, 1, result.HistoryEntriesPurged)
	assert.Equal(t, []int{affected.ID}, result.PlaylistsAffected)

	states, err := db.MonitorStateStore().GetAll(ctx)
	require.NoError(t, err)
	require.Len(t, states, 1)
	assert.Equal(t, kept, states[0].ImageID)
	history, err := db.HistoryStore().GetRecent(ctx, store.HistoryQueryOpts{Limit: 100})
	require.NoError(t, err)
	require.Len(t, history, 1)
	assert.Equal(t, kept, history[0].ImageID)
	playlist, err := db.PlaylistStore().GetByID(ctx, affected.ID)
	require.NoError(t, err)
	assert.Equal(t, []store.PlaylistImage{{ImageID: kept}}, playlist.Images)
}
