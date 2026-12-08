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
});
