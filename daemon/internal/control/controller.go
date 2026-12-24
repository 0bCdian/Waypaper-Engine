package control

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"math"
	"waypaper-engine/daemon/internal/backend"
	"waypaper-engine/daemon/internal/config"
	"waypaper-engine/daemon/internal/events"

	"github.com/spf13/viper"
)

var ErrUnknownBackend = errors.New("unknown backend")

type InvalidBackendConfigError struct {
	Cause error
}

func (e *InvalidBackendConfigError) Error() string {
	return "invalid backend config: " + e.Cause.Error()
}

func (e *InvalidBackendConfigError) Unwrap() error {
	return e.Cause
}

type Controller struct {
	cfg      config.ConfigManager
	registry backend.Registry
	bus      events.Bus
	restore  func(ctx context.Context)
}

func NewController(cfg config.ConfigManager, registry backend.Registry, bus events.Bus, restore func(ctx context.Context)) *Controller {
	return &Controller{
		cfg:      cfg,
		registry: registry,
		bus:      bus,
		restore:  restore,
	}
}

func (c *Controller) MergedConfigJSON() (map[string]any, error) {
	cfg, err := c.cfg.GetConfig()
	if err != nil {
		return nil, err
	}
	raw, err := json.Marshal(cfg)
	if err != nil {
		return nil, fmt.Errorf("control: marshal config: %w", err)
	}
	var root map[string]any
	if err := json.Unmarshal(raw, &root); err != nil {
		return nil, fmt.Errorf("control: unmarshal config map: %w", err)
	}

	bAny, ok := root["backend"].(map[string]any)
	if !ok {
		bAny = map[string]any{}
		root["backend"] = bAny
	}

	for _, info := range c.registry.Available() {
		name := info.Name
		subRaw, err := c.cfg.GetBackendConfig(name)
		if err != nil {
			return nil, fmt.Errorf("control: backend %s config: %w", name, err)
		}
		var sub map[string]any
		if err := json.Unmarshal(subRaw, &sub); err != nil {
			return nil, fmt.Errorf("control: backend %s json: %w", name, err)
		}
		if sub == nil {
			sub = map[string]any{}
		}
		bAny[name] = sub
	}

	canon := cfg.Backend.TransitionDurationSeconds
	if canon > 0 {
		if canon > 120 {
			canon = 120
		}
		if awww, ok := bAny["awww"].(map[string]any); ok {
			awww["transition_duration"] = canon
		}
		if wut, ok := bAny["wal-qt"].(map[string]any); ok {
			ms := int(math.Round(canon * 1000))
			if ms < 1 {
				ms = 1
			}
			const maxMS = 120_000
			if ms > maxMS {
				ms = maxMS
			}
			wut["duration_ms"] = ms
		}
	}

	return root, nil
}

func (c *Controller) UpdateConfig(section string, values map[string]any) error {
	if err := c.cfg.UpdateConfig(section, values); err != nil {
		return err
	}
	c.bus.Publish(events.Event{
		Type: events.ConfigChanged,
		Data: map[string]any{"sections": []string{section}},
	})
	return nil
}

func (c *Controller) GetSection(section string) (map[string]any, error) {
	return c.cfg.GetSection(section)
}

func (c *Controller) GetBackendConfig(name string) (json.RawMessage, error) {
	return c.cfg.GetBackendConfig(name)
}

// NamedBackendExists reports whether the registry knows the backend name.
func (c *Controller) NamedBackendExists(name string) bool {
	_, ok := c.registry.Get(name)
	return ok
}

func (c *Controller) UpdateBackendConfig(ctx context.Context, name string, raw json.RawMessage) error {
	b, ok := c.registry.Get(name)
	if !ok {
		return fmt.Errorf("%w: %s", ErrUnknownBackend, name)
	}
	if err := b.ValidateConfig(raw); err != nil {
		return &InvalidBackendConfigError{Cause: err}
	}
	if err := c.cfg.SetBackendConfig(name, raw); err != nil {
		return err
	}
	c.backendConfigChanged(ctx, name, "")
	return nil
}

func (c *Controller) ActivateBackend(ctx context.Context, name string) error {
	if cur := c.registry.Active(); cur != nil && cur.Name() == name {
		return nil
	}
	if _, err := backend.SwitchActiveBackend(ctx, c.registry, name); err != nil {
		return err
	}
	if err := c.cfg.SetActiveBackendType(name); err != nil {
		slog.Warn("switch backend: persist config failed", "backend", name, "error", err)
	}
	if c.restore != nil {
		c.restore(ctx)
	}
	c.bus.Publish(events.Event{
		Type: events.ConfigChanged,
		Data: map[string]any{"sections": []string{"backend"}},
	})
	return nil
}

func (c *Controller) ResetAllConfigToDefaults(ctx context.Context) error {
	if err := c.cfg.ResetToFactoryDefaults(); err != nil {
		return err
	}

	want := c.cfg.GetActiveBackendType()
	if _, err := backend.SwitchActiveBackend(ctx, c.registry, want); err != nil {
		slog.Warn("factory reset: could not activate configured backend", "backend", want, "error", err)
	}

	if c.restore != nil {
		c.restore(ctx)
	}

	c.bus.Publish(events.Event{
		Type: events.ConfigChanged,
		Data: map[string]any{
			"sections": config.Sections,
			"source":   "api_reset_all",
		},
	})
	return nil
}

func (c *Controller) ResetBackendConfigToDefaults(ctx context.Context, name string) error {
	b, ok := c.registry.Get(name)
	if !ok {
		return fmt.Errorf("%w: %s", ErrUnknownBackend, name)
	}

	v := viper.New()
	b.RegisterDefaults(v)
	defaults := v.GetStringMap("backend." + name)

	raw, err := json.Marshal(defaults)
	if err != nil {
		return fmt.Errorf("control: marshal default backend config: %w", err)
	}

	if err := b.ValidateConfig(raw); err != nil {
		return &InvalidBackendConfigError{Cause: err}
	}

	if err := c.cfg.SetBackendConfig(name, raw); err != nil {
		return err
	}

	c.backendConfigChanged(ctx, name, "api_reset_backend")
	return nil
}

// backendConfigChanged reapplies the wallpapers when name is in use and announces the change.
func (c *Controller) backendConfigChanged(ctx context.Context, name, source string) {
	if name == c.cfg.GetActiveBackendType() && c.restore != nil {
		c.restore(ctx)
	}
	data := map[string]any{"sections": []string{"backend." + name}}
	if source != "" {
		data["source"] = source
	}
	c.bus.Publish(events.Event{Type: events.ConfigChanged, Data: data})
}
