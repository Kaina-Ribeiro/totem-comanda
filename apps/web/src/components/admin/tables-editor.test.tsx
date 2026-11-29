// @vitest-environment jsdom
import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import type { FormState } from "@/lib/admin/form";

import { TablesEditor } from "./tables-editor";

type Action = (state: FormState, form: FormData) => Promise<FormState>;

function renderEditor(tables: string[], action: Action = vi.fn<Action>(async () => ({}))) {
  const view = render(<TablesEditor tables={tables} action={action} />);
  return { ...view, action };
}

/** The table numbers on screen, in order. */
function chips(): string[] {
  const list = screen.queryByRole("list", { name: "Mesas cadastradas" });
  if (!list) return [];
  return within(list)
    .queryAllByRole("listitem")
    .map((item) => item.getAttribute("data-table") ?? "");
}

/** The numbers the form would send. */
function hiddenNumbers(container: HTMLElement): string[] {
  return [...container.querySelectorAll<HTMLInputElement>('input[type="hidden"][name="number"]')].map(
    (input) => input.value,
  );
}

describe("TablesEditor (COM-181)", () => {
  it("shows one chip and one hidden number per table", () => {
    const { container } = renderEditor(["1", "2", "10"]);
    expect(chips()).toEqual(["1", "2", "10"]);
    expect(hiddenNumbers(container)).toEqual(["1", "2", "10"]);
    expect(screen.getByText("3 mesas")).toBeTruthy();
  });

  it("says so when there are no tables", () => {
    renderEditor([]);
    expect(screen.getByText("Nenhuma mesa cadastrada.")).toBeTruthy();
    expect(chips()).toEqual([]);
  });

  it("adds one table with the button, without saving", async () => {
    const user = userEvent.setup();
    const { action } = renderEditor(["1", "2"]);
    await user.type(screen.getByLabelText("Nova mesa"), "21");
    await user.click(screen.getByRole("button", { name: "Adicionar mesa" }));

    expect(chips()).toEqual(["1", "2", "21"]);
    expect(screen.getByText("alterações não salvas")).toBeTruthy();
    expect((screen.getByLabelText<HTMLInputElement>("Nova mesa")).value).toBe("");
    expect(action).not.toHaveBeenCalled();
  });

  it("adds one table with Enter in the field, without saving", async () => {
    const user = userEvent.setup();
    const { action } = renderEditor(["1"]);
    await user.type(screen.getByLabelText("Nova mesa"), "7{Enter}");

    expect(chips()).toEqual(["1", "7"]);
    expect(action).not.toHaveBeenCalled();
  });

  it("adds a range, only the missing tables", async () => {
    const user = userEvent.setup();
    const { action } = renderEditor(["2", "4"]);
    await user.type(screen.getByLabelText("De"), "1");
    await user.type(screen.getByLabelText("até"), "5");
    await user.click(screen.getByRole("button", { name: "Adicionar várias" }));

    expect(chips()).toEqual(["1", "2", "3", "4", "5"]);
    expect(action).not.toHaveBeenCalled();
  });

  it("shows the rule broken and changes nothing on a bad value", async () => {
    const user = userEvent.setup();
    renderEditor(["1"]);
    await user.type(screen.getByLabelText("Nova mesa"), "07");
    await user.click(screen.getByRole("button", { name: "Adicionar mesa" }));

    expect(screen.getByRole("alert").textContent).toBe("Use um número de 1 a 9999.");
    expect(chips()).toEqual(["1"]);
    expect(screen.queryByText("alterações não salvas")).toBeNull();
  });

  it("shows the range rule broken and changes nothing", async () => {
    const user = userEvent.setup();
    renderEditor([]);
    await user.type(screen.getByLabelText("De"), "20");
    await user.type(screen.getByLabelText("até"), "1");
    await user.click(screen.getByRole("button", { name: "Adicionar várias" }));

    expect(screen.getByRole("alert").textContent).toBe(
      "O primeiro número não pode ser maior que o último.",
    );
    expect(chips()).toEqual([]);
  });

  it("removes a table", async () => {
    const user = userEvent.setup();
    const { container } = renderEditor(["1", "2", "3"]);
    await user.click(screen.getByRole("button", { name: "Remover mesa 2" }));

    expect(chips()).toEqual(["1", "3"]);
    expect(hiddenNumbers(container)).toEqual(["1", "3"]);
  });

  it("counts every remove tapped before the screen updates", () => {
    renderEditor(["1", "2", "3"]);
    const two = screen.getByRole("button", { name: "Remover mesa 2" });
    const three = screen.getByRole("button", { name: "Remover mesa 3" });
    act(() => {
      two.click();
      three.click();
    });
    expect(chips()).toEqual(["1"]);
  });

  it("saves the list on screen", async () => {
    const user = userEvent.setup();
    const action = vi.fn<Action>(async () => ({ saved: "Mesas salvas." }));
    renderEditor(["1", "2"], action);
    await user.type(screen.getByLabelText("Nova mesa"), "3");
    await user.click(screen.getByRole("button", { name: "Adicionar mesa" }));
    await user.click(screen.getByRole("button", { name: "Remover mesa 1" }));
    await user.click(screen.getByRole("button", { name: "Salvar" }));

    await screen.findByText("Mesas salvas.");
    expect(action).toHaveBeenCalledTimes(1);
    expect(action.mock.calls[0][1].getAll("number")).toEqual(["2", "3"]);
  });

  it("keeps the edited list and lists the problems when the save is refused (Review Focus 5)", async () => {
    const user = userEvent.setup();
    const action = vi.fn<Action>(async () => ({
      error: "Nada foi salvo: há mesa com conta aberta.",
      problems: ["Mesa 7 tem conta aberta. Feche a conta no app do garçom antes de remover."],
    }));
    renderEditor(["6", "7", "8"], action);
    await user.click(screen.getByRole("button", { name: "Remover mesa 7" }));
    await user.click(screen.getByRole("button", { name: "Salvar" }));

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("Nada foi salvo: há mesa com conta aberta.");
    expect(within(alert).getByText(/Mesa 7 tem conta aberta/)).toBeTruthy();
    expect(chips()).toEqual(["6", "8"]);
    expect(screen.getByText("alterações não salvas")).toBeTruthy();
  });

  it("takes the saved list when the page sends a new one", () => {
    const action = vi.fn<Action>(async () => ({}));
    const { rerender } = renderEditor(["1"], action);
    rerender(<TablesEditor tables={["1", "2"]} action={action} />);
    expect(chips()).toEqual(["1", "2"]);
    expect(screen.queryByText("alterações não salvas")).toBeNull();
  });
});
