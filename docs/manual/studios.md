# Shader Studio

Turn Shadertoy shaders into wallpapers.

::: warning Beta
Not every Shadertoy shader runs as imported, and you may have to tinker.
:::

![Shader Studio](/media/shader_studio.webp)

Write or import a Shadertoy-style `mainImage` GLSL fragment shader, preview it live (WebGL2 with float render targets), and save it to the gallery as a web wallpaper. Your source and title are remembered between sessions.

## Write a shader

1. Open **Shader Studio**. **Example** restores the starter shader.
2. Edit the GLSL and press **Run** or `Ctrl+Enter`. It doesn't recompile as you type; the log says `compiled OK` or shows the error.
3. **Pause / play** and **Reset time** control the preview clock.
4. Name it in **Wallpaper title**.

## Import from Shadertoy

Export a `.json` from Shadertoy (or use a compatible browser extension); the Image tab's code alone isn't enough for multipass shaders. Then use **Import JSON…**, drag the file onto the page, or drag it onto the gallery and accept **Open in Shader Studio**.

| Feature | Status |
| --- | --- |
| Common, Buffer and Image passes, buffer feedback | Works |
| Keyboard input | Works |
| Textures, cubemaps, video, webcam, microphone, music | Not supported; the channel reads black |
| Sound passes, VR | Not supported |

An imported shader is a multipass project: the pass order shows above the editor and the editor is read-only. **Clear import** returns to a single-pass editor.

## Save it

After a successful compile:

- **Save to gallery** imports it into the folder you're viewing as a `web` item.
- **Export folder…** writes the package (`waypaper.json`, `index.html`, plus `preview.webp` if `ffmpeg` is available) to a folder you choose.

::: warning Needs an HTML-capable backend
Web wallpapers only render on [wal-qt](/manual/backends). See [HTML wallpapers](/manual/html-wallpapers).
:::
