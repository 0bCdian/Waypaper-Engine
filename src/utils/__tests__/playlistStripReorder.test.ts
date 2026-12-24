import { describe, expect, it } from "vitest";
import { movePlaylistImages, sortTimeOfDayPlaylistImages } from "../playlistStripReorder";

const rows = (ids: number[]) => ids.map((image_id) => ({ image_id, time: image_id * 100 }));
const ids = (images: Array<{ image_id: number }>) => images.map((img) => img.image_id);

describe("movePlaylistImages", () => {
  it("moves one image forward and backward", () => {
    expect(ids(movePlaylistImages(rows([1, 2, 3, 4]), new Set([1]), 2, false))).toEqual([
      2, 3, 1, 4,
    ]);
    expect(ids(movePlaylistImages(rows([1, 2, 3, 4]), new Set([4]), 0, false))).toEqual([
      4, 1, 2, 3,
    ]);
  });

  it("gathers a scattered selection in playlist order", () => {
    expect(ids(movePlaylistImages(rows([1, 2, 3, 4, 5]), new Set([5, 1, 3]), 1, false))).toEqual([
      2, 1, 3, 5, 4,
    ]);
  });

  it("keeps times on their slots when they are slot bound", () => {
    expect(movePlaylistImages(rows([1, 2, 3]), new Set([3]), 0, true)).toEqual([
      { image_id: 3, time: 100 },
      { image_id: 1, time: 200 },
      { image_id: 2, time: 300 },
    ]);
  });
});

describe("sortTimeOfDayPlaylistImages", () => {
  it("sorts by time with missing times last", () => {
    expect(
      ids(
        sortTimeOfDayPlaylistImages([
          { image_id: 1, time: null },
          { image_id: 2, time: 5 },
          { image_id: 3, time: 1 },
        ]),
      ),
    ).toEqual([3, 2, 1]);
  });
});
