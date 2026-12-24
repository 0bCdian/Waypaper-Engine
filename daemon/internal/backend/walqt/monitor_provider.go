package walqt

import (
	"context"
	"fmt"
	"strings"
	"time"
	"waypaper-engine/daemon/internal/backend"
	"waypaper-engine/daemon/internal/backend/walqt/walqtclient"
	"waypaper-engine/daemon/internal/monitor"
)

// Below the native zwlr_output_management provider; used when that protocol is
// unavailable or declines, but the wal-qt control plane answers.
const walqtMonitorProviderPriority = 25

// walqtMonitorProvider lists monitors from GET /wallpaper/status topology on the control socket.
type walqtMonitorProvider struct {
	v backend.ConfigReader
}

func NewMonitorProvider(v backend.ConfigReader) monitor.MonitorProvider {
	return &walqtMonitorProvider{v: v}
}

func (p *walqtMonitorProvider) Name() string {
	return "wal-qt"
}

func (p *walqtMonitorProvider) Compositor() monitor.CompositorType {
	return monitor.CompositorWayland
}

func (p *walqtMonitorProvider) Priority() int {
	return walqtMonitorProviderPriority
}

func (p *walqtMonitorProvider) Detect(ctx context.Context) ([]monitor.Monitor, error) {
	cfg := loadConfig(p.v)
	if strings.TrimSpace(cfg.SocketPath) == "" {
		return nil, fmt.Errorf("%w: wal-qt socket_path not configured", monitor.ErrProviderNotApplicable)
	}
	client, err := newControlClient(cfg)
	if err != nil {
		return nil, fmt.Errorf("%w: wal-qt control client init: %w", monitor.ErrProviderNotApplicable, err)
	}

	healthCtx, cancel := withHealthTimeout(ctx, cfg)
	if err := client.checkHealth(healthCtx); err != nil {
		cancel()
		return nil, fmt.Errorf("%w: wal-qt health check failed: %w", monitor.ErrProviderNotApplicable, err)
	}
	cancel()

	st, err := client.status(ctx)
	if err != nil {
		return nil, fmt.Errorf("wal-qt monitor provider: %w", err)
	}
	return topologyToEngineMonitors(st.Status.Topology), nil
}

func withHealthTimeout(parent context.Context, cfg *Config) (context.Context, context.CancelFunc) {
	timeout := time.Duration(cfg.RequestTimeoutMS) * time.Millisecond
	if timeout <= 0 {
		timeout = 1500 * time.Millisecond
	}
	return context.WithTimeout(parent, timeout)
}

func topologyToEngineMonitors(topology []walqtclient.MonitorGeometry) []monitor.Monitor {
	out := make([]monitor.Monitor, 0, len(topology))
	for _, e := range topology {
		out = append(out, monitor.Monitor{
			Name:        e.Name,
			Width:       e.Width,
			Height:      e.Height,
			X:           e.X,
			Y:           e.Y,
			Scale:       1,
			RefreshRate: 0,
			Transform:   0,
		})
	}
	return out
}
