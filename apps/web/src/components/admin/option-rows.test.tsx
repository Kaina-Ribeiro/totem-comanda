// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import type { Item } from "@/lib/admin/catalogue-form";

import { ActionForm } from "./form";
import { OptionRows } from "./option-rows";

vi.mock("@/lib/admin/photos", () => ({ shrinkPhotos: vi.fn(async () => null) }));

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

  it("a move or a new row is an unsaved edit, and Descartar puts the saved rows back (COM-190)", async () => {
    const user = userEvent.setup();
    const { container } = render(
      <ActionForm action={async () => ({})} saveBar="Salvar grupo">
        <OptionRows options={[option("a", "Alpha"), option("b", "Beta")]} mode="options" />
      </ActionForm>,
    );
    await user.click(screen.getByRole("button", { name: "Subir Beta" }));
    await user.click(screen.getByRole("button", { name: "+ Adicionar opção" }));
    expect(screen.getByText("Alterações não salvas")).toBeTruthy();
    expect(idsOf(container)).toEqual(["b", "a", ""]);
    const bar = screen.getAllByRole("button", { name: "Descartar" }).find((b) => b.getAttribute("type") === "reset")!;
    await user.click(bar);
    expect(idsOf(container)).toEqual(["a", "b"]);
    expect(screen.getByText("Nenhuma alteração")).toBeTruthy();
  });

  describe("take-out price of sizes (contract 2.3.0)", () => {
    const size = { ...option("s", "300 ml"), takeOutPriceOverride: 7 } as Item;
    const takeOutInputs = (container: HTMLElement) =>
      Array.from(container.querySelectorAll<HTMLInputElement>('input[name$=".takeOutPrice"]'));

    it("shows a take-out price column on size rows when take-out is served", () => {
      const { container } = render(<OptionRows options={[size]} mode="sizes" takeOut />);
      expect(screen.getByLabelText("Preço para levar (R$)")).toBeTruthy();
      expect(takeOutInputs(container).map((i) => [i.name, i.value])).toEqual([["opt.0.takeOutPrice", "7,00"]]);
    });

    it("has no take-out column while take-out is unserved, nor on a group's options", () => {
      const sizes = render(<OptionRows options={[size]} mode="sizes" takeOut={false} />);
      expect(takeOutInputs(sizes.container)).toHaveLength(0);
      sizes.unmount();
      const options = render(<OptionRows options={[size]} mode="options" takeOut />);
      expect(takeOutInputs(options.container)).toHaveLength(0);
    });
  });
});
