package store

import (
	"testing"

	"github.com/stretchr/testify/assert"
)

func TestPaginate_BeyondEnd(t *testing.T) {
	items := make([]int, 10)
	for i := range items {
		items[i] = i + 1
	}

	res := Paginate(items, 99, 3)

	assert.Empty(t, res.Data)
}
