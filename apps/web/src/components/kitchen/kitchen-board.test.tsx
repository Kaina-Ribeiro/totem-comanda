// @vitest-environment jsdom
import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { components } from "@/lib/core-api";

type StorePace = components["schemas"]["StorePace"];

const actions = vi.hoisted(() => ({
  moveOrder: vi.fn(),
  setAvailable: vi.fn(),
  cancelOrder: vi.fn(),
  setKitchenPace: vi.fn(),
  closeKitchenDay: vi.fn(),
  readKitchenPace: vi.fn(),
  readUnavailable: vi.fn(),
}));
vi.mock("@/app/kitchen/actions", () => actions);

/** The browser's EventSource, driven by the test: one instance per connection. */
class FakeEventSource {
  static last: FakeEventSource | null = null;
  onopen: (() => void) | null = null;
  onerror: (() => void) | null = null;
  private listeners = new Map<string, (event: MessageEvent<string>) => void>();
  constructor(readonly url: string) {
    FakeEventSource.last = this;
  }
  addEventListener(type: string, listener: (event: MessageEvent<string>) => void) {
    this.listeners.set(type, listener);
  }
  close() {}
  emit(type: string, data: unknown) {
    this.listeners.get(type)?.({ data: JSON.stringify(data) } as MessageEvent<string>);
  }
}

const { KitchenBoard } = await import("./kitchen-board");

const pace = (level: StorePace["pace"], changedAt: string, pausedUntil: string | null = null): StorePace => ({
  pace: level,
  pausedUntil,
  changedAt,
  changedBy: "OWNER",
  waitMinutes: { NORMAL: 8, BUSY: 15 },
});

const flush = (ms = 0) => act(() => vi.advanceTimersByTimeAsync(ms));
const header = () => screen.getByRole("button", { name: /Normal|Movimentado|Pausado/ });

describe("KitchenBoard store pace (COM-121)", () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.resetAllMocks();
    vi.stubGlobal("EventSource", FakeEventSource);
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("[]", { headers: { "Content-Type": "application/json" } })),
    );
    actions.readKitchenPace.mockResolvedValue({ ok: true, data: pace("NORMAL", "2026-11-05T10:00:00Z") });
    actions.readUnavailable.mockResolvedValue({ ok: true, data: [] });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  function renderBoard() {
    render(
      <KitchenBoard
        initial={[]}
        initialCollected={[]}
        initialPace={pace("NORMAL", "2026-11-05T10:00:00Z")}
      />,
    );
    act(() => FakeEventSource.last!.onopen?.());
  }

  it("shows a pace set from Início as soon as the stream announces it", async () => {
    renderBoard();
    expect(header().textContent).toContain("Normal");

    act(() =>
      FakeEventSource.last!.emit(
        "store.pace_changed",
        pace("PAUSED", "2026-11-05T10:05:00Z", "2026-11-05T10:20:00Z"),
      ),
    );
    expect(header().textContent).toContain("Pausado");
  });

  it("ignores an announced pace older than the one on screen", async () => {
    renderBoard();
    act(() => FakeEventSource.last!.emit("store.pace_changed", pace("BUSY", "2026-11-05T10:05:00Z")));
    act(() => FakeEventSource.last!.emit("store.pace_changed", pace("NORMAL", "2026-11-05T09:00:00Z")));
    expect(header().textContent).toContain("Movimentado");
  });

  it("reads the pace every 10 s while the stream is down", async () => {
    renderBoard();
    await flush();
    actions.readKitchenPace.mockResolvedValue({ ok: true, data: pace("BUSY", "2026-11-05T10:05:00Z") });
    const calls = actions.readKitchenPace.mock.calls.length;

    act(() => FakeEventSource.last!.onerror?.());
    await flush(10_000);

    expect(actions.readKitchenPace.mock.calls.length).toBeGreaterThan(calls);
    expect(header().textContent).toContain("Movimentado");
  });
});

