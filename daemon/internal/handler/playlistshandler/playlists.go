package playlistshandler

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"slices"

	"github.com/go-chi/chi/v5"

	"waypaper-engine/daemon/internal/events"
	"waypaper-engine/daemon/internal/handler/httpjson"
	"waypaper-engine/daemon/internal/monitor"
	"waypaper-engine/daemon/internal/playlist"
	"waypaper-engine/daemon/internal/store"
)

// PlaylistHandler handles all /playlists endpoints.
type PlaylistHandler struct {
	store          store.PlaylistStore
	stateStore     store.StateStore
	manager        *playlist.Manager
	bus            events.Bus
	monitorManager monitor.MonitorManager
}

// NewPlaylistHandler creates a PlaylistHandler.
func NewPlaylistHandler(
	store store.PlaylistStore,
	stateStore store.StateStore,
	manager *playlist.Manager,
	bus events.Bus,
	monitorManager monitor.MonitorManager,
) *PlaylistHandler {
	return &PlaylistHandler{
		store:          store,
		stateStore:     stateStore,
		manager:        manager,
		bus:            bus,
		monitorManager: monitorManager,
	}
}

// List handles GET /playlists.
func (h *PlaylistHandler) List(w http.ResponseWriter, r *http.Request) {
	playlists, err := h.store.GetAll(r.Context())
	if err != nil {
		httpjson.WriteError(w, http.StatusInternalServerError, err.Error())
		return
	}

	httpjson.WriteJSON(w, http.StatusOK, playlists)
}

// Get handles GET /playlists/{id}.
func (h *PlaylistHandler) Get(w http.ResponseWriter, r *http.Request) {
	id, err := httpjson.ParseIntParam(chi.URLParam(r, "id"))
	if err != nil {
		httpjson.WriteError(w, http.StatusBadRequest, err.Error())
		return
	}

	pl, err := h.store.GetByID(r.Context(), id)
	if err != nil {
		httpjson.WriteError(w, http.StatusNotFound, err.Error())
		return
	}

	httpjson.WriteJSON(w, http.StatusOK, pl)
}

// Create handles POST /playlists.
func (h *PlaylistHandler) Create(w http.ResponseWriter, r *http.Request) {
	var pl store.Playlist
	if err := httpjson.ParseBody(r, &pl); err != nil {
		httpjson.WriteError(w, http.StatusBadRequest, err.Error())
		return
	}

	created, err := h.store.Create(r.Context(), pl)
	if err != nil {
		httpjson.WriteError(w, http.StatusInternalServerError, err.Error())
		return
	}

	h.bus.Publish(events.NewGalleryChanged("playlists"))

	httpjson.WriteJSON(w, http.StatusCreated, created)
}

// Update handles PATCH /playlists/{id}.
func (h *PlaylistHandler) Update(w http.ResponseWriter, r *http.Request) {
	id, err := httpjson.ParseIntParam(chi.URLParam(r, "id"))
	if err != nil {
		httpjson.WriteError(w, http.StatusBadRequest, err.Error())
		return
	}

	var updates map[string]any
	if err := httpjson.ParseBody(r, &updates); err != nil {
		httpjson.WriteError(w, http.StatusBadRequest, err.Error())
		return
	}

	// Playback is written only by the playlist manager (daemon-internal).
	delete(updates, "playback")

	if configuration, ok := updates["configuration"].(map[string]any); ok {
		delete(updates, "configuration")
		for key, value := range configuration {
			updates["configuration."+key] = value
		}
	}

	pl, err := h.store.Update(r.Context(), id, updates)
	if err != nil {
		httpjson.WriteError(w, http.StatusNotFound, err.Error())
		return
	}

	slog.Debug("playlist_diag PATCH persisted",
		"playlist_id", id,
		"images_len", len(pl.Images),
		"type", pl.Configuration.Type,
		"order", pl.Configuration.Order,
		"interval_sec", pl.Configuration.Interval)

	if h.manager != nil {
		if err := h.manager.ReconcileAfterPlaylistUpdate(r.Context(), id); err != nil {
			slog.Warn("playlist reconcile after update", "playlist_id", id, "error", err)
		}
	}

	h.bus.Publish(events.NewGalleryChanged("playlists"))

	httpjson.WriteJSON(w, http.StatusOK, pl)
}

