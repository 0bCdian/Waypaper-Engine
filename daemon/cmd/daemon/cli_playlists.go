package main

import (
	"encoding/json"
	"fmt"
	"strconv"
	"strings"

	"github.com/spf13/cobra"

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
			return doSimpleRequest("GET", "/playlists")
		},
	}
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
			return doJSONRequest("POST", fmt.Sprintf("/playlists/%d/start", id), body)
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
				return doSimpleRequest("POST", "/playlists/active/"+action)
			}
			id, err := findPlaylist(args[0])
			if err != nil {
				return err
			}
			return doSimpleRequest("POST", fmt.Sprintf("/playlists/%d/%s", id, action))
		},
	}
}

func findPlaylist(nameOrID string) (int, error) {
	resp, err := doRequest("GET", "/playlists", nil)
	if err != nil {
		return 0, err
	}
	defer resp.Body.Close()
	if err := checkResponse(resp); err != nil {
		return 0, err
	}
	var playlists []store.Playlist
	if err := json.NewDecoder(resp.Body).Decode(&playlists); err != nil {
		return 0, fmt.Errorf("read playlists: %w", err)
	}

	for _, playlist := range playlists {
		if strings.EqualFold(playlist.Name, nameOrID) {
			return playlist.ID, nil
		}
	}
	for _, playlist := range playlists {
		if strconv.Itoa(playlist.ID) == nameOrID {
			return playlist.ID, nil
		}
	}
	return 0, fmt.Errorf("no playlist named %q", nameOrID)
}
