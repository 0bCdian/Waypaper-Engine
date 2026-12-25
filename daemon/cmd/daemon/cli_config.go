package main

import (
	"encoding/json"
	"fmt"
	"os"
	"reflect"
	"strings"

	"github.com/spf13/cobra"
)

func buildConfigCmd() *cobra.Command {
	cmd := &cobra.Command{
		Use:   "config",
		Short: "Read and change settings",
		Args:  cobra.NoArgs,
		RunE:  func(cmd *cobra.Command, args []string) error { return cmd.Help() },
	}

	cmd.AddCommand(
		&cobra.Command{
			Use:     "get [key]",
			Short:   "Print a setting, a section or the whole config",
			Example: "  waypaper-daemon config get app.theme",
			Args:    cobra.MaximumNArgs(1),
			RunE: func(cmd *cobra.Command, args []string) error {
				key := ""
				if len(args) == 1 {
					key = args[0]
				}
				value, err := getSetting(key)
				if err != nil {
					return err
				}
				return printSetting(value)
			},
		},
		&cobra.Command{
			Use:     "set <key> <value>",
			Short:   "Change a setting",
			Example: "  waypaper-daemon config set app.theme nord\n  waypaper-daemon config set backend.awww.resize fit",
			Args:    cobra.ExactArgs(2),
			RunE: func(cmd *cobra.Command, args []string) error {
				return changeSetting(args[0], args[1])
			},
		},
	)

	return cmd
}

func getSetting(key string) (any, error) {
	value, err := get[any]("/config")
	if err != nil || key == "" {
		return value, err
	}
	for name := range strings.SplitSeq(key, ".") {
		section, _ := value.(map[string]any)
		child, ok := section[name]
		if !ok {
			return nil, fmt.Errorf("unknown setting %q", key)
		}
		value = child
	}
	return value, nil
}

func printSetting(value any) error {
	if jsonOutput {
		return printJSON(value)
	}
	if text, ok := value.(string); ok {
		fmt.Println(text)
		return nil
	}
	encoder := json.NewEncoder(os.Stdout)
	encoder.SetIndent("", "  ")
	return encoder.Encode(value)
}

func changeSetting(key, text string) error {
	current, err := getSetting(key)
	if err != nil {
		return err
	}
	if _, isSection := current.(map[string]any); isSection {
		return fmt.Errorf("%q is a section, not a setting", key)
	}
	if key == "backend.type" {
		return activateBackend(text)
	}

	var value any = text
	if _, isText := current.(string); !isText {
		if err := json.Unmarshal([]byte(text), &value); err != nil || (current != nil && reflect.TypeOf(value) != reflect.TypeOf(current)) {
			example, _ := json.Marshal(current)
			return fmt.Errorf("%q does not fit %s, which is now %s", text, key, example)
		}
	}

	path := strings.Split(key, ".")
	if path[0] == "backend" && len(path) == 3 && path[1] != "auto_priorities" {
		return send("PATCH", "/config/backends/"+path[1], map[string]any{path[2]: value})
	}
	for i := len(path) - 1; i > 0; i-- {
		value = map[string]any{path[i]: value}
	}
	return send("PATCH", "/config", map[string]any{path[0]: value})
}
