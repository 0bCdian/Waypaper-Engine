package monitor

import (
	"context"
	"errors"
	"testing"
	"time"

	"github.com/stretchr/testify/assert"
)

func TestWatch_ReportsConnectedAndDisconnectedMonitors(t *testing.T) {
	detections := []struct {
		names []string
		err   error
	}{
		{names: []string{"DP-1", "DP-2"}},
		{names: []string{"DP-1", "DP-2"}},
		{names: []string{"DP-1"}},
		{err: errors.New("compositor busy")},
		{names: []string{"DP-1"}},
		{names: []string{"DP-1", "HDMI-A-1"}},
	}
	next := 0
	manager, _ := newTestManager(t, func(context.Context) ([]Monitor, error) {
		detection := detections[next]
		next++
		var monitors []Monitor
		for _, name := range detection.names {
			monitors = append(monitors, Monitor{Name: name})
		}
		return monitors, detection.err
	})

	type change struct{ connected, disconnected []string }
	var changes []change

	ctx, cancel := context.WithCancel(context.Background())
	ticks := make(chan time.Time)
	done := make(chan struct{})
	go func() {
		defer close(done)
		Watch(ctx, manager, ticks, func(connected, disconnected []string) {
			changes = append(changes, change{connected, disconnected})
		})
	}()
	for range len(detections) - 1 {
		ticks <- time.Time{}
	}
	cancel()
	<-done

	assert.Equal(t, []change{
		{disconnected: []string{"DP-2"}},
		{connected: []string{"HDMI-A-1"}},
	}, changes)
}
