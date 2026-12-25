package main

import (
	"fmt"
	"strconv"
	"strings"

	"github.com/spf13/cobra"

	"waypaper-engine/daemon/internal/playlist"
	"waypaper-engine/daemon/internal/store"
)

func buildPlaylistCmd() *cobra.Command {
	cmd := &cobra.Command{
		Use:     "playlist",
		Short:   "Control playlists",
		Aliases: []string{"pl"},
		Args:    cobra.NoArgs,
		RunE:    func(cmd *cobra.Command, args []string) error { return cmd.Help() },
	}

	cmd.AddCommand(
		buildPlaylistListCmd(),
		buildPlaylistStartCmd(),
		playlistActionCmd("stop", "Stop a playlist"),
		playlistActionCmd("pause", "Pause a playlist"),
		playlistActionCmd("resume", "Resume a paused playlist"),
		playlistActionCmd("next", "Show the next image of a playlist"),
		playlistActionCmd("previous", "Show the previous image of a playlist", "prev"),
	)

	return cmd
}

func buildPlaylistListCmd() *cobra.Command {
	return &cobra.Command{
		Use:     "list",
		Short:   "List playlists",
		Aliases: []string{"ls"},
		Args:    cobra.NoArgs,
		RunE: func(cmd *cobra.Command, args []string) error {
			playlists, err := get[[]store.Playlist]("/playlists")
			if err != nil {
				return err
			}
			if jsonOutput {
				return printJSON(playlists)
			}
			active, err := get[[]playlist.ActivePlaylistInstance]("/playlists/active")
			if err != nil {
				return err
			}
			return printPlaylists(playlists, active)
		},
	}
}

func printPlaylists(playlists []store.Playlist, active []playlist.ActivePlaylistInstance) error {
	runs := map[int]string{}
	for _, running := range active {
		runs[running.PlaylistID] = describeRun(running)
	}
	rows := [][]string{{"ID", "NAME", "TYPE", "IMAGES", "STATUS"}}
	for _, saved := range playlists {
		rows = append(rows, []string{
			strconv.Itoa(saved.ID), saved.Name, saved.Configuration.Type, strconv.Itoa(len(saved.Images)), runs[saved.ID],
		})
	}
	return printTable(rows)
}

func buildPlaylistStartCmd() *cobra.Command {
	var body struct {
		Monitors []string `json:"monitors,omitempty"`
		Extend   bool     `json:"extend"`
	}

	cmd := &cobra.Command{
		Use:   "start <name or ID>",
		Short: "Start a playlist",
		Args:  cobra.ExactArgs(1),
		RunE: func(cmd *cobra.Command, args []string) error {
			id, err := findPlaylist(args[0])
			if err != nil {
				return err
			}
			return send("POST", fmt.Sprintf("/playlists/%d/start", id), body)
		},
	}

	addMonitorFlag(cmd, &body.Monitors)
	cmd.Flags().BoolVar(&body.Extend, "extend", false, "span one image across the monitors instead of cloning it")

	return cmd
}

func playlistActionCmd(action, short string, aliases ...string) *cobra.Command {
	return &cobra.Command{
		Use:     action + " [name or ID]",
		Short:   short + ", or every running one if none is given",
		Aliases: aliases,
		Args:    cobra.MaximumNArgs(1),
		RunE: func(cmd *cobra.Command, args []string) error {
			if len(args) == 0 {
				return send("POST", "/playlists/active/"+action, nil)
			}
			id, err := findPlaylist(args[0])
			if err != nil {
				return err
			}
			return send("POST", fmt.Sprintf("/playlists/%d/%s", id, action), nil)
		},
	}
}

func findPlaylist(nameOrID string) (int, error) {
	playlists, err := get[[]store.Playlist]("/playlists")
	if err != nil {
		return 0, err
	}

	for _, saved := range playlists {
		if strings.EqualFold(saved.Name, nameOrID) {
			return saved.ID, nil
		}
	}
	for _, saved := range playlists {
		if strconv.Itoa(saved.ID) == nameOrID {
			return saved.ID, nil
		}
	}
	return 0, fmt.Errorf("no playlist named %q", nameOrID)
}
