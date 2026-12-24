// Package themeshandler provides the HTTP handler for user-provided themes.
package themeshandler

import (
	"net/http"

	"waypaper-engine/daemon/internal/handler/httpjson"
	"waypaper-engine/daemon/internal/themes"
)

// ThemesHandler handles /api/themes.
type ThemesHandler struct {
	dir string
}

// NewThemesHandler creates a ThemesHandler that serves themes from dir.
func NewThemesHandler(dir string) *ThemesHandler {
	return &ThemesHandler{dir: dir}
}

// List handles GET /api/themes and returns all user themes as JSON.
func (h *ThemesHandler) List(w http.ResponseWriter, r *http.Request) {
	list, err := themes.List(h.dir)
	if err != nil {
		httpjson.WriteError(w, http.StatusInternalServerError, err.Error())
		return
	}
	httpjson.WriteJSON(w, http.StatusOK, list)
}
