// The store's environments ("Ambientes", contract 2.6.0): the places that get their own order
// ticket. `COZINHA` is built in and cannot be deleted; `isDefault` is computed, never stored.

import { ok, type Reply } from "../http.ts";
import { DEFAULT_ENVIRONMENT_ID, invalidFields, menuInvalid, notFound, type S } from "./http.ts";
import { validateCatalogue } from "./menu.ts";
import { v2 } from "./state.ts";

const MAX_NAME = 40;

export type StoredEnvironment = Omit<S["Environment"], "isDefault">;

const answered = (environment: StoredEnvironment): S["Environment"] => ({
  ...environment,
  isDefault: environment.id === DEFAULT_ENVIRONMENT_ID,
});

/** `COZINHA` first, then in creation order. */
export const listEnvironments = (): S["Environment"][] => v2().environments.map(answered);

function nameError(id: string, name: unknown): string | null {
  if (typeof name !== "string" || !name.trim()) return "must not be blank";
  if (name.length > MAX_NAME) return `must be at most ${MAX_NAME} characters`;
  const wanted = name.trim().toLowerCase();
  const taken = v2().environments.some((e) => e.id !== id && e.name.toLowerCase() === wanted);
  return taken ? "another environment already has this name" : null;
}

function fieldErrors(id: string, input: Partial<S["Environment"]>) {
  const errors = [
    ["id", input.id === id ? null : "the body id must be the path id"],
    ["name", nameError(id, input.name)],
    ["paperColumns", input.paperColumns === 32 || input.paperColumns === 48 ? null : "must be 32 or 48"],
    ["printTickets", typeof input.printTickets === "boolean" ? null : "is required"],
  ] as const;
  return errors.flatMap(([field, message]) => (message ? [{ field, message }] : []));
}

export function saveEnvironment(id: string, body: unknown): Reply {
  const input = (body ?? {}) as Partial<S["Environment"]>;
  const errors = fieldErrors(id, input);
  if (errors.length) return invalidFields(errors);

  const { name, paperColumns, printTickets } = input as S["Environment"];
  const saved: StoredEnvironment = { id, name: name.trim(), paperColumns, printTickets };
  const list = v2().environments;
  v2().environments = list.some((e) => e.id === id) ? list.map((e) => (e.id === id ? saved : e)) : [...list, saved];
  return ok(answered(saved));
}

/** Refused for `COZINHA`, and while an item lists it (the catalogue would be broken). */
export function deleteEnvironment(id: string): Reply {
  if (id === DEFAULT_ENVIRONMENT_ID) {
    return invalidFields([{ field: "id", message: "the default environment cannot be deleted" }]);
  }
  const rest = v2().environments.filter((e) => e.id !== id);
  if (rest.length === v2().environments.length) return notFound();
  const errors = validateCatalogue(v2().entities, v2().menus, v2().badges, rest);
  if (errors.length) return menuInvalid(errors);
  v2().environments = rest;
  return { status: 204 };
}
