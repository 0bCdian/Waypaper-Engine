import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import ShaderStudio from "../ShaderStudio";

const h = vi.hoisted(() => {
  const running = new Set<object>();
  class Engine {
    init() {
      return true;
    }
    compile() {
      return { ok: true };
    }
    startLoop() {
      running.add(this);
    }
    dispose() {
      running.delete(this);
    }
  }
  return { running, Engine };
});

vi.mock("@/client", () => ({ daemonClient: { on: () => () => {} } }));
vi.mock("@/shaderStudio/shaderWallEngine", () => ({ ShaderWallEngine: h.Engine }));
vi.mock("@/shaderStudio/shadertoyMultipassEngine", () => ({
  ShadertoyMultipassEngine: h.Engine,
}));

const project = JSON.stringify({
  renderpass: [{ type: "image", name: "Image", code: "void mainImage(){}" }],
});

function renderStudio() {
  return render(
    <MemoryRouter>
      <ShaderStudio />
    </MemoryRouter>,
  );
}

function importFile(container: HTMLElement, text: string) {
  const file = { text: () => Promise.resolve(text) };
  fireEvent.change(container.querySelector('input[type="file"]')!, {
    target: { files: [file] },
  });
}

describe("ShaderStudio preview engines", () => {
  beforeEach(() => h.running.clear());

  it("runs one engine however often the example is loaded", () => {
    const { unmount } = renderStudio();
    const example = screen.getByRole("button", { name: "Example" });
    fireEvent.click(example);
    fireEvent.click(example);

    expect(h.running.size).toBe(1);
    unmount();
    expect(h.running.size).toBe(0);
  });

  it("stops the previous project when another one is imported", async () => {
    const { container, unmount } = renderStudio();
    importFile(container, project);
    await screen.findByText(/Imported multipass/);
    const [first] = h.running;
    importFile(container, project);

    await waitFor(() => expect(h.running.has(first!)).toBe(false));
    expect(h.running.size).toBe(1);
    unmount();
    expect(h.running.size).toBe(0);
  });

  it("keeps the loaded project when an import fails", async () => {
    const { container } = renderStudio();
    importFile(container, project);
    await screen.findByText(/Imported multipass/);
    const [loaded] = h.running;
    importFile(container, "not json");
    await waitFor(() => expect(screen.queryByText(/Imported multipass/)).toBeNull());

    expect(h.running.size).toBe(1);
    expect(h.running.has(loaded!)).toBe(true);
  });
});
