import { connection } from "next/server";

import { AdminNav } from "@/components/admin/nav";
import { type Feature, isServed } from "@/lib/core/served";

/** The sections that exist only where the Core API serves their operations. */
const GATED_SECTIONS: Array<[href: string, feature: Feature]> = [
  ["/admin/mesas", "tables"],
  ["/admin/ambientes", "environments"],
];

/** The menu, without the sections this environment's Core API does not serve (COM-177). */
export async function SectionNav() {
  await connection();
  return <AdminNav hidden={GATED_SECTIONS.filter(([, feature]) => !isServed(feature)).map(([href]) => href)} />;
}
