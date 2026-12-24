package image

import (
	"os"
	"os/exec"
)

// resolveTool looks in PATH first, then in common install locations (daemon often has a minimal PATH).
func resolveTool(name string) string {
	if p, err := exec.LookPath(name); err == nil && p != "" {
		return p
	}
	for _, dir := range []string{"/usr/bin/", "/usr/local/bin/"} {
		if st, err := os.Stat(dir + name); err == nil && !st.IsDir() {
			return dir + name
		}
	}
	return ""
}
