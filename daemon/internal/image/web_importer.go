package image

import (
	"context"
	"crypto/sha256"
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"time"

	"waypaper-engine/daemon/internal/pathsecure"
	"waypaper-engine/daemon/internal/store"
	"waypaper-engine/daemon/internal/system"
)

type webManifest struct {
	Title        string                `json:"title"`
	Description  string                `json:"description"`
	Author       string                `json:"author"`
	Entry        string                `json:"entry"`
	File         string                `json:"file"`
	Preview      string                `json:"preview"`
	Capabilities store.WebCapabilities `json:"capabilities"`
	// Canonical schema for user-tunable props (see WEB_WALLPAPER_SPEC).
	WallpaperConfig json.RawMessage `json:"wallpaper_config"`
	// Optional saved overrides (synced from gallery); merged on load with schema defaults.
	WallpaperConfigOverrides json.RawMessage `json:"wallpaper_config_overrides"`
	// Legacy project.json: general.properties — imported as wallpaper_config only for that manifest.
	General *struct {
		Properties json.RawMessage `json:"properties"`
	} `json:"general"`
}

// ImportWebWallpaper imports a web wallpaper package from a directory or manifest path.
func (p *Processor) ImportWebWallpaper(ctx context.Context, sourcePath string, folderID *int) (*store.Image, error) {
	resolvedPath, manifestPath, err := resolveManifestPath(sourcePath)
	if err != nil {
		return nil, err
	}

	manifestRaw, err := os.ReadFile(manifestPath)
	if err != nil {
		return nil, fmt.Errorf("read web manifest: %w", err)
	}

	var manifest webManifest
	if err := json.Unmarshal(manifestRaw, &manifest); err != nil {
		return nil, fmt.Errorf("parse web manifest: %w", err)
	}
	wallpaperCfg := manifest.WallpaperConfig
	if len(wallpaperCfg) == 0 && manifest.General != nil && len(manifest.General.Properties) > 0 {
		wallpaperCfg = manifest.General.Properties
	}
	entryRel := strings.TrimSpace(manifest.Entry)
	if entryRel == "" {
		entryRel = strings.TrimSpace(manifest.File)
	}
	if entryRel == "" {
		return nil, fmt.Errorf("web manifest entry is required")
	}

	entryPath, err := pathsecure.MustResolveUnder(resolvedPath, entryRel)
	if err != nil {
		return nil, fmt.Errorf("web entry: %w", err)
	}
	entryInfo, err := os.Stat(entryPath)
	if err != nil {
		return nil, fmt.Errorf("web entry file not found: %w", err)
	}
	if entryInfo.IsDir() {
		return nil, fmt.Errorf("web entry path must be a file, not a directory")
	}

	previewRel := strings.TrimSpace(manifest.Preview)
	if previewRel != "" {
		previewSrc, err := pathsecure.MustResolveUnder(resolvedPath, previewRel)
		if err != nil {
			return nil, fmt.Errorf("web preview: %w", err)
		}
		if _, err := os.Stat(previewSrc); err != nil {
			return nil, fmt.Errorf("web preview file not found: %w", err)
		}
	}

	if err := os.MkdirAll(p.imagesDir, 0o755); err != nil {
		return nil, fmt.Errorf("create images dir: %w", err)
	}

	targetDir, err := system.ClaimUniquePath(filepath.Join(p.imagesDir, filepath.Base(resolvedPath)), func(path string) error {
		return os.Mkdir(path, 0o755)
	})
	if err != nil {
		return nil, fmt.Errorf("create web package dir: %w", err)
	}
	if err := copyDirectory(resolvedPath, targetDir); err != nil {
		return nil, fmt.Errorf("copy web package: %w", err)
	}

	copiedEntryPath, err := pathsecure.MustResolveUnder(targetDir, entryRel)
	if err != nil {
		return nil, fmt.Errorf("web entry (imported copy): %w", err)
	}
	var previewPath string
	if previewRel != "" {
		previewPath, err = pathsecure.MustResolveUnder(targetDir, previewRel)
		if err != nil {
			return nil, fmt.Errorf("web preview (imported copy): %w", err)
		}
	}

	checksumBytes := sha256.Sum256(manifestRaw)
	imageName := strings.TrimSpace(manifest.Title)
	if imageName == "" {
		imageName = filepath.Base(targetDir)
	}

	created, err := p.imageStore.Create(ctx, []store.Image{{
		Name:                     imageName,
		Path:                     copiedEntryPath,
		MediaType:                "web",
		Width:                    0,
		Height:                   0,
		Format:                   "html",
		FileSize:                 dirSize(targetDir),
		Checksum:                 "sha256:" + fmt.Sprintf("%x", checksumBytes[:]),
		Tags:                     []string{},
		Colors:                   []string{},
		ImportedAt:               time.Now(),
		SourcePath:               sourcePath,
		Thumbnails:               map[string]string{},
		PreviewPath:              previewPath,
		FolderID:                 folderID,
		WallpaperConfigOverrides: manifest.WallpaperConfigOverrides,
		WebMeta: &store.WebMeta{
			PackageRoot:     targetDir,
			ManifestPath:    filepath.Join(targetDir, filepath.Base(manifestPath)),
			EntryPath:       copiedEntryPath,
			Title:           manifest.Title,
			Description:     manifest.Description,
			Author:          manifest.Author,
			Capabilities:    manifest.Capabilities,
			WallpaperConfig: wallpaperCfg,
		},
	}})
	if err != nil {
		return nil, fmt.Errorf("create web image record: %w", err)
	}

	record := created[0]
	thumbs, thumbErr := p.thumbnailer.Generate(record.Path, record.ID, record.MediaType, record.PreviewPath)
	if thumbErr == nil {
		record.Thumbnails = thumbs
		if _, err := p.imageStore.Update(ctx, record.ID, map[string]any{"thumbnails": thumbs}); err != nil {
			return nil, fmt.Errorf("persist web thumbnails: %w", err)
		}
	}

	return &record, nil
}

func resolveManifestPath(sourcePath string) (packageRoot string, manifestPath string, err error) {
	info, err := os.Stat(sourcePath)
	if err != nil {
		return "", "", fmt.Errorf("stat source path: %w", err)
	}
	if !info.IsDir() {
		base := strings.ToLower(filepath.Base(sourcePath))
		if base == "waypaper.json" || base == "project.json" {
			return filepath.Dir(sourcePath), sourcePath, nil
		}
		return "", "", fmt.Errorf("web import path must be a directory or waypaper.json/project.json")
	}

	for _, manifest := range []string{"waypaper.json", "project.json"} {
		candidate := filepath.Join(sourcePath, manifest)
		if _, err := os.Stat(candidate); err == nil {
			return sourcePath, candidate, nil
		}
	}
	return "", "", fmt.Errorf("no waypaper.json or project.json found in %s", sourcePath)
}

func copyDirectory(src, dst string) error {
	return filepath.Walk(src, func(path string, info os.FileInfo, err error) error {
		if err != nil {
			return err
		}
		rel, err := filepath.Rel(src, path)
		if err != nil {
			return err
		}
		targetPath := filepath.Join(dst, rel)
		if info.IsDir() {
			return os.MkdirAll(targetPath, 0o755)
		}
		return copyFile(path, targetPath)
	})
}

func dirSize(root string) int64 {
	var total int64
	_ = filepath.Walk(root, func(path string, info os.FileInfo, err error) error {
		if err != nil || info == nil || info.IsDir() {
			return nil //nolint:nilerr // best-effort size: skip what can't be read
		}
		total += info.Size()
		return nil
	})
	return total
}
