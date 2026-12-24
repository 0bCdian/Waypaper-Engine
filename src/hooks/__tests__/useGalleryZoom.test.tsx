import { describe, expect, it, vi } from "vitest";
import { fireEvent, render } from "@testing-library/react";
import { useRef } from "react";
import { useGalleryZoom } from "../useGalleryZoom";
import { useGalleryZoomStore } from "../../stores/galleryZoomStore";

const GRID_WIDTH = 1919.6;
const GAP = 20;
const MIN_COLUMN = 1000;

function Grid() {
  const gridRef = useRef<HTMLDivElement>(null);
  useGalleryZoom(gridRef);
  return (
    <div>
      <div ref={gridRef} data-testid="grid" />
    </div>
  );
}

describe("useGalleryZoom", () => {
  it("fits one more column when the grid has a fractional width", () => {
    const { getByTestId } = render(<Grid />);
    const grid = getByTestId("grid");
    Object.defineProperty(grid, "clientWidth", { value: Math.round(GRID_WIDTH) });
    grid.getBoundingClientRect = () => ({ width: GRID_WIDTH, top: 0 }) as DOMRect;
    vi.spyOn(window, "getComputedStyle").mockReturnValue({
      columnGap: `${GAP}px`,
      gridTemplateColumns: `${GRID_WIDTH}px`,
      getPropertyValue: () => `${MIN_COLUMN}px`,
    } as unknown as CSSStyleDeclaration);

    fireEvent.wheel(grid, { ctrlKey: true, deltaY: 100 });

    const column = useGalleryZoomStore.getState().zoom * MIN_COLUMN;
    expect(column).toBeLessThan(MIN_COLUMN);
    expect(2 * column + GAP).toBeLessThanOrEqual(GRID_WIDTH);
  });
});
