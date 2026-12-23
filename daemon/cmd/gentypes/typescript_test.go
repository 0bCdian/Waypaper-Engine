package main

import (
	"reflect"
	"testing"
	"time"
)

type embedded struct {
	ID int `json:"id"`
}

type child struct {
	Name string `json:"name"`
}

type sample struct {
	embedded
	Parent    *int      `json:"parent"`
	Child     *child    `json:"child,omitempty"`
	Tags      []string  `json:"tags"`
	Kind      string    `json:"kind" ts:"'a' | 'b'"`
	UpdatedAt time.Time `json:"updated_at,omitempty"`
	Hidden    string    `json:"-"`
}

func TestDeclarationFollowsJSONEncoding(t *testing.T) {
	g := generator{names: map[reflect.Type]string{reflect.TypeFor[child](): "Child"}}
	got, err := g.declaration(namedType{"Sample", reflect.TypeFor[sample]()})
	if err != nil {
		t.Fatal(err)
	}
	want := `export interface Sample {
  id: number;
  parent: number | null;
  child?: Child;
  tags: Array<string>;
  kind: 'a' | 'b';
  updated_at: string;
}
`
	if got != want {
		t.Errorf("got:\n%s\nwant:\n%s", got, want)
	}
}

func TestDeclarationRejectsUnlistedStruct(t *testing.T) {
	g := generator{names: map[reflect.Type]string{}}
	if _, err := g.declaration(namedType{"Sample", reflect.TypeFor[sample]()}); err == nil {
		t.Error("expected an error for a struct missing from apiTypes")
	}
}
