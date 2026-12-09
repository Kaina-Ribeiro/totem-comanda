// @vitest-environment jsdom
import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Language } from "@/lib/kiosk/strings";

import { applyScenario, now } from "../../../../mock/state";
import { guestMenu } from "../../../../mock/v2/menu";
import { type KioskSettings, KioskJourney } from "./kiosk-journey";
import { placed, session, strings, totals } from "./test-journey";

const spies = vi.hoisted(() => ({
  beginJourney: vi.fn(),
  switchLanguage: vi.fn(),
  priceBasket: vi.fn(),
  applyCoupon: vi.fn(),
  removeCoupon: vi.fn(),
  recordJourneyEvent: vi.fn(),
  startPayment: vi.fn(),
  pollPayment: vi.fn(),
  cancelPayment: vi.fn(),
  submitOrder: vi.fn(),
  refresh: vi.fn(),
}));
vi.mock("@/app/kiosk/actions", () => spies);
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: spies.refresh }) }));

const settings: KioskSettings = {
  brand: "Padaria Teste",
  defaultLanguage: "pt-BR",
  languages: ["pt-BR", "en"],
  idleMs: 0, // no idle warning: these tests do not wait for it
  cardAvailable: true,
  waitMinutes: 8,
  invoiceNotice: { "pt-BR": "Se quiser nota fiscal, dirija-se ao caixa.", en: "If you need an invoice, please go to the counter." },
};
const attract: Record<Language, ReactNode> = { "pt-BR": <p>Vitrine</p>, en: <p>Showcase</p> };

const flush = (ms = 0) => act(() => vi.advanceTimersByTimeAsync(ms));
const user = () => userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
const button = (name: RegExp | string) => screen.getByRole("button", { name });