// Delete handles DELETE /playlists/{id}.
func (h *PlaylistHandler) Delete(w http.ResponseWriter, r *http.Request) {
	id, err := httpjson.ParseIntParam(chi.URLParam(r, "id"))
	if err != nil {
		httpjson.WriteError(w, http.StatusBadRequest, err.Error())
		return
	}

	if err := h.store.Delete(r.Context(), id); err != nil {
		httpjson.WriteError(w, http.StatusNotFound, err.Error())
		return
	}

	h.bus.Publish(events.NewGalleryChanged("playlists"))

	httpjson.WriteJSON(w, http.StatusOK, map[string]string{"status": "deleted"})
}

// --- Playlist lifecycle actions ---

func resolveDeclaredMonitors(ctx context.Context, mm monitor.MonitorManager, declared []string) ([]string, error) {
	connected, err := mm.GetMonitors(ctx)
	if err != nil {
		return nil, err
	}
	if len(declared) == 0 {
		names := make([]string, 0, len(connected))
		for _, mon := range connected {
			names = append(names, mon.Name)
		}
		if len(names) == 0 {
			return nil, errors.New("no monitors connected")
		}
		return names, nil
	}
	for _, mon := range connected {
		if slices.Contains(declared, mon.Name) {
			return declared, nil
		}
	}
	return nil, fmt.Errorf("none of the monitors %v is connected", declared)
}

// Start handles POST /playlists/{id}/start.
func (h *PlaylistHandler) Start(w http.ResponseWriter, r *http.Request) {
	id, err := httpjson.ParseIntParam(chi.URLParam(r, "id"))
	if err != nil {
		httpjson.WriteError(w, http.StatusBadRequest, err.Error())
		return
	}

	var target monitor.Target
	if err := httpjson.ParseBody(r, &target); err != nil {
		httpjson.WriteError(w, http.StatusBadRequest, err.Error())
		return
	}

	target.Monitors, err = resolveDeclaredMonitors(r.Context(), h.monitorManager, target.Monitors)
	if err != nil {
		httpjson.WriteError(w, http.StatusBadRequest, err.Error())
		return
	}

	if err := h.manager.Start(r.Context(), id, target); err != nil {
		httpjson.WriteError(w, http.StatusInternalServerError, err.Error())
		return
	}

	httpjson.WriteJSON(w, http.StatusOK, map[string]string{"status": "started"})
}

// Stop handles POST /playlists/{id}/stop.
func (h *PlaylistHandler) Stop(w http.ResponseWriter, r *http.Request) {
	h.playlistAction(w, r, h.manager.Stop, "stopped")
}

// Pause handles POST /playlists/{id}/pause.
func (h *PlaylistHandler) Pause(w http.ResponseWriter, r *http.Request) {
	h.playlistAction(w, r, h.manager.Pause, "paused")
}

// Resume handles POST /playlists/{id}/resume.
func (h *PlaylistHandler) Resume(w http.ResponseWriter, r *http.Request) {
	h.playlistAction(w, r, h.manager.Resume, "resumed")
}

// Next handles POST /playlists/{id}/next.
func (h *PlaylistHandler) Next(w http.ResponseWriter, r *http.Request) {
	h.playlistAction(w, r, h.manager.Next, "advanced")
}

// Previous handles POST /playlists/{id}/previous.
func (h *PlaylistHandler) Previous(w http.ResponseWriter, r *http.Request) {
	h.playlistAction(w, r, h.manager.Previous, "rewound")
}

type JumpRequest struct {
	ImageID *int `json:"image_id"`
}

// Jump handles POST /playlists/{id}/jump.
func (h *PlaylistHandler) Jump(w http.ResponseWriter, r *http.Request) {
	var req JumpRequest
	if err := httpjson.ParseBody(r, &req); err != nil || req.ImageID == nil {
		httpjson.WriteError(w, http.StatusBadRequest, "image_id is required")
		return
	}
	h.playlistAction(w, r, func(ctx context.Context, id int) error {
		return h.manager.JumpTo(ctx, id, *req.ImageID)
	}, "jumped")
}

// playlistAction is the shared handler for single-playlist lifecycle operations.
func (h *PlaylistHandler) playlistAction(w http.ResponseWriter, r *http.Request,
	action func(ctx context.Context, id int) error, statusWord string) {
	id, err := httpjson.ParseIntParam(chi.URLParam(r, "id"))
	if err != nil {
		httpjson.WriteError(w, http.StatusBadRequest, err.Error())
		return
	}
	if err := action(r.Context(), id); err != nil {
		if errors.Is(err, playlist.ErrManualAdvanceNotAllowed) {
			httpjson.WriteError(w, http.StatusBadRequest, err.Error())
			return
		}
		httpjson.WriteError(w, http.StatusNotFound, err.Error())
		return
	}
	httpjson.WriteJSON(w, http.StatusOK, map[string]string{"status": statusWord})
}

