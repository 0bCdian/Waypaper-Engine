package monitorshandler

import (
	"net/http"

	"waypaper-engine/daemon/internal/handler/httpjson"
	"waypaper-engine/daemon/internal/monitor"
)

// MonitorHandler handles /monitors endpoints.
type MonitorHandler struct {
	manager monitor.MonitorManager
}

// NewMonitorHandler creates a MonitorHandler.
func NewMonitorHandler(manager monitor.MonitorManager) *MonitorHandler {
	return &MonitorHandler{manager: manager}
}

// List handles GET /monitors.
func (h *MonitorHandler) List(w http.ResponseWriter, r *http.Request) {
	// Force refresh to ensure fresh data.
	if err := h.manager.Refresh(r.Context()); err != nil {
		httpjson.WriteError(w, http.StatusInternalServerError, err.Error())
		return
	}

	monitors, err := h.manager.GetMonitors(r.Context())
	if err != nil {
		httpjson.WriteError(w, http.StatusInternalServerError, err.Error())
		return
	}

	httpjson.WriteJSON(w, http.StatusOK, monitors)
}
