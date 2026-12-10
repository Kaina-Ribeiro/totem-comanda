// @vitest-environment jsdom
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { BasketScreen } from "./basket-screen";
import { type Journey, journeyReducer, totalsKey } from "./journey-state";
import { journeyAt, line, menu, pricedAt, strings } from "./test-journey";

function renderBasket(journey: Journey, onSwitchOrderType?: () => void) {
  const on = {
    onBack: vi.fn(),
    onCancel: vi.fn(),
    onEdit: vi.fn(),
    onQuantity: vi.fn(),
    onRemove: vi.fn(),
    onRetryTotals: vi.fn(),
    onPay: vi.fn(),
  };
  render(<BasketScreen journey={journey} strings={strings} {...on} onSwitchOrderType={onSwitchOrderType} />);
  return on;
}

const burger = {
  ...line("1001", 2),
  picks: [{ groupKey: "1001/M-EXTRAS", optionId: "X-CHEESE", quantity: 2 }],
};
const unit = (id: string, total: number) => ({ id, quantity: 1, total });

describe("BasketScreen (v2)", () => {
  it("shows Go's unit price per line, its total and the discount", () => {
    const journey = journeyAt({ type: "addLine", line: burger }, { type: "swapDone" }, { type: "crossSellDismissed" }, { type: "openBasket" });
    renderBasket(
      journeyReducer(
        journey,
        pricedAt(journey, 20.7, {
          subTotal: 23,
          discount: 2.3,
          orderItems: [unit("1001", 11.5), unit("1001", 11.5)],
          discounts: [{ id: "BEMVINDO10", name: "10% de boas-vindas", value: 2.3 }],
        }),
      ),
    );
    expect(screen.getByText(/^2 × R\$\s11,50$/)).toBeTruthy();
    expect(screen.getByText(/2× Queijo extra/)).toBeTruthy();
    expect(screen.getByText(/^R\$\s20,70$/)).toBeTruthy();
    expect(screen.getByText("10% de boas-vindas")).toBeTruthy();
  });

  it("keeps the other lines' last prices while a removal is re-priced", () => {
    const journey = journeyAt(
      { type: "addLine", line: burger },
      { type: "swapDone" },
      { type: "crossSellDismissed" },
      { type: "addLine", line: line("2010") },
      { type: "openBasket" },
    );
    const priced = journeyReducer(
      journey,
      pricedAt(journey, 31, { orderItems: [unit("1001", 11.5), unit("1001", 11.5), unit("2010", 8)] }),
    );
    renderBasket(journeyReducer(priced, { type: "removeLine", guid: burger.guid }));
    const price = screen.getByText(/^R\$\s8,00$/);
    expect(price.className).not.toContain("opacity-0");
    expect(screen.getByText(strings["basket.updating"])).toBeTruthy();
    expect(screen.queryByText(/11,50/)).toBeNull();
  });

  it("pays only once Go priced this basket", () => {
    const journey = journeyAt({ type: "addLine", line: line("2010") }, { type: "crossSellDismissed" }, { type: "openBasket" });
    renderBasket(journey);
    expect(screen.getByRole<HTMLButtonElement>("button", { name: strings["basket.pay"] }).disabled).toBe(true);
    expect(screen.getByText(strings["basket.updating"])).toBeTruthy();
  });

  it("names the item Go says is unavailable", () => {
    const journey = journeyAt(
      { type: "addLine", line: line("2010") },
      { type: "crossSellDismissed" },
      { type: "openBasket" },
      { type: "menuChecked", refreshed: null },
    );
    renderBasket(
      journeyReducer(journey, {
        type: "priced",
        key: totalsKey(journey),
        result: { ok: false, code: "ITEM_UNAVAILABLE", detail: "2010" },
      }),
    );
    expect(screen.getByText("Chope (pint) acabou de esgotar. Remova para continuar.")).toBeTruthy();
  });
});

describe("BasketScreen: the order-type pill (take-out, COM-204)", () => {
  const onBasket = () =>
    journeyAt({ type: "addLine", line: line("2010") }, { type: "crossSellDismissed" }, { type: "openBasket" });

  it("shows 'Para comer aqui' as before, not tappable, when take-out is not served", () => {
    renderBasket(onBasket());
    expect(screen.getByText(strings["menu.dineIn"])).toBeTruthy();
    expect(screen.queryByRole("button", { name: new RegExp(strings["menu.switchType"]) })).toBeNull();
  });

  it("switches with one tap, and the total says it is updating until Go re-prices", () => {
    const journey = onBasket();
    const priced = journeyReducer(journey, pricedAt(journey, 5.2));
    const switched = { ...priced, orderType: "TAKE_OUT" as const };
    const onSwitch = vi.fn();
    renderBasket(switched, onSwitch);
    fireEvent.click(screen.getByRole("button", { name: `${strings["menu.takeOut"]} ${strings["menu.switchType"]}` }));
    expect(onSwitch).toHaveBeenCalledTimes(1);
    expect(screen.getByText(strings["basket.updating"])).toBeTruthy();
    expect(screen.getByRole<HTMLButtonElement>("button", { name: strings["basket.pay"] }).disabled).toBe(true);
  });
});

