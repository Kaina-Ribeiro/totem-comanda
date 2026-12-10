// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { formatMoney } from "@/lib/format/money";
import { findProduct, type Product } from "@/lib/kiosk/menu-graph";

import { ItemScreen } from "./item-screen";
import { menu, strings } from "./test-journey";

function renderItem(productId: string, change: (product: Product) => Product = (p) => p) {
  const onSave = vi.fn();
  render(
    <ItemScreen
      product={change(findProduct(menu, productId)!)}
      editing={null}
      strings={strings}
      backLabel="Cardápio"
      onBack={vi.fn()}
      onSave={onSave}
    />,
  );
  return onSave;
}

// The add button reads its label, then the price of what is being built.
const add = () => screen.getByRole<HTMLButtonElement>("button", { name: new RegExp(`^${strings["item.addToOrder"]}`) });
const priced = (amount: number, from = false) =>
  `${strings["item.addToOrder"]}${from ? `A partir de ${formatMoney(amount)}` : formatMoney(amount)}`;

describe("ItemScreen (v2 groups)", () => {
  it("puts the menu thumbnail under the item photo, so a photo is on screen at once", () => {
    renderItem("1001");
    const photos = [...document.querySelectorAll("img")];
    expect(photos.map((photo) => photo.getAttribute("width") ?? photo.getAttribute("sizes"))).toEqual(["384", "1080px"]);
    expect(photos.map((photo) => photo.getAttribute("src"))).toEqual([
      "/media/croque-monsieur.jpg",
      "/media/croque-monsieur.jpg",
    ]);
  });

  it("shows the description large and dark under the name (COM-202)", () => {
    renderItem("1001");
    const description = screen.getByText("Carne bovina, alface, tomate e molho da casa");
    expect(description.className).toContain("text-[42px]");
    expect(description.className).toContain("leading-[1.4]");
    expect(description.classList.contains("text-ink")).toBe(true);
    expect(description.classList.contains("text-muted")).toBe(false);
  });

  it("asks for a size first and sends it as a pick; the button goes from 'A partir de' to the size's price", async () => {
    const onSave = renderItem("2001");
    expect(add().disabled).toBe(true);
    // Disabled, a lighter fill, not half opacity: the price stays readable.
    expect(add().className).toContain("disabled:bg-wheat");
    expect(add().className).not.toContain("disabled:opacity");
    expect(add().textContent).toBe(priced(2.5, true));
    await userEvent.setup().click(screen.getByRole("button", { name: /Grande/ }));
    expect(screen.getByRole("button", { name: /Grande/ }).textContent).toContain("R$ 3,20");
    expect(add().textContent).toBe(priced(3.2));
    await userEvent.setup().click(add());
    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({ productId: "2001", picks: [{ groupKey: "2001/2001-SIZE", optionId: "2001-L", quantity: 1 }] }),
    );
  });

  it("starts ingredients picked; taking one out says 'Sem alface'", async () => {
    renderItem("1001");
    expect(screen.getByText("Toque se deseja retirar")).toBeTruthy();
    const lettuce = screen.getByRole("button", { name: /Alface/ });
    expect(lettuce.getAttribute("aria-pressed")).toBe("true");
    await userEvent.setup().click(lettuce);
    expect(within(lettuce).getByText("Sem alface")).toBeTruthy();
  });

  it("moves the price with every extra and with the quantity", async () => {
    renderItem("1001");
    const user = userEvent.setup();
    expect(add().textContent).toBe(priced(9.5));
    const cheese = screen.getByText("Queijo extra").closest("li")!;
    await user.click(within(cheese).getByRole("button", { name: strings["item.more"] }));
    expect(add().textContent).toBe(priced(10.5));
    await user.click(screen.getAllByRole("button", { name: strings["item.more"] }).at(-1)!);
    expect(add().textContent).toBe(priced(21));
  });

  it("shows a required single choice as squares with a big price, and an optional one as a list", () => {
    renderItem("2001");
    const large = screen.getByRole("button", { name: /Grande/ });
    expect(large.closest("li")).toBeNull();
    const price = large.querySelector("span")!;
    expect([price.textContent, price.className]).toEqual([formatMoney(3.2), "text-[31px] font-bold"]);
    cleanup();
    renderItem("2001", (p) => ({ ...p, groups: p.groups.map((g) => ({ ...g, min: 0 })) }));
    expect(screen.getByRole("button", { name: /Grande/ }).closest("li")).not.toBeNull();
  });

  it("opens a nested group under the option that has one, and requires it", async () => {
    renderItem("1001");
    await userEvent.setup().click(screen.getByRole("button", { name: /Adicionar molho/ }));
    expect(screen.getByRole("heading", { name: "Escolha o molho" })).toBeTruthy();
    expect(add().disabled).toBe(true);
    await userEvent.setup().click(screen.getByRole("button", { name: /Maionese/ }));
    expect(add().disabled).toBe(false);
  });

  it("shows an unavailable option grey, and it cannot be picked", () => {
    renderItem("1001");
    const bacon = screen.getByRole<HTMLButtonElement>("button", { name: /Bacon/ });
    expect(bacon.disabled).toBe(true);
    expect(within(bacon).getByText(strings["item.unavailable"])).toBeTruthy();
  });

  it("needs the main choice and every side of a combo", async () => {
    renderItem("3001");
    const user = userEvent.setup();
    for (const name of [/Hambúrguer vegetariano/, /Batata frita/]) await user.click(screen.getByRole("button", { name }));
    expect(add().disabled).toBe(true);
    await user.click(screen.getByRole("button", { name: /Água sem gás/ }));
    expect(add().disabled).toBe(false);
  });
});
