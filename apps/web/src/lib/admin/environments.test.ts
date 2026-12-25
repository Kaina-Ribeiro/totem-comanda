import { describe, expect, it } from "vitest";

import { nameTaken } from "./environments";
import { AdminApiError } from "./session";

describe("nameTaken (contract 2.6.0: names differ ignoring case)", () => {
  it("says the name is taken when the Core API refuses it, next to the field", () => {
    const refused = new AdminApiError("VALIDATION_FAILED", undefined, [
      { field: "name", message: "another environment already has this name" },
    ]);

    expect(nameTaken(refused)).toEqual({
      error: "Já existe um ambiente com esse nome. Use outro.",
      fieldErrors: { name: "Confira este campo." },
    });
  });

  it("leaves every other failure to the usual message", () => {
    expect(nameTaken(new AdminApiError("VALIDATION_FAILED", "nome", undefined, "name"))).toBeNull();
    expect(nameTaken(new AdminApiError("VALIDATION_FAILED", undefined, [{ field: "id", message: "x" }]))).toBeNull();
    expect(nameTaken(new AdminApiError("CORE_UNAVAILABLE"))).toBeNull();
    expect(nameTaken(new Error("boom"))).toBeNull();
  });
});
