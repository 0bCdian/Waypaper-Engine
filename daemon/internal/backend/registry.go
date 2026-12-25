package backend

import (
	"fmt"
	"slices"
	"sync"
)

type BackendInfo struct {
	Name         string       `json:"name"`
	Available    bool         `json:"available"`
	Active       bool         `json:"active"`
	Capabilities Capabilities `json:"capabilities"`
}

type Registry struct {
	mu         sync.RWMutex
	backends   map[string]Backend
	activeName string
}

func NewRegistry() *Registry {
	return &Registry{
		backends: make(map[string]Backend),
	}
}

func (r *Registry) Register(b Backend) error {
	r.mu.Lock()
	defer r.mu.Unlock()

	name := b.Name()
	if _, exists := r.backends[name]; exists {
		return fmt.Errorf("backend %q is already registered", name)
	}
	r.backends[name] = b
	return nil
}

func (r *Registry) Get(name string) (Backend, bool) {
	r.mu.RLock()
	defer r.mu.RUnlock()

	b, ok := r.backends[name]
	return b, ok
}

func (r *Registry) Active() Backend {
	r.mu.RLock()
	defer r.mu.RUnlock()

	if r.activeName == "" {
		return nil
	}
	return r.backends[r.activeName]
}

func (r *Registry) SetActive(name string) error {
	r.mu.Lock()
	defer r.mu.Unlock()

	b, ok := r.backends[name]
	if !ok {
		return fmt.Errorf("backend %q is not registered", name)
	}
	if !b.IsAvailable() {
		return fmt.Errorf("backend %q is not available on this system", name)
	}
	r.activeName = name
	return nil
}

func (r *Registry) Available() []BackendInfo {
	r.mu.RLock()
	defer r.mu.RUnlock()

	infos := make([]BackendInfo, 0, len(r.backends))
	for _, b := range r.backends {
		infos = append(infos, BackendInfo{
			Name:         b.Name(),
			Available:    b.IsAvailable(),
			Active:       b.Name() == r.activeName,
			Capabilities: b.Capabilities(),
		})
	}
	slices.SortFunc(infos, func(a, b BackendInfo) int {
		if a.Name < b.Name {
			return -1
		}
		if a.Name > b.Name {
			return 1
		}
		return 0
	})
	return infos
}
