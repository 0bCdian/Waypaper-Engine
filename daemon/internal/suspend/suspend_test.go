package suspend

import (
	"context"
	"errors"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/godbus/dbus/v5"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// fakeConn is a test double for the conn interface, standing in for a real
// D-Bus system bus connection so watchLoop's reaction logic can be exercised
// without logind/elogind actually running.
type fakeConn struct {
	mu       sync.Mutex
	sigCh    chan<- *dbus.Signal
	matchErr error
	closed   atomic.Bool
}

func (f *fakeConn) AddMatchSignal(_ ...dbus.MatchOption) error {
	return f.matchErr
}

func (f *fakeConn) Signal(ch chan<- *dbus.Signal) {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.sigCh = ch
}

func (f *fakeConn) Close() error {
	f.closed.Store(true)
	return nil
}

func (f *fakeConn) hasSigCh() bool {
	f.mu.Lock()
	defer f.mu.Unlock()
	return f.sigCh != nil
}

func (f *fakeConn) send(sig *dbus.Signal) {
	f.mu.Lock()
	ch := f.sigCh
	f.mu.Unlock()
	ch <- sig
}

func TestWatchLoopFiresOncePerResume(t *testing.T) {
	fc := &fakeConn{}
	var calls atomic.Int32
	ctx, cancel := context.WithCancel(context.Background())
	done := make(chan error, 1)
	go func() { done <- watchLoop(ctx, fc, func() { calls.Add(1) }) }()
	require.Eventually(t, fc.hasSigCh, time.Second, time.Millisecond)

	fc.send(&dbus.Signal{Name: "org.freedesktop.DBus.NameOwnerChanged", Body: []any{"x"}})
	fc.send(&dbus.Signal{Name: prepareForSleepSignal, Body: []any{}})
	fc.send(&dbus.Signal{Name: prepareForSleepSignal, Body: []any{"not-a-bool"}})
	for range 2 {
		fc.send(&dbus.Signal{Name: prepareForSleepSignal, Body: []any{true}})
		fc.send(&dbus.Signal{Name: prepareForSleepSignal, Body: []any{false}})
	}
	require.Eventually(t, func() bool { return calls.Load() >= 2 }, time.Second, time.Millisecond)

	cancel()
	require.ErrorIs(t, <-done, context.Canceled)
	assert.Equal(t, int32(2), calls.Load())
}

func TestWatchLoopReturnsAddMatchSignalError(t *testing.T) {
	refused := errors.New("bus refused match rule")

	err := watchLoop(context.Background(), &fakeConn{matchErr: refused}, func() {})

	require.ErrorIs(t, err, refused)
}
