import { beforeEach, describe, expect, it, vi } from "vitest";

const { core, DeviceAuthError } = vi.hoisted(() => {
  class DeviceAuthError extends Error {
    constructor(readonly code: string) {
      super(code);
    }
  }
  return { core: { GET: vi.fn(), POST: vi.fn() }, DeviceAuthError };
});

vi.mock("next/server", () => ({ after: (task: () => Promise<void>) => void task() }));
vi.mock("@/lib/device/session", () => ({
  DeviceAuthError,
  asDevice: (call: (headers: object, deviceId: string) => unknown) =>
    call({ Authorization: "Bearer t" }, "KIOSK-1"),
}));
vi.mock("@/lib/core/mock-scenarios", () => ({ isCoreDownSimulated: async () => false }));
vi.mock("@/lib/core/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/core/client")>()),
  coreApi: () => core,
}));

const actions = await import("./actions");

const answer = (status: number, data?: unknown, error?: unknown) => ({
  response: { ok: status < 400, status, headers: new Headers({ ETag: `"e${Math.random()}"` }) } as Response,
  data,
  error,
});

let kind: "KIOSK" | "KITCHEN" = "KIOSK";
beforeEach(() => {
  kind = "KIOSK";
  core.GET.mockReset();
  core.POST.mockReset();
  core.GET.mockImplementation(async (path: string) =>
    path === "/v2/devices/me/config" ? answer(200, { kind }) : answer(200, {}),
  );
  core.POST.mockImplementation(async () => answer(200, {}));
});

const items = [{ id: "1001", quantity: 1, uniqueId: 1, modifiers: [] }];
const session = {
  id: "pay-1",
  basketId: "B-1",
  method: "PIX",
  amount: 9.5,
  status: "APPROVED",
  tenderId: "MP_PIX",
  tenderRef: "1319876543",
  qrCode: null,
  copyPaste: null,
  expiresAt: null,
  terminalId: null,
  createdAt: "2026-11-10T12:00:00Z",
} as const;

// Every kiosk Server Action, called the way the journey calls it.
const calls: Record<string, () => Promise<unknown>> = {
  beginJourney: () => actions.beginJourney("pt-BR"),
  switchLanguage: () => actions.switchLanguage("en"),
  refreshMenu: () => actions.refreshMenu({ language: "pt-BR", etag: '"m1"' }),
  priceBasket: () => actions.priceBasket({ basketId: null, items, language: "pt-BR" }),
  applyCoupon: () => actions.applyCoupon({ basketId: "B-1", items, code: "bemvindo10", language: "pt-BR" }),
  removeCoupon: () => actions.removeCoupon({ basketId: "B-1", items, code: "BEMVINDO10" }),
  recordJourneyEvent: () => actions.recordJourneyEvent("nonce-1", "IDLE_TIMEOUT", null),
  startPayment: () => actions.startPayment({ basketId: "B-1", method: "PIX", amount: 9.5 }, "key-1"),
  pollPayment: () => actions.pollPayment("pay-1"),
  cancelPayment: () => actions.cancelPayment("pay-1"),
  submitOrder: () => actions.submitOrder({ basketId: "B-1", items, payment: session }, "key-2"),
};

const posts = (path: string) => core.POST.mock.calls.filter(([p]) => p === path);

