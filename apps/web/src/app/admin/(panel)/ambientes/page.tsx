import { FormSkeleton, Streamed } from "@/components/admin/skeleton";
import { PageHeader } from "@/components/admin/ui";

import { EnvironmentList } from "./environment-list";

export default function EnvironmentsPage() {
  return (
    <>
      <PageHeader
        title="Ambientes"
        description="Os lugares da loja que recebem comanda, como Cozinha e Bar. Em cada item você marca onde ele sai."
      />
      <Streamed fallback={<FormSkeleton cards={2} fields={2} />}>
        <EnvironmentList />
      </Streamed>
    </>
  );
}
