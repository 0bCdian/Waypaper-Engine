package walqt

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net"
	"net/http"
	"strings"
	"time"
	"waypaper-engine/daemon/internal/backend/walqt/walqtclient"
)

const localHTTPBaseURL = "http://wal-qt.local"

type controlClient struct {
	gen             *walqtclient.Client
	genLoad         *walqtclient.Client
	loadTimeout     time.Duration
	expectedService string
	expectedAPI     string
}

func newControlClient(cfg *Config) (*controlClient, error) {
	if strings.TrimSpace(cfg.SocketPath) == "" {
		return nil, fmt.Errorf("%w: empty socket path", errUnavailable)
	}

	timeout := time.Duration(cfg.RequestTimeoutMS) * time.Millisecond
	if timeout <= 0 {
		timeout = 1500 * time.Millisecond
	}
	loadTimeout := time.Duration(cfg.LoadTimeoutMS) * time.Millisecond
	if loadTimeout <= 0 {
		loadTimeout = 15000 * time.Millisecond
	}

	httpClient := newUnixClient(cfg.SocketPath, timeout)
	httpLoadClient := newUnixClient(cfg.SocketPath, 0)

	gen, err := walqtclient.NewClient(localHTTPBaseURL, walqtclient.WithHTTPClient(httpClient))
	if err != nil {
		return nil, fmt.Errorf("%w: create api client: %w", errUnavailable, err)
	}
	genLoad, err := walqtclient.NewClient(localHTTPBaseURL, walqtclient.WithHTTPClient(httpLoadClient))
	if err != nil {
		return nil, fmt.Errorf("%w: create load api client: %w", errUnavailable, err)
	}

	return &controlClient{
		gen:             gen,
		genLoad:         genLoad,
		loadTimeout:     loadTimeout,
		expectedService: cfg.ExpectedService,
		expectedAPI:     cfg.ExpectedAPIVersion,
	}, nil
}

func newUnixClient(socketPath string, timeout time.Duration) *http.Client {
	return &http.Client{
		Transport: &http.Transport{
			DialContext: func(ctx context.Context, _, _ string) (net.Conn, error) {
				var d net.Dialer
				return d.DialContext(ctx, "unix", socketPath)
			},
		},
		Timeout: timeout,
	}
}

func readBody(resp *http.Response) (string, error) {
	defer resp.Body.Close()
	raw, err := io.ReadAll(resp.Body)
	if err != nil {
		return "", fmt.Errorf("read response: %w", err)
	}
	return strings.TrimSpace(string(raw)), nil
}

// readOK returns the body of a 2xx response to the request that produced resp and err.
func readOK(resp *http.Response, err error) (string, error) {
	if err != nil {
		return "", err
	}
	body, err := readBody(resp)
	if err != nil {
		return "", err
	}
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return "", classifyHTTPError(resp.StatusCode, body)
	}
	return body, nil
}

func (c *controlClient) checkHealth(ctx context.Context) error {
	resp, err := c.gen.GetHealth(ctx)
	if err != nil {
		return fmt.Errorf("%w: %w", errUnavailable, err)
	}
	body, err := readBody(resp)
	if err != nil {
		return fmt.Errorf("%w: %w", errUnavailable, err)
	}
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return classifyHTTPError(resp.StatusCode, body)
	}
	var payload walqtclient.HealthResponse
	if err := json.Unmarshal([]byte(body), &payload); err != nil {
		return fmt.Errorf("%w: decode health response: %w", errContract, err)
	}
	if !payload.Ok {
		return fmt.Errorf("%w: health returned ok=false", errContract)
	}
	if c.expectedService != "" && payload.Service != c.expectedService {
		return fmt.Errorf("%w: service %q does not match expected %q", errContract, payload.Service, c.expectedService)
	}
	respAPI := strings.TrimSpace(resp.Header.Get("X-API-Version"))
	if respAPI == "" {
		respAPI = payload.ApiVersion
	}
	if c.expectedAPI != "" && respAPI != c.expectedAPI {
		return fmt.Errorf("%w: api version %q does not match expected %q (align backend.wal-qt.expected_api_version with GET /health)", errContract, respAPI, c.expectedAPI)
	}
	return nil
}

func (c *controlClient) status(ctx context.Context) (*walqtclient.StatusResponse, error) {
	body, err := readOK(c.gen.GetWallpaperStatus(ctx))
	if err != nil {
		return nil, err
	}
	var sr walqtclient.StatusResponse
	if err := json.Unmarshal([]byte(body), &sr); err != nil {
		return nil, fmt.Errorf("%w: decode status response: %w", errContract, err)
	}
	if !sr.Ok {
		return nil, fmt.Errorf("%w: status returned ok=false", errContract)
	}
	return &sr, nil
}

