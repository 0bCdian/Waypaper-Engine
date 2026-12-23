import { describe, it, expect, vi } from "vitest";
import { buildImageMenuItems } from "../contextMenuItems";

const image = { id: 1, name: "a.png", path: "/a.png", media_type: "image" } as never;

describe("buildImageMenuItems Rename", () => {
  it("adds Rename for a single image and calls the callback", () => {
    const onRename = vi.fn();
    const item = buildImageMenuItems(image, [], 1, onRename).find(
      (i) => i.type === "action" && i.label === "Rename",
    );
    expect(item).toBeDefined();
    if (item?.type === "action") item.onClick();
    expect(onRename).toHaveBeenCalledOnce();
  });

  it("offers selection actions only when more than one item is selected", () => {
    const labels = (count: number) =>
      buildImageMenuItems(image, [], count).map((i) => (i.type === "separator" ? "" : i.label));
    expect(labels(1)).not.toContain("Delete 1 selected image");
    expect(labels(3)).toContain("Delete 3 selected images");
  });

  it("omits Rename for multi-selection", () => {
    const items = buildImageMenuItems(image, [], 3, vi.fn());
    expect(items.some((i) => i.type === "action" && i.label === "Rename")).toBe(false);
  });
});