describe("kiosk Server Actions (v2)", () => {
  it("covers every exported action", () => {
    const exported = Object.entries(actions)
      .filter(([, value]) => typeof value === "function")
      .map(([name]) => name)
      .sort();
    expect(Object.keys(calls).sort()).toEqual(exported);
  });

  describe.each(Object.entries(calls))("%s", (name, call) => {
    it("refuses a device that is not a kiosk, before any other Core call", async () => {
      kind = "KITCHEN";
      const result = await call();
      if (name !== "recordJourneyEvent") expect(result).toEqual({ ok: false, code: "DEVICE_UNAVAILABLE" });
      expect(core.POST).not.toHaveBeenCalled();
      expect(core.GET.mock.calls.map(([path]) => path)).toEqual(["/v2/devices/me/config"]);
    });
  });

  describe("kitchen names", () => {
    const menuIn = (name: string) => ({
      menuId: "m",
      validUntil: null,
      root: [],
      badges: [],
      entities: [
        { id: "G", type: "MODIFIERS", name: "G", min: 0, max: 2, modifierType: "INGR", links: [{ type: "ITEM", id: "I-TOMATO" }] },
        { id: "I-TOMATO", type: "ITEM", name, price: 0, available: true, links: [] },
      ],
    });
    const menuCalls = () => core.GET.mock.calls.filter(([path]) => path === "/v2/menus/active");
    const answerMenus = (ptBr: () => ReturnType<typeof answer>) =>
      core.GET.mockImplementation(async (path: string, options: { params: { query: { language: string } } }) => {
        if (path === "/v2/devices/me/config") return answer(200, { kind });
        if (path !== "/v2/menus/active") return answer(200, { strings: {} });
        return options.params.query.language === "en" ? answer(200, menuIn("Tomato")) : ptBr();
      });

    it("come in pt-BR for a guest in English, at the start and on a switch", async () => {
      answerMenus(() => answer(200, menuIn("Tomate")));
      const names = { ok: true, data: { kitchenNames: { "I-TOMATO": "Tomate" } } };
      expect(await actions.beginJourney("en")).toMatchObject(names);
      expect(await actions.switchLanguage("en")).toMatchObject(names);
    });

    it("cost no second menu call for a guest in pt-BR", async () => {
      answerMenus(() => answer(200, menuIn("Tomate")));
      expect(await actions.beginJourney("pt-BR")).toMatchObject({ ok: true, data: { kitchenNames: {} } });
      expect(menuCalls()).toHaveLength(1);
    });

    it("never stop a journey when they cannot load", async () => {
      answerMenus(() => answer(500, undefined, { code: "INTERNAL" }));
      expect(await actions.beginJourney("en")).toMatchObject({ ok: true, data: { kitchenNames: {} } });
    });
  });

  describe("menu check (refreshMenu, COM-209)", () => {
    const menuOf = (id: string) => ({ menuId: id, validUntil: null, root: [], badges: [], entities: [] });
    let current = '"m1"';
    const menuCalls = () => core.GET.mock.calls.filter(([path]) => path === "/v2/menus/active");
    beforeEach(() => {
      current = '"m1"';
      core.GET.mockImplementation(
        async (path: string, options: { params: { header: Record<string, string> } }) => {
          if (path === "/v2/devices/me/config") return answer(200, { kind, kioskID: "KIOSK-1" });
          if (path !== "/v2/menus/active") return answer(200, { strings: {} });
          const headers = new Headers({ ETag: current });
          if (options.params.header["If-None-Match"] === current) {
            return { response: { ok: false, status: 304, headers } as Response, data: undefined };
          }
          return { response: { ok: true, status: 200, headers } as Response, data: menuOf(current) };
        },
      );
    });

    it("hands the journey the menu's ETag at the start and on a switch", async () => {
      expect(await actions.beginJourney("pt-BR")).toMatchObject({ ok: true, data: { menuEtag: '"m1"' } });
      expect(await actions.switchLanguage("pt-BR")).toMatchObject({ ok: true, data: { menuEtag: '"m1"' } });
    });

    it("answers unchanged for the journey's own menu, with no menu and a 304 from the Core", async () => {
      await actions.beginJourney("pt-BR");
      core.GET.mockClear();
      expect(await actions.refreshMenu({ language: "pt-BR", etag: '"m1"' })).toEqual({ ok: true, data: { changed: false } });
      expect(menuCalls()[0][1].params.header).toEqual({ "If-None-Match": '"m1"' });
    });

    it("sends the new menu and its ETag when the menu changed, and logs it", async () => {
      const info = vi.spyOn(console, "info").mockImplementation(() => {});
      await actions.beginJourney("pt-BR");
      current = '"m2-changed"';
      expect(await actions.refreshMenu({ language: "pt-BR", etag: '"m1"' })).toEqual({
        ok: true,
        data: { changed: true, menu: menuOf('"m2-changed"'), kitchenNames: {}, etag: '"m2-changed"' },
      });
      expect(info).toHaveBeenCalledWith("Menu changed mid-journey: device KIOSK-1, pt-BR, m1 -> m2-chang");
      info.mockRestore();
    });

    it("asks for the journey's order type", async () => {
      await actions.refreshMenu({ language: "pt-BR", orderType: "TAKE_OUT", etag: '"m1"' });
      expect(menuCalls()[0][1].params.query).toEqual({ language: "pt-BR", orderType: "TAKE_OUT" });
    });

    it("passes a failure through, for the journey to ignore", async () => {
      core.GET.mockImplementation(async (path: string) =>
        path === "/v2/devices/me/config"
          ? answer(200, { kind })
          : answer(404, undefined, { code: "NO_ACTIVE_MENU" }),
      );
      expect(await actions.refreshMenu({ language: "pt-BR", etag: '"m1"' })).toEqual({ ok: false, code: "NO_ACTIVE_MENU" });
    });
  });

  it("prices a dine-in basket with ids only", async () => {
    await actions.priceBasket({ basketId: "B-1", items, language: "en" });
    expect(posts("/v2/totals")[0][1]).toMatchObject({
      params: { query: { language: "en" } },
      body: { basketId: "B-1", orderType: "DINEIN", items },
    });
  });

  it("sends the coupon as one CODE award, upper case", async () => {
    await calls.applyCoupon();
    expect(posts("/v2/discounts/apply")[0][1].body.awards).toEqual([{ id: "BEMVINDO10", type: "CODE" }]);
  });

  it("passes the problem code and detail through", async () => {
    core.POST.mockResolvedValue(
      answer(422, undefined, { code: "DISCOUNT_INVALID", detail: "Pedido mínimo de R$ 20,00" }),
    );
    expect(await calls.applyCoupon()).toEqual({
      ok: false,
      code: "DISCOUNT_INVALID",
      detail: "Pedido mínimo de R$ 20,00",
    });
  });

  it("submits a DINEIN order with the approved session's tender", async () => {
    await calls.submitOrder();
    const [, options] = posts("/v2/orders")[0];
    expect(options.params.header).toEqual({ "Idempotency-Key": "key-2" });
    expect(options.body).toEqual({
      basketId: "B-1",
      orderType: "DINEIN",
      items,
      payments: [{ tenderId: "MP_PIX", tenderRef: "1319876543", amount: 9.5 }],
    });
  });

  describe("order type (take-out, contract 2.3.0)", () => {
    const menuQueries = () =>
      core.GET.mock.calls.filter(([path]) => path === "/v2/menus/active").map(([, o]) => o.params.query);

    it("loads the menu for dine-in unless told otherwise", async () => {
      await actions.beginJourney("pt-BR");
      await actions.switchLanguage("pt-BR");
      expect(menuQueries()).toEqual([
        { language: "pt-BR", orderType: "DINEIN" },
        { language: "pt-BR", orderType: "DINEIN" },
      ]);
    });

    it("loads the menu for take-out when the journey says so", async () => {
      await actions.beginJourney("pt-BR", "TAKE_OUT");
      await actions.switchLanguage("pt-BR", "TAKE_OUT");
      expect(menuQueries()).toEqual([
        { language: "pt-BR", orderType: "TAKE_OUT" },
        { language: "pt-BR", orderType: "TAKE_OUT" },
      ]);
    });

    it("keeps one cached menu per order type", async () => {
      const etags = () =>
        core.GET.mock.calls
          .filter(([path]) => path === "/v2/menus/active")
          .map(([, o]) => [o.params.query.orderType, o.params.header["If-None-Match"] !== undefined]);
      // pt-BR TAKE_OUT is cached by an earlier test; DINEIN then TAKE_OUT each send their own ETag.
      await actions.switchLanguage("pt-BR", "DINEIN");
      await actions.switchLanguage("pt-BR", "TAKE_OUT");
      expect(etags()).toEqual([
        ["DINEIN", true],
        ["TAKE_OUT", true],
      ]);
      expect(core.GET.mock.calls.filter(([p]) => p === "/v2/menus/active").map(([, o]) => o.params.header["If-None-Match"]))
        .toSatisfy((tags: string[]) => tags[0] !== tags[1]);
    });

    it("sends TAKE_OUT on every call that sends the basket", async () => {
      const orderType = "TAKE_OUT" as const;
      await actions.priceBasket({ basketId: "B-1", items, language: "pt-BR", orderType });
      await actions.applyCoupon({ basketId: "B-1", items, code: "x", language: "pt-BR", orderType });
      await actions.removeCoupon({ basketId: "B-1", items, code: "X", orderType });
      await actions.submitOrder({ basketId: "B-1", items, payment: session, orderType }, "key-3");
      for (const path of ["/v2/totals", "/v2/discounts/apply", "/v2/discounts/cancel", "/v2/orders"]) {
        expect(posts(path)[0][1].body.orderType, path).toBe("TAKE_OUT");
      }
    });

    it("sends DINEIN on every call that sends the basket when no type is given", async () => {
      await calls.priceBasket();
      await calls.applyCoupon();
      await calls.removeCoupon();
      await calls.submitOrder();
      for (const path of ["/v2/totals", "/v2/discounts/apply", "/v2/discounts/cancel", "/v2/orders"]) {
        expect(posts(path)[0][1].body.orderType, path).toBe("DINEIN");
      }
    });

    it("refuses an order type the kiosk does not sell", async () => {
      const bad = "DELIVERY" as never;
      expect(await actions.beginJourney("pt-BR", bad)).toEqual({ ok: false, code: "VALIDATION_FAILED" });
      expect(await actions.priceBasket({ basketId: null, items, language: "pt-BR", orderType: bad })).toEqual({
        ok: false,
        code: "VALIDATION_FAILED",
      });
      expect(core.POST).not.toHaveBeenCalled();
    });
  });

  // Review Focus 1: paid, then the connection drops.
  it("retries an unknown submit with the same Idempotency-Key", async () => {
    core.POST.mockRejectedValueOnce(new DOMException("timeout", "TimeoutError")).mockResolvedValueOnce(
      answer(201, { number: "20261110-0042", customerCheckNumber: "42" }),
    );
    const result = await calls.submitOrder();
    expect(result).toMatchObject({ ok: true, data: { customerCheckNumber: "42" } });
    const keys = posts("/v2/orders").map(([, options]) => options.params.header["Idempotency-Key"]);
    expect(keys).toEqual(["key-2", "key-2"]);
  });

  it("does not retry an answer Go gave", async () => {
    core.POST.mockResolvedValue(answer(409, undefined, { code: "PAYMENT_NOT_APPROVED" }));
    expect(await calls.submitOrder()).toEqual({ ok: false, code: "PAYMENT_NOT_APPROVED" });
    expect(posts("/v2/orders")).toHaveLength(1);
  });
});
