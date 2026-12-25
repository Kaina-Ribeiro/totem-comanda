import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { loadCatalogue } from "./catalogue";

const { get } = vi.hoisted(() => ({
  get: vi.fn(async (path: string) => ({ data: path === "/v2/admin/environments" ? [{ id: "COZINHA" }] : [] })),
}));
vi.mock("@/lib/core/client", () => ({ coreApi: () => ({ GET: get }) }));
vi.mock("./session", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./session")>()),
  asOwner: async (call: (headers: object) => Promise<{ data: unknown }>) => (await call({})).data,
}));

const paths = () => get.mock.calls.map(([path]) => path);

describe("loadCatalogue: environments (contract 2.6.0)", () => {
  beforeEach(() => vi.stubEnv("CORE_UNSERVED", ""));
  afterEach(() => {
    vi.unstubAllEnvs();
    get.mockClear();
  });

  it("reads them with the rest of the catalogue", async () => {
    const catalogue = await loadCatalogue();

    expect(catalogue.environments).toEqual([{ id: "COZINHA" }]);
  });

  it("never calls the operation when CORE_UNSERVED names it", async () => {
    vi.stubEnv("CORE_UNSERVED", "environments");

    const catalogue = await loadCatalogue();

    expect(catalogue.environments).toEqual([]);
    expect(paths()).not.toContain("/v2/admin/environments");
    expect(paths()).toContain("/v2/admin/items");
  });
});
