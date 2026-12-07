// @vitest-environment jsdom
import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { Field, FieldErrors } from "./field";
import { ActionForm } from "./form";
import { FormTabs } from "./form-tabs";

vi.mock("@/lib/admin/photos", () => ({ shrinkPhotos: vi.fn(async () => null) }));

const tabs = [
  {
    id: "basico",
    label: "Básico",
    content: (
      <Field label="Nome" name="name.pt">
        <input name="name.pt" defaultValue="Pastel" />
      </Field>
    ),
  },
  {
    id: "mais",
    label: "Mais",
    content: (
      <Field label="Idade mínima" name="ageRestriction">
        <input name="ageRestriction" defaultValue="18" required />
      </Field>
    ),
  },
];

describe("FormTabs (COM-192)", () => {
  it("shows one panel at a time and keeps the others in the form", async () => {
    const user = userEvent.setup();
    const { container } = render(
      <form>
        <FormTabs label="Partes do item" tabs={tabs} />
      </form>,
    );
    expect(screen.getByRole("tab", { name: "Básico" }).getAttribute("aria-selected")).toBe("true");
    const panel = container.querySelector<HTMLElement>("#panel-mais")!;
    expect(panel.hidden).toBe(true);
    // Hidden fields still post.
    expect(new FormData(container.querySelector("form")!).get("ageRestriction")).toBe("18");
    await user.click(screen.getByRole("tab", { name: "Mais" }));
    expect(panel.hidden).toBe(false);
  });

  it("marks the tab with a refused field red and opens it", () => {
    render(
      <FieldErrors.Provider value={{ ageRestriction: "Confira este campo." }}>
        <FormTabs label="Partes do item" tabs={tabs} />
      </FieldErrors.Provider>,
    );
    const mais = screen.getByRole("tab", { name: /Mais/ });
    expect(mais.textContent).toContain("(com erro)");
    expect(mais.getAttribute("aria-selected")).toBe("true");
    expect(screen.getByRole("tab", { name: "Básico" }).textContent).not.toContain("(com erro)");
  });

  it("opens the tab of a required field left empty", () => {
    render(
      <form>
        <FormTabs label="Partes do item" tabs={tabs} />
      </form>,
    );
    const age = screen.getByRole("textbox", { hidden: true, name: "Idade mínima" });
    fireEvent.invalid(age);
    expect(screen.getByRole("tab", { name: /Mais/ }).getAttribute("aria-selected")).toBe("true");
    expect(screen.getByRole("tab", { name: /Mais/ }).textContent).toContain("(com erro)");
  });
});

describe("ActionForm with a list that saves at once (COM-192)", () => {
  it("does not count typing in a data-instant list as an unsaved edit", () => {
    render(
      <ActionForm action={async () => ({})} saveBar="Salvar item">
        <input name="name.pt" aria-label="Nome" defaultValue="Pastel" />
        <section data-instant>
          <input aria-label="Adicionar grupo" />
        </section>
      </ActionForm>,
    );
    fireEvent.input(screen.getByRole("textbox", { name: "Adicionar grupo" }), { target: { value: "mol" } });
    expect(screen.getByRole("status").textContent).toBe("Nenhuma alteração");
    fireEvent.input(screen.getByRole("textbox", { name: "Nome" }), { target: { value: "Pastel de carne" } });
    expect(screen.getByRole("status").textContent).toBe("Alterações não salvas");
  });
});
