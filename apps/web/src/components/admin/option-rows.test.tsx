// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { optionsPart } from "@/lib/admin/catalogue";
import { type Item, readOptionRows } from "@/lib/admin/catalogue-form";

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
    const { container } = render(<OptionRows options={[option("a", "Alpha"), option("b", "Beta")]} groups={[]} mode="options" />);
    expect(screen.queryByLabelText(/Posição de/)).toBeNull();
    expect(orderOf(container)).toEqual(["1", "2"]);
    await user.click(screen.getByRole("button", { name: "Subir Beta" }));
    expect(idsOf(container)).toEqual(["b", "a"]);
    expect(orderOf(container)).toEqual(["1", "2"]);
  });

  it("the first row cannot go up and the last cannot go down", () => {
    render(<OptionRows options={[option("a", "Alpha"), option("b", "Beta")]} groups={[]} mode="options" />);
    expect((screen.getByRole("button", { name: "Subir Alpha" }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole("button", { name: "Descer Beta" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("adds a blank row with one button, and a new row can be discarded", async () => {
    const user = userEvent.setup();
    const { container } = render(<OptionRows options={[option("a", "Alpha")]} groups={[]} mode="options" />);
    expect(container.querySelectorAll('input[name$=".name.pt"]')).toHaveLength(1);
    await user.click(screen.getByRole("button", { name: "+ Adicionar opção" }));
    expect(container.querySelectorAll('input[name$=".name.pt"]')).toHaveLength(2);
    await user.click(screen.getByRole("button", { name: "Descartar" }));
    expect(container.querySelectorAll('input[name$=".name.pt"]')).toHaveLength(1);
  });

  it("availability is a switch", () => {
    render(<OptionRows options={[option("a", "Alpha")]} groups={[]} mode="options" />);
    const sw = screen.getByRole("switch", { name: "Disponível" }) as HTMLInputElement;
    expect(sw.checked).toBe(true);
  });

  it("a move or a new row is an unsaved edit, and Descartar puts the saved rows back (COM-190)", async () => {
    const user = userEvent.setup();
    const { container } = render(
      <ActionForm action={async () => ({})} saveBar="Salvar grupo">
        <OptionRows options={[option("a", "Alpha"), option("b", "Beta")]} groups={[]} mode="options" />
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
      const { container } = render(<OptionRows options={[size]} groups={[]} mode="sizes" takeOut />);
      expect(screen.getByLabelText("Preço para levar (R$)")).toBeTruthy();
      expect(takeOutInputs(container).map((i) => [i.name, i.value])).toEqual([["opt.0.takeOutPrice", "7,00"]]);
    });

    it("has no take-out column while take-out is unserved, nor on a group's options", () => {
      const sizes = render(<OptionRows options={[size]} groups={[]} mode="sizes" takeOut={false} />);
      expect(takeOutInputs(sizes.container)).toHaveLength(0);
      sizes.unmount();
      const options = render(<OptionRows options={[size]} groups={[]} mode="options" takeOut />);
      expect(takeOutInputs(options.container)).toHaveLength(0);
    });
  });

  // Extras priced by size (design 2026-12-11 5.5): each size opens its own group.
  describe("the group of each size (COM-215)", () => {
    const groups = [
      { id: "add", label: "Adicionais · R$ 4,00" },
      { id: "add-grande", label: "Adicionais · R$ 8,00" },
    ];
    const size = (id: string, name: string, group?: string) =>
      ({
        id,
        type: "ITEM",
        name,
        price: 10,
        available: true,
        translations: { en: { name } },
        // The Core API writes a link as {id, type}; the form's reader builds {type, id}.
        links: group ? [{ id: group, type: "MODIFIERS" }] : [],
      }) as unknown as Item;
    const sizes = [size("s", "Tradicional", "add"), size("g", "Grande", "add-grande"), size("m", "Mini")];
    const saved = new Map(sizes.map((s) => [s.id, s]));
    const selects = () => screen.getAllByLabelText("Grupo deste tamanho") as HTMLSelectElement[];
    const posted = (container: HTMLElement) =>
      readOptionRows(new FormData(container.querySelector("form")!), "opt", saved).options;
    const renderSizes = (takeOut = false) =>
      render(
        <form>
          <OptionRows options={sizes} groups={groups} mode="sizes" takeOut={takeOut} />
        </form>,
      );

    it("shows each size's group, with Nenhum first", () => {
      renderSizes();
      expect(selects().map((s) => s.value)).toEqual(["add", "add-grande", ""]);
      expect([...selects()[0].options].map((o) => o.textContent)).toEqual(["Nenhum", ...groups.map((g) => g.label)]);
    });

    it("saves no size when nothing changed, so their groups stay", () => {
      expect(optionsPart(posted(renderSizes().container), saved)).toBeNull();
    });

    // itodev serves take-out: the blank field must not count as a change either.
    it("saves no size when nothing changed with the take-out column on", () => {
      expect(optionsPart(posted(renderSizes(true).container), saved)).toBeNull();
    });

    it("links the group the owner picks", async () => {
      const { container } = renderSizes();
      await userEvent.setup().selectOptions(selects()[2], "add-grande");
      expect(posted(container).map((o) => o.links)).toEqual([
        [{ type: "MODIFIERS", id: "add" }],
        [{ type: "MODIFIERS", id: "add-grande" }],
        [{ type: "MODIFIERS", id: "add-grande" }],
      ]);
    });

    it("saves the size whose group the owner changed, and only that one", async () => {
      const { container } = renderSizes();
      await userEvent.setup().selectOptions(selects()[2], "add-grande");
      const save = optionsPart(posted(container), saved);
      expect(save?.label).toBe("a opção");
    });

    it("counts a take-out price the owner clears as a change", async () => {
      const priced = { ...size("p", "Grande", "add"), takeOutPriceOverride: 7 } as Item;
      const { container } = render(
        <form>
          <OptionRows options={[priced]} groups={groups} mode="sizes" takeOut />
        </form>,
      );
      const user = userEvent.setup();
      await user.clear(screen.getByLabelText("Preço para levar (R$)"));
      const before = new Map([[priced.id, priced]]);
      const after = readOptionRows(new FormData(container.querySelector("form")!), "opt", before).options;
      expect(optionsPart(after, before)).not.toBeNull();
    });

    // A save brings the same sizes with new values and resets the form: the next
    // save must post what was just saved, not what the page opened with.
    it("shows the group just saved after the form resets", async () => {
      const page = (group: string) => (
        <ActionForm action={async () => ({ saved: "Item salvo." })} saveBar="Salvar item">
          <OptionRows options={[size("s", "Tradicional", group)]} groups={groups} mode="sizes" />
        </ActionForm>
      );
      const view = render(page("add"));
      view.rerender(page("add-grande"));
      await userEvent.setup().click(screen.getByRole("button", { name: "Salvar item" }));
      await vi.waitFor(() => expect(selects()[0].value).toBe("add-grande"));
    });

    // The owner edits a size on its own page and comes back to this one, kept
    // alive with the same ids: a save here must not write the old values back.
    it("shows a size's new price and group when the page brings them, with no save here", () => {
      const page = (price: number, group: string) => (
        <form>
          <OptionRows options={[{ ...size("s", "Tradicional", group), price } as Item]} groups={groups} mode="sizes" />
        </form>
      );
      const view = render(page(10, "add"));
      view.rerender(page(12, "add-grande"));
      expect((screen.getByLabelText("Preço (R$)") as HTMLInputElement).value).toBe("12,00");
      expect(selects()[0].value).toBe("add-grande");
    });

    // A size may open more groups than the select stands for (added on its page).
    describe("a size with two groups", () => {
      const two = {
        ...size("s", "Tradicional"),
        links: [
          { id: "add", type: "MODIFIERS" },
          { id: "add-grande", type: "MODIFIERS" },
        ],
      } as unknown as Item;
      const renderTwo = () =>
        render(
          <form>
            <OptionRows options={[two]} groups={groups} mode="sizes" />
          </form>,
        );
      const linksAfter = async (choice: string) => {
        const { container } = renderTwo();
        await userEvent.setup().selectOptions(selects()[0], choice);
        const data = new FormData(container.querySelector("form")!);
        return readOptionRows(data, "opt", new Map([[two.id, two]])).options[0].links.map((l) => l.id);
      };

      it("says which other group it keeps", () => {
        renderTwo();
        expect(screen.getByText(`Também abre: ${groups[1].label}. Isso muda na página do item.`)).toBeTruthy();
      });

      it("links the picked one once, even when the size already held it", async () => {
        expect(await linksAfter("add-grande")).toEqual(["add-grande"]);
      });

      it("keeps the other one with Nenhum", async () => {
        expect(await linksAfter("")).toEqual(["add-grande"]);
      });
    });
  });
});
