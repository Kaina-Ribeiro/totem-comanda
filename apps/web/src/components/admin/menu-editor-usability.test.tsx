// @vitest-environment jsdom
import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ImgHTMLAttributes } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { saveLinks } from "@/app/admin/(panel)/catalogue-actions";
import type { FormState } from "@/lib/admin/form";
import { LEAVE_MESSAGE } from "@/lib/admin/leave-guard";

import { DeleteButton } from "./delete-button";
import { ActionForm } from "./form";
import { PhotoField } from "./photo-field";
import { LinkList, type ListRow } from "./link-list";

vi.mock("@/app/admin/(panel)/catalogue-actions", () => ({
  saveLinks: vi.fn(async () => ({ saved: "Salvo." })),
  deleteEntity: vi.fn(async () => ({ saved: "Apagado." })),
}));
vi.mock("@/lib/admin/photos", () => ({ shrinkPhotos: vi.fn(async () => null) }));
vi.mock("next/image", () => ({
  // eslint-disable-next-line @next/next/no-img-element, jsx-a11y/alt-text
  default: ({ fill: _fill, unoptimized: _u, ...props }: ImgHTMLAttributes<HTMLImageElement> & { fill?: boolean; unoptimized?: boolean }) => <img {...props} />,
}));

afterEach(() => vi.clearAllMocks());

const row = (id: string, name: string, extra: Partial<ListRow> = {}): ListRow => ({
  type: "ITEM",
  id,
  name,
  kind: "Item",
  imageUrl: null,
  price: "R$ 9,50",
  unavailable: false,
  groups: [],
  href: `/admin/itens/${id}`,
  hrefLabel: "Editar item",
  ...extra,
});

const rows = [row("1", "Pastel de carne"), row("2", "Pastel de queijo", { unavailable: true, groups: ["Molhos"] }), row("3", "Caldo de cana")];

function renderContents() {
  render(
    <LinkList
      target={{ kind: "section", id: "cat-1" }}
      photos
      text={{
        label: "Conteúdo de Pastéis",
        title: "Itens e subcategorias, na ordem do totem",
        empty: "Vazia: o totem não mostra categoria sem itens.",
        from: "da categoria",
        pick: { label: "Adicionar item ou subcategoria", placeholder: "Adicionar item existente…", emptyText: "Tudo já está aqui." },
      }}
      rows={rows}
      choices={[{ value: "ITEM:9", label: "Pastel de palmito" }]}
    />,
  );
}

const names = () =>
  within(screen.getAllByRole("list")[0])
    .getAllByRole("listitem")
    .map((li) => within(li).getAllByText(/Pastel|Caldo/)[0].textContent);

describe("LinkList, a category's contents (COM-187)", () => {
  it("shows price, Indisponível, groups and a link to edit each item", () => {
    renderContents();
    const second = screen.getAllByRole("listitem")[1];
    expect(within(second).getByText("Indisponível")).toBeTruthy();
    expect(within(second).getByText("Molhos")).toBeTruthy();
    expect(within(second).getByText("R$ 9,50")).toBeTruthy();
    expect(within(second).getByRole("link").getAttribute("href")).toBe("/admin/itens/2");
  });

  it("removes at once, then puts it back with Desfazer", async () => {
    const user = userEvent.setup();
    renderContents();
    await user.click(screen.getByRole("button", { name: "Remover Pastel de queijo da categoria" }));
    expect(saveLinks).toHaveBeenLastCalledWith({ kind: "section", id: "cat-1" }, [
      { type: "ITEM", id: "1" },
      { type: "ITEM", id: "3" },
    ]);
    expect(names()).toEqual(["Pastel de carne", "Caldo de cana"]);
    await user.click(await screen.findByRole("button", { name: "Desfazer" }));
    expect(saveLinks).toHaveBeenLastCalledWith({ kind: "section", id: "cat-1" }, [
      { type: "ITEM", id: "1" },
      { type: "ITEM", id: "2" },
      { type: "ITEM", id: "3" },
    ]);
  });

  it("moves with the arrows and saves the new order", async () => {
    const user = userEvent.setup();
    renderContents();
    expect((screen.getByRole("button", { name: "Subir Pastel de carne" }) as HTMLButtonElement).disabled).toBe(true);
    await user.click(screen.getByRole("button", { name: "Descer Pastel de carne" }));
    expect(saveLinks).toHaveBeenLastCalledWith({ kind: "section", id: "cat-1" }, [
      { type: "ITEM", id: "2" },
      { type: "ITEM", id: "1" },
      { type: "ITEM", id: "3" },
    ]);
  });

  it("adds a picked item at the end at once", async () => {
    const user = userEvent.setup();
    renderContents();
    // A search, then the match (COM-188: the add is a searchable picker).
    await user.type(screen.getByRole("combobox", { name: "Adicionar item ou subcategoria" }), "palmito");
    await user.click(screen.getByRole("option", { name: "Pastel de palmito" }));
    expect(saveLinks).toHaveBeenLastCalledWith({ kind: "section", id: "cat-1" }, [
      { type: "ITEM", id: "1" },
      { type: "ITEM", id: "2" },
      { type: "ITEM", id: "3" },
      { type: "ITEM", id: "9" },
    ]);
  });

  it("goes back to the saved list when the save is refused", async () => {
    vi.mocked(saveLinks).mockResolvedValueOnce({
      error: "O cardápio ficaria quebrado.",
      problems: ["Pastéis ficaria vazia."],
    });
    const user = userEvent.setup();
    renderContents();
    await user.click(screen.getByRole("button", { name: "Remover Pastel de carne da categoria" }));
    expect(await screen.findByText("Pastéis ficaria vazia.")).toBeTruthy();
    expect(names()).toEqual(["Pastel de carne", "Pastel de queijo", "Caldo de cana"]);
  });
});

