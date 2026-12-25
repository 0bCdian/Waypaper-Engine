package main

import (
	"context"
	"fmt"

	"github.com/spf13/cobra"

	"waypaper-engine/daemon/internal/monitor"
)

func buildMonitorsCmd() *cobra.Command {
	var direct bool

	cmd := &cobra.Command{
		Use:   "monitors",
		Short: "List connected monitors",
		Args:  cobra.NoArgs,
		RunE: func(cmd *cobra.Command, args []string) error {
			monitors, err := listMonitors(direct)
			if err != nil {
				return err
			}
			if jsonOutput {
				return printJSON(monitors)
			}
			return printMonitors(monitors)
		},
	}

	cmd.Flags().BoolVar(&direct, "direct", false, "detect monitors without the daemon (for bug reports)")

	return cmd
}

func listMonitors(direct bool) ([]monitor.Monitor, error) {
	if !direct {
		return get[[]monitor.Monitor]("/monitors")
	}
	manager, err := monitor.NewMonitorManager(defaultMonitorProviders(nil), "")
	if err != nil {
		return nil, err
	}
	return manager.GetMonitors(context.Background())
}

func printMonitors(monitors []monitor.Monitor) error {
	rows := [][]string{{"NAME", "SIZE", "POSITION", "SCALE"}}
	for _, m := range monitors {
		rows = append(rows, []string{
			m.Name,
			fmt.Sprintf("%dx%d", m.Width, m.Height),
			fmt.Sprintf("%d,%d", m.X, m.Y),
			fmt.Sprintf("%g", m.Scale),
		})
	}
	return printTable(rows)
}