describe("KioskJourney (v2)", () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.resetAllMocks();
    applyScenario("afternoon");
    spies.beginJourney.mockResolvedValue({
      ok: true,
      data: {
        orderNonce: "00000000-0000-4000-8000-000000000001",
        journeyStartedTimestamp: "2026-11-10T12:00:00Z",
        menu: guestMenu(now(), "pt-BR"),
        strings,
      },
    });
    spies.priceBasket.mockResolvedValue({
      ok: true,
      data: totals(5.2, { orderItems: [{ id: "2010", name: "Chope (pint)", quantity: 1, total: 5.2 }] }),
    });
    spies.recordJourneyEvent.mockResolvedValue(undefined);
    spies.startPayment.mockResolvedValue({ ok: true, data: session("PENDING") });
    spies.pollPayment.mockResolvedValue({ ok: true, data: session("APPROVED") });
    spies.submitOrder.mockResolvedValue({ ok: true, data: placed });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("orders a pint with Pix, from the tap to the number and the invoice notice", async () => {
    render(<KioskJourney settings={settings} attract={attract} takeOut={false} />);
    await user().click(button(strings["attract.cta"]));
    // Take-out not served: no choice screen, straight to the menu, dine-in.
    await user().click(await screen.findByRole("button", { name: "Bebidas" }));
    await user().click(button("Adicionar Chope (pint)"));

    // Go prices the basket; the bar shows Go's total.
    await flush(400);
    expect(spies.priceBasket).toHaveBeenCalledWith({
      basketId: null,
      items: [{ id: "2010", quantity: 1, uniqueId: 1, modifiers: [] }],
      language: "pt-BR",
      orderType: "DINEIN",
    });
    expect(within(button(/Ver meu pedido/)).getByText(/R\$\s*5,20/)).toBeTruthy();

    await user().click(button(/Ver meu pedido/));
    await flush(400);
    await user().click(button(strings["basket.pay"]));
    await user().click(button(/^Pix/));
    await flush(1_000);
    await flush();

    expect(spies.submitOrder).toHaveBeenCalledWith(expect.objectContaining({ basketId: "B-1" }), expect.any(String));
    expect(screen.getByText("42")).toBeTruthy();
    expect(screen.getByText("Fica pronto em cerca de 8 min.")).toBeTruthy();
    expect(screen.getByText("Se quiser nota fiscal, dirija-se ao caixa.")).toBeTruthy();
  });

  // Audit 9 Dec 2026: an open "Cancelar o pedido?" switched idle checking off,
  // so an abandoned basket waited there for the next guest.
  it("a cancel dialog left open still ends the journey when the guest walks away", async () => {
    render(<KioskJourney settings={{ ...settings, idleMs: 2_000 }} attract={attract} takeOut={false} />);
    await user().click(button(strings["attract.cta"]));
    await user().click(await screen.findByRole("button", { name: "Bebidas" }));
    await user().click(button("Adicionar Chope (pint)"));
    await flush(400);
    await user().click(button(strings["menu.cancel"]));
    expect(screen.getByText(strings["cancel.title"])).toBeTruthy();
    await flush(3_000);
    expect(screen.getByText(strings["idle.title"])).toBeTruthy();
    await flush(3_000);
    expect(spies.recordJourneyEvent).toHaveBeenCalledWith(expect.any(String), "IDLE_TIMEOUT", 5.2);
    expect(button(strings["attract.cta"])).toBeTruthy();
  });

  it("a paid order the Core refused sends the guest to the counter, then the kiosk starts over", async () => {
    spies.submitOrder.mockResolvedValue({ ok: false, code: "ITEM_UNAVAILABLE" });
    render(<KioskJourney settings={settings} attract={attract} takeOut={false} />);
    await user().click(button(strings["attract.cta"]));
    await user().click(await screen.findByRole("button", { name: "Bebidas" }));
    await user().click(button("Adicionar Chope (pint)"));
    await flush(400);
    await user().click(button(/Ver meu pedido/));
    await flush(400);
    await user().click(button(strings["basket.pay"]));
    await user().click(button(/^Pix/));
    await flush(1_000);
    await flush();
    expect(screen.getByText(strings["pay.placeFailedBody"])).toBeTruthy();
    await flush(90_000);
    expect(spies.recordJourneyEvent).toHaveBeenCalledWith(expect.any(String), "RESET", 5.2);
    expect(button(strings["attract.cta"])).toBeTruthy();
  });

  it("shows unavailable products grey, and they cannot be added", async () => {
    applyScenario("afternoon");
    const menu = guestMenu(now(), "pt-BR")!;
    const pint = menu.entities.find((e) => e.id === "2010" && e.type === "ITEM") as { available: boolean };
    pint.available = false;
    spies.beginJourney.mockResolvedValue({
      ok: true,
      data: { orderNonce: "n", journeyStartedTimestamp: null, menu, strings },
    });
    render(<KioskJourney settings={settings} attract={attract} takeOut={false} />);
    await user().click(button(strings["attract.cta"]));
    await user().click(await screen.findByRole("button", { name: "Bebidas" }));
    const cell = button("Chope (pint), Indisponível") as HTMLButtonElement;
    expect(cell.disabled).toBe(true);
  });

  it("offers the swap sell after a burger, then the cross-sell", async () => {
    render(<KioskJourney settings={settings} attract={attract} takeOut={false} />);
    await user().click(button(strings["attract.cta"]));
    await user().click(await screen.findByRole("button", { name: "Adicionar Hambúrguer clássico" }));
    await user().click(button(strings["item.addToOrder"]));
    expect(screen.getByRole("heading", { name: "Turbine seu hambúrguer" })).toBeTruthy();
    await user().click(button("Manter Hambúrguer clássico"));
    expect(screen.getByRole("heading", { name: strings["crossSell.title"] })).toBeTruthy();
  });

  it("tells the kitchen in pt-BR what a guest in English took out", async () => {
    const menu = guestMenu(now(), "en")!;
    const burger = menu.entities.find((e) => e.id === "1001" && e.type === "ITEM")!;
    spies.beginJourney.mockResolvedValue({
      ok: true,
      data: { orderNonce: "n", journeyStartedTimestamp: null, menu, strings, kitchenNames: { "I-TOMATO": "Tomate" } },
    });
    render(<KioskJourney settings={settings} attract={attract} takeOut={false} />);
    await user().click(button(strings["attract.cta"]));
    await user().click(await screen.findByRole("button", { name: `Adicionar ${burger.name}` }));
    await user().click(screen.getByText("Tomato").closest("button")!);
    await user().click(button(strings["item.addToOrder"]));
    await flush(400);
    expect(spies.priceBasket.mock.lastCall![0].items[0].specialNotes).toBe("sem Tomate");
  });

  it("records an abandoned journey with Go's last total", async () => {
    render(<KioskJourney settings={settings} attract={attract} takeOut={false} />);
    await user().click(button(strings["attract.cta"]));
    await user().click(await screen.findByRole("button", { name: "Bebidas" }));
    await user().click(button("Adicionar Chope (pint)"));
    await flush(400);
    await user().click(button(strings["menu.cancel"]));
    await user().click(button(strings["cancel.confirm"]));
    expect(spies.recordJourneyEvent).toHaveBeenCalledWith("00000000-0000-4000-8000-000000000001", "CANCELLED_BY_GUEST", 5.2);
  });
});

