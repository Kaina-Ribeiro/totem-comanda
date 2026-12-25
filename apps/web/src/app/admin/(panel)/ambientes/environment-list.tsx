import { notFound } from "next/navigation";
import { connection } from "next/server";

import { DeleteButton } from "@/components/admin/delete-button";
import { ActionForm, SubmitButton } from "@/components/admin/form";
import { Card, Field, inputClass, LoadError, Select, Switch } from "@/components/admin/ui";
import { listEnvironments } from "@/lib/admin/catalogue";
import { type Environment, MAX_ENVIRONMENT_NAME, PAPER_WIDTHS } from "@/lib/admin/catalogue-form";
import { load } from "@/lib/admin/form";
import { isServed } from "@/lib/core/served";

import { saveEnvironment } from "./actions";

/** One card per environment and one to create the next; a 404 where they are not served. */
export async function EnvironmentList() {
  await connection();
  // The Core API here does not serve environments yet (CORE_UNSERVED): no page.
  if (!isServed("environments")) notFound();
  const loaded = await load(listEnvironments);
  if ("error" in loaded) return <LoadError message={loaded.error} />;
  return (
    <>
      {loaded.data.map((environment) => (
        <EnvironmentCard key={environment.id} environment={environment} />
      ))}
      <EnvironmentCard environment={null} />
    </>
  );
}

function EnvironmentCard({ environment }: { environment: Environment | null }) {
  return (
    <Card className="flex flex-col gap-4">
      <h2 className="text-lg font-bold tracking-[-0.01em]">{environment?.name ?? "Novo ambiente"}</h2>
      <ActionForm action={saveEnvironment} resetOnSave={!environment} className="flex flex-col gap-4">
        <input type="hidden" name="environmentId" value={environment?.id ?? ""} />
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Nome" name="name">
            <input
              name="name"
              defaultValue={environment?.name}
              required
              maxLength={MAX_ENVIRONMENT_NAME}
              placeholder="Bar"
              className={inputClass}
            />
          </Field>
          <Field label="Largura do papel" name="paperColumns">
            <Select name="paperColumns" defaultValue={environment?.paperColumns ?? PAPER_WIDTHS[0][0]}>
              {PAPER_WIDTHS.map(([columns, label]) => (
                <option key={columns} value={columns}>
                  {label}
                </option>
              ))}
            </Select>
          </Field>
        </div>
        <Switch name="printTickets" label="Imprimir comandas" defaultChecked={environment?.printTickets ?? true} />
        <div>
          <SubmitButton>{environment ? "Salvar ambiente" : "Criar ambiente"}</SubmitButton>
        </div>
      </ActionForm>
      {environment?.isDefault && (
        <p className="text-xs text-muted">
          Ambiente padrão: um item novo já vem marcado nele, e ele não pode ser apagado.
        </p>
      )}
      {environment && !environment.isDefault && (
        <DeleteButton kind="environment" id={environment.id} name={environment.name} label="Apagar ambiente" />
      )}
    </Card>
  );
}
