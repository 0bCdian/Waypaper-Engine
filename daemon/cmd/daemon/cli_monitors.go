package main

import (
	"context"
	"encoding/json"
	"fmt"
	"os"
	"waypaper-engine/daemon/internal/monitor"

	"github.com/spf13/cobra"
)

// monitorsDirect, when true, makes the `monitors` subcommands query monitor
// providers in-process instead of going through the daemon's HTTP API.
// Useful for diagnosing provider issues without restarting the daemon.
var monitorsDirect bool

func buildMonitorsCmd() *cobra.Command {
	cmd := &cobra.Command{
		Use:   "monitors",
		Short: "List connected monitors",
		Args:  cobra.NoArgs,
		RunE: func(cmd *cobra.Command, args []string) error {
			if monitorsDirect {
				return runMonitorsDirect()
			}
			return doSimpleRequest("GET", "/monitors")
		},
	}

	cmd.Flags().BoolVar(&monitorsDirect, "direct", false,
		"query monitor providers in-process instead of via the daemon socket (diagnostic)")

	return cmd
}

func runMonitorsDirect() error {
	mgr, err := monitor.NewMonitorManager(defaultMonitorProviders(nil), "")
	if err != nil {
		return fmt.Errorf("monitor manager: %w", err)
	}

	mons, err := mgr.GetMonitors(context.Background())
	if err != nil {
		return err
	}
	return writeJSON(mons)
}

func writeJSON(v any) error {
	enc := json.NewEncoder(os.Stdout)
	if !jsonOutput {
		enc.SetIndent("", "  ")
	}
	return enc.Encode(v)
}
