import { revalidatePath } from "next/cache";
import { notFound } from "next/navigation";
import { connection } from "next/server";

import { Streamed, TablesSkeleton } from "@/components/admin/skeleton";
import { TablesEditor } from "@/components/admin/tables-editor";
import { LoadError, PageHeader } from "@/components/admin/ui";
import { attempt, type FormState, load } from "@/lib/admin/form";
import { AdminApiError, asOwner } from "@/lib/admin/session";
import { readTables, tableProblems } from "@/lib/admin/tables";
import { coreApi } from "@/lib/core/client";
import { isServed } from "@/lib/core/served";

const PATH = "/admin/mesas";

/**
 * The whole list in one `PUT /v2/admin/tables` (COM-181). A table with an open check (409)
 * or a bad number (422) saves nothing; the owner sees which, and her edited list stays.
 */
async function saveTables(_: FormState, form: FormData): Promise<FormState> {
  "use server";
  const body = readTables(form);
  const sent = body.tables.map((table) => table.number);
  return attempt(async () => {
    try {
      await asOwner((headers) => coreApi().PUT("/v2/admin/tables", { headers, body }));
    } catch (error) {
      if (error instanceof AdminApiError) {
        const refused = tableProblems(error.code, error.errors, sent);
        if (refused) return refused;
      }
      throw error;
    }
    revalidatePath(PATH);
    return "Mesas salvas.";
  });
}

export default function TablesPage() {
  return (
    <>
      <PageHeader
        title="Mesas"
        description="As mesas do salão. O app do garçom lança pedidos nelas."
      />
      <Streamed fallback={<TablesSkeleton />}>
        <Tables />
      </Streamed>
    </>
  );
}

async function Tables() {
  await connection();
  // The Core API here does not serve tables yet (CORE_UNSERVED): no page.
  if (!isServed("tables")) notFound();
  const loaded = await load(() =>
    asOwner((headers) => coreApi().GET("/v2/admin/tables", { headers })),
  );
  if ("error" in loaded) return <LoadError message={loaded.error} />;
  const numbers = loaded.data.tables.map((table) => table.number);
  return <TablesEditor tables={numbers} action={saveTables} />;
}