describe("KitchenBoard orders on contract v2 (COM-148)", () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.resetAllMocks();
    vi.stubGlobal("EventSource", FakeEventSource);
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("[]", { headers: { "Content-Type": "application/json" } })),
    );
    actions.readKitchenPace.mockResolvedValue({ ok: true, data: pace("NORMAL", "2026-11-05T10:00:00Z") });
    actions.readUnavailable.mockResolvedValue({ ok: true, data: [] });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  const paid = (version = 1, status = "PAID") => ({
    number: "20261110-0042",
    customerCheckNumber: "42",
    orderType: "DINEIN",
    status,
    version,
    placedAt: new Date().toISOString(),
    history: [{ status: "PAID", at: new Date().toISOString(), by: "KIOSK" }],
    basketId: "B-1",
    subTotal: 19,
    tax: 0,
    total: 19,
    orderItems: [
      { id: "2001", name: "Cappuccino", quantity: 1, modifiers: [{ id: "2001-L", name: "Grande", quantity: 1 }] },
      { id: "2001", name: "Cappuccino", quantity: 1, modifiers: [{ id: "2001-L", name: "Grande", quantity: 1 }] },
      { id: "3001", name: "Croissant", quantity: 1, specialNotes: "Aquecer" },
    ],
  });

  it("shows a paid order from the stream with its short number and merged lines", async () => {
    render(<KitchenBoard initial={[]} initialCollected={[]} initialPace={null} />);
    act(() => FakeEventSource.last!.onopen?.());
    act(() => FakeEventSource.last!.emit("order.paid", paid()));

    const novos = screen.getByRole("region", { name: "Novos" });
    expect(novos.textContent).toContain("42");
    expect(novos.textContent).toContain("2× Cappuccino");
    expect(novos.textContent).toContain("Grande");
    expect(novos.textContent).toContain("Obs.: Aquecer");
    expect(novos.textContent).not.toContain("Comer aqui");
  });

  it("moves the card by its number and keeps the newest version", async () => {
    render(<KitchenBoard initial={[]} initialCollected={[]} initialPace={null} />);
    act(() => FakeEventSource.last!.onopen?.());
    act(() => FakeEventSource.last!.emit("order.paid", paid()));
    act(() => FakeEventSource.last!.emit("order.status_changed", paid(2, "PREPARING")));
    act(() => FakeEventSource.last!.emit("order.paid", paid())); // late duplicate

    expect(screen.getByRole("region", { name: "Novos" }).textContent).not.toContain("Cappuccino");
    expect(screen.getByRole("region", { name: "Preparando" }).textContent).toContain("42");
  });
});