describe("BasketScreen: the shop's feedback (9 Dec 2026)", () => {
  const atBasket = (...lines: ReturnType<typeof line>[]) =>
    journeyAt(...lines.map((l) => ({ type: "addLine" as const, line: l })), { type: "openBasket" });
  const withPicks = (picks: { groupKey: string; optionId: string; quantity: number }[]) => ({ ...line("1001"), picks });
  const summary = () => screen.getByText("Hambúrguer clássico").closest("li")!;

  it("puts 'Selecionar mais itens' next to paying, back to the menu", () => {
    const on = renderBasket(atBasket(line("2010")));
    fireEvent.click(screen.getByRole("button", { name: strings["basket.more"] }));
    expect(on.onBack).toHaveBeenCalled();
  });

  it("lists the picks on one line and the ingredients taken out under 'Sem:'", () => {
    renderBasket(atBasket(withPicks([{ groupKey: "1001/M-EXTRAS", optionId: "X-CHEESE", quantity: 2 }])));
    const row = summary();
    expect(row.textContent).toContain("2× Queijo extra");
    expect(row.textContent).toContain("Sem:");
    expect([...row.querySelectorAll("ul li")].map((li) => li.textContent)).toEqual(["- Alface", "- Tomate"]);
  });

  it("shows only the picks when nothing was taken out", () => {
    renderBasket(
      atBasket(
        withPicks([
          { groupKey: "1001/M-ING-1001", optionId: "I-LETTUCE", quantity: 1 },
          { groupKey: "1001/M-ING-1001", optionId: "I-TOMATO", quantity: 1 },
          { groupKey: "1001/M-EXTRAS", optionId: "X-CHEESE", quantity: 1 },
        ]),
      ),
    );
    expect(summary().textContent).toContain("Queijo extra");
    expect(summary().textContent).not.toContain("Sem:");
  });

  it("shows only 'Sem:' when there are no picks", () => {
    renderBasket(atBasket(withPicks([{ groupKey: "1001/M-ING-1001", optionId: "I-TOMATO", quantity: 1 }])));
    const lines = [...summary().querySelectorAll("span")].map((el) => el.textContent);
    expect(lines).toContain("Sem:");
    expect([...summary().querySelectorAll("ul li")].map((li) => li.textContent)).toEqual(["- Alface"]);
  });
});

describe("BasketScreen: Com: and Sem: (design 2026-12-10-com-sem-modifiers, 5.1)", () => {
  /** The reference burger with its extras group marked INGM, as Casa do Pastel's "Adicionais" on itodev. */
  function withExtrasAsIngm(journey: Journey): Journey {
    const menu = journey.menu!;
    const burger = menu.products["1001"];
    const groups = burger.groups.map((g) => (g.key === "1001/M-EXTRAS" ? { ...g, modifierType: "INGM" as const } : g));
    return { ...journey, menu: { ...menu, products: { ...menu.products, "1001": { ...burger, groups } } } };
  }
  const extras = {
    ...line("1001"),
    picks: [
      { groupKey: "1001/M-EXTRAS", optionId: "X-CHEESE", quantity: 2 },
      { groupKey: "1001/M-EXTRAS", optionId: "X-SAUCE", quantity: 1 },
      { groupKey: "1001/M-EXTRAS/X-SAUCE/M-SAUCE", optionId: "S-BBQ", quantity: 1 },
    ],
  };
  const atBasket = () => withExtrasAsIngm(journeyAt({ type: "addLine", line: extras }, { type: "openBasket" }));
  const summary = () => screen.getByText("Hambúrguer clássico").closest("li")!;
  const extraRows = () =>
    [...summary().querySelectorAll("ul.grid li")].map((li) => [...li.children].map((c) => c.textContent));

  it("lists each extra with the Core's price for one unit, R$ 0,00 included", () => {
    const journey = atBasket();
    const priced = journeyReducer(
      journey,
      pricedAt(journey, 11.5, {
        orderItems: [
          {
            id: "1001",
            quantity: 1,
            total: 11.5,
            modifiers: [
              { id: "X-CHEESE", quantity: 2, total: 3 },
              { id: "X-SAUCE", quantity: 1, total: 0, modifiers: [{ id: "S-BBQ", quantity: 1, total: 0 }] },
            ],
          },
        ],
      }),
    );
    renderBasket(priced);
    const text = summary().textContent!;
    expect(text).toContain("Molho barbecue");
    expect(text).toContain("Com:");
    expect(text).toContain("Sem:");
    expect(extraRows()).toEqual([
      ["+ 2× Queijo extra", "R$\u00a03,00"],
      ["+ Adicionar molho", "R$\u00a00,00"],
    ]);
  });

  it("keeps the extras' prices hidden until the Core prices the basket", () => {
    renderBasket(atBasket());
    const prices = [...summary().querySelectorAll("ul.grid li > span:last-child")];
    expect(prices.map((el) => el.className.includes("opacity-0"))).toEqual([true, true]);
  });
});

