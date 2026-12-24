package parallaxdriver

import (
	"context"
	"log/slog"
	"sync"
	"testing"
)

func TestTick_multiMonitor_directions(t *testing.T) {
	t.Parallel()

	var mu sync.Mutex
	type moveCall struct {
		out, dir string
	}
	var moves []moveCall

	move := func(_ context.Context, out, dir string) error {
		mu.Lock()
		moves = append(moves, moveCall{out, dir})
		mu.Unlock()
		return nil
	}

	st := &workspaceParallaxAbsoluteState{}
	ctx := context.Background()

	// First tick: both outputs see ws 1 / ws 3 — first-tick sentinel, no moves.
	entries := []MonitorWorkspaceEntry{
		{WorkspaceID: 1, OutputName: "DP-1"},
		{WorkspaceID: 3, OutputName: "DP-2"},
	}
	st.tick(ctx, entries, move, false, 10, slog.Default())
	mu.Lock()
	got0 := append([]moveCall{}, moves...)
	mu.Unlock()
	if len(got0) != 0 {
		t.Fatalf("first tick: expected 0 move calls, got %d: %+v", len(got0), got0)
	}

	// Second tick: DP-1 moves to ws 2 (right), DP-2 stays at ws 3 (no move).
	entries2 := []MonitorWorkspaceEntry{
		{WorkspaceID: 2, OutputName: "DP-1"},
		{WorkspaceID: 3, OutputName: "DP-2"},
	}
	st.tick(ctx, entries2, move, false, 10, slog.Default())
	mu.Lock()
	got1 := append([]moveCall{}, moves...)
	mu.Unlock()
	if len(got1) != 1 || got1[0].out != "DP-1" || got1[0].dir != "right" {
		t.Fatalf("second tick: expected [{DP-1 right}], got %+v", got1)
	}

	// Third tick: same state — no moves.
	mu.Lock()
	moves = nil
	mu.Unlock()
	st.tick(ctx, entries2, move, false, 10, slog.Default())
	mu.Lock()
	got2 := append([]moveCall{}, moves...)
	mu.Unlock()
	if len(got2) != 0 {
		t.Errorf("repeat tick: expected 0 move calls, got %d: %+v", len(got2), got2)
	}
}

func TestTick_skipsSpecialWorkspaces(t *testing.T) {
	t.Parallel()

	var called bool
	move := func(_ context.Context, _, _ string) error {
		called = true
		return nil
	}

	st := &workspaceParallaxAbsoluteState{}
	ctx := context.Background()
	entries := []MonitorWorkspaceEntry{
		{WorkspaceID: -1, OutputName: "DP-1"},
		{WorkspaceID: -99, OutputName: "DP-1"},
		{WorkspaceID: 0, OutputName: "DP-1"},
	}
	st.tick(ctx, entries, move, false, 10, slog.Default())
	if called {
		t.Error("move was called for special/zero workspace IDs")
	}
}