describe("KitchenBoard features the Core API does not serve (COM-177)", () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.resetAllMocks();
    vi.stubGlobal("EventSource", FakeEventSource);
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("[]", { headers: { "Content-Type": "application/json" } })),
    );
    actions.readKitchenPace.mockResolvedValue({ ok: true, data: pace("NORMAL", "2026-11-05T10:00:00Z") });
    actions.readUnavailable.mockResolvedValue({ ok: true, data: [] });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  const order = {
    number: "20261110-0042",
    customerCheckNumber: "42",
    orderType: "DINEIN" as const,
    status: "PAID" as const,
    version: 1,
    placedAt: new Date().toISOString(),
    history: [{ status: "PAID" as const, at: new Date().toISOString(), by: "KIOSK" as const }],
    basketId: "B-1",
    subTotal: 12,
    tax: 0,
    total: 12,
    orderItems: [{ id: "it-pastel-carne", name: "Pastel de Carne", quantity: 1 }],
  };

  function renderBoard(unserved?: ("pace" | "force-menu" | "close-day" | "cancel-order")[]) {
    render(
      <KitchenBoard
        initial={[order]}
        initialCollected={[]}
        initialPace={pace("NORMAL", "2026-11-05T10:00:00Z")}
        unserved={unserved}
      />,
    );
    act(() => FakeEventSource.last!.onopen?.());
  }
  const openOrder = () => act(() => screen.getByRole("button", { name: "Abrir pedido 42" }).click());

  it("shows the pace, close the day and cancel order when every feature is served", () => {
    renderBoard();
    openOrder();
    expect(screen.queryByRole("button", { name: /^Normal/ })).not.toBeNull();
    expect(screen.queryByRole("button", { name: "Encerrar o dia" })).not.toBeNull();
    expect(screen.queryByRole("button", { name: /Cancelar pedido/ })).not.toBeNull();
  });

  it("hides the pace button when the Core API does not serve the pace", () => {
    renderBoard(["pace"]);
    expect(screen.queryByRole("button", { name: /Ritmo/ })).toBeNull();
    expect(screen.queryByRole("button", { name: "Encerrar o dia" })).not.toBeNull();
  });

  it("hides close the day when the Core API does not serve it", () => {
    renderBoard(["close-day"]);
    expect(screen.queryByRole("button", { name: "Encerrar o dia" })).toBeNull();
    expect(screen.queryByRole("button", { name: /^Normal/ })).not.toBeNull();
  });

  it("hides cancel order in the order drawer when the Core API does not serve it", () => {
    renderBoard(["cancel-order"]);
    openOrder();
    const drawer = screen.getAllByRole("dialog").find((d) => d.textContent?.includes("Pastel de Carne"));
    expect(drawer).toBeDefined();
    expect(screen.queryByRole("button", { name: /Cancelar pedido/ })).toBeNull();
  });

  it("polls calmly without the event stream: no stream, no Reconectando (COM-211)", async () => {
    FakeEventSource.last = null;
    render(
      <KitchenBoard
        initial={[order]}
        initialCollected={[]}
        initialPace={pace("NORMAL", "2026-11-05T10:00:00Z")}
        unserved={["stream"]}
      />,
    );
    expect(FakeEventSource.last).toBeNull();
    expect(screen.getByRole("status").textContent).toBe("Atualiza a cada 2 s");
    const fetches = vi.mocked(fetch).mock.calls.length;
    await act(() => vi.advanceTimersByTimeAsync(4_100));
    expect(vi.mocked(fetch).mock.calls.length).toBeGreaterThan(fetches);
    await act(() => vi.advanceTimersByTimeAsync(30_000));
    expect(FakeEventSource.last).toBeNull(); // never retries a stream that is not served
  });

  it("still says Reconectando when a served stream drops", () => {
    renderBoard();
    act(() => FakeEventSource.last!.onerror?.());
    expect(screen.getByRole("status").textContent).toBe("Reconectando… atualiza a cada 2 s");
  });
});

