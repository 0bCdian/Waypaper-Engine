package backend_test

import (
	"encoding/json"
	"testing"

	"waypaper-engine/daemon/internal/backend"
	backendawww "waypaper-engine/daemon/internal/backend/awww"
	backendfeh "waypaper-engine/daemon/internal/backend/feh"
	backendhyprpaper "waypaper-engine/daemon/internal/backend/hyprpaper"
	backendmpvpaper "waypaper-engine/daemon/internal/backend/mpvpaper"
	backendswaybg "waypaper-engine/daemon/internal/backend/swaybg"
	backendwalqt "waypaper-engine/daemon/internal/backend/walqt"

	"github.com/spf13/viper"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestValidateConfig(t *testing.T) {
	tests := []struct {
		backend  backend.Backend
		accepted []string
		rejected []string
	}{
		{backendawww.New(),
			[]string{`{"resize":"fit","transition_pos":"top-left"}`, `{"transition_pos":"0.5,0.5"}`, `{"daemon_format":""}`,
				`{"fill_color":"#1e1e2e"}`, `{"transition_step":255}`},
			[]string{`{"resize":"nonsense"}`, `{"transition_type":"spin"}`, `{"transition_pos":"nowhere"}`,
				`{"transition_pos":"1,2,3"}`, `{"filter_type":"nearest"}`, `{"daemon_format":"xrgb"}`,
				`{"fill_color":"red"}`, `{"transition_bezier":"1,2"}`, `{"transition_wave":"20"}`,
				`{"transition_step":256}`, `{"transition_fps":-1}`, `{"transition_duration":121}`, `{"resize":3}`}},
		{backendfeh.New(), []string{`{"mode":"tile"}`}, []string{`{"mode":"cover"}`}},
		{backendhyprpaper.New(), []string{`{"fit_mode":"contain"}`}, []string{`{"fit_mode":"stretch"}`}},
		{backendswaybg.New(), []string{`{"fit_mode":"stretch"}`}, []string{`{"fit_mode":"cover"}`}},
		{backendmpvpaper.New(),
			[]string{`{"layer":"bottom","verbose":2}`},
			[]string{`{"layer":"sky"}`, `{"verbose":3}`, `{"slideshow_secs":-1}`}},
		{backendwalqt.New(),
			[]string{`{"transition":"blur_through","transition_bezier":"0,0,1,1"}`, `{"env":["A=b"]}`},
			[]string{`{"transition":"spin"}`, `{"transition_bezier":"nan,0,0,1"}`, `{"parallax_easing":"fast"}`,
				`{"parallax_compositor_driver":"kwin"}`, `{"parallax_direction":"diagonal"}`,
				`{"image_fit_mode":"zoom"}`, `{"image_rendering":"nice"}`, `{"env":["PATH=/x"]}`, `not-json`}},
	}
	for _, tt := range tests {
		t.Run(tt.backend.Name(), func(t *testing.T) {
			v := viper.New()
			tt.backend.RegisterDefaults(v)
			defaults, err := json.Marshal(v.GetStringMap("backend." + tt.backend.Name()))
			require.NoError(t, err)

			for _, raw := range append(tt.accepted, `{}`, string(defaults)) {
				assert.NoError(t, tt.backend.ValidateConfig(json.RawMessage(raw)), raw)
			}
			for _, raw := range tt.rejected {
				assert.Error(t, tt.backend.ValidateConfig(json.RawMessage(raw)), raw)
			}
		})
	}
}
