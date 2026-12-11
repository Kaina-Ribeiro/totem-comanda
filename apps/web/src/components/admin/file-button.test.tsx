// @vitest-environment jsdom
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { FileButton } from "./file-button";

describe("FileButton", () => {
  // COM-212: the bare input showed "Choose File / No file chosen" in English.
  it("is the panel's own button, in Portuguese, posting under the same name", () => {
    const { container } = render(
      <form>
        <FileButton name="logo" label="Enviar logo" />
      </form>,
    );
    const input = container.querySelector<HTMLInputElement>('input[type="file"][name="logo"]')!;
    const click = vi.spyOn(input, "click");
    fireEvent.click(screen.getByRole("button", { name: "Enviar logo" }));
    expect(click).toHaveBeenCalledOnce();
  });

  it("names the chosen file and forgets it when the form resets after a save", () => {
    const { container } = render(
      <form>
        <FileButton name="cover" label="Enviar foto" />
      </form>,
    );
    const input = container.querySelector<HTMLInputElement>('input[name="cover"]')!;
    fireEvent.change(input, { target: { files: [new File(["x"], "capa.jpg", { type: "image/jpeg" })] } });
    expect(screen.getByText("capa.jpg")).toBeTruthy();
    fireEvent.reset(container.querySelector("form")!);
    expect(screen.queryByText("capa.jpg")).toBeNull();
  });
});
