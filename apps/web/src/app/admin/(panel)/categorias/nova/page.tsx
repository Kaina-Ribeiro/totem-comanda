import { Breadcrumb } from "@/components/admin/breadcrumb";
import { PageHeader } from "@/components/admin/ui";

import { NewSectionForm } from "../section-form";

export default function NewSectionPage() {
  return (
    <>
      <Breadcrumb trail={[{ label: "Categorias", href: "/admin/categorias" }, { label: "Nova categoria", href: null }]} />
      <PageHeader
        title="Nova categoria"
        description="Dê o nome; na página dela você coloca os itens, a foto e o horário."
      />
      <NewSectionForm />
    </>
  );
}
