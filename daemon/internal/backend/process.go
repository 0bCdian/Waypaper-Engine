package backend

import (
	"os"
	"os/exec"
	"syscall"
	"time"
)

// KillProcess stops every process called name and reaps started, the one the daemon launched, if any.
func KillProcess(name string, started *os.Process) {
	_ = exec.Command("pkill", "-x", name).Run()

	if started != nil {
		done := make(chan struct{})
		go func() {
			_, _ = started.Wait()
			close(done)
		}()
		select {
		case <-done:
		case <-time.After(3 * time.Second):
			_ = started.Signal(syscall.SIGKILL)
		}
	}

	for range 20 {
		if exec.Command("pgrep", "-x", name).Run() != nil {
			return
		}
		time.Sleep(50 * time.Millisecond)
	}
}
