package main

import (
	"path/filepath"

	"github.com/spf13/cobra"
)

func buildSetCmd() *cobra.Command {
	cmd := &cobra.Command{
		Use:   "set <file>",
		Short: "Set an image, GIF or video file as the wallpaper, without adding it to the gallery",
		Args:  cobra.ExactArgs(1),
	}
	target := addTargetFlags(cmd)
	cmd.RunE = func(cmd *cobra.Command, args []string) error {
		path, err := filepath.Abs(args[0])
		if err != nil {
			return err
		}
		return send("POST", "/wallpaper/set", struct {
			Path string `json:"path"`
			*wallpaperTarget
		}{path, target})
	}
	return cmd
}

func buildRandomCmd() *cobra.Command {
	cmd := &cobra.Command{
		Use:   "random",
		Short: "Set a random wallpaper from the gallery",
		Args:  cobra.NoArgs,
	}
	target := addTargetFlags(cmd)
	cmd.RunE = func(cmd *cobra.Command, args []string) error {
		return send("POST", "/wallpaper/random", target)
	}
	return cmd
}

type wallpaperTarget struct {
	Monitors []string `json:"monitors,omitempty"`
	Mode     string   `json:"mode"`
}

func addTargetFlags(cmd *cobra.Command) *wallpaperTarget {
	target := &wallpaperTarget{}
	addMonitorFlag(cmd, &target.Monitors)
	cmd.Flags().StringVar(&target.Mode, "mode", "individual", "monitor mode (individual, clone, extend)")
	return target
}

func addMonitorFlag(cmd *cobra.Command, monitors *[]string) {
	cmd.Flags().StringSliceVarP(monitors, "monitor", "m", nil, "monitor names, comma-separated or repeated (default: all connected)")
}

func buildNextCmd() *cobra.Command {
	return &cobra.Command{
		Use:   "next",
		Short: "Go to the next wallpaper in the history",
		Args:  cobra.NoArgs,
		RunE: func(cmd *cobra.Command, args []string) error {
			return send("POST", "/wallpaper/history/next", nil)
		},
	}
}

func buildPreviousCmd() *cobra.Command {
	return &cobra.Command{
		Use:     "previous",
		Short:   "Go to the previous wallpaper in the history",
		Aliases: []string{"prev"},
		Args:    cobra.NoArgs,
		RunE: func(cmd *cobra.Command, args []string) error {
			return send("POST", "/wallpaper/history/previous", nil)
		},
	}
}
