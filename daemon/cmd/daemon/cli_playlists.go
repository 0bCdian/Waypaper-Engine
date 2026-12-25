package main

import (
	"encoding/json"
	"fmt"
	"io"
	"strconv"
	"strings"

	"github.com/spf13/cobra"
)

func resolvePlaylistID(name string) (string, error) {
	resp, err := doRequest("GET", "/playlists", nil)
	if err != nil {
		return "", fmt.Errorf("failed to list playlists: %w", err)
	}
	defer resp.Body.Close()
	if err := checkResponse(resp); err != nil {
		return "", err
	}

	data, err := io.ReadAll(resp.Body)
	if err != nil {
		return "", fmt.Errorf("failed to read playlists response: %w", err)
	}

	var playlists []struct {
		ID   int    `json:"id"`
		Name string `json:"name"`
	}
	if err := json.Unmarshal(data, &playlists); err != nil {
		return "", fmt.Errorf("failed to parse playlists: %w", err)
	}

	for _, p := range playlists {
		if strings.EqualFold(p.Name, name) {
			return strconv.Itoa(p.ID), nil
		}
	}
	return "", fmt.Errorf("no playlist found with name %q", name)
}

func resolvePlaylistArg(cmd *cobra.Command, args []string) (string, error) {
	name, _ := cmd.Flags().GetString("name")
	if name != "" {
		return resolvePlaylistID(name)
	}
	if len(args) < 1 {
		return "", fmt.Errorf("playlist ID argument or --name flag is required")
	}
	return args[0], nil
}

func addPlaylistNameFlag(cmd *cobra.Command) {
	cmd.Flags().StringP("name", "N", "", "playlist name (alternative to ID)")
}

func buildPlaylistCmd() *cobra.Command {
	cmd := &cobra.Command{
		Use:     "playlist",
		Short:   "Manage playlists",
		Aliases: []string{"pl"},
		Long:    "List, inspect, create, update, delete, and control playlists on the daemon.",
	}

	cmd.AddCommand(buildPlaylistListCmd())
	cmd.AddCommand(buildPlaylistGetCmd())
	cmd.AddCommand(buildPlaylistCreateCmd())
	cmd.AddCommand(buildPlaylistUpdateCmd())
	cmd.AddCommand(buildPlaylistDeleteCmd())
	cmd.AddCommand(buildPlaylistStartCmd())
	cmd.AddCommand(buildPlaylistStopCmd())
	cmd.AddCommand(buildPlaylistPauseCmd())
	cmd.AddCommand(buildPlaylistResumeCmd())
	cmd.AddCommand(buildPlaylistNextCmd())
	cmd.AddCommand(buildPlaylistPrevCmd())
	cmd.AddCommand(buildPlaylistActiveCmd())
	cmd.AddCommand(buildPlaylistStopAllCmd())
	cmd.AddCommand(buildPlaylistPauseAllCmd())
	cmd.AddCommand(buildPlaylistResumeAllCmd())
	cmd.AddCommand(buildPlaylistNextAllCmd())
	cmd.AddCommand(buildPlaylistPrevAllCmd())

	return cmd
}

func buildPlaylistListCmd() *cobra.Command {
	return &cobra.Command{
		Use:     "list",
		Short:   "List all playlists",
		Aliases: []string{"ls"},
		RunE: func(cmd *cobra.Command, args []string) error {
			return doSimpleRequest("GET", "/playlists")
		},
	}
}

func buildPlaylistGetCmd() *cobra.Command {
	cmd := &cobra.Command{
		Use:   "get [id]",
		Short: "Get details for a specific playlist",
		Args:  cobra.MaximumNArgs(1),
		RunE: func(cmd *cobra.Command, args []string) error {
			id, err := resolvePlaylistArg(cmd, args)
			if err != nil {
				return err
			}
			return doSimpleRequest("GET", "/playlists/"+id)
		},
	}
	addPlaylistNameFlag(cmd)
	return cmd
}

func buildPlaylistCreateCmd() *cobra.Command {
	var playlistType string
	var interval int
	var order string

	cmd := &cobra.Command{
		Use:   "create [name]",
		Short: "Create a new playlist",
		Args:  cobra.ExactArgs(1),
		RunE: func(cmd *cobra.Command, args []string) error {
			body := map[string]any{
				"name": args[0],
			}
			if configuration := changedConfiguration(cmd, playlistType, interval, order); len(configuration) > 0 {
				body["configuration"] = configuration
			}
			return doJSONRequest("POST", "/playlists", body)
		},
	}

	cmd.Flags().StringVar(&playlistType, "type", "", "playlist type (timer, manual, time_of_day, day_of_week)")
	cmd.Flags().IntVar(&interval, "interval", 0, "interval in seconds (for timer type)")
	cmd.Flags().StringVar(&order, "order", "", "playback order (ordered, random)")

	return cmd
}

