package walqt

import (
	"context"
	"encoding/json"
	"io"
	"net/http"
	"strings"
	"testing"
	"time"

	"waypaper-engine/daemon/internal/backend"
	"waypaper-engine/daemon/internal/backend/walqt/walqtclient"
	"waypaper-engine/daemon/internal/monitor"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

type bodyRecorder struct{ body string }

func (r *bodyRecorder) Do(req *http.Request) (*http.Response, error) {
	raw, err := io.ReadAll(req.Body)
	if err != nil {
		return nil, err
	}
	r.body = string(raw)
	return &http.Response{StatusCode: http.StatusOK, Body: io.NopCloser(strings.NewReader("{}"))}, nil
}

// Numbers are compared at float32 precision, which is what wal-qt is fed from.
func assertSameBody(t *testing.T, want, got string) {
	t.Helper()
	var w, g any
	require.NoError(t, json.Unmarshal([]byte(want), &w))
	require.NoError(t, json.Unmarshal([]byte(got), &g))
	assert.Equal(t, atFloat32(w), atFloat32(g))
}

func atFloat32(v any) any {
	switch v := v.(type) {
	case float64:
		return float32(v)
	case []any:
		for i := range v {
			v[i] = atFloat32(v[i])
		}
	case map[string]any:
		for k := range v {
			v[k] = atFloat32(v[k])
		}
	}
	return v
}

func TestRequestBodies(t *testing.T) {
	custom := defaultConfig()
	custom.ParallaxEnabled = true
	custom.ParallaxZoom = 135
	custom.ParallaxStepPct = 7
	custom.ParallaxAnimMS = 700
	custom.ParallaxResetMS = 300
	custom.ParallaxEasing = "0.1,0.2,0.3,0.9"
	custom.DurationMS = 0
	custom.Transition = ""
	custom.ImageFitMode = ""

	contents := []backend.Content{
		backend.StaticImage{Path_: "/w/a.jpg"},
		backend.Video{Path_: "/w/a.mp4"},
		backend.Video{Path_: "/w/a.mp4", AudioEnabled: true},
		backend.WebWallpaper{ManifestPath: "/w/web", Config: []byte(`{"speed":2.5}`)},
	}

	rec := &bodyRecorder{}
	gen, err := walqtclient.NewClient(localHTTPBaseURL, walqtclient.WithHTTPClient(rec))
	require.NoError(t, err)
	client := &controlClient{gen: gen, genLoad: gen, loadTimeout: time.Second}

	var got []string
	for _, cfg := range []*Config{defaultConfig(), custom} {
		for _, content := range contents {
			req, err := buildSnapshotLoadRequest(backend.Snapshot{Outputs: []backend.Output{{Monitor: monitor.Monitor{Name: "DP-1"}, Content: content}}}, cfg)
			require.NoError(t, err)
			_, _, err = client.load(context.Background(), req)
			require.NoError(t, err)
			got = append(got, rec.body)
		}
		require.NoError(t, client.setParallax(context.Background(), buildParallaxRequestBody(cfg)))
		got = append(got, rec.body)
	}

	want := []string{
		`{"audio_enabled":false,"duration_ms":300,"image_fit_mode":"cover","image_rendering":"auto","kind":"image","parallax":{"animation_ms":600,"easing":[0.215,0.61,0.355,1],"enabled":false,"reset_ms":400,"step_percent":5,"zoom":1.2},"targets":[{"kind":"image","name":"DP-1","target":"/w/a.jpg"}],"transition":"none","transition_params":{"angle_deg":0,"bezier":[0.54,0,0.34,0.99],"origin_x_percent":50,"origin_y_percent":50,"wave_amplitude_percent":5,"wave_frequency":3}}`,
		`{"audio_enabled":false,"duration_ms":300,"kind":"video","parallax":{"animation_ms":600,"easing":[0.215,0.61,0.355,1],"enabled":false,"reset_ms":400,"step_percent":5,"zoom":1.2},"targets":[{"kind":"video","name":"DP-1","target":"/w/a.mp4"}],"transition":"none","transition_params":{"angle_deg":0,"bezier":[0.54,0,0.34,0.99],"origin_x_percent":50,"origin_y_percent":50,"wave_amplitude_percent":5,"wave_frequency":3}}`,
		`{"audio_enabled":true,"duration_ms":300,"kind":"video","parallax":{"animation_ms":600,"easing":[0.215,0.61,0.355,1],"enabled":false,"reset_ms":400,"step_percent":5,"zoom":1.2},"targets":[{"kind":"video","name":"DP-1","target":"/w/a.mp4"}],"transition":"none","transition_params":{"angle_deg":0,"bezier":[0.54,0,0.34,0.99],"origin_x_percent":50,"origin_y_percent":50,"wave_amplitude_percent":5,"wave_frequency":3}}`,
		`{"audio_enabled":false,"duration_ms":300,"kind":"web","parallax":{"animation_ms":600,"easing":[0.215,0.61,0.355,1],"enabled":false,"reset_ms":400,"step_percent":5,"zoom":1.2},"targets":[{"kind":"web","name":"DP-1","target":"/w/web"}],"transition":"none","transition_params":{"angle_deg":0,"bezier":[0.54,0,0.34,0.99],"origin_x_percent":50,"origin_y_percent":50,"wave_amplitude_percent":5,"wave_frequency":3},"wallpaper_config_values":{"speed":2.5}}`,
		`{"animation_ms":600,"easing":[0.2150000035762787,0.6100000143051147,0.35499998927116394,1],"enabled":false,"reset_ms":400,"step_percent":5,"zoom":1.2000000476837158}`,
		`{"audio_enabled":false,"image_rendering":"auto","kind":"image","parallax":{"animation_ms":700,"easing":[0.1,0.2,0.3,0.9],"enabled":true,"reset_ms":300,"step_percent":7,"zoom":1.35},"targets":[{"kind":"image","name":"DP-1","target":"/w/a.jpg"}],"transition_params":{"angle_deg":0,"bezier":[0.54,0,0.34,0.99],"origin_x_percent":50,"origin_y_percent":50,"wave_amplitude_percent":5,"wave_frequency":3}}`,
		`{"audio_enabled":false,"kind":"video","parallax":{"animation_ms":700,"easing":[0.1,0.2,0.3,0.9],"enabled":true,"reset_ms":300,"step_percent":7,"zoom":1.35},"targets":[{"kind":"video","name":"DP-1","target":"/w/a.mp4"}],"transition_params":{"angle_deg":0,"bezier":[0.54,0,0.34,0.99],"origin_x_percent":50,"origin_y_percent":50,"wave_amplitude_percent":5,"wave_frequency":3}}`,
		`{"audio_enabled":true,"kind":"video","parallax":{"animation_ms":700,"easing":[0.1,0.2,0.3,0.9],"enabled":true,"reset_ms":300,"step_percent":7,"zoom":1.35},"targets":[{"kind":"video","name":"DP-1","target":"/w/a.mp4"}],"transition_params":{"angle_deg":0,"bezier":[0.54,0,0.34,0.99],"origin_x_percent":50,"origin_y_percent":50,"wave_amplitude_percent":5,"wave_frequency":3}}`,
		`{"audio_enabled":false,"kind":"web","parallax":{"animation_ms":700,"easing":[0.1,0.2,0.3,0.9],"enabled":true,"reset_ms":300,"step_percent":7,"zoom":1.35},"targets":[{"kind":"web","name":"DP-1","target":"/w/web"}],"transition_params":{"angle_deg":0,"bezier":[0.54,0,0.34,0.99],"origin_x_percent":50,"origin_y_percent":50,"wave_amplitude_percent":5,"wave_frequency":3},"wallpaper_config_values":{"speed":2.5}}`,
		`{"animation_ms":700,"easing":[0.10000000149011612,0.20000000298023224,0.30000001192092896,0.8999999761581421],"enabled":true,"reset_ms":300,"step_percent":7,"zoom":1.350000023841858}`,
	}
	require.Len(t, got, len(want))
	for i := range want {
		assertSameBody(t, want[i], got[i])
	}
}
