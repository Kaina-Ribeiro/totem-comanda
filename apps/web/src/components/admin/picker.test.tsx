// @vitest-environment jsdom
import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { Picker } from "./picker";

const choices = [
  { value: "pao", label: "Pão de queijo" },
  { value: "cafe", label: "Café" },
  { value: "suco", label: "Suco de laranja" },
];

/** The values a form would post under `name`. */
const posted = (form: HTMLFormElement, name: string) =>
  Array.from(form.querySelectorAll<HTMLInputElement>(`input[name="${name}"]`)).map((i) => i.value);

function renderForm(selected: string[] = ["pao"], onSubmit = vi.fn((e: React.FormEvent) => e.preventDefault())) {
  const { container } = render(
    <form onSubmit={onSubmit}>
      <Picker label="Sugerir" name="crossSellIds" choices={choices} selected={selected} />
    </form>,
  );
  return { form: container.querySelector("form") as HTMLFormElement, onSubmit };
}

describe("Picker (COM-188), form mode", () => {
  it("shows the saved picks as chips and posts them", () => {
    const { form } = renderForm(["pao"]);
    expect(screen.getByText("Pão de queijo")).toBeTruthy();
    expect(posted(form, "crossSellIds")).toEqual(["pao"]);
  });

  it("searches without accents and adds a match", async () => {
    const user = userEvent.setup();
    const { form } = renderForm(["pao"]);
    await user.type(screen.getByRole("combobox", { name: "Sugerir" }), "cafe");
    await user.click(screen.getByRole("option", { name: "Café" }));
    expect(posted(form, "crossSellIds")).toEqual(["pao", "cafe"]);
    expect(screen.getByRole("button", { name: "Tirar Café" })).toBeTruthy();
  });

  it("takes a chip out before the save", async () => {
    const user = userEvent.setup();
    const { form } = renderForm(["pao", "cafe"]);
    await user.click(screen.getByRole("button", { name: "Tirar Pão de queijo" }));
    expect(posted(form, "crossSellIds")).toEqual(["cafe"]);
  });

  it("does not offer what is already picked", async () => {
    const user = userEvent.setup();
    renderForm(["pao"]);
    await user.click(screen.getByRole("combobox", { name: "Sugerir" }));
    expect(screen.queryByRole("option", { name: "Pão de queijo" })).toBeNull();
    expect(screen.getByRole("option", { name: "Café" })).toBeTruthy();
  });

  it("says when nothing matches, and Enter does not submit the form", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn((e: React.FormEvent) => e.preventDefault());
    renderForm(["pao"], onSubmit);
    await user.type(screen.getByRole("combobox", { name: "Sugerir" }), "xyz{Enter}");
    expect(screen.getByText("Nada com “xyz”.")).toBeTruthy();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("puts the saved picks back on a form reset (Descartar), and that is not an edit", () => {
    const dirty = vi.fn();
    const { form } = renderForm(["pao"]);
    form.addEventListener("input", dirty);
    fireEvent.click(screen.getByRole("button", { name: "Tirar Pão de queijo" }));
    expect(dirty).toHaveBeenCalled();
    dirty.mockClear();
    fireEvent.reset(form);
    expect(posted(form, "crossSellIds")).toEqual(["pao"]);
    expect(dirty).not.toHaveBeenCalled();
  });
});

describe("Picker (COM-188), immediate mode", () => {
  it("hands the pick to onPick and shows no chips", async () => {
    const user = userEvent.setup();
    const onPick = vi.fn();
    render(<Picker label="Adicionar" choices={choices} onPick={onPick} createHref="/admin/itens/novo" />);
    await user.type(screen.getByRole("combobox", { name: "Adicionar" }), "suco");
    await user.click(screen.getByRole("option", { name: "Suco de laranja" }));
    expect(onPick).toHaveBeenCalledWith("suco");
    expect(screen.queryByRole("button", { name: /^Tirar/ })).toBeNull();
    expect(screen.getByRole("link", { name: "+ Criar novo item" }).getAttribute("href")).toBe("/admin/itens/novo");
  });
});
