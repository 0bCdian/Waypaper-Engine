package playlist

import (
	"context"
	"fmt"
	"sync"
	"testing"

	"waypaper-engine/daemon/internal/backend"
	"waypaper-engine/daemon/internal/monitor"
	"waypaper-engine/daemon/internal/store"
	"waypaper-engine/daemon/internal/testutil"
)

// newTestManager returns a manager with the given playlists. Image n is the file /n.jpg.
func newTestManager(t *testing.T, connected []string, playlists ...*store.Playlist) (*Manager, *inMemPlaylistStore, *recordingBackend) {
	t.Helper()
	playlistStore := newInMemPlaylistStore(playlists...)
	rec := &recordingBackend{}
	mgr := NewManager(
		playlistStore, &testutil.MockHistoryStore{},
		&testutil.MockImageStore{GetByIDFn: func(_ context.Context, id int) (*store.Image, error) {
			return &store.Image{ID: id, Path: imagePath(id), MediaType: "image"}, nil
		}},
		&testutil.MockMonitorStateStore{}, testutil.NewRegistry(t, rec),
		monitorsConnected(connected...), &testutil.MockBus{}, nil, &testutil.MockConfigManager{},
	)
	return mgr, playlistStore, rec
}

func monitorsConnected(names ...string) *testutil.MockMonitorManager {
	monitors := make([]monitor.Monitor, len(names))
	for i, name := range names {
		monitors[i].Name = name
	}
	return &testutil.MockMonitorManager{GetMonitorsFn: func(context.Context) ([]monitor.Monitor, error) {
		return monitors, nil
	}}
}

// recordingBackend captures every Apply call for assertions.
type recordingBackend struct {
	testutil.MockBackend
	mu    sync.Mutex
	calls []backend.Snapshot
}

func (b *recordingBackend) Capabilities() backend.Capabilities { return imageOnlyCaps() }

func (b *recordingBackend) Apply(_ context.Context, snap backend.Snapshot) error {
	b.mu.Lock()
	defer b.mu.Unlock()
	b.calls = append(b.calls, snap)
	return nil
}

func (b *recordingBackend) reset() {
	b.mu.Lock()
	defer b.mu.Unlock()
	b.calls = nil
}

func (b *recordingBackend) paths() []string {
	b.mu.Lock()
	defer b.mu.Unlock()
	paths := []string{}
	for _, snap := range b.calls {
		paths = append(paths, snap.Outputs[0].Content.Path())
	}
	return paths
}

func imagePath(id int) string { return fmt.Sprintf("/%d.jpg", id) }

// inMemPlaylistStore holds playlists in memory (thread-safe).
type inMemPlaylistStore struct {
	mu        sync.RWMutex
	playlists map[int]*store.Playlist
	playbacks map[int]*store.PlaylistPlayback // saved via SavePlaybackState
}

func newInMemPlaylistStore(pls ...*store.Playlist) *inMemPlaylistStore {
	s := &inMemPlaylistStore{
		playlists: make(map[int]*store.Playlist),
		playbacks: make(map[int]*store.PlaylistPlayback),
	}
	for _, pl := range pls {
		copy := *pl
		s.playlists[pl.ID] = &copy
	}
	return s
}

func (s *inMemPlaylistStore) GetAll(_ context.Context) ([]store.Playlist, error) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	out := make([]store.Playlist, 0, len(s.playlists))
	for _, pl := range s.playlists {
		out = append(out, *pl)
	}
	return out, nil
}

func (s *inMemPlaylistStore) GetByID(_ context.Context, id int) (*store.Playlist, error) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	pl, ok := s.playlists[id]
	if !ok {
		return nil, nil
	}
	copy := *pl
	return &copy, nil
}

func (s *inMemPlaylistStore) Create(_ context.Context, pl store.Playlist) (*store.Playlist, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.playlists[pl.ID] = &pl
	return &pl, nil
}

func (s *inMemPlaylistStore) Update(_ context.Context, _ int, _ map[string]any) (*store.Playlist, error) {
	return nil, nil
}

func (s *inMemPlaylistStore) SavePlaybackState(_ context.Context, id int, pb *store.PlaylistPlayback) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	copy := *pb
	s.playbacks[id] = &copy
	// Also update the in-memory playlist so GetByID returns updated playback.
	if pl, ok := s.playlists[id]; ok {
		pl.Playback = &copy
	}
	return nil
}

func (s *inMemPlaylistStore) Delete(_ context.Context, _ int) error { return nil }
func (s *inMemPlaylistStore) Count(_ context.Context) (int, error)  { return len(s.playlists), nil }

// timerPlaylist changes once an hour, so only a synctest clock makes it tick.
func timerPlaylist(id int, imageIDs ...int) *store.Playlist {
	return &store.Playlist{
		ID:            id,
		Images:        playlistImages(imageIDs...),
		Configuration: store.PlaylistConfiguration{Type: "timer", Interval: 3600, Order: "ordered"},
	}
}

func playlistImages(ids ...int) []store.PlaylistImage {
	images := make([]store.PlaylistImage, len(ids))
	for i, id := range ids {
		images[i] = store.PlaylistImage{ImageID: id, MediaType: "image"}
	}
	return images
}
