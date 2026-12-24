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
