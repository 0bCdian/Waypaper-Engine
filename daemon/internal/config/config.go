package config

import "encoding/json"

type ConfigManager interface {
	GetConfig() (*Config, error)
	UpdateConfig(section string, values map[string]any) error
	GetSection(section string) (map[string]any, error)
	GetBackendConfig(backendName string) (json.RawMessage, error)
	SetBackendConfig(backendName string, raw json.RawMessage) error
	GetActiveBackendType() string
	SetActiveBackendType(name string) error
	GetSelectionMode() string
	GetAutoPriorities() AutoPriorities
	OnConfigChange(callback func(section string))
	ResetToFactoryDefaults() error
}