describe("KitchenBoard sold out after a reload (COM-100)", () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.resetAllMocks();
    vi.stubGlobal("EventSource", FakeEventSource);
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify([order]), { headers: { "Content-Type": "application/json" } })),
    );
    actions.readKitchenPace.mockResolvedValue({ ok: true, data: pace("NORMAL", "2026-11-05T10:00:00Z") });
    actions.readUnavailable.mockResolvedValue({ ok: true, data: [] });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  const order = {
    number: "20261110-0042",
    customerCheckNumber: "42",
    orderType: "DINEIN" as const,
    status: "PAID" as const,
    version: 1,
    placedAt: new Date().toISOString(),
    history: [{ status: "PAID" as const, at: new Date().toISOString(), by: "KIOSK" as const }],
    basketId: "B-1",
    subTotal: 12,
    tax: 0,
    total: 12,
    orderItems: [{ id: "it-pastel-carne", name: "Pastel de Carne", quantity: 1 }],
  };

  function renderBoard(initialUnavailable: string[]) {
    render(
      <KitchenBoard
        initial={[order]}
        initialCollected={[]}
        initialPace={null}
        initialUnavailable={initialUnavailable}
      />,
    );
    act(() => FakeEventSource.last!.onopen?.());
    act(() => screen.getByRole("button", { name: "Abrir pedido 42" }).click());
  }
  const soldOutChip = () => screen.queryByText("Indisponível");
  const acabou = () => screen.queryByRole("button", { name: "Acabou" });

  it("shows Indisponível for what the Core API already has unavailable when the board opens", async () => {
    actions.readUnavailable.mockResolvedValue({ ok: true, data: ["it-pastel-carne"] });
    renderBoard(["it-pastel-carne"]);
    await flush();
    expect(soldOutChip()).not.toBeNull();
    expect(acabou()).toBeNull();
  });

  it("keeps each card a positioned box, so its screen-reader text cannot stretch the page (COM-211)", () => {
    // A position:absolute "sr-only" span with no positioned ancestor escaped the column's
    // scroll box and made the whole kitchen page scroll to an empty screen.
    renderBoard([]);
    const card = screen.getByRole("button", { name: "Abrir pedido 42" }).closest("article");
    expect(card?.className).toMatch(/\brelative\b/);
  });

  it("offers Acabou when the item is available", () => {
    renderBoard([]);
    expect(acabou()).not.toBeNull();
    expect(soldOutChip()).toBeNull();
  });

  it("reads the list again with the 60 s reload: what another screen changed shows", async () => {
    actions.readUnavailable.mockResolvedValue({ ok: true, data: ["it-pastel-carne"] });
    renderBoard(["it-pastel-carne"]);
    await flush();
    expect(soldOutChip()).not.toBeNull();
    // The owner turned it back on in the back office.
    actions.readUnavailable.mockResolvedValue({ ok: true, data: [] });
    await flush(60_000);
    expect(actions.readUnavailable).toHaveBeenCalled();
    expect(acabou()).not.toBeNull();
  });

  it("keeps a mark made while an older read was on its way", async () => {
    renderBoard([]);
    await flush();
    // A slow read leaves before the mark and answers after it, without it.
    let answer!: (value: unknown) => void;
    actions.readUnavailable.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    await flush(60_000);
    actions.setAvailable.mockResolvedValue({ ok: true, data: { posItems: [] } });
    act(() => acabou()!.click());
    await act(async () => screen.getAllByRole("button", { name: "Acabou" }).at(-1)!.click());
    await flush();
    expect(soldOutChip()).not.toBeNull();

    await act(async () => answer({ ok: true, data: [] }));
    expect(soldOutChip()).not.toBeNull();
  });

  it("says the item left the menu, not the connection, when the Core API answers NOT_FOUND", async () => {
    renderBoard([]);
    await flush();
    actions.setAvailable.mockResolvedValue({ ok: false, code: "NOT_FOUND" });
    act(() => acabou()!.click());
    await act(async () => screen.getAllByRole("button", { name: "Acabou" }).at(-1)!.click());
    await flush();
    expect(screen.queryByText(/não está mais no cardápio/)).not.toBeNull();
    expect(screen.queryByText(/Verifique a conexão/)).toBeNull();
  });

  it("still blames the connection when the call itself fails", async () => {
    renderBoard([]);
    await flush();
    actions.setAvailable.mockRejectedValue(new Error("offline"));
    act(() => acabou()!.click());
    await act(async () => screen.getAllByRole("button", { name: "Acabou" }).at(-1)!.click());
    await flush();
    expect(screen.queryByText(/Verifique a conexão/)).not.toBeNull();
  });

  it("keeps the marks it has when the read fails", async () => {
    actions.readUnavailable.mockResolvedValue({ ok: false, code: "CORE_UNAVAILABLE" });
    renderBoard(["it-pastel-carne"]);
    await flush(60_000);
    expect(actions.readUnavailable).toHaveBeenCalled();
    expect(soldOutChip()).not.toBeNull();
  });
});