func buildPlaylistUpdateCmd() *cobra.Command {
	var name string
	var playlistType string
	var interval int
	var order string

	cmd := &cobra.Command{
		Use:   "update [id]",
		Short: "Update a playlist",
		Args:  cobra.MaximumNArgs(1),
		RunE: func(cmd *cobra.Command, args []string) error {
			id, err := resolvePlaylistArg(cmd, args)
			if err != nil {
				return err
			}
			body := map[string]any{}
			if cmd.Flags().Changed("playlist-name") {
				body["name"] = name
			}
			if configuration := changedConfiguration(cmd, playlistType, interval, order); len(configuration) > 0 {
				body["configuration"] = configuration
			}
			if len(body) == 0 {
				return fmt.Errorf("at least one update flag must be specified")
			}
			return doJSONRequest("PATCH", "/playlists/"+id, body)
		},
	}

	addPlaylistNameFlag(cmd)
	cmd.Flags().StringVar(&name, "playlist-name", "", "new playlist name")
	cmd.Flags().StringVar(&playlistType, "type", "", "playlist type (timer, manual, time_of_day, day_of_week)")
	cmd.Flags().IntVar(&interval, "interval", 0, "interval in seconds")
	cmd.Flags().StringVar(&order, "order", "", "playback order (ordered, random)")

	return cmd
}

func changedConfiguration(cmd *cobra.Command, playlistType string, interval int, order string) map[string]any {
	configuration := map[string]any{}
	if cmd.Flags().Changed("type") {
		configuration["type"] = playlistType
	}
	if cmd.Flags().Changed("interval") {
		configuration["interval"] = interval
	}
	if cmd.Flags().Changed("order") {
		configuration["order"] = order
	}
	return configuration
}

func buildPlaylistDeleteCmd() *cobra.Command {
	cmd := &cobra.Command{
		Use:     "delete [id]",
		Short:   "Delete a playlist",
		Aliases: []string{"rm"},
		Args:    cobra.MaximumNArgs(1),
		RunE: func(cmd *cobra.Command, args []string) error {
			id, err := resolvePlaylistArg(cmd, args)
			if err != nil {
				return err
			}
			return doSimpleRequest("DELETE", "/playlists/"+id)
		},
	}
	addPlaylistNameFlag(cmd)
	return cmd
}

func buildPlaylistStartCmd() *cobra.Command {
	var monitors string
	var extend bool

	cmd := &cobra.Command{
		Use:   "start [id]",
		Short: "Start a playlist",
		Args:  cobra.MaximumNArgs(1),
		RunE: func(cmd *cobra.Command, args []string) error {
			id, err := resolvePlaylistArg(cmd, args)
			if err != nil {
				return err
			}
			body := map[string]any{
				"monitors": splitCSV(monitors),
				"extend":   extend,
			}
			return doJSONRequest("POST", "/playlists/"+id+"/start", body)
		},
	}

	addPlaylistNameFlag(cmd)
	cmd.Flags().StringVarP(&monitors, "monitors", "m", "", "comma-separated monitor names (default: all connected)")
	cmd.Flags().BoolVar(&extend, "extend", false, "span one image across the monitors instead of cloning it")

	return cmd
}

func playlistActionCmd(use, short, action string, aliases ...string) *cobra.Command {
	cmd := &cobra.Command{
		Use:     use,
		Short:   short,
		Aliases: aliases,
		Args:    cobra.MaximumNArgs(1),
		RunE: func(cmd *cobra.Command, args []string) error {
			id, err := resolvePlaylistArg(cmd, args)
			if err != nil {
				return err
			}
			return doSimpleRequest("POST", "/playlists/"+id+"/"+action)
		},
	}
	addPlaylistNameFlag(cmd)
	return cmd
}

func buildPlaylistStopCmd() *cobra.Command {
	return playlistActionCmd("stop [id]", "Stop a running playlist", "stop")
}

func buildPlaylistPauseCmd() *cobra.Command {
	return playlistActionCmd("pause [id]", "Pause a running playlist", "pause")
}

func buildPlaylistResumeCmd() *cobra.Command {
	return playlistActionCmd("resume [id]", "Resume a paused playlist", "resume")
}

func buildPlaylistNextCmd() *cobra.Command {
	return playlistActionCmd("next [id]", "Advance to next image in a playlist", "next")
}

func buildPlaylistPrevCmd() *cobra.Command {
	return playlistActionCmd("prev [id]", "Go back to previous image in a playlist", "previous", "previous")
}

func buildPlaylistActiveCmd() *cobra.Command {
	return &cobra.Command{
		Use:   "active",
		Short: "List all active (running) playlists",
		RunE: func(cmd *cobra.Command, args []string) error {
			return doSimpleRequest("GET", "/playlists/active")
		},
	}
}

func playlistAllCmd(use, short, action string, aliases ...string) *cobra.Command {
	return &cobra.Command{
		Use:     use,
		Short:   short,
		Aliases: aliases,
		RunE: func(cmd *cobra.Command, args []string) error {
			return doSimpleRequest("POST", "/playlists/active/"+action)
		},
	}
}

func buildPlaylistStopAllCmd() *cobra.Command {
	return playlistAllCmd("stop-all", "Stop all running playlists", "stop")
}

func buildPlaylistPauseAllCmd() *cobra.Command {
	return playlistAllCmd("pause-all", "Pause all running playlists", "pause")
}

func buildPlaylistResumeAllCmd() *cobra.Command {
	return playlistAllCmd("resume-all", "Resume all paused playlists", "resume")
}

func buildPlaylistNextAllCmd() *cobra.Command {
	return playlistAllCmd("next-all", "Advance all running playlists to next image", "next")
}

func buildPlaylistPrevAllCmd() *cobra.Command {
	return playlistAllCmd("prev-all", "Reverse all running playlists to previous image", "previous", "previous-all")
}
