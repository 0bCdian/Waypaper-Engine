package main

import (
	"cmp"
	"fmt"
	"slices"
	"strings"
	"time"

	"github.com/spf13/cobra"

	"waypaper-engine/daemon/internal/backend"
	"waypaper-engine/daemon/internal/handler/healthhandler"
	"waypaper-engine/daemon/internal/handler/wallpaperhandler"
	"waypaper-engine/daemon/internal/playlist"
)

type status struct {
	Daemon    healthhandler.InfoResponse                `json:"daemon"`
	Wallpaper wallpaperhandler.WallpaperCurrentResponse `json:"wallpaper"`
	Playlists []playlist.ActivePlaylistInstance         `json:"playlists"`
}

func buildStatusCmd() *cobra.Command {
	return &cobra.Command{
		Use:   "status",
		Short: "Show the daemon, the current wallpapers and the running playlists",
		Args:  cobra.NoArgs,
		RunE: func(cmd *cobra.Command, args []string) error {
			var current status
			var err error
			if current.Daemon, err = get[healthhandler.InfoResponse]("/info"); err != nil {
				return err
			}
			backends, err := get[[]backend.BackendInfo]("/backends")
			if err != nil {
				return err
			}
			if slices.ContainsFunc(backends, func(info backend.BackendInfo) bool { return info.Active }) {
				if current.Wallpaper, err = get[wallpaperhandler.WallpaperCurrentResponse]("/wallpaper/current"); err != nil {
					return err
				}
			}
			if current.Playlists, err = get[[]playlist.ActivePlaylistInstance]("/playlists/active"); err != nil {
				return err
			}
			if jsonOutput {
				return printJSON(current)
			}
			return printStatus(current)
		},
	}
}

func printStatus(current status) error {
	uptime := current.Daemon.Uptime
	if parsed, err := time.ParseDuration(uptime); err == nil {
		uptime = parsed.Round(time.Second).String()
	}
	rows := [][]string{
		{"daemon", fmt.Sprintf("%s, pid %d, up %s", current.Daemon.Version, current.Daemon.PID, uptime)},
		{"backend", cmp.Or(current.Wallpaper.Backend, "none")},
	}
	for _, slot := range current.Wallpaper.Monitors {
		rows = append(rows, []string{slot.MonitorName, slot.ImagePath})
	}
	for _, running := range current.Playlists {
		rows = append(rows, []string{"playlist", running.PlaylistName + " " + describeRun(running)})
	}
	return printTable(rows)
}

func describeRun(running playlist.ActivePlaylistInstance) string {
	state := "running"
	if running.Paused {
		state = "paused"
	}
	return state + " on " + strings.Join(running.Monitors, ", ")
}
