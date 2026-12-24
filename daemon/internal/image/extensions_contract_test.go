package image

import (
	"os"
	"regexp"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestSupportedExtensions_MatchTheImportDialogs(t *testing.T) {
	source, err := os.ReadFile("../../../shared/mediaExtensions.ts")
	require.NoError(t, err)

	var offered []string
	for _, match := range regexp.MustCompile(`"(\w+)"`).FindAllStringSubmatch(string(source), -1) {
		offered = append(offered, "."+match[1])
	}
	var accepted []string
	for ext := range supportedExtensions {
		accepted = append(accepted, ext)
	}

	assert.ElementsMatch(t, accepted, offered)
}
