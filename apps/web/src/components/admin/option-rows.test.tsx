// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";

import type { Item } from "@/lib/admin/catalogue-form";

import { OptionRows } from "./option-rows";

const option = (id: string, name: string) =>
  ({ id, type: "ITEM", name, price: 2, available: true, links: [] }) as unknown as Item;

const orderOf = (container: HTMLElement) =>
  Array.from(container.querySelectorAll<HTMLInputElement>('input[name$=".order"]')).map((i) => i.value);
const idsOf = (container: HTMLElement) =>
  Array.from(container.querySelectorAll<HTMLInputElement>('input[name$=".id"]')).map((i) => i.value);

describe("OptionRows (COM-188)", () => {
  it("has no position box: the order follows the rows on screen", async () => {
    const user = userEvent.setup();
    const { container } = render(<OptionRows options={[option("a", "Alpha"), option("b", "Beta")]} mode="options" />);
    expect(screen.queryByLabelText(/Posição de/)).toBeNull();
    expect(orderOf(container)).toEqual(["1", "2"]);
    await user.click(screen.getByRole("button", { name: "Subir Beta" }));
    expect(idsOf(container)).toEqual(["b", "a"]);
    expect(orderOf(container)).toEqual(["1", "2"]);
  });

  it("the first row cannot go up and the last cannot go down", () => {
    render(<OptionRows options={[option("a", "Alpha"), option("b", "Beta")]} mode="options" />);
    expect((screen.getByRole("button", { name: "Subir Alpha" }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole("button", { name: "Descer Beta" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("adds a blank row with one button, and a new row can be discarded", async () => {
    const user = userEvent.setup();
    const { container } = render(<OptionRows options={[option("a", "Alpha")]} mode="options" />);
    expect(container.querySelectorAll('input[name$=".name.pt"]')).toHaveLength(1);
    await user.click(screen.getByRole("button", { name: "+ Adicionar opção" }));
    expect(container.querySelectorAll('input[name$=".name.pt"]')).toHaveLength(2);
    await user.click(screen.getByRole("button", { name: "Descartar" }));
    expect(container.querySelectorAll('input[name$=".name.pt"]')).toHaveLength(1);
  });

  it("availability is a switch", () => {
    render(<OptionRows options={[option("a", "Alpha")]} mode="options" />);
    const sw = screen.getByRole("switch", { name: "Disponível" }) as HTMLInputElement;
    expect(sw.checked).toBe(true);
  });
});
