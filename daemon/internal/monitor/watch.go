package monitor

import (
	"context"
	"log/slog"
	"time"
)

// Watch re-detects monitors on every tick and reports the names that appeared
// or disappeared since the last successful detection.
func Watch(ctx context.Context, manager MonitorManager, ticks <-chan time.Time, onChange func(connected, disconnected []string)) {
	known, err := manager.GetMonitors(ctx)
	if err != nil {
		slog.Warn("monitor watch: initial detection failed", "error", err)
	}

	for {
		select {
		case <-ctx.Done():
			return
		case <-ticks:
		}

		if err := manager.Refresh(ctx); err != nil {
			slog.Debug("monitor watch: detection failed", "error", err)
			continue
		}
		current, err := manager.GetMonitors(ctx)
		if err != nil {
			slog.Debug("monitor watch: detection failed", "error", err)
			continue
		}

		connected := namesMissingFrom(known, current)
		disconnected := namesMissingFrom(current, known)
		known = current
		if len(connected) > 0 || len(disconnected) > 0 {
			onChange(connected, disconnected)
		}
	}
}

func namesMissingFrom(base, monitors []Monitor) []string {
	present := make(map[string]struct{}, len(base))
	for _, mon := range base {
		present[mon.Name] = struct{}{}
	}
	var missing []string
	for _, mon := range monitors {
		if _, ok := present[mon.Name]; !ok {
			missing = append(missing, mon.Name)
		}
	}
	return missing
}
