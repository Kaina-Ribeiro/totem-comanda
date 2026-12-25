"use server";

import { refreshAdmin } from "@/app/admin/(panel)/catalogue-actions";
import { attemptCatalogue, listEnvironments, putEnvironment } from "@/lib/admin/catalogue";
import { readEnvironment } from "@/lib/admin/catalogue-form";
import { nameTaken } from "@/lib/admin/environments";
import { type FormState, text } from "@/lib/admin/form";

export async function saveEnvironment(_: FormState, form: FormData): Promise<FormState> {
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
