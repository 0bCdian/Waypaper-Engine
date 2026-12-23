import { describe, expect, it } from "vitest";
import { columnsAfterZoom, nextCardIndex } from "../galleryGrid";

describe("galleryGrid", () => {
  it("changes one column per zoom step and stays within limits", () => {
    const grid = { width: 1000, gap: 10, columns: 5, minCardWidth: 100 };
    expect(columnsAfterZoom(grid, 1)).toBe(4);
    expect(columnsAfterZoom(grid, -1)).toBe(6);
    expect(columnsAfterZoom({ ...grid, columns: 1 }, 1)).toBe(1);
    expect(columnsAfterZoom({ ...grid, columns: 9 }, -1)).toBe(9);
  });

  it("moves through a grid with a short last row", () => {
    const move = (key: string, from: number) => nextCardIndex(key, from, 10, 4);
    expect(move("ArrowRight", 3)).toBe(4);
    expect(move("ArrowRight", 9)).toBe(9);
    expect(move("ArrowLeft", 0)).toBe(0);
    expect(move("ArrowUp", 2)).toBe(2);
    expect(move("ArrowUp", 6)).toBe(2);
    expect(move("ArrowDown", 5)).toBe(9);
    expect(move("ArrowDown", 7)).toBe(9);
    expect(move("ArrowDown", 8)).toBe(8);
  });
});