// --- Bulk active-playlist lifecycle actions ---

// StopAllResponse is the JSON body for POST /playlists/active/stop.
type StopAllResponse struct {
	Message string `json:"message"`
	Stopped int    `json:"stopped"`
}

// StopAll handles POST /playlists/active/stop.
func (h *PlaylistHandler) StopAll(w http.ResponseWriter, r *http.Request) {
	count := h.manager.StopAll()
	httpjson.WriteJSON(w, http.StatusOK, StopAllResponse{
		Message: "all playlists stopped",
		Stopped: count,
	})
}

// PauseAllResponse is the JSON body for POST /playlists/active/pause.
type PauseAllResponse struct {
	Message string `json:"message"`
	Paused  int    `json:"paused"`
}

// PauseAll handles POST /playlists/active/pause.
func (h *PlaylistHandler) PauseAll(w http.ResponseWriter, r *http.Request) {
	count := h.manager.PauseAll(r.Context())
	httpjson.WriteJSON(w, http.StatusOK, PauseAllResponse{
		Message: "all playlists paused",
		Paused:  count,
	})
}

// ResumeAllResponse is the JSON body for POST /playlists/active/resume.
type ResumeAllResponse struct {
	Message string `json:"message"`
	Resumed int    `json:"resumed"`
}

// ResumeAll handles POST /playlists/active/resume.
func (h *PlaylistHandler) ResumeAll(w http.ResponseWriter, r *http.Request) {
	count := h.manager.ResumeAll(r.Context())
	httpjson.WriteJSON(w, http.StatusOK, ResumeAllResponse{
		Message: "all playlists resumed",
		Resumed: count,
	})
}

// NextAllResponse is the JSON body for POST /playlists/active/next.
type NextAllResponse struct {
	Message  string `json:"message"`
	Advanced int    `json:"advanced"`
}

// NextAll handles POST /playlists/active/next.
func (h *PlaylistHandler) NextAll(w http.ResponseWriter, r *http.Request) {
	count, err := h.manager.NextAll(r.Context())
	if err != nil {
		if errors.Is(err, playlist.ErrManualAdvanceNotAllowed) {
			httpjson.WriteError(w, http.StatusBadRequest, err.Error())
			return
		}
		httpjson.WriteError(w, http.StatusInternalServerError, err.Error())
		return
	}
	httpjson.WriteJSON(w, http.StatusOK, NextAllResponse{
		Message:  "all playlists advanced",
		Advanced: count,
	})
}

// PreviousAllResponse is the JSON body for POST /playlists/active/previous.
type PreviousAllResponse struct {
	Message  string `json:"message"`
	Reversed int    `json:"reversed"`
}

// PreviousAll handles POST /playlists/active/previous.
func (h *PlaylistHandler) PreviousAll(w http.ResponseWriter, r *http.Request) {
	count, err := h.manager.PreviousAll(r.Context())
	if err != nil {
		if errors.Is(err, playlist.ErrManualAdvanceNotAllowed) {
			httpjson.WriteError(w, http.StatusBadRequest, err.Error())
			return
		}
		httpjson.WriteError(w, http.StatusInternalServerError, err.Error())
		return
	}
	httpjson.WriteJSON(w, http.StatusOK, PreviousAllResponse{
		Message:  "all playlists reversed",
		Reversed: count,
	})
}

// --- Active playlist queries ---

// ListActive handles GET /playlists/active.
func (h *PlaylistHandler) ListActive(w http.ResponseWriter, r *http.Request) {
	active := h.stateStore.GetActivePlaylists()

	result := make([]store.ActivePlaylistInstance, 0, len(active))
	for _, inst := range active {
		result = append(result, inst)
	}

	httpjson.WriteJSON(w, http.StatusOK, result)
}

// GetActiveByMonitor handles GET /playlists/active/{monitor}.
func (h *PlaylistHandler) GetActiveByMonitor(w http.ResponseWriter, r *http.Request) {
	monName := chi.URLParam(r, "monitor")

	inst := h.stateStore.GetActivePlaylistForMonitor(monName)
	if inst == nil {
		httpjson.WriteErrorf(w, http.StatusNotFound, "no active playlist on monitor %s", monName)
		return
	}

	httpjson.WriteJSON(w, http.StatusOK, inst)
}
