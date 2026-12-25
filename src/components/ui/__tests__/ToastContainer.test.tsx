import { it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import ToastContainer from "../ToastContainer";
import { useImageProcessingStore } from "../../../stores/imageProcessingStore";
import { useToastStore } from "../../../stores/toastStore";

it("stacks import progress above toasts so neither covers the other", () => {
  useImageProcessingStore.getState().startBatch("batch-1", 10);
  useToastStore.getState().addToast("Failed to process", "error", 0);

  const { container } = render(<ToastContainer />);

  const [progress, toast, ...rest] = Array.from(container.querySelector(".toast")!.children);
  expect(progress).toContainElement(screen.getByText("Processing Images"));
  expect(toast).toContainElement(screen.getByText("Failed to process"));
  expect(rest).toHaveLength(0);
});
