import { ShaderWallEngine } from "./shaderWallEngine";
import type { PreparedMultipass } from "./shadertoyImport";
import { ShadertoyMultipassEngine } from "./shadertoyMultipassEngine";
import {
  DEFAULT_PREVIEW_DT,
  DEFAULT_PREVIEW_HEIGHT,
  DEFAULT_PREVIEW_WIDTH,
  FIXED_PREVIEW_IDATE,
  MAX_PREVIEW_FRAMES,
  NEUTRAL_SHADERTOY_MOUSE,
} from "./shaderPreviewSchedule";

function blobToUint8(blob: Blob): Promise<Uint8Array> {
  return blob.arrayBuffer().then((b) => new Uint8Array(b));
}

async function canvasToPngBytes(canvas: HTMLCanvasElement): Promise<Uint8Array> {
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob((b) => resolve(b), "image/png"),
  );
  if (!blob) throw new Error("canvas.toBlob returned null");
  return blobToUint8(blob);
}

type PreviewSource =
  | { mode: "single"; shader: string }
  | { mode: "multipass"; prepared: PreparedMultipass };

function createPreviewEngine(canvas: HTMLCanvasElement, source: PreviewSource) {
  const options = { preserveDrawingBuffer: true };
  if (source.mode === "single") {
    const engine = new ShaderWallEngine(canvas, options);
    return { engine, compile: () => engine.compile(source.shader) };
  }
  const engine = new ShadertoyMultipassEngine(canvas, options);
  return { engine, compile: () => engine.compile(source.prepared) };
}

/**
 * Renders offscreen at fixed resolution with deterministic time + neutral input, returns PNG bytes per frame.
 * Returns null if WebGL init or compile fails.
 */
export async function captureShaderPreviewPngs(
  source: PreviewSource,
): Promise<Uint8Array[] | null> {
  const canvas = document.createElement("canvas");
  const { engine, compile } = createPreviewEngine(canvas, source);
  engine.setFixedBackingSize(DEFAULT_PREVIEW_WIDTH, DEFAULT_PREVIEW_HEIGHT);
  if (!engine.init() || !compile().ok) {
    engine.dispose();
    return null;
  }
  engine.resetTime();
  const out: Uint8Array[] = [];
  for (let i = 0; i < MAX_PREVIEW_FRAMES; i++) {
    engine.stepDeterministicFrame({
      time: i * DEFAULT_PREVIEW_DT,
      dt: DEFAULT_PREVIEW_DT,
      mouse: NEUTRAL_SHADERTOY_MOUSE,
      dateVec: FIXED_PREVIEW_IDATE,
    });
    out.push(await canvasToPngBytes(canvas));
  }
  engine.dispose();
  return out;
}
