import { type Section, withContents } from "./catalogue-form";

// The categories an item is in (COM-188): read from the sections' contents, and
// the sections that change when the item is put in or taken out of them.

const contentsOf = (section: Section) => section.links.filter((l) => l.type !== "IMAGE");

/** Ids of the sections that show this item. */
export function sectionIdsOf(sections: Section[], itemId: string): string[] {
  return sections.filter((s) => contentsOf(s).some((l) => l.id === itemId)).map((s) => s.id);
}

/**
 * The sections whose contents change so that the item is in `wanted` and in
 * no other way: each with its current form (`before`) and the form to save
 * (`after`). A section that already has the right state is not in the list.
 */
export function sectionChanges(
  sections: Section[],
  item: { id: string; type: string },
  wanted: ReadonlySet<string>,
): Array<{ before: Section; after: Section }> {
  const changes: Array<{ before: Section; after: Section }> = [];
  for (const section of sections) {
    const has = contentsOf(section).some((l) => l.id === item.id);
    if (has === wanted.has(section.id)) continue;
    const contents = wanted.has(section.id)
      ? [...contentsOf(section), { type: item.type, id: item.id }]
      : contentsOf(section).filter((l) => l.id !== item.id);
    changes.push({ before: section, after: withContents(section, contents) });
  }
  return changes;
}
