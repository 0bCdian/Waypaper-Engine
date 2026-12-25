package playlist

import (
	"context"
	"testing"
	"time"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"waypaper-engine/daemon/internal/monitor"
)

// TestStartPlaylist_SetsSlotStartedAt verifies that starting a timer playlist
// stamps SlotStartedAt alongside NextChangeAt, using a wall-clock-only time
// (no monotonic reading) so it survives suspend/resume like NextChangeAt does.
func TestSlotStartedAtTracksNextChangeAt(t *testing.T) {
	ctx := context.Background()
	mgr, _, _ := newTestManager(t, []string{"DP-1"}, timerPlaylist(1, 1, 2))
	defer mgr.StopAll()
	assertFullSlot := func() {
		t.Helper()
		run := mgr.active.get(1)
		require.NotNil(t, run.SlotStartedAt)
		require.NotNil(t, run.NextChangeAt)
		assert.InDelta(t, time.Hour.Seconds(), run.NextChangeAt.Sub(*run.SlotStartedAt).Seconds(), 1)
		assert.NotContains(t, run.SlotStartedAt.String(), "m=+", "a monotonic reading would hide a suspend")
	}

	require.NoError(t, mgr.Start(ctx, 1, monitor.Target{Monitors: []string{"DP-1"}}))
	assertFullSlot()

	require.NoError(t, mgr.Pause(ctx, 1))
	assert.Nil(t, mgr.active.get(1).NextChangeAt)
	assert.Nil(t, mgr.active.get(1).SlotStartedAt)

	require.NoError(t, mgr.Resume(ctx, 1))
	assertFullSlot()
}
