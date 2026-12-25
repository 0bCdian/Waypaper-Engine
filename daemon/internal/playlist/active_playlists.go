package playlist

import (
	"maps"
	"sync"
	"time"
)

// ActivePlaylistInstance is a running playlist and the monitors it owns.
type ActivePlaylistInstance struct {
	PlaylistID     int        `json:"playlist_id"`
	PlaylistName   string     `json:"playlist_name"`
	PlaylistType   string     `json:"playlist_type" ts:"PlaylistConfiguration['type']"`
	CurrentIndex   int        `json:"current_index"`
	CurrentImageID int        `json:"current_image_id"`
	TotalImages    int        `json:"total_images"`
	Paused         bool       `json:"paused"`
	StartedAt      time.Time  `json:"started_at"`
	NextChangeAt   *time.Time `json:"next_change_at"`
	SlotStartedAt  *time.Time `json:"slot_started_at"`
	Monitors       []string   `json:"monitors"`
	AppliedTo      []string   `json:"applied_to"`
	Extend         bool       `json:"extend"`
}

// activePlaylists holds the running playlists by playlist ID. Readers get copies.
type activePlaylists struct {
	mu   sync.RWMutex
	byID map[int]ActivePlaylistInstance
}

func newActivePlaylists() *activePlaylists {
	return &activePlaylists{byID: make(map[int]ActivePlaylistInstance)}
}

func (a *activePlaylists) all() map[int]ActivePlaylistInstance {
	a.mu.RLock()
	defer a.mu.RUnlock()
	return maps.Clone(a.byID)
}

func (a *activePlaylists) get(playlistID int) *ActivePlaylistInstance {
	a.mu.RLock()
	defer a.mu.RUnlock()
	inst, ok := a.byID[playlistID]
	if !ok {
		return nil
	}
	return &inst
}

func (a *activePlaylists) set(inst ActivePlaylistInstance) {
	a.mu.Lock()
	defer a.mu.Unlock()
	a.byID[inst.PlaylistID] = inst
}

func (a *activePlaylists) update(playlistID int, change func(*ActivePlaylistInstance)) {
	a.mu.Lock()
	defer a.mu.Unlock()
	if inst, ok := a.byID[playlistID]; ok {
		change(&inst)
		a.byID[playlistID] = inst
	}
}

func (a *activePlaylists) remove(playlistID int) {
	a.mu.Lock()
	defer a.mu.Unlock()
	delete(a.byID, playlistID)
}
