import type { ReactElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { KioskDeviceGate, KioskGate } from "./kiosk-gate";

vi.mock("@/lib/kiosk/core", () => ({
  getKioskConfig: vi.fn(async () => ({ kind: "KIOSK", store: { pace: null, defaultLanguage: "pt-BR" } })),
  warmMenuPhotos: vi.fn(async () => {}),
}));
vi.mock("@/lib/device/gate", () => ({ gateState: () => "open" }));

/** The `takeOut` the device gate hands the kiosk's screens. */
async function takeOutProp() {
  const tree = (await KioskDeviceGate()) as ReactElement<{ children: ReactElement<{ takeOut?: boolean }>[] }>;
  const gate = tree.props.children.find((child) => child.type === KioskGate);
  return gate?.props.takeOut;
}

describe("KioskDeviceGate: take-out (COM-204)", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("lets the journey ask where when CORE_UNSERVED does not list take-out", async () => {
    vi.stubEnv("CORE_UNSERVED", "pace,tables");
    expect(await takeOutProp()).toBe(true);
  });

  it("keeps every order dine-in when CORE_UNSERVED lists take-out", async () => {
    vi.stubEnv("CORE_UNSERVED", "pace,force-menu,close-day,cancel-order,tables,take-out");
    expect(await takeOutProp()).toBe(false);
  });
});
