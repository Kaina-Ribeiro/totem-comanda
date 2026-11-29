// The store's tables (waiter app support, contract 2.1.0): the owner replaces the
// whole list; a table whose check is open cannot be removed (409, nothing saved).

import { ok, type Reply } from "../http.ts";
import { problem, type S } from "./http.ts";
import { v2 } from "./state.ts";

/** The contract's `Table.number` pattern. */
const NUMBER = /^[1-9][0-9]{0,3}$/;

const byNumber = (a: string, b: string) => Number(a) - Number(b);

export function listTables(): S["TableList"] {
  return { tables: v2().tables.map((number) => ({ number })) };
}

export function replaceTables(body: unknown): Reply {
  const list = (body as { tables?: unknown } | null)?.tables;
  if (!Array.isArray(list)) return problem(422, "VALIDATION_FAILED", "Validation failed", "tables");

  const seen = new Set<string>();
  const errors: { field: string; message: string }[] = [];
  list.forEach((entry, i) => {
    const number = (entry as { number?: unknown } | null)?.number;
    const field = `tables[${i}].number`;
    if (typeof number !== "string" || !NUMBER.test(number)) {
      errors.push({ field, message: "must be a number from 1 to 9999, digits only" });
    } else if (seen.has(number)) {
      errors.push({ field, message: `table ${number} is repeated` });
    } else {
      seen.add(number);
    }
  });
  if (errors.length) return problem(422, "VALIDATION_FAILED", "Validation failed", undefined, { errors });

  const open = v2()
    .tables.filter((number) => !seen.has(number) && v2().openChecks.has(number))
    .map((number) => ({ field: number, message: `table ${number} has an open check` }));
  if (open.length) {
    return problem(409, "TABLE_HAS_OPEN_CHECK", "A table has an open check", undefined, { errors: open });
  }

  v2().tables = [...seen].sort(byNumber);
  return ok(listTables());
}