describe("BasketScreen: the menu changed mid-order (COM-209)", () => {
  const pint = line("2010");
  const pintNow = menu.products["2010"];
  const pricier = { ...menu, products: { ...menu.products, "2010": { ...pintNow, price: pintNow.price + 1 } } };
  const withIce = {
    ...menu,
    products: {
      ...menu.products,
      "2010": {
        ...pintNow,
        groups: [
          {
            key: "2010/G-ICE",
            id: "G-ICE",
            kind: "MODIFIERS" as const,
            name: "Gelo",
            modifierType: "MODI" as const,
            min: 1,
            max: 1,
            options: [{ ...menu.products["1001"].groups[0].options[0], id: "ICE", name: "Com gelo", defaultQuantity: 0, groups: [] }],
          },
        ],
      },
    },
  };
  const opened = () =>
    journeyAt({ type: "addLine", line: pint }, { type: "crossSellDismissed" }, { type: "openBasket" });
  const changedTo = (to: typeof menu): Journey =>
    journeyReducer(opened(), { type: "menuChecked", refreshed: { menu: to, menuEtag: '"menu-2"' } });

  it("shows nothing new while the menu is the same", () => {
    const same = journeyReducer(opened(), { type: "menuChecked", refreshed: null });
    renderBasket(journeyReducer(same, pricedAt(same, 5.2)));
    expect(screen.queryByText(strings["basket.menuChanged"])).toBeNull();
    expect(screen.queryByText(strings["basket.lineChanged"])).toBeNull();
  });

  it("a changed line: the message above the lines and 'Mudou' on it", () => {
    const changed = changedTo(pricier);
    renderBasket(journeyReducer(changed, pricedAt(changed, 6.2)));
    expect(screen.getByRole("status").textContent).toBe(strings["basket.menuChanged"]);
    expect(screen.getByText(strings["basket.lineChanged"])).toBeTruthy();
    expect((screen.getByRole("button", { name: strings["basket.pay"] }) as HTMLButtonElement).disabled).toBe(false);
  });

  it("a line short of a new choice: 'Escolha: Gelo', no total and no paying, its last price kept", () => {
    const before = opened();
    const priced = journeyReducer(before, pricedAt(before, 5.2, { orderItems: [{ id: "2010", quantity: 1, total: 5.2 }] }));
    const short = journeyReducer(priced, { type: "menuChecked", refreshed: { menu: withIce, menuEtag: '"menu-2"' } });
    renderBasket(short);
    expect(screen.getByText("Escolha: Gelo")).toBeTruthy();
    expect(screen.queryByText(strings["basket.lineChanged"])).toBeNull();
    expect(screen.getByText(strings["basket.menuChanged"])).toBeTruthy();
    expect(screen.getByText("—")).toBeTruthy();
    expect(screen.getByText(/R\$\s*5,20/)).toBeTruthy();
    expect(screen.queryByText(strings["basket.updating"])).toBeNull();
    expect((screen.getByRole("button", { name: strings["basket.pay"] }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("hides a refusal while the menu check runs, then shows it if the menu did not change", () => {
    const refusedAt = (journey: Journey) =>
      journeyReducer(journey, { type: "priced", key: totalsKey(journey), result: { ok: false, code: "VALIDATION_FAILED" } });
    renderBasket(refusedAt(opened()));
    expect(screen.queryByText(strings["basket.error"])).toBeNull();
    expect(screen.getByText(strings["basket.updating"])).toBeTruthy();
  });
});
