import type { rendererImage } from "../types/rendererTypes";
import { getThumbnailSrc } from "./utilities";

export const STACK_CARD_WIDTH = 136;
export const STACK_CARD_HEIGHT = (STACK_CARD_WIDTH * 2) / 3;
export const STACK_MAX_CARDS = 4;

export function fanOffset(depth: number, count: number) {
  if (count === 1) return { x: 0, y: 0, rotate: -2 };
  const fromCenter = depth - (count - 1) / 2;
  return { x: fromCenter * 19, y: Math.abs(fromCenter) * 5, rotate: fromCenter * 10 };
}

export function isInView(card: Element): boolean {
  const view = card.closest("[data-gallery-scroll], [data-playlist-strip]");
  if (!view) return true;
  const outer = view.getBoundingClientRect();
  const inner = card.getBoundingClientRect();
  return (
    inner.top >= outer.top - 2 &&
    inner.bottom <= outer.bottom + 2 &&
    inner.left >= outer.left - 2 &&
    inner.right <= outer.right + 2
  );
}

async function loadThumbnail(image: rendererImage): Promise<HTMLImageElement | null> {
  const img = new Image();
  img.crossOrigin = "anonymous";
  img.src = getThumbnailSrc(image);
  return img.decode().then(
    () => img,
    () => null,
  );
}

export async function drawDragIcon(images: rendererImage[]): Promise<string> {
  const thumbnails = await Promise.all(images.slice(0, STACK_MAX_CARDS).map(loadThumbnail));
  const count = thumbnails.length;
  const styles = getComputedStyle(document.body);
  const isBrutalist = document.documentElement.dataset.design === "neobrutalist";
  const radius = parseFloat(styles.getPropertyValue("--wp-radius-md")) || 0;
  const color = (name: string) => styles.getPropertyValue(name);
  const canvas = document.createElement("canvas");
  canvas.width = 240 * devicePixelRatio;
  canvas.height = 160 * devicePixelRatio;
  const ctx = canvas.getContext("2d")!;
  ctx.scale(devicePixelRatio, devicePixelRatio);

  thumbnails.toReversed().forEach((img, i) => {
    const { x, y, rotate } = fanOffset(count - 1 - i, count);
    ctx.save();
    ctx.translate(120 + x, 80 + y);
    ctx.rotate((rotate * Math.PI) / 180);
    ctx.beginPath();
    ctx.roundRect(
      -STACK_CARD_WIDTH / 2,
      -STACK_CARD_HEIGHT / 2,
      STACK_CARD_WIDTH,
      STACK_CARD_HEIGHT,
      radius,
    );
    ctx.fillStyle = color("--color-base-300");
    ctx.fill();
    ctx.clip();
    if (img) {
      const scale = Math.max(
        STACK_CARD_WIDTH / img.naturalWidth,
        STACK_CARD_HEIGHT / img.naturalHeight,
      );
      const width = img.naturalWidth * scale;
      const height = img.naturalHeight * scale;
      ctx.drawImage(img, -width / 2, -height / 2, width, height);
    }
    if (isBrutalist) {
      ctx.strokeStyle = color("--color-base-content");
      ctx.lineWidth = 4;
      ctx.stroke();
    }
    ctx.restore();
  });

  if (images.length > 1) {
    const { x, y } = fanOffset(count - 1, count);
    const label = String(images.length);
    ctx.font = "bold 13px sans-serif";
    const width = Math.max(26, ctx.measureText(label).width + 14);
    ctx.translate(120 + x + STACK_CARD_WIDTH / 2, 80 + y - STACK_CARD_HEIGHT / 2 + 10);
    ctx.fillStyle = color("--color-primary");
    ctx.beginPath();
    ctx.roundRect(-width / 2, -13, width, 26, isBrutalist ? radius : 13);
    ctx.fill();
    ctx.fillStyle = color("--color-primary-content");
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(label, 0, 1);
  }
  return canvas.toDataURL("image/png");
}
