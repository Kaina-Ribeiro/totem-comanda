// The store's table list in the back office (COM-181): the rules of the "Mesas" editor and
// how a refused save is told to the owner. No `server-only`: the editor runs them in the
// browser, and the page's Server Action reads the same list back.
import type { components } from "@/lib/core-api";

type TableList = components["schemas"]["TableList"];

/** A range adds at most this many tables at a time (plan decision 8). */
export const MAX_RANGE = 200;

/** The contract's `Table.number`: 1 to 9999, digits only, no leading zero. */
const TABLE_NUMBER = /^[1-9][0-9]{0,3}$/;

const BAD_NUMBER = "Use um número de 1 a 9999.";

type Result = { tables: string[] } | { error: string };

/** The list in table order: "2" before "10". */
export function sortTables(numbers: string[]): string[] {
  return [...numbers].sort((a, b) => Number(a) - Number(b));
}

/** Adds one table typed by the owner; refuses a bad number or one already listed. */
export function addTable(tables: string[], raw: string): Result {
  const number = raw.trim();
  if (!TABLE_NUMBER.test(number)) return { error: BAD_NUMBER };
  if (tables.includes(number)) return { error: `A mesa ${number} já está na lista.` };
  return { tables: sortTables([...tables, number]) };
}

/** Adds every table from `from` to `to`, skipping the ones already listed. */
export function addRange(tables: string[], from: string, to: string): Result {
  const first = from.trim();
  const last = to.trim();
  if (!TABLE_NUMBER.test(first) || !TABLE_NUMBER.test(last)) return { error: BAD_NUMBER };
  const start = Number(first);
  const end = Number(last);
  if (start > end) return { error: "O primeiro número não pode ser maior que o último." };
  if (end - start + 1 > MAX_RANGE) {
    return { error: `Adicione no máximo ${MAX_RANGE} mesas por vez.` };
  }
  const listed = new Set(tables);
  const added: string[] = [];
  for (let number = start; number <= end; number++) {
    if (!listed.has(String(number))) added.push(String(number));
  }
  return { tables: sortTables([...tables, ...added]) };
}

export function removeTable(tables: string[], number: string): string[] {
  return tables.filter((table) => table !== number);
}

/** The editor's hidden `number` fields as the body of `PUT /v2/admin/tables`. */
export function readTables(form: FormData): TableList {
  const numbers = form.getAll("number").map((value) => String(value));
  return { tables: sortTables(numbers).map((number) => ({ number })) };
}

const FIELD_INDEX = /^tables\[(\d+)\]\.number$/;

/**
 * A refused save of the whole list, told to the owner: `409 TABLE_HAS_OPEN_CHECK` names
 * each table in `errors[].field`; `422 VALIDATION_FAILED` points at `tables[i].number` in
 * the list `sent`. Null when `code` is not about tables (the caller's general message).
 */
export function tableProblems(
  code: string,
  errors: { field: string; message: string }[] | undefined,
  sent: string[],
): { error: string; problems: string[] } | null {
  if (code === "TABLE_HAS_OPEN_CHECK") {
    return {
      error: "Nada foi salvo: há mesa com conta aberta.",
      problems: (errors ?? []).map(
        ({ field }) =>
          `Mesa ${field} tem conta aberta. Feche a conta no app do garçom antes de remover.`,
      ),
    };
  }
  if (code === "VALIDATION_FAILED") {
    const problems: string[] = [];
    for (const { field } of errors ?? []) {
      const index = FIELD_INDEX.exec(field)?.[1];
      const number = index === undefined ? undefined : sent[Number(index)];
      if (number !== undefined) problems.push(`"${number}" não é um número de mesa.`);
    }
    return { error: "Nada foi salvo: há número de mesa inválido.", problems };
  }
  return null;
}
