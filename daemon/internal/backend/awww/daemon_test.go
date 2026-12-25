package awww

import (
	"slices"
	"testing"
)

func TestAwwwDaemonArgs(t *testing.T) {
	if got := awwwDaemonArgs(""); !slices.Equal(got, []string{"--no-cache"}) {
		t.Fatalf("awwwDaemonArgs(\"\") = %v, want [--no-cache]", got)
	}
	got := awwwDaemonArgs("rgb")
	want := []string{"--no-cache", "--format", "rgb"}
	if !slices.Equal(got, want) {
		t.Fatalf("awwwDaemonArgs(\"rgb\") = %v, want %v", got, want)
	}
}
