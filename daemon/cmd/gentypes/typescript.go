package main

import (
	"encoding/json"
	"fmt"
	"go/ast"
	"go/parser"
	"go/token"
	"path/filepath"
	"reflect"
	"strings"
	"time"
)

const modulePath = "waypaper-engine/daemon/"

type namedType struct {
	name   string
	goType reflect.Type
}

type generator struct {
	names map[reflect.Type]string
}

func generate(types []namedType) (string, error) {
	g := generator{names: map[reflect.Type]string{}}
	for _, t := range types {
		g.names[t.goType] = t.name
	}

	var out strings.Builder
	out.WriteString("// Generated from the Go structs by daemon/cmd/gentypes. Do not edit.\n")
	for _, t := range types {
		declaration, err := g.declaration(t)
		if err != nil {
			return "", fmt.Errorf("%s: %w", t.name, err)
		}
		out.WriteString("\n" + declaration)
	}
	return out.String(), nil
}

func (g generator) declaration(t namedType) (string, error) {
	if t.goType.Kind() == reflect.String {
		union, err := stringUnion(t.goType)
		return fmt.Sprintf("export type %s = %s;\n", t.name, union), err
	}
	fields, err := g.fields(t.goType)
	return fmt.Sprintf("export interface %s {\n%s}\n", t.name, fields), err
}

func (g generator) fields(structType reflect.Type) (string, error) {
	var out strings.Builder
	for i := range structType.NumField() {
		field := structType.Field(i)
		if field.Anonymous {
			embedded, err := g.fields(field.Type)
			if err != nil {
				return "", err
			}
			out.WriteString(embedded)
			continue
		}
		name, options, _ := strings.Cut(field.Tag.Get("json"), ",")
		if name == "" || name == "-" {
			continue
		}

		fieldType, optional := field.Type, ""
		// encoding/json ignores omitempty on structs, so time.Time is always sent.
		if options == "omitempty" && fieldType.Kind() != reflect.Struct {
			optional = "?"
			if fieldType.Kind() == reflect.Pointer {
				fieldType = fieldType.Elem()
			}
		}
		tsType := field.Tag.Get("ts")
		if tsType == "" {
			var err error
			if tsType, err = g.typeOf(fieldType); err != nil {
				return "", fmt.Errorf("field %s: %w", field.Name, err)
			}
		}
		fmt.Fprintf(&out, "  %s%s: %s;\n", name, optional, tsType)
	}
	return out.String(), nil
}

func (g generator) typeOf(t reflect.Type) (string, error) {
	if name, ok := g.names[t]; ok {
		return name, nil
	}
	switch t {
	case reflect.TypeFor[time.Time]():
		return "string", nil
	case reflect.TypeFor[json.RawMessage]():
		return "Record<string, unknown>", nil
	}

	switch t.Kind() {
	case reflect.String:
		if t.PkgPath() != "" {
			return stringUnion(t)
		}
		return "string", nil
	case reflect.Bool:
		return "boolean", nil
	case reflect.Int, reflect.Int64, reflect.Float32, reflect.Float64:
		return "number", nil
	case reflect.Interface:
		return "unknown", nil
	case reflect.Pointer:
		elem, err := g.typeOf(t.Elem())
		return elem + " | null", err
	case reflect.Slice:
		elem, err := g.typeOf(t.Elem())
		return "Array<" + elem + ">", err
	case reflect.Map:
		elem, err := g.typeOf(t.Elem())
		return "Record<string, " + elem + ">", err
	}
	return "", fmt.Errorf("%s has no TypeScript type; add it to apiTypes", t)
}

// stringUnion reads the constants of a named string type from its source,
// because reflection can't list them.
func stringUnion(t reflect.Type) (string, error) {
	dir := strings.TrimPrefix(t.PkgPath(), modulePath)
	files, err := filepath.Glob(filepath.Join(dir, "*.go"))
	if err != nil {
		return "", err
	}

	var values []string
	for _, path := range files {
		file, err := parser.ParseFile(token.NewFileSet(), path, nil, parser.SkipObjectResolution)
		if err != nil {
			return "", err
		}
		ast.Inspect(file, func(node ast.Node) bool {
			spec, ok := node.(*ast.ValueSpec)
			if !ok {
				return true
			}
			if typeName, ok := spec.Type.(*ast.Ident); !ok || typeName.Name != t.Name() {
				return true
			}
			for _, value := range spec.Values {
				if literal, ok := value.(*ast.BasicLit); ok {
					values = append(values, literal.Value)
				}
			}
			return true
		})
	}
	if len(values) == 0 {
		return "", fmt.Errorf("no constants of type %s found in %q", t, dir)
	}
	return strings.Join(values, " | "), nil
}
