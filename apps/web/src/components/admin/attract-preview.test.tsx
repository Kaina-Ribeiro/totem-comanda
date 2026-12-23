// @vitest-environment jsdom
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Opening } from "@/lib/admin/attract-form";

import { AttractPreview } from "./attract-preview";

vi.mock("@/components/kiosk/fonts", () => ({ kioskFonts: "kiosk-fonts" }));

const saved: Opening = { brand: "A Casa do Pastel", logo: null, attract: null, english: true };

/** The preview inside a form with the fields of Loja it reads. */
function renderForm(opening = saved) {
  render(
    <form aria-label="loja">
      <input aria-label="Nome" name="name" defaultValue={opening.brand} />
      <input aria-label="Capa" name="cover" type="file" />
      <input aria-label="Padrão" name="attractReset" type="checkbox" />
      <input aria-label="Inglês" name="english" type="checkbox" defaultChecked={opening.english} />
      <textarea aria-label="Título PT" name="attractTitle.pt" defaultValue={opening.attract?.title?.["pt-BR"]} />
      <textarea aria-label="Título EN" name="attractTitle.en" defaultValue={opening.attract?.title?.en} />
      <AttractPreview saved={opening} />
    </form>,
  );
}

const totem = () => screen.getByTestId("attract-preview-screen");
const title = () => totem().querySelector("p.font-display")!.textContent;
const photo = () => totem().querySelector("img")!.getAttribute("src");

describe("AttractPreview (COM-214)", () => {
  beforeEach(() => {
    URL.createObjectURL = vi.fn(() => "blob:nova-capa");
    URL.revokeObjectURL = vi.fn();
  });

  it("opens on what is saved, with the kiosk's own texts where nothing is set", () => {
    renderForm();
    expect(within(totem()).getByText("A Casa do Pastel")).toBeTruthy();
    expect(title()).toBe("O melhor pastel\nda cidade.");
    expect(within(totem()).getByText("Toque para começar")).toBeTruthy();
  });

  it("adds no second main or h1 to the back office page", () => {
    renderForm();
    expect(totem().querySelector("main, h1")).toBeNull();
  });

  it("follows every keystroke, and an emptied field shows the kiosk's text again", async () => {
    const user = userEvent.setup();
    renderForm();
    await user.type(screen.getByLabelText("Título PT"), "Pastel quente{Enter}agora");
    expect(title()).toBe("Pastel quente\nagora");
    await user.clear(screen.getByLabelText("Título PT"));
    expect(title()).toBe("O melhor pastel\nda cidade.");
  });

  it("shows English on the switch, without saving the form", async () => {
    const user = userEvent.setup();
    renderForm();
    const submit = vi.fn((e: Event) => e.preventDefault());
    screen.getByRole("form").addEventListener("submit", submit);
    await user.type(screen.getByLabelText("Título EN"), "Hot pastel");
    await user.click(screen.getByRole("button", { name: "English" }));
    expect(title()).toBe("Hot pastel");
    expect(within(totem()).getByText("Tap to start")).toBeTruthy();
    expect(submit).not.toHaveBeenCalled();
  });

  it("draws the language pill only while English is offered", async () => {
    renderForm();
    expect(within(totem()).getByText("Português")).toBeTruthy();
    await userEvent.setup().click(screen.getByLabelText("Inglês"));
    expect(within(totem()).queryByText("Português")).toBeNull();
  });

  it("shows a photo just picked, and the kiosk's own with 'Voltar ao padrão'", async () => {
    const user = userEvent.setup();
    renderForm();
    await user.upload(screen.getByLabelText("Capa"), new File(["x"], "capa.jpg", { type: "image/jpeg" }));
    expect(photo()).toBe("blob:nova-capa");
    await user.click(screen.getByLabelText("Padrão"));
    expect(photo()).toContain("hero");
  });

  it("goes back to what is saved when the form resets", async () => {
    vi.useFakeTimers();
    renderForm();
    fireEvent.input(screen.getByLabelText("Título PT"), { target: { value: "Rascunho" } });
    expect(title()).toBe("Rascunho");
    act(() => screen.getByRole<HTMLFormElement>("form").reset());
    await act(() => vi.runAllTimersAsync());
    expect(title()).toBe("O melhor pastel\nda cidade.");
    vi.useRealTimers();
  });
});
