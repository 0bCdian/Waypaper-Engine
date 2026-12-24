package parallaxdriver

import (
	"context"
	"fmt"
	"log/slog"
	"os/exec"
	"strings"
	"time"
)

// hyprlandAllMonitorWorkspaces returns an entry for every connected Hyprland monitor
// with its active workspace id.
func hyprlandAllMonitorWorkspaces(ctx context.Context, log *slog.Logger) ([]MonitorWorkspaceEntry, bool) {
	raw, err := hyprctlJSON(ctx, "monitors")
	if err != nil {
		log.Warn("parallaxdriver hyprland: hyprctl monitors failed", "error", err)
		return nil, false
	}
	entries, err := parseHyprlandMonitorsJSON(raw)
	if err != nil {
		log.Warn("parallaxdriver hyprland: parse monitors json failed", "error", err)
		return nil, false
	}
	return entries, true
}

func hyprctlJSON(ctx context.Context, args ...string) ([]byte, error) {
	cctx, cancel := context.WithTimeout(ctx, 3*time.Second)
	defer cancel()
	cmd := exec.CommandContext(cctx, hyprctlBinary(), append([]string{"-j"}, args...)...)
	out, err := cmd.CombinedOutput()
	if err != nil {
		return nil, fmt.Errorf("hyprctl -j %v: %w: %s", args, err, strings.TrimSpace(string(out)))
	}
	return out, nil
}
