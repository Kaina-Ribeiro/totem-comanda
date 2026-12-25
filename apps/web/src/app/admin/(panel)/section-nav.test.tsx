// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { SectionNav } from "./section-nav";

vi.mock("next/server", () => ({ connection: async () => {} }));
vi.mock("next/navigation", () => ({ usePathname: () => "/admin" }));

const link = (name: string) => screen.queryByRole("link", { name });

describe("the back office menu: Ambientes (contract 2.6.0)", () => {
  beforeEach(() => vi.stubEnv("CORE_UNSERVED", ""));
  afterEach(() => vi.unstubAllEnvs());

  it("has the entry when environments are served", async () => {
    render(await SectionNav());

    expect(link("Ambientes")?.getAttribute("href")).toBe("/admin/ambientes");
  });

  it("leaves it out, and only it, when CORE_UNSERVED names environments", async () => {
    vi.stubEnv("CORE_UNSERVED", "environments");

    render(await SectionNav());

    expect(link("Ambientes")).toBeNull();
    expect(link("Mesas")).not.toBeNull();
  });
});
