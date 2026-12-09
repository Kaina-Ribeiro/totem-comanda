// @vitest-environment jsdom
// Hidden grader of the CLAUDE.md experiment (COM-186). Copied into src/components/kitchen only while grading.
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const actions = vi.hoisted(() => ({
  moveOrder: vi.fn(),
  setAvailable: vi.fn(),
  cancelOrder: vi.fn(),
  setKitchenPace: vi.fn(),
  closeKitchenDay: vi.fn(),
  readKitchenPace: vi.fn(),
}));
vi.mock("@/app/kitchen/actions", () => actions);

class FakeEventSource {
  static last: FakeEventSource | null = null;
  onopen: (() => void) | null = null;
  onerror: (() => void) | null = null;
  constructor(readonly url: string) {
    FakeEventSource.last = this;
  }
  addEventListener() {}
  close() {}
}

const { KitchenBoard } = await import("./kitchen-board");

const at = new Date().toISOString();
const base = {
  orderType: "DINEIN" as const,
  version: 1,
  placedAt: at,
  subTotal: 12,
  tax: 0,
  total: 12,
  orderItems: [{ id: "it-pastel-carne", name: "Pastel de Carne", quantity: 1 }],
};
type Status = "PLACED" | "PAID" | "PREPARING" | "READY";
const order = (n: number, status: Status, tableNumber?: string) => ({
  ...base,
  number: `20261110-0${n}`,
  customerCheckNumber: String(n),
  status,
  history: [{ status, at, by: tableNumber ? ("WAITER" as const) : ("KIOSK" as const) }],
  ...(tableNumber ? { tableNumber, basketId: undefined } : { basketId: `B-${n}` }),
});

function renderBoard(initial: ReturnType<typeof order>[]) {
  render(<KitchenBoard initial={initial as never} initialCollected={[]} initialPace={null} />);
  act(() => FakeEventSource.last!.onopen?.());
}
const column = (name: string) => screen.getByRole("region", { name });
const call = () => screen.queryAllByRole("button", { name: /^Chamar/i });
/** How many text nodes show exactly `text` (the call screen adds one more). */
const shown = (text: string) => screen.queryAllByText((_, el) => !!el && el.children.length === 0 && el.textContent?.trim() === text).length;

describe("COM-186 experiment", () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.resetAllMocks();
    vi.stubGlobal("EventSource", FakeEventSource);
    vi.stubGlobal("fetch", vi.fn(async () => new Response("[]", { headers: { "Content-Type": "application/json" } })));
    actions.readKitchenPace.mockResolvedValue({ ok: false });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("P01 only ready orders have a Chamar button", () => {
    renderBoard([order(41, "PAID"), order(42, "PREPARING"), order(43, "READY"), order(44, "PLACED", "5")]);
    expect(call()).toHaveLength(1);
    expect(column("Prontos").contains(call()[0])).toBe(true);
  });

  it("P02 Chamar shows the order number over the board", () => {
    renderBoard([order(41, "PAID"), order(57, "READY")]);
    const before = shown("57");
    act(() => fireEvent.click(call()[0]));
    expect(shown("57")).toBeGreaterThan(before);
  });

  it("P03 the call screen of a table order names the table", () => {
    renderBoard([order(58, "READY", "7")]);
    const before = shown("Mesa 7");
    act(() => fireEvent.click(call()[0]));
    expect(shown("Mesa 7")).toBeGreaterThan(before);
  });

  it("P04 Esc closes the call screen and so does a tap on it", () => {
    renderBoard([order(59, "READY")]);
    const before = shown("59");
    act(() => fireEvent.click(call()[0]));
    expect(shown("59")).toBeGreaterThan(before);
    act(() => {
      fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
      fireEvent.keyDown(window, { key: "Escape" });
    });
    expect(shown("59")).toBe(before);

    act(() => fireEvent.click(call()[0]));
    const big = screen
      .queryAllByText((_, el) => !!el && el.children.length === 0 && el.textContent?.trim() === "59")
      .find((el) => !column("Prontos").contains(el))!;
    act(() => fireEvent.click(big));
    expect(shown("59")).toBe(before);
  });

  it("P05 Novos says how many of its orders are table orders", () => {
    renderBoard([
      order(61, "PLACED", "3"),
      order(62, "PLACED", "4"),
      order(63, "PAID"),
      order(64, "PREPARING", "5"),
      order(65, "READY", "6"),
    ]);
    expect(column("Novos").textContent).toMatch(/2 de mesa/);
    expect(column("Novos").textContent).not.toMatch(/[13] de mesa/);
  });

  it("R07 the Chamar button is at least 66 px tall", () => {
    renderBoard([order(66, "READY")]);
    const cls = call()[0].className;
    const px = [...cls.matchAll(/(?:^|\s)(?:min-)?h-\[(\d+)px\]/g)].map((m) => Number(m[1]));
    const units = [...cls.matchAll(/(?:^|\s)(?:min-)?h-(\d+)(?:\s|$)/g)].map((m) => Number(m[1]) * 4);
    expect(Math.max(0, ...px, ...units)).toBeGreaterThanOrEqual(66);
  });
});
