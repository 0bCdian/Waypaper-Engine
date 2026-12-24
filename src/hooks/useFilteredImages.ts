import { useDeferredValue, useMemo } from "react";
import { useDragStore } from "../stores/dragStore";
import { useImagesStore } from "../stores/images";
import { useShallow } from "zustand/react/shallow";
import { useHotkeys } from "react-hotkeys-hook";
import { clearGallerySelection } from "../utils/folderNavigation";
import { filterShownImages } from "../utils/galleryFilterTokens";

/** The current page as sorted by the daemon, narrowed by the filters only the client can apply. */
export function useFilteredImages() {
  const { imagesArray, filters, toggleSelectPage } = useImagesStore(
    useShallow((s) => ({
      imagesArray: s.imagesArray,
      filters: s.filters,
      toggleSelectPage: s.toggleSelectPage,
    })),
  );
  const deferredImages = useDeferredValue(imagesArray);

  const filteredImages = useMemo(
    () => filterShownImages(deferredImages, filters),
    [deferredImages, filters],
  );

  useHotkeys(["mod+a", "ctrl+shift+a"], toggleSelectPage, { preventDefault: true });
  useHotkeys(
    "escape",
    (e) => {
      if (e.defaultPrevented) return;
      if (document.querySelector("dialog[open]") || useDragStore.getState().stack) return;
      clearGallerySelection();
      const focused = document.activeElement as HTMLElement | null;
      if (focused?.closest("[data-gallery-image-root], [data-folder-card]")) focused.blur();
    },
    { enableOnFormTags: ["input"] },
  );

  return { filteredImages };
}
