package swaybg

import (
	"context"
	"encoding/json"
	"fmt"
	"log/slog"
	"os"
	"os/exec"
	"sync"
	"syscall"
	"waypaper-engine/daemon/internal/backend"

	"github.com/spf13/viper"
)

type Swaybg struct {
	v       backend.ConfigReader
	process *os.Process
	mu      sync.Mutex
}

func New() backend.Backend {
	return &Swaybg{}
}

var _ backend.Backend = (*Swaybg)(nil)

func (s *Swaybg) Name() string { return "swaybg" }

func (s *Swaybg) IsAvailable() bool {
	_, err := exec.LookPath("swaybg")
	return err == nil
}

func (s *Swaybg) Capabilities() backend.Capabilities {
	return backend.Capabilities{
		ContentKinds: []backend.ContentKind{backend.KindStaticImage},
	}
}

func (s *Swaybg) killProcess() {
	backend.KillProcess("swaybg", s.process)
	s.process = nil
}

func (s *Swaybg) startProcess(args []string) error {
	cmd := exec.Command("swaybg", args...)
	cmd.SysProcAttr = &syscall.SysProcAttr{Pdeathsig: syscall.SIGTERM}
	if err := cmd.Start(); err != nil {
		return fmt.Errorf("swaybg: start: %w", err)
	}
	s.process = cmd.Process
	go func() { _ = cmd.Wait() }()
	return nil
}

func (s *Swaybg) Initialize(_ context.Context) error {
	// swaybg has no persistent daemon mode — it is (re)started on each
	// SetWallpaper call. Make sure no stale instance is lingering.
	s.killProcess()
	return nil
}

func (s *Swaybg) Shutdown(_ context.Context) error {
	slog.Info("stopping swaybg")
	s.killProcess()
	return nil
}

func (s *Swaybg) Apply(_ context.Context, snap backend.Snapshot) error {
	if len(snap.Outputs) == 0 {
		return nil
	}

	s.mu.Lock()
	defer s.mu.Unlock()

	fitMode := ""
	if s.v != nil {
		fitMode = s.v.GetString("backend.swaybg.fit_mode")
	}
	if fitMode == "" {
		fitMode = string(FitFill)
	}

	args := make([]string, 0, len(snap.Outputs)*6)
	for _, o := range snap.Outputs {
		args = append(args, "-o", o.Monitor.Name, "-i", o.Content.Path(), "-m", fitMode)
	}

	s.killProcess()
	return s.startProcess(args)
}

func (s *Swaybg) RegisterDefaults(v *viper.Viper) {
	v.SetDefault("backend.swaybg.fit_mode", string(FitFill))
}

func (s *Swaybg) SetConfigReader(r backend.ConfigReader) {
	s.v = r
}

func (s *Swaybg) ValidateConfig(raw json.RawMessage) error {
	cfg, err := backend.ParseConfig[Config](raw)
	if err != nil {
		return err
	}
	return backend.CheckOneOf("fit_mode", cfg.FitMode, FitStretch, FitFit, FitFill, FitCenter, FitTile)
}
