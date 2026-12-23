import { useMediaQuery } from "./useMediaQuery";

export function useViewportCompactHeight(): boolean {
  return useMediaQuery("(max-height: 1080px)");
}
