// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { CrossSellSheet } from "./cross-sell-sheet";
import { menu, strings } from "./test-journey";

describe("CrossSellSheet (crossSellIds)", () => {
  it("opens the builder for a suggestion that needs a choice (a size)", async () => {
    const on = { onAccept: vi.fn(), onChoose: vi.fn(), onDismiss: vi.fn() };
    render(<CrossSellSheet menu={menu} productId="1001" strings={strings} {...on} />);
    await userEvent.setup().click(screen.getByRole("button", { name: /Refrigerante de cola/ }));
    expect(on.onChoose).toHaveBeenCalledWith(expect.objectContaining({ id: "2001" }));
  });

  it("still shows a suggestion already in the basket", () => {
    render(
      <CrossSellSheet
        menu={menu}
        productId="1001"
        strings={strings}
        onAccept={vi.fn()}
        onChoose={vi.fn()}
        onDismiss={vi.fn()}
      />,
    );
    expect(screen.getByRole("button", { name: /Refrigerante de cola/ })).toBeTruthy();
  });

  it("takes one on the first tap, counts with the stepper, and adds one line of that quantity", async () => {
    // The pint needs no choice: offer it after the burger.
    const withPint = { ...menu, products: { ...menu.products, "1001": { ...menu.products["1001"], crossSellIds: ["2010"] } } };
    const on = { onAccept: vi.fn(), onChoose: vi.fn(), onDismiss: vi.fn() };
    render(<CrossSellSheet menu={withPint} productId="1001" strings={strings} {...on} />);
    const user = userEvent.setup();
    const accept = () => screen.getByRole<HTMLButtonElement>("button", { name: /Escolha pelo menos um|Adicionar ao pedido/ });
    expect(accept().disabled).toBe(true);
    await user.click(screen.getByRole("button", { name: /Chope/ }));
    expect(screen.getByRole("button", { name: /Chope/ }).getAttribute("aria-pressed")).toBe("true");
    await user.click(screen.getByRole("button", { name: strings["item.more"] }));
    await user.click(accept());
    expect(on.onAccept).toHaveBeenCalledWith([expect.objectContaining({ productId: "2010", quantity: 2, picks: [] })]);
  });

  it("goes back to none with − at one", async () => {
    const withPint = { ...menu, products: { ...menu.products, "1001": { ...menu.products["1001"], crossSellIds: ["2010"] } } };
    render(<CrossSellSheet menu={withPint} productId="1001" strings={strings} onAccept={vi.fn()} onChoose={vi.fn()} onDismiss={vi.fn()} />);
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: /Chope/ }));
    await user.click(screen.getByRole("button", { name: strings["item.less"] }));
    expect(screen.getByRole("button", { name: /Chope/ }).getAttribute("aria-pressed")).toBe("false");
    expect(screen.queryByRole("button", { name: strings["item.less"] })).toBeNull();
    expect(screen.getByRole<HTMLButtonElement>("button", { name: strings["crossSell.pick"] }).disabled).toBe(true);
  });
});
