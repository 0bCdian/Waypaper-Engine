package main

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"os"
	"strings"
	"text/tabwriter"

	"github.com/spf13/cobra"

	"waypaper-engine/daemon/internal/config"
	"waypaper-engine/daemon/internal/handler/httpjson"
	"waypaper-engine/daemon/internal/system"
)

var configPath string
var jsonOutput bool
var lockPath string

// buildCLI creates the root command and subcommands.
func buildCLI() *cobra.Command {
	var logLevel string

	rootCmd := &cobra.Command{
		Use:   "waypaper-daemon",
		Short: "Waypaper Engine daemon — manages wallpapers, playlists, and image processing",
		Long: `waypaper-daemon is the background service for Waypaper Engine.

It provides an HTTP API over a Unix domain socket for managing wallpapers,
playlists, images, monitors, and configuration.

Run without a subcommand to start the daemon. Use subcommands to interact
with a running daemon instance.`,
		SilenceErrors: true,
		SilenceUsage:  true,
		RunE: func(cmd *cobra.Command, args []string) error {
			return startDaemon(logLevel)
		},
	}

	rootCmd.PersistentFlags().StringVarP(&configPath, "config", "c", "", "config file path (default: $XDG_CONFIG_HOME/waypaper-engine/config.toml)")
	rootCmd.PersistentFlags().StringVarP(&logLevel, "log-level", "l", "", "override log level (debug, info, warn, error)")
	rootCmd.PersistentFlags().BoolVar(&jsonOutput, "json", false, "print the daemon's JSON reply (for scripting)")
	rootCmd.PersistentFlags().StringVar(&lockPath, "lock-path", "", "override PID lock file path (for testing)")
	// Daemon lifecycle commands.
	rootCmd.AddCommand(buildStartCmd(&logLevel))
	rootCmd.AddCommand(buildStopCmd())
	rootCmd.AddCommand(buildStatusCmd())
	rootCmd.AddCommand(buildVersionCmd())

	rootCmd.AddCommand(buildSetCmd())
	rootCmd.AddCommand(buildRandomCmd())
	rootCmd.AddCommand(buildNextCmd())
	rootCmd.AddCommand(buildPreviousCmd())

	// Domain subcommand groups.
	rootCmd.AddCommand(buildPlaylistCmd())
	rootCmd.AddCommand(buildMonitorsCmd())
	rootCmd.AddCommand(buildBackendsCmd())
	rootCmd.AddCommand(buildConfigCmd())
	rootCmd.AddCommand(buildEventsCmd())

	return rootCmd
}

// --- Daemon lifecycle commands ---

func buildStartCmd(logLevel *string) *cobra.Command {
	return &cobra.Command{
		Use:   "start",
		Args:  cobra.NoArgs,
		Short: "Start the daemon (default action)",
		RunE: func(cmd *cobra.Command, args []string) error {
			return startDaemon(*logLevel)
		},
	}
}

func buildStopCmd() *cobra.Command {
	return &cobra.Command{
		Use:   "stop",
		Args:  cobra.NoArgs,
		Short: "Stop the running daemon",
		RunE: func(cmd *cobra.Command, args []string) error {
			return send("POST", "/shutdown", nil)
		},
	}
}

func buildVersionCmd() *cobra.Command {
	return &cobra.Command{
		Use:   "version",
		Args:  cobra.NoArgs,
		Short: "Print daemon version",
		Run: func(cmd *cobra.Command, args []string) {
			fmt.Printf("waypaper-daemon %s\n", version)
		},
	}
}

// --- Shared HTTP helpers ---

func resolveConfigPath() string {
	if configPath == "" {
		return system.DefaultConfigPath()
	}
	return configPath
}

// doRequest sends an HTTP request to the daemon's Unix socket.
func doRequest(method, path string, body io.Reader) (*http.Response, error) {
	socketPath, err := config.SocketPath(resolveConfigPath())
	if err != nil {
		return nil, err
	}

	client := &http.Client{
		Transport: &http.Transport{
			DialContext: func(ctx context.Context, network, addr string) (net.Conn, error) {
				return net.Dial("unix", socketPath)
			},
		},
	}

	url := "http://localhost" + path
	req, err := http.NewRequest(method, url, body)
	if err != nil {
		return nil, err
	}
	req.Header.Set("Content-Type", "application/json")

	resp, err := client.Do(req)
	var netErr *net.OpError
	if errors.As(err, &netErr) && netErr.Op == "dial" {
		return nil, errors.New("the daemon is not running; start it with `waypaper-daemon start`")
	}
	return resp, err
}

// checkResponse returns the daemon's error message if the request failed.
func checkResponse(resp *http.Response) error {
	if resp.StatusCode >= 200 && resp.StatusCode < 300 {
		return nil
	}
	var apiErr httpjson.APIError
	if err := json.NewDecoder(resp.Body).Decode(&apiErr); err != nil || apiErr.Error == "" {
		return fmt.Errorf("the daemon answered %s", resp.Status)
	}
	return errors.New(apiErr.Error)
}

// request sends body as JSON, if there is one, and returns the reply.
func request(method, path string, body any) ([]byte, error) {
	var reader io.Reader
	if body != nil {
		encoded, err := json.Marshal(body)
		if err != nil {
			return nil, err
		}
		reader = bytes.NewReader(encoded)
	}
	resp, err := doRequest(method, path, reader)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	if err := checkResponse(resp); err != nil {
		return nil, err
	}
	return io.ReadAll(resp.Body)
}

func get[T any](path string) (T, error) {
	var value T
	data, err := request("GET", path, nil)
	if err != nil {
		return value, err
	}
	err = json.Unmarshal(data, &value)
	return value, err
}

// send runs an action. It prints nothing unless --json asks for the reply.
func send(method, path string, body any) error {
	data, err := request(method, path, body)
	if err != nil || !jsonOutput {
		return err
	}
	return printJSON(json.RawMessage(data))
}

func printJSON(value any) error {
	return json.NewEncoder(os.Stdout).Encode(value)
}

func printTable(rows [][]string) error {
	table := tabwriter.NewWriter(os.Stdout, 0, 0, 2, ' ', 0)
	for _, row := range rows {
		fmt.Fprintln(table, strings.Join(row, "\t"))
	}
	return table.Flush()
}
