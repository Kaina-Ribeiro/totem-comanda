// @vitest-environment jsdom
import { fireEvent, render, screen, within } from "@testing-library/react";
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

  const texts = () => [...summary().querySelectorAll("p")].map((el) => el.textContent);

  it("lists the picks on one line and the ingredients taken out on one 'Sem:' line", () => {
    renderBasket(atBasket(withPicks([{ groupKey: "1001/M-EXTRAS", optionId: "X-CHEESE", quantity: 2 }])));
    expect(texts()).toEqual(["2× Queijo extra", "Sem: Alface, Tomate"]);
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
    expect(texts()).toEqual(["Queijo extra"]);
  });

  it("shows only 'Sem:' when there are no picks", () => {
    renderBasket(atBasket(withPicks([{ groupKey: "1001/M-ING-1001", optionId: "I-TOMATO", quantity: 1 }])));
    expect(texts()).toEqual(["Sem: Alface"]);
  });
});

describe("BasketScreen: the line's bill (design 2026-12-11-kiosk-adjustments, 5.4)", () => {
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
  const atBasket = (quantity = 1) =>
    withExtrasAsIngm(journeyAt({ type: "addLine", line: { ...extras, quantity } }, { type: "openBasket" }));
  const priced = (journey: Journey) => {
    const unit = {
      id: "1001",
      quantity: 1,
      price: 8.5,
      total: 11.5,
      modifiers: [
        { id: "X-CHEESE", quantity: 2, total: 3 },
        { id: "X-SAUCE", quantity: 1, total: 0, modifiers: [{ id: "S-BBQ", quantity: 1, total: 0 }] },
      ],
    };
    const orderItems = journey.basket.flatMap((l) => Array.from({ length: l.quantity }, () => unit));
    return journeyReducer(journey, pricedAt(journey, 11.5, { orderItems }));
  };
  const summary = () => screen.getByText("Hambúrguer clássico").closest("li")!;
  const rows = () =>
    [...summary().querySelectorAll("ul li")].map((li) => [...li.children].map((c) => c.textContent).join(" | ") || li.textContent);

  it("writes the dish, each extra with the Core's amount, R$ 0,00 included, and the item's total", () => {
    renderBasket(priced(atBasket()));
    expect(screen.getAllByText("Hambúrguer clássico")).toHaveLength(1);
    const header = screen.getByText("Hambúrguer clássico").closest("div")!;
    expect(within(header).getByText(/^R\$\s8,50$/)).toBeTruthy();
    expect(rows()).toEqual([
      "Com:",
      "+ 2× Queijo extra | R$\u00a03,00",
      "+ Adicionar molho (Molho barbecue) | R$\u00a00,00",
      "Total do item | R$\u00a011,50",
    ]);
    // The header shows the dish's own price; the bill's total is the line's.
    expect(within(summary()).getAllByText(/11,50/)).toHaveLength(1);
    expect(summary().textContent).toContain("Sem: Alface, Tomate");
  });

  it("totals each unit of a line of two, and says how many", () => {
    renderBasket(priced(atBasket(2)));
    const header = screen.getByText("Hambúrguer clássico").closest("div")!;
    expect(within(header).getByText(/^R\$\s8,50$/)).toBeTruthy();
    expect(rows().slice(-2)).toEqual(["Total de cada | R$\u00a011,50", "2 × R$\u00a011,50"]);
  });

  it("keeps the amounts hidden, in their space, until the Core prices the basket", () => {
    renderBasket(atBasket());
    const amounts = [...summary().querySelectorAll("span")].filter((el) => el.textContent === "—");
    expect(amounts).toHaveLength(4);
    expect(amounts.every((el) => el.className.includes("opacity-0"))).toBe(true);
  });

  it("shows one price at the top, and no bill, for a line with nothing to add up", () => {
    const journey = journeyAt({ type: "addLine", line: line("2010") }, { type: "openBasket" });
    renderBasket(journeyReducer(journey, pricedAt(journey, 5.2, { orderItems: [{ id: "2010", quantity: 1, price: 5.2, total: 5.2 }] })));
    const row = screen.getByText("Chope (pint)").closest("li")!;
    expect(row.querySelector("ul")).toBeNull();
    expect(within(row).getByText(/^R\$\s5,20$/)).toBeTruthy();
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

describe("BasketScreen: extras that hang from a size (itodev, design 2026-12-11 5.4)", () => {
  type Group = Journey["menu"] extends infer M ? (M extends { products: Record<string, { groups: (infer G)[] }> } ? G : never) : never;
  const option = (id: string, name: string, groups: Group[] = []) => ({
    ...menu.products["1001"].groups[0].options[0],
    id,
    name,
    defaultQuantity: 0,
    groups,
  });
  const group = (key: string, modifierType: "INGM" | "MODI", ...options: ReturnType<typeof option>[]): Group => ({
    key,
    id: key,
    kind: "MODIFIERS",
    name: key,
    modifierType,
    min: 0,
    max: 0,
    options,
  });
  /** The reference soda (a sized item) with `extra` under its large size, and `more` on the product. */
  function sodaWith(journey: Journey, extra: string, ...more: Group[]): Journey {
    const soda = journey.menu!.products["2001"];
    const [sizes, ...rest] = soda.groups;
    const under = group("2001/2001-SIZE/2001-L/ADD", "INGM", option("EXTRA", extra));
    const options = sizes.options.map((o) => (o.id === "2001-L" ? { ...o, groups: [under] } : o));
    const groups = [{ ...sizes, options }, ...rest, ...more];
    return { ...journey, menu: { ...journey.menu!, products: { ...journey.menu!.products, "2001": { ...soda, groups } } } };
  }
  const large = { groupKey: "2001/2001-SIZE", optionId: "2001-L", quantity: 1 };
  const extraPick = { groupKey: "2001/2001-SIZE/2001-L/ADD", optionId: "EXTRA", quantity: 1 };
  const atBasket = (picks: (typeof large)[]) =>
    journeyAt({ type: "addLine", line: { ...line("2001"), picks } }, { type: "openBasket" });
  const sized = (...others: { id: string; quantity: number; total: number }[]) => ({
    id: "2001",
    quantity: 1,
    price: 0,
    total: 30,
    modifiers: [
      { id: "2001-L", quantity: 1, price: 22, total: 30, modifiers: [{ id: "EXTRA", quantity: 1, price: 8, total: 8 }] },
      ...others,
    ],
  });
  const rows = () =>
    [...document.querySelectorAll("ul li ul li")].map((li) => [...li.children].map((c) => c.textContent).join(" | ") || li.textContent);
  function renderPriced(journey: Journey, unit: ReturnType<typeof sized>) {
    renderBasket(journeyReducer(journey, pricedAt(journey, 30, { orderItems: [unit] })));
  }

  it("reads the size's own price as the base and the extra under it as a row", () => {
    renderPriced(sodaWith(atBasket([large, extraPick]), "Mussarela"), sized());
    const header = screen.getByText("Refrigerante de cola").closest("div")!;
    expect(within(header).queryByText(/R\$/)).toBeNull();
    expect(rows()).toEqual(["Grande | R$\u00a022,00", "Com:", "+ Mussarela | R$\u00a08,00", "Total do item | R$\u00a030,00"]);
  });

  it("keeps the free choice on the product under the name, beside the bill", () => {
    const ice = group("2001/ICE", "MODI", option("WITH-ICE", "Com gelo"));
    const picks = [large, extraPick, { groupKey: "2001/ICE", optionId: "WITH-ICE", quantity: 1 }];
    renderPriced(sodaWith(atBasket(picks), "Limão", ice), sized({ id: "WITH-ICE", quantity: 1, total: 0 }));
    expect([...document.querySelectorAll("p")].map((p) => p.textContent)).toContain("Com gelo");
    expect(rows()).toEqual(["Grande | R$\u00a022,00", "Com:", "+ Limão | R$\u00a08,00", "Total do item | R$\u00a030,00"]);
  });
});
