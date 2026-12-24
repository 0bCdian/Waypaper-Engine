package healthhandler

type HealthzResponse struct {
	Status       string `json:"status"`
	BackendReady bool   `json:"backend_ready"`
}
