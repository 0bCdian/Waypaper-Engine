package main

import (
	"net/url"
	"strings"

	"github.com/spf13/cobra"

	"waypaper-engine/daemon/internal/backend"
)

func buildBackendsCmd() *cobra.Command {
	cmd := &cobra.Command{
		Use:   "backends",
		Short: "List wallpaper backends",
		Args:  cobra.NoArgs,
		RunE: func(cmd *cobra.Command, args []string) error {
			backends, err := get[[]backend.BackendInfo]("/backends")
			if err != nil {
				return err
			}
			if jsonOutput {
				return printJSON(backends)
			}
			rows := [][]string{{"NAME", "STATUS", "SHOWS"}}
			for _, info := range backends {
				kinds := make([]string, len(info.Capabilities.ContentKinds))
				for i, kind := range info.Capabilities.ContentKinds {
					kinds[i] = string(kind)
				}
				rows = append(rows, []string{info.Name, backendStatus(info), strings.Join(kinds, ", ")})
			}
			return printTable(rows)
		},
	}

	cmd.AddCommand(&cobra.Command{
		Use:   "activate <name>",
		Short: "Switch to another wallpaper backend",
		Args:  cobra.ExactArgs(1),
		RunE: func(cmd *cobra.Command, args []string) error {
			return activateBackend(args[0])
		},
	})

	return cmd
}

func backendStatus(info backend.BackendInfo) string {
	switch {
	case info.Active:
		return "active"
	case info.Available:
		return "installed"
	default:
		return "not installed"
	}
}

func activateBackend(name string) error {
	return send("POST", "/backends/"+url.PathEscape(name)+"/activate", nil)
}
