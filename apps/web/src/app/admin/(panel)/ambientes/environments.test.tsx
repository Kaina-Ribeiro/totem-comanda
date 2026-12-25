// @vitest-environment jsdom
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { deleteEntity } from "../catalogue-actions";
import { saveEnvironment } from "./actions";
import { EnvironmentList } from "./environment-list";

const { core } = vi.hoisted(() => ({ core: { GET: vi.fn(), PUT: vi.fn(), DELETE: vi.fn() } }));

// A signed-in owner, so that the real `asOwner` reads the Core API's answers.
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => ({ value: "sealed" }) }) }));
vi.mock("@/lib/device/seal", () => ({
  sealValue: vi.fn(),
  unsealValue: () => ({ token: "t", expiresAt: Number.MAX_SAFE_INTEGER }),
}));
vi.mock("next/server", () => ({ connection: async () => {} }));
vi.mock("@/lib/admin/photos", () => ({ shrinkPhotos: vi.fn(async () => null) }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NOT_FOUND");
  },
  redirect: vi.fn(),
  unstable_rethrow: vi.fn(),
}));
vi.mock("@/lib/core/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/core/client")>()),
  coreApi: () => core,
}));

const answer = (status: number, data?: unknown, error?: unknown) => ({
  response: { ok: status < 400, status } as Response,
  data,
  error,
});

const form = (fields: Record<string, string>) => {
  const data = new FormData();
  for (const [name, value] of Object.entries(fields)) data.append(name, value);
  return data;
};

beforeEach(() => {
  vi.stubEnv("DEVICE_COOKIE_SECRET", "test");
  vi.stubEnv("CORE_UNSERVED", "");
  core.GET.mockResolvedValue(
    answer(200, [
      { id: "COZINHA", name: "Cozinha", paperColumns: 48, printTickets: false, isDefault: true },
      { id: "BAR", name: "Bar", paperColumns: 32, printTickets: true, isDefault: false },
    ]),
  );
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetAllMocks();
});

const deleteButtonOf = (name: string) =>
  within(screen.getByRole("heading", { name }).closest("section")!).queryByRole("button", { name: "Apagar ambiente" });

describe("the Ambientes page (contract 2.6.0)", () => {
  it("offers to delete every environment but the default", async () => {
    render(await EnvironmentList());

    expect(deleteButtonOf("Cozinha")).toBeNull();
    expect(deleteButtonOf("Bar")).not.toBeNull();
  });

  it("deletes the environment of the card after the owner confirms", async () => {
    core.DELETE.mockResolvedValue(answer(204));
    const user = userEvent.setup();
    render(await EnvironmentList());

    await user.click(deleteButtonOf("Bar")!);
    await user.click(screen.getByRole("button", { name: "Sim, apagar" }));

    await vi.waitFor(() =>
      expect(core.DELETE).toHaveBeenCalledWith(
        "/v2/admin/environments/{environmentId}",
        expect.objectContaining({ params: { path: { environmentId: "BAR" } } }),
      ),
    );
  });

  it("is a 404 that asks for nothing when CORE_UNSERVED names environments", async () => {
    vi.stubEnv("CORE_UNSERVED", "environments");

    await expect(EnvironmentList()).rejects.toThrow("NOT_FOUND");

    expect(core.GET).not.toHaveBeenCalled();
  });
});

describe("saveEnvironment", () => {
  it("says the name is taken when the Core API refuses it", async () => {
    core.PUT.mockResolvedValue(
      answer(422, undefined, {
        code: "VALIDATION_FAILED",
        errors: [{ field: "name", message: "another environment already has this name" }],
      }),
    );

    const state = await saveEnvironment({}, form({ environmentId: "", name: "bar", paperColumns: "32" }));

    expect(state.error).toBe("Já existe um ambiente com esse nome. Use outro.");
  });
});

describe("deleteEntity: an environment", () => {
  it("calls the delete operation of that environment", async () => {
    core.DELETE.mockResolvedValue(answer(204));

    const state = await deleteEntity({}, form({ kind: "environment", id: "BAR" }));

    expect(state).toEqual({ saved: "Apagado." });
    expect(core.DELETE).toHaveBeenCalledWith(
      "/v2/admin/environments/{environmentId}",
      expect.objectContaining({ params: { path: { environmentId: "BAR" } } }),
    );
  });
});
