package httpjson

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestParseBody_Invalid(t *testing.T) {
	body := strings.NewReader(`{not valid json}`)
	r := httptest.NewRequest(http.MethodPost, "/", body)

	var target map[string]any
	err := ParseBody(r, &target)
	require.Error(t, err)
	assert.Contains(t, err.Error(), "invalid JSON")
}

func TestParseBody_NilBody(t *testing.T) {
	r := httptest.NewRequest(http.MethodPost, "/", nil)
	r.Body = nil

	var target map[string]any
	err := ParseBody(r, &target)
	require.Error(t, err)
	assert.Contains(t, err.Error(), "empty")
}

func TestParsePagination(t *testing.T) {
	for query, want := range map[string]PaginationParams{
		"": {Page: 1, PerPage: 50, SortOrder: "desc"},
		"?page=3&per_page=20&sort_by=name&sort_order=asc": {Page: 3, PerPage: 20, SortBy: "name", SortOrder: "asc"},
		"?page=-1&per_page=999":                           {Page: 1, PerPage: 200, SortOrder: "desc"},
	} {
		assert.Equal(t, want, ParsePagination(httptest.NewRequest(http.MethodGet, "/items"+query, nil)), query)
	}
}
