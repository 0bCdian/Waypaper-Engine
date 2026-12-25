package main

import (
	"fmt"
	"strconv"

	"github.com/spf13/cobra"
)

func buildSetCmd() *cobra.Command {
	cmd := &cobra.Command{
		Use:   "set <image-id>",
		Short: "Set a wallpaper by image ID",
		Args:  cobra.ExactArgs(1),
	}
	target := addTargetFlags(cmd)
	cmd.RunE = func(cmd *cobra.Command, args []string) error {
		id, err := strconv.Atoi(args[0])
		if err != nil {
			return fmt.Errorf("invalid image ID %q: %w", args[0], err)
		}
		return doJSONRequest("POST", "/wallpaper/set", struct {
			ImageID int `json:"image_id"`
			*wallpaperTarget
		}{id, target})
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
		return doJSONRequest("POST", "/wallpaper/random", target)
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
			return doSimpleRequest("POST", "/wallpaper/history/next")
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
			return doSimpleRequest("POST", "/wallpaper/history/previous")
		},
	}
}
