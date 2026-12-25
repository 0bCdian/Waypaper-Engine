package healthhandler

import (
	"net/http"
	"os"
	"runtime"
	"time"

	"waypaper-engine/daemon/internal/handler/httpjson"
)

// HealthHandler handles health and info endpoints.
type HealthHandler struct {
	startTime    time.Time
	version      string
	shutdownFn   func()
	backendReady <-chan struct{}
}

// NewHealthHandler creates a HealthHandler. backendReady closes once the wallpaper
// backend is initialized; nil means it is always reported ready.
func NewHealthHandler(version string, shutdownFn func(), backendReady <-chan struct{}) *HealthHandler {
	return &HealthHandler{
		startTime:    time.Now(),
		version:      version,
		shutdownFn:   shutdownFn,
		backendReady: backendReady,
	}
}

type HealthzResponse struct {
	Status       string `json:"status"`
	BackendReady bool   `json:"backend_ready"`
}

// Healthz handles GET /healthz.
func (h *HealthHandler) Healthz(w http.ResponseWriter, r *http.Request) {
	httpjson.WriteJSON(w, http.StatusOK, HealthzResponse{
		Status:       "ok",
		BackendReady: h.isBackendReady(),
	})
}

func (h *HealthHandler) isBackendReady() bool {
	if h.backendReady == nil {
		return true
	}
	select {
	case <-h.backendReady:
		return true
	default:
		return false
	}
}

type InfoResponse struct {
	Version   string `json:"version"`
	PID       int    `json:"pid"`
	Hostname  string `json:"hostname"`
	Uptime    string `json:"uptime"`
	GoVersion string `json:"go_version"`
	OS        string `json:"os"`
	Arch      string `json:"arch"`
}

// Info handles GET /info.
func (h *HealthHandler) Info(w http.ResponseWriter, r *http.Request) {
	hostname, _ := os.Hostname()

	httpjson.WriteJSON(w, http.StatusOK, InfoResponse{
		Version:   h.version,
		PID:       os.Getpid(),
		Hostname:  hostname,
		Uptime:    time.Since(h.startTime).String(),
		GoVersion: runtime.Version(),
		OS:        runtime.GOOS,
		Arch:      runtime.GOARCH,
	})
}

// Shutdown handles POST /shutdown.
func (h *HealthHandler) Shutdown(w http.ResponseWriter, r *http.Request) {
	httpjson.WriteJSON(w, http.StatusOK, map[string]string{"status": "shutting_down"})

	// Trigger shutdown asynchronously to allow the response to be sent.
	go func() {
		time.Sleep(100 * time.Millisecond)
		if h.shutdownFn != nil {
			h.shutdownFn()
		}
	}()
}
