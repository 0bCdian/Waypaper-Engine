export function columnsAfterZoom(
  grid: { width: number; gap: number; columns: number; minCardWidth: number },
  direction: 1 | -1,
): number {
  const maxColumns = Math.max(
    1,
    Math.floor((grid.width + grid.gap) / (grid.minCardWidth + grid.gap)),
  );
  return Math.min(maxColumns, Math.max(1, grid.columns - direction));
}

export function nextCardIndex(
  key: string,
  current: number,
  count: number,
  columns: number,
): number {
  switch (key) {
    case "ArrowLeft":
      return Math.max(0, current - 1);
    case "ArrowRight":
      return Math.min(count - 1, current + 1);
    case "ArrowUp":
      return current < columns ? current : current - columns;
    case "ArrowDown": {
      const isOnLastRow = Math.floor(current / columns) === Math.floor((count - 1) / columns);
      return isOnLastRow ? current : Math.min(count - 1, current + columns);
    }
    default:
      return current;
  }
}