describe("KitchenBoard table orders (COM-180)", () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.resetAllMocks();
    vi.stubGlobal("EventSource", FakeEventSource);
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("[]", { headers: { "Content-Type": "application/json" } })),
    );
    actions.readKitchenPace.mockResolvedValue({ ok: true, data: pace("NORMAL", "2026-11-05T10:00:00Z") });
    actions.readUnavailable.mockResolvedValue({ ok: true, data: [] });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  const kiosk = {
    number: "20261110-0042",
    customerCheckNumber: "42",
    orderType: "DINEIN" as const,
    status: "PAID" as const,
    version: 1,
    placedAt: new Date().toISOString(),
    history: [{ status: "PAID" as const, at: new Date().toISOString(), by: "KIOSK" as const }],
    basketId: "B-1",
    subTotal: 12,
    tax: 0,
    total: 12,
    orderItems: [{ id: "it-pastel-carne", name: "Pastel de Carne", quantity: 1 }],
  };
  // Sent by a waiter to table 7: PLACED, paid later at the check, no basket.
  const table = {
    ...kiosk,
    number: "20261110-0043",
    customerCheckNumber: "43",
    status: "PLACED" as const,
    tableNumber: "7",
    basketId: undefined,
    history: [{ status: "PLACED" as const, at: new Date().toISOString(), by: "WAITER" as const }],
    orderItems: [{ id: "it-pastel-queijo", name: "Pastel de Queijo", quantity: 2 }],
  };

  // Placed by the cashier at the counter: PAID, with no table and no basket.
  const counter = {
    ...kiosk,
    number: "20261110-0044",
    customerCheckNumber: "44",
    basketId: undefined,
    history: [{ status: "PAID" as const, at: new Date().toISOString(), by: "WAITER" as const }],
  };

  function renderBoard(initial: (typeof kiosk | typeof table | typeof counter)[]) {
    render(<KitchenBoard initial={initial} initialCollected={[]} initialPace={null} />);
    act(() => FakeEventSource.last!.onopen?.());
  }
  const drawer = () => screen.getAllByRole("dialog").find((d) => d.getAttribute("aria-modal"))!;

  it("shows a table order in Novos with its table", () => {
    renderBoard([table]);
    const novos = screen.getByRole("region", { name: "Novos" });
    expect(novos.textContent).toContain("Mesa 7");
    expect(novos.textContent).toContain("2× Pastel de Queijo");
  });

  it("tells a counter order from a kiosk one", () => {
    renderBoard([kiosk, counter]);
    expect(screen.getByRole("button", { name: "Abrir balcão, pedido 44" }).closest("article")?.textContent).toContain(
      "Balcão",
    );
    act(() => screen.getByRole("button", { name: "Abrir balcão, pedido 44" }).click());
    expect(drawer().textContent).toContain("Balcão");
    expect(drawer().textContent).toContain("Pago no balcão");
    expect(drawer().textContent).not.toContain("Pago no totem");
  });

  it("starts a table order like a paid one", async () => {
    actions.moveOrder.mockResolvedValue({ ok: true, data: { ...table, status: "PREPARING", version: 2 } });
    renderBoard([table]);
    act(() => screen.getByRole("button", { name: "Começar" }).click());
    await flush();
    expect(actions.moveOrder).toHaveBeenCalledWith("20261110-0043", "PREPARING", 1);
  });

  it("names the table in the detail and offers no cancel", () => {
    renderBoard([kiosk, table]);
    act(() => screen.getByRole("button", { name: "Abrir mesa 7, pedido 43" }).click());
    expect(drawer().getAttribute("aria-label")).toBe("Mesa 7, pedido 43");
    expect(drawer().textContent).toContain("Lançado pelo garçom");
    expect(screen.queryByRole("button", { name: /Cancelar pedido/ })).toBeNull();

    act(() => screen.getByRole("button", { name: "Fechar" }).click());
    act(() => screen.getByRole("button", { name: "Abrir pedido 42" }).click());
    expect(screen.queryByRole("button", { name: /Cancelar pedido/ })).not.toBeNull();
  });

  it("raises the new-order alert for a table order that arrives later", () => {
    renderBoard([]);
    act(() => FakeEventSource.last!.emit("order.paid", table));
    const card = screen.getByRole("button", { name: "Abrir mesa 7, pedido 43" });
    expect(screen.getByRole("region", { name: "Novos" }).contains(card)).toBe(true);
    expect(card.textContent).toContain("Novo");
  });

  describe("take-out orders (contract 2.3.0)", () => {
    const takeOut = { ...kiosk, number: "20261110-0044", customerCheckNumber: "44", orderType: "TAKE_OUT" as const };
    const card = (n: string) => screen.getByRole("button", { name: `Abrir pedido ${n}` });

    it("shows a PARA LEVAR strip on a take-out card, and none on a dine-in card", () => {
      renderBoard([kiosk, takeOut as never]);
      expect(card("44").textContent).toContain("PARA LEVAR");
      expect(card("42").textContent).not.toContain("PARA LEVAR");
      expect(screen.getByText("PARA LEVAR").className).toContain("bg-ink");
    });

    it("shows PARA LEVAR in the take-out order's detail header", () => {
      renderBoard([takeOut as never]);
      act(() => card("44").click());
      expect(drawer().textContent).toContain("PARA LEVAR");
    });
  });
});