describe("DeleteButton (COM-187)", () => {
  it("asks with the name before deleting, and Cancelar backs out", async () => {
    const user = userEvent.setup();
    render(<DeleteButton kind="item" id="1" name="Pastel de carne" label="Apagar item" />);
    expect(screen.getByRole("region", { name: "Zona de perigo" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Sim, apagar" })).toBeNull();
    await user.click(screen.getByRole("button", { name: "Apagar item" }));
    expect(screen.getByText("Apagar “Pastel de carne”? Isso não pode ser desfeito.")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(screen.queryByRole("button", { name: "Sim, apagar" })).toBeNull();
  });
});

function renderBarForm(action: (state: FormState, form: FormData) => Promise<FormState> = async () => ({ saved: "Item salvo." })) {
  render(
    <>
      <ActionForm action={action} saveBar="Salvar item">
        <input aria-label="Nome" name="name.pt" defaultValue="Pastel" />
      </ActionForm>
      <a href="/fora-do-editor">Itens</a>
    </>,
  );
  return screen.getByLabelText<HTMLInputElement>("Nome");
}

describe("ActionForm saveBar (COM-187)", () => {
  it("says there are unsaved edits and Descartar puts the saved values back", async () => {
    const user = userEvent.setup();
    const field = renderBarForm();
    expect(screen.getByText("Nenhuma alteração")).toBeTruthy();
    await user.type(field, " de carne");
    expect(screen.getByText("Alterações não salvas")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Descartar" }));
    expect(field.value).toBe("Pastel");
    expect(screen.getByText("Nenhuma alteração")).toBeTruthy();
  });

  it("shows the saved message in the bar", async () => {
    const user = userEvent.setup();
    const field = renderBarForm();
    await user.type(field, "!");
    await user.click(screen.getByRole("button", { name: "Salvar item" }));
    expect(await screen.findByText("✓ Item salvo.")).toBeTruthy();
  });

  it("asks before following a link with unsaved edits, and stays when told to", async () => {
    const user = userEvent.setup();
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    const field = renderBarForm();
    await user.type(field, "!");
    const click = new MouseEvent("click", { bubbles: true, cancelable: true, button: 0 });
    screen.getByRole("link", { name: "Itens" }).dispatchEvent(click);
    expect(confirm).toHaveBeenCalledWith(LEAVE_MESSAGE);
    expect(click.defaultPrevented).toBe(true);
    confirm.mockRestore();
  });
});

describe("PhotoField (COM-187)", () => {
  const images = [
    { id: "img-1", url: "/media/1.jpg", name: "pastel.jpg" },
    { id: "img-2", url: "/media/2.jpg", name: "caldo.jpg", altText: "Caldo de cana" },
  ];
  const posted = (container: HTMLElement) =>
    (container.querySelector('input[name="image"]') as HTMLInputElement).value;

  it("picks a photo from the gallery and removes it", async () => {
    const user = userEvent.setup();
    const { container } = render(<PhotoField current="img-1" images={images} />);
    expect(posted(container)).toBe("img-1");
    await user.click(screen.getByRole("button", { name: "Escolher das enviadas" }));
    await user.click(screen.getByRole("button", { name: "Caldo de cana" }));
    expect(posted(container)).toBe("img-2");
    await user.click(screen.getByRole("button", { name: "Remover" }));
    expect(posted(container)).toBe("");
    expect(screen.getByRole("button", { name: "Enviar foto" })).toBeTruthy();
  });

  it("previews a dropped photo as new until saved", () => {
    URL.createObjectURL = vi.fn(() => "blob:new");
    URL.revokeObjectURL = vi.fn();
    const { container } = render(<PhotoField current={null} images={[]} />);
    const file = new File(["x"], "novo.jpg", { type: "image/jpeg" });
    const input = container.querySelector('input[name="imageFile"]') as HTMLInputElement;
    fireEvent.change(input, { target: { files: [file] } });
    expect(screen.getByText("Nova, salve para enviar")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Trocar foto" })).toBeTruthy();
  });

  it("explains the photo specs on the info button", async () => {
    const user = userEvent.setup();
    render(<PhotoField current={null} images={[]} />);
    await user.click(screen.getByRole("button", { name: "Especificações da foto" }));
    expect(screen.getByRole("tooltip").textContent).toContain("Até 5 MB");
  });
});
