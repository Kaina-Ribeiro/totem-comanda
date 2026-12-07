import Link from "next/link";

import type { Crumb } from "@/lib/admin/trail";

/** Where this page sits in the menu (COM-192): each step but the last is a link. */
export function Breadcrumb({ trail }: { trail: Crumb[] }) {
  return (
    <nav aria-label="Caminho" className="-mb-2">
      <ol className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-sm font-semibold text-muted">
        {trail.map((crumb, i) => (
          <li key={`${i}:${crumb.label}`} className="flex min-w-0 items-center gap-x-1.5">
            {i > 0 && (
              <svg viewBox="0 0 24 24" aria-hidden="true" className="size-3.5 shrink-0 fill-none stroke-current stroke-[2.5]">
                <path d="M9 6l6 6-6 6" />
              </svg>
            )}
            {crumb.href ? (
              <Link href={crumb.href} className="truncate text-detail-text hover:underline">
                {crumb.label}
              </Link>
            ) : (
              <span aria-current="page" className="truncate text-ink">
                {crumb.label}
              </span>
            )}
          </li>
        ))}
      </ol>
    </nav>
  );
}