type loadTargetResult struct {
	Name    string
	Outcome string
	Error   string
}

func (c *controlClient) load(ctx context.Context, req walqtclient.LoadRequest) (int, string, error) {
	loadCtx, cancel := context.WithTimeout(ctx, c.loadTimeout)
	defer cancel()

	resp, err := c.genLoad.LoadWallpaper(loadCtx, req)
	if err != nil {
		return 0, "", err
	}
	body, err := readBody(resp)
	if err != nil {
		return resp.StatusCode, "", err
	}
	return resp.StatusCode, body, nil
}

// decodeLoadResult parses a 2xx POST /wallpaper/load body into the per-target
// outcomes wal-qt reports. Callers use this to distinguish a truthful
// success/failure from the bare fact that the HTTP call returned 2xx.
func decodeLoadResult(body string) ([]loadTargetResult, error) {
	var payload walqtclient.LoadResponse
	if err := json.Unmarshal([]byte(body), &payload); err != nil {
		return nil, fmt.Errorf("%w: decode load response: %w", errContract, err)
	}
	targets := make([]loadTargetResult, 0, len(payload.Results))
	for _, r := range payload.Results {
		tr := loadTargetResult{
			Name:    r.Name,
			Outcome: string(r.Outcome),
		}
		if r.Error != nil {
			tr.Error = *r.Error
		}
		targets = append(targets, tr)
	}
	return targets, nil
}

func (c *controlClient) setAllowNetworkWallpapers(ctx context.Context, allow bool) error {
	req := walqtclient.NetworkSettingsRequest{
		AllowNetworkWallpapers: &allow,
	}
	_, err := readOK(c.gen.SetNetworkSettings(ctx, req))
	return err
}

func (c *controlClient) pushWallpaperConfig(ctx context.Context, sourceTarget string, valuesJSON json.RawMessage) error {
	var values map[string]interface{}
	if len(valuesJSON) > 0 {
		if err := json.Unmarshal(valuesJSON, &values); err != nil {
			return fmt.Errorf("decode wallpaper config values: %w", err)
		}
	} else {
		values = map[string]interface{}{}
	}
	req := walqtclient.WallpaperConfigRequest{
		SourceTarget: sourceTarget,
		Values:       &values,
	}
	_, err := readOK(c.gen.PushWallpaperConfig(ctx, req))
	return err
}

func (c *controlClient) pushWebCapabilities(ctx context.Context, sourceTarget string, capsJSON json.RawMessage) error {
	var caps struct {
		AudioReactive      *bool `json:"audio_reactive,omitempty"`
		Keyboard           *bool `json:"keyboard,omitempty"`
		PointerInteractive *bool `json:"pointer_interactive,omitempty"`
	}
	if len(capsJSON) > 0 {
		if err := json.Unmarshal(capsJSON, &caps); err != nil {
			return fmt.Errorf("decode web capabilities: %w", err)
		}
	}
	req := walqtclient.CapabilitiesRequest{
		SourceTarget: sourceTarget,
	}
	if caps.AudioReactive != nil || caps.Keyboard != nil || caps.PointerInteractive != nil {
		req.Capabilities = &struct {
			AudioReactive      *bool `json:"audio_reactive,omitempty"`
			Keyboard           *bool `json:"keyboard,omitempty"`
			PointerInteractive *bool `json:"pointer_interactive,omitempty"`
		}{
			AudioReactive:      caps.AudioReactive,
			Keyboard:           caps.Keyboard,
			PointerInteractive: caps.PointerInteractive,
		}
	}
	_, err := readOK(c.gen.PushCapabilities(ctx, req))
	return err
}

func (c *controlClient) setParallax(ctx context.Context, req walqtclient.ParallaxRequest) error {
	_, err := readOK(c.gen.SetParallax(ctx, req))
	return err
}

// parallaxMove posts a relative direction move to POST /wallpaper/parallax-move.
func (c *controlClient) parallaxMove(ctx context.Context, outputName, direction string) error {
	dir := walqtclient.ParallaxMoveRequestDirection(direction)
	req := walqtclient.ParallaxMoveRequest{
		Direction: dir,
	}
	if outputName != "" {
		req.Name = &outputName
	}
	_, err := readOK(c.gen.MoveParallax(ctx, req))
	return err
}
