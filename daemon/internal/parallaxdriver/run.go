package parallaxdriver

import (
	"context"
	"fmt"
	"log/slog"
)

// MonitorWorkspaceEntry represents one physical monitor and the workspace
// currently active on it.
type MonitorWorkspaceEntry struct {
	WorkspaceID int
	// OutputName is the compositor output name, matching wal-qt topology[].name.
	OutputName string
}

// MoveFunc posts a relative parallax direction move (POST /wallpaper/parallax-move).
// direction is one of "left", "right", "up", "down"; outputName scopes the update.
type MoveFunc func(ctx context.Context, outputName, direction string) error

// RunOpts configures workspace → parallax direction bridging.
type RunOpts struct {
	Move MoveFunc
	// ChunkSize is the number of workspace ids per chunk (>= 1).
	ChunkSize int
	// Vertical returns true when workspace parallax should use the Y axis.
	Vertical func() bool
}

// Run blocks until ctx is cancelled, forwarding workspace events as parallax-move calls.
func Run(ctx context.Context, kind Kind, opts RunOpts, log *slog.Logger) error {
	if kind == None {
		return nil
	}
	if opts.Move == nil {
		return nil
	}
	if opts.ChunkSize < 1 {
		return fmt.Errorf("parallaxdriver: ChunkSize must be >= 1, got %d", opts.ChunkSize)
	}
	optsCopy := opts
	if optsCopy.Vertical == nil {
		optsCopy.Vertical = func() bool { return false }
	}
	if log == nil {
		log = slog.Default()
	}
	switch kind {
	case Hyprland:
		return runHyprlandSocket2(ctx, optsCopy, log)
	case Sway:
		return RunSway(ctx, optsCopy, log)
	default:
		return nil
	}
}
