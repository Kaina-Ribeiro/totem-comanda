import { notFound } from "next/navigation";
import { connection } from "next/server";

import { refreshAdmin } from "@/app/admin/(panel)/catalogue-actions";
import { DeleteButton } from "@/components/admin/delete-button";
import { ActionForm, SubmitButton } from "@/components/admin/form";
import { FormSkeleton, Streamed } from "@/components/admin/skeleton";
import { Card, Field, inputClass, LoadError, PageHeader, Select, Switch } from "@/components/admin/ui";
import { attemptCatalogue, listEnvironments, putEnvironment } from "@/lib/admin/catalogue";
import { type Environment, MAX_ENVIRONMENT_NAME, PAPER_WIDTHS, readEnvironment } from "@/lib/admin/catalogue-form";
import { nameTaken } from "@/lib/admin/environments";
import { type FormState, load, text } from "@/lib/admin/form";
import { isServed } from "@/lib/core/served";

async function saveEnvironment(_: FormState, form: FormData): Promise<FormState> {
  "use server";
  const environmentId = text(form, "environmentId");
  return attemptCatalogue(async () => {
    const current = environmentId ? (await listEnvironments()).find((e) => e.id === environmentId) : null;
    if (current === undefined) return { error: "Esse ambiente não existe mais. Recarregue a página." };
    try {
      await putEnvironment(readEnvironment(form, current));
    } catch (error) {
      const taken = nameTaken(error);
      if (taken) return taken;
      throw error;
    }
    await refreshAdmin();
    return current ? "Ambiente salvo." : "Ambiente criado. Agora marque os itens que saem nele.";
  });
}

export default function EnvironmentsPage() {
  return (
    <>
      <PageHeader
        title="Ambientes"
        description="Os lugares da loja que recebem comanda, como Cozinha e Bar. Em cada item você marca onde ele sai."
      />
      <Streamed fallback={<FormSkeleton cards={2} fields={2} />}>
        <Environments />
      </Streamed>
    </>
  );
}

async function Environments() {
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