describe("KioskJourney: take-out (COM-204)", () => {
  const pill = (type: "menu.dineIn" | "menu.takeOut") => button(`${strings[type]} ${strings["menu.switchType"]}`);
  const reloaded = () => ({ ok: true, data: { menu: guestMenu(now(), "pt-BR"), kitchenNames: {}, strings } });
  /** Picks a type on the choice screen, after the double-tap guard. */
  const choose = async (type: "orderType.dineIn" | "orderType.takeOut") => {
    await flush(400);
    await user().click(button(strings[type]));
  };

  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.resetAllMocks();
    applyScenario("afternoon");
    spies.beginJourney.mockResolvedValue({
      ok: true,
      data: { orderNonce: "n-1", journeyStartedTimestamp: null, menu: guestMenu(now(), "pt-BR"), strings },
    });
    spies.switchLanguage.mockResolvedValue(reloaded());
    spies.priceBasket.mockResolvedValue({
      ok: true,
      data: totals(5.2, { orderItems: [{ id: "2010", name: "Chope (pint)", quantity: 1, total: 5.2 }] }),
    });
    spies.applyCoupon.mockResolvedValue({ ok: true, data: { awards: [{ id: "CAFE5", type: "CODE" }] } });
    spies.removeCoupon.mockResolvedValue({ ok: true, data: null });
    spies.recordJourneyEvent.mockResolvedValue(undefined);
    spies.startPayment.mockResolvedValue({ ok: true, data: session("PENDING") });
    spies.pollPayment.mockResolvedValue({ ok: true, data: session("APPROVED") });
    spies.submitOrder.mockResolvedValue({ ok: true, data: placed });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("not served: the tap starts dine-in with no choice, and the pill does not switch", async () => {
    render(<KioskJourney settings={settings} attract={attract} takeOut={false} />);
    await user().click(button(strings["attract.cta"]));
    expect(spies.beginJourney).toHaveBeenCalledWith("pt-BR", "DINEIN");
    expect(screen.queryByRole("heading", { name: strings["orderType.title"] })).toBeNull();
    await screen.findByRole("button", { name: "Bebidas" });
    expect(screen.getByText(strings["menu.dineIn"])).toBeTruthy();
    expect(screen.queryByRole("button", { name: new RegExp(strings["menu.switchType"]) })).toBeNull();
  });

  it("served: the tap asks where, and the choice starts the journey for that type", async () => {
    render(<KioskJourney settings={settings} attract={attract} takeOut />);
    await user().click(button(strings["attract.cta"]));
    expect(screen.getByRole("heading", { name: strings["orderType.title"] })).toBeTruthy();
    expect(spies.beginJourney).not.toHaveBeenCalled();
    await choose("orderType.takeOut");
    expect(spies.beginJourney).toHaveBeenCalledWith("pt-BR", "TAKE_OUT");
    await screen.findByRole("button", { name: "Bebidas" });
    expect(pill("menu.takeOut")).toBeTruthy();
  });

  it("'Início' on the choice goes back to the attract screen and records nothing", async () => {
    render(<KioskJourney settings={settings} attract={attract} takeOut />);
    await user().click(button(strings["attract.cta"]));
    await user().click(button(strings["nav.home"]));
    expect(button(strings["attract.cta"])).toBeTruthy();
    expect(spies.beginJourney).not.toHaveBeenCalled();
    expect(spies.recordJourneyEvent).not.toHaveBeenCalled();
  });

  it("a guest who walks away from the choice is sent back to the attract screen", async () => {
    render(<KioskJourney settings={{ ...settings, idleMs: 2_000 }} attract={attract} takeOut />);
    await user().click(button(strings["attract.cta"]));
    await flush(3_000);
    expect(screen.getByText(strings["idle.title"])).toBeTruthy();
    await flush(3_000);
    expect(button(strings["attract.cta"])).toBeTruthy();
    expect(spies.recordJourneyEvent).not.toHaveBeenCalled();
  });

  it("sends the type on every call, and the pill switches it with the menu reloading", async () => {
    render(<KioskJourney settings={settings} attract={attract} takeOut />);
    await user().click(button(strings["attract.cta"]));
    await choose("orderType.takeOut");
    await user().click(await screen.findByRole("button", { name: "Bebidas" }));
    await user().click(button("Adicionar Chope (pint)"));
    await flush(400);
    expect(spies.priceBasket).toHaveBeenLastCalledWith(expect.objectContaining({ orderType: "TAKE_OUT" }));

    // One tap switches: the menu reloads for the other type behind the loading overlay.
    let finish: (value: unknown) => void = () => {};
    spies.switchLanguage.mockReturnValueOnce(new Promise((resolve) => (finish = resolve)));
    await user().click(pill("menu.takeOut"));
    expect(spies.switchLanguage).toHaveBeenCalledWith("pt-BR", "DINEIN");
    expect(screen.getByRole("status").textContent).toContain(strings.starting);
    await act(async () => finish(reloaded()));
    expect(screen.queryByRole("status")).toBeNull();
    expect(pill("menu.dineIn")).toBeTruthy();
    // The same category is still open, and the basket is re-priced for the new type.
    expect(screen.getByRole("heading", { level: 1, name: "Bebidas" })).toBeTruthy();
    await flush(400);
    expect(spies.priceBasket).toHaveBeenLastCalledWith(expect.objectContaining({ basketId: "B-1", orderType: "DINEIN" }));

    // Back to take-out on the basket screen, with a coupon on and off.
    await user().click(button(/Ver meu pedido/));
    await user().click(pill("menu.dineIn"));
    expect(spies.switchLanguage).toHaveBeenLastCalledWith("pt-BR", "TAKE_OUT");
    // Until the Core prices the basket for the new type, the old total cannot be paid.
    expect(button(strings["basket.pay"])).toHaveProperty("disabled", true);
    await flush(400);
    expect(button(strings["basket.pay"])).toHaveProperty("disabled", false);
    expect(pill("menu.takeOut")).toBeTruthy();
    expect(spies.priceBasket).toHaveBeenLastCalledWith(expect.objectContaining({ orderType: "TAKE_OUT" }));
    await user().click(button(strings["coupon.add"]));
    for (const key of "CAFE5") await user().click(button(key));
    await user().click(button(strings["coupon.apply"]));
    expect(spies.applyCoupon).toHaveBeenCalledWith(expect.objectContaining({ code: "CAFE5", orderType: "TAKE_OUT" }));
    // The coupon row comes after the lines, which have their own "Remover".
    await user().click(screen.getAllByRole("button", { name: strings["coupon.remove"] }).at(-1)!);
    expect(spies.removeCoupon).toHaveBeenCalledWith(expect.objectContaining({ code: "CAFE5", orderType: "TAKE_OUT" }));
    await flush(400);

    // Checkout: no pill there, and the order goes as take-out.
    await user().click(button(strings["basket.pay"]));
    expect(screen.queryByRole("button", { name: new RegExp(strings["menu.switchType"]) })).toBeNull();
    await user().click(button(/^Pix/));
    await flush(1_000);
    await flush();
    expect(spies.submitOrder).toHaveBeenCalledWith(expect.objectContaining({ orderType: "TAKE_OUT" }), expect.any(String));
  });

  it("a switch that cannot load keeps the type and the menu", async () => {
    spies.switchLanguage.mockResolvedValue({ ok: false, code: "CORE_UNAVAILABLE" });
    render(<KioskJourney settings={settings} attract={attract} takeOut />);
    await user().click(button(strings["attract.cta"]));
    await choose("orderType.dineIn");
    await user().click(await screen.findByRole("button", { name: "Bebidas" }));
    await user().click(pill("menu.dineIn"));
    await flush();
    expect(screen.queryByRole("status")).toBeNull();
    expect(pill("menu.dineIn")).toBeTruthy();
    expect(screen.getByRole("heading", { level: 1, name: "Bebidas" })).toBeTruthy();
    expect(screen.getByRole("alert").textContent).toContain(strings["orderType.error"]);

    spies.switchLanguage.mockResolvedValue(reloaded());
    await user().click(button(strings["language.retry"]));
    await flush();
    expect(spies.switchLanguage).toHaveBeenLastCalledWith("pt-BR", "TAKE_OUT");
    expect(pill("menu.takeOut")).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("a double tap on the attract screen does not pick a type with its second tap", async () => {
    render(<KioskJourney settings={settings} attract={attract} takeOut />);
    await user().click(button(strings["attract.cta"]));
    await user().click(button(strings["orderType.takeOut"]));
    expect(spies.beginJourney).not.toHaveBeenCalled();
    expect(screen.getByRole("heading", { name: strings["orderType.title"] })).toBeTruthy();
    await choose("orderType.takeOut");
    expect(spies.beginJourney).toHaveBeenCalledWith("pt-BR", "TAKE_OUT");
  });
});
