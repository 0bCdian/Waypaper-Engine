package monitor

import (
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestInterpretWlrSnapshot_OutOfRangeIndex_FallsBackToZeroValues(t *testing.T) {
	// Defensive: a CurrentModeIndex outside the modes slice (would only happen
	// if the C side resolved against a stale pointer or our index drifted)
	// must not panic — the head just has no current mode.
	snap := wlrSnapshot{
		Heads: []wlrHead{{
			Name: "DP-1", Enabled: true, CurrentModeIndex: 5,
			Modes: []wlrMode{{Width: 2560, Height: 1440, RefreshMHz: 60000}},
		}},
	}
	mons := interpretWlrSnapshot(snap)
	assert.Zero(t, mons[0].Width)
	assert.Zero(t, mons[0].RefreshRate)
}

// TestInterpretWlrSnapshot_RealHyprlandFixture pins the real-world output the
// daemon previously printed wrong (x=0,y=0 for both monitors). The values
// match what wlr-randr reports on the maintainer's machine; the test
// regression-locks the root-cause fix without needing a wayland session.
func TestInterpretWlrSnapshot_RealHyprlandFixture(t *testing.T) {
	snap := wlrSnapshot{
		Heads: []wlrHead{
			{
				Name:           "DP-1",
				Description:    "GIGA-BYTE TECHNOLOGY CO. LTD. GS27QXA 24436B000275  (DP-1)",
				Make:           "GIGA-BYTE TECHNOLOGY CO., LTD.",
				Model:          "GS27QXA",
				Serial:         "24436B000275 ",
				PhysicalWidth:  600,
				PhysicalHeight: 340,
				Enabled:        true,
				X:              1920,
				Y:              0,
				Transform:      0,
				Scale:          1.0,
				AdaptiveSync:   false,
				Modes: []wlrMode{
					{Width: 2560, Height: 1440, RefreshMHz: 240000},
				},
				CurrentModeIndex: 0,
			},
			{
				Name:           "HDMI-A-1",
				Description:    "Samsung Electric Company S22D300 0x5A5A3848 (HDMI-A-1)",
				Make:           "Samsung Electric Company",
				Model:          "S22D300",
				Serial:         "0x5A5A3848",
				PhysicalWidth:  480,
				PhysicalHeight: 270,
				Enabled:        true,
				X:              0,
				Y:              0,
				Transform:      0,
				Scale:          1.0,
				AdaptiveSync:   true,
				Modes: []wlrMode{
					{Width: 1920, Height: 1080, RefreshMHz: 60000},
				},
				CurrentModeIndex: 0,
			},
		},
	}

	mons := interpretWlrSnapshot(snap)
	assert.Len(t, mons, 2)

	assert.Equal(t, "DP-1", mons[0].Name)
	assert.Equal(t, 1920, mons[0].X, "DP-1 must report logical x=1920, not the stale 0,0")
	assert.Equal(t, 0, mons[0].Y)
	assert.Equal(t, 2560, mons[0].Width)
	assert.Equal(t, 1440, mons[0].Height)
	assert.InDelta(t, 240.0, mons[0].RefreshRate, 0.0001)
	assert.False(t, mons[0].AdaptiveSync)

	assert.Equal(t, "HDMI-A-1", mons[1].Name)
	assert.Equal(t, 0, mons[1].X)
	assert.Equal(t, 0, mons[1].Y)
	assert.Equal(t, "Samsung Electric Company", mons[1].Make)
	assert.True(t, mons[1].AdaptiveSync)
}

func TestInterpretWlrSnapshot_SkipsUnusableHeadsAndNamesTheRest(t *testing.T) {
	mons := interpretWlrSnapshot(wlrSnapshot{Heads: []wlrHead{
		{Name: "eDP-1", CurrentModeIndex: -1},
		{Name: "DP-1", Enabled: true, Finished: true, CurrentModeIndex: -1},
		{Name: "  DP-2  ", Enabled: true, CurrentModeIndex: -1},
		{Enabled: true, CurrentModeIndex: -1},
	}})

	require.Len(t, mons, 2)
	assert.Equal(t, "DP-2", mons[0].Name)
	assert.Contains(t, mons[1].Name, "Unknown-")
}