describe("KitchenBoard first paint matches the server's HTML (COM-211)", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.resetAllMocks();
    vi.stubGlobal("EventSource", FakeEventSource);
    vi.stubGlobal("fetch", vi.fn(async () => new Response("[]", { headers: { "Content-Type": "application/json" } })));
    actions.readKitchenPace.mockResolvedValue({ ok: true, data: pace("NORMAL", "2026-11-05T10:00:00Z") });
    actions.readUnavailable.mockResolvedValue({ ok: true, data: [] });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  const paidAt = "2026-12-10T13:00:00Z";
  const order = {
    number: "20261210-0007",
    customerCheckNumber: "7",
    orderType: "DINEIN" as const,
    status: "PAID" as const,
    version: 1,
    placedAt: paidAt,
    history: [{ status: "PAID" as const, at: paidAt, by: "KIOSK" as const }],
    basketId: "B-7",
    subTotal: 12,
    tax: 0,
    total: 12,
    orderItems: [{ id: "it-pastel-carne", name: "Pastel de Carne", quantity: 1 }],
  };

  /** Server HTML at 10:04:50 (São Paulo), hydrated in the browser after the minute turned. */
  async function hydrateAcrossAMinute(withServerTime: boolean) {
    const { renderToString } = await import("react-dom/server");
    const { hydrateRoot } = await import("react-dom/client");
    const serverAt = Date.parse("2026-12-10T13:04:50Z");
    vi.setSystemTime(serverAt);
    const board = (
      <KitchenBoard
        initial={[order]}
        initialCollected={[]}
        initialPace={null}
        renderedAt={withServerTime ? serverAt : undefined}
      />
    );
    const container = document.createElement("div");
    container.innerHTML = renderToString(board);
    document.body.append(container);
    vi.setSystemTime(serverAt + 15_000);
    const errors: unknown[] = [];
    let root!: ReturnType<typeof hydrateRoot>;
    await act(async () => {
      root = hydrateRoot(container, board, { onRecoverableError: (error) => errors.push(error) });
    });
    return { errors, container, unmount: () => act(() => root.unmount()) };
  }

  it("hydrates without a text mismatch when the minute turns between server and browser", async () => {
    const { errors, unmount } = await hydrateAcrossAMinute(true);
    expect(errors).toEqual([]);
    unmount();
  });

  it("then shows the browser's own time", async () => {
    const { container, unmount } = await hydrateAcrossAMinute(true);
    await act(() => new Promise((resolve) => setTimeout(resolve, 5)));
    expect(container.textContent).toContain("10:05");
    unmount();
  });

  it("is what broke before: the browser's clock on the first paint mismatches", async () => {
    const { errors, unmount } = await hydrateAcrossAMinute(false);
    expect(errors.length).toBeGreaterThan(0);
    unmount();
  });
});
