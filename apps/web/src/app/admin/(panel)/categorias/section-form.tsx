import { redirect } from "next/navigation";

import { refreshAdmin } from "@/app/admin/(panel)/catalogue-actions";
import { HoursFields, ImageField, TextsFields } from "@/components/admin/catalogue-fields";
import { ActionForm, SubmitButton } from "@/components/admin/form";
import { Card, Switch } from "@/components/admin/ui";
import { attemptCatalogue, type Catalogue, imageOf, putSection } from "@/lib/admin/catalogue";
import { readSection, type Section } from "@/lib/admin/catalogue-form";
import { type FormState, text } from "@/lib/admin/form";
import { categoryHref } from "@/lib/admin/list-rows";
import { uploadImage } from "@/lib/admin/media";
import { asOwner } from "@/lib/admin/session";
import { coreApi } from "@/lib/core/client";

async function saveSection(_: FormState, form: FormData): Promise<FormState> {
  "use server";
  const sectionId = text(form, "sectionId");
  let createdId: string | null = null;
  const state = await attemptCatalogue(async () => {
    const sections = await asOwner((headers) => coreApi().GET("/v2/admin/sections", { headers }));
    const current = sectionId ? (sections.find((s) => s.id === sectionId) ?? null) : null;
    if (sectionId && !current) return { error: "Essa categoria não existe mais. Recarregue a página." };
    const uploaded = await uploadImage(form, "imageFile");
    if (uploaded) form.set("image", uploaded);
    const section = readSection(form, current);
    await putSection(section);
    await refreshAdmin();
    if (!current) createdId = section.id;
    return "Categoria salva. Aparece no totem na próxima jornada.";
  });
  // A new category goes to its page, where it gets items, a photo and hours (COM-192).
  if (createdId) redirect(`${categoryHref(createdId)}?nova=1`);
  return state;
}

/** Create: only the name. Contents, photo and hours are on its page. */
export function NewSectionForm() {
  return (
    <Card>
      <ActionForm action={saveSection} className="flex flex-col gap-4">
        <input type="hidden" name="sectionId" value="" />
        <input type="hidden" name="available" value="on" />
        <TextsFields entity={null} namePlaceholder="Doces" />
        <div>
          <SubmitButton pendingLabel="Criando…">Criar categoria</SubmitButton>
        </div>
      </ActionForm>
    </Card>
  );
}

/** A category's fields: texts, shown in the kiosk, photo and hours, with the sticky save bar. */
export function SectionForm({ section, catalogue }: { section: Section; catalogue: Catalogue }) {
  return (
    <ActionForm action={saveSection} saveBar="Salvar categoria" className="flex flex-col gap-6">
      <input type="hidden" name="sectionId" value={section.id} />
      <Card className="flex flex-col gap-5">
        <h2 className="text-lg font-bold tracking-[-0.01em]">Textos e foto</h2>
        <TextsFields entity={section} description />
        <Switch name="available" label="Mostrar no totem" defaultChecked={section.available !== false} />
        <ImageField current={imageOf(section.links)} images={catalogue.images} />
      </Card>
      <Card className="flex flex-col gap-4">
        <HoursFields hours={section.availableHours ?? []} toggle legend="Horário da categoria" />
      </Card>
    </ActionForm>
  );
}
