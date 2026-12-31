import { EVERY_FILE } from './documents.js';
import type { VersionedNormalizedApplicationPackage } from './schemas.js';
import {
  createdLists,
  type DocumentGenerationDeclaration,
  type DocumentGenerationFilePlace,
} from './document-generation-schema.js';

/**
 * OUTSIDE-1-A6: which files a button that makes a record takes along. A place
 * is a files field, or one kind of file of it; it belongs to the record the
 * button is on, to the one it makes one for, or to a line that goes along.
 * Each refusal is one plain sentence.
 */
type Row = Readonly<Record<string, unknown>>;
type CreateTarget = Extract<
  DocumentGenerationDeclaration['target'],
  { kind: 'create' }
>;

/**
 * A runtime that does not know `files` would make the record without them;
 * its schema refuses the key. Provisional, renumbered at merge.
 */
export const DOCGEN_FILES_SURFACE_READER = 411;
export const declaresCreatedFiles = (
  generations: readonly DocumentGenerationDeclaration[],
): boolean =>
  generations.some(({ target }) => target.kind === 'create' && target.files);

const rowsOf = (def: unknown, key: string): readonly Row[] => {
  const value = (def as Row | null)?.[key];
  return Array.isArray(value) ? (value as Row[]) : [];
};
/** What a files field without kinds takes. */
const EVERYTHING = {
  types: EVERY_FILE.contentTypes as readonly string[],
  bytes: EVERY_FILE.maxBytes,
};

export interface FilePlace extends DocumentGenerationFilePlace {
  readonly entityId: string;
  /** “Photos”, or “Photos, Front” for one kind of it. */
  readonly label: string;
  readonly types: readonly string[];
  readonly bytes: number;
}

/** Every place for files of these record types: each kind of a field, or the
 * field itself where it has none. */
export function filePlaces(
  def: unknown,
  entityIds: readonly string[],
): readonly FilePlace[] {
  const kinds = rowsOf(def, 'documentCategories');
  return rowsOf(def, 'documentFields').flatMap(
    (field): readonly FilePlace[] => {
      const entityId = String(field.entityId);
      if (field.type !== 'files' || !entityIds.includes(entityId)) return [];
      const allowed = (field.allowedCategoryIds ?? []) as readonly string[];
      const base = { entityId, fieldId: String(field.fieldId) };
      const label = String(field.label);
      if (!allowed.length)
        return [
          { ...base, label, types: EVERYTHING.types, bytes: EVERYTHING.bytes },
        ];
      return allowed.flatMap((categoryId) => {
        const kind = kinds.find(
          (one) =>
            one.categoryId === categoryId && one.fieldId === field.fieldId,
        );
        return kind
          ? [
              {
                ...base,
                categoryId,
                label:
                  kind.label === label
                    ? label
                    : `${label}, ${String(kind.label)}`,
                types: kind.contentTypes as readonly string[],
                bytes: Number(kind.maxBytes),
              },
            ]
          : [];
      });
    },
  );
}

/**
 * From which record types files may go, and into which: from the record, and
 * the one a record is made for, into the new record; from a line that goes
 * along, into its new line or into the new record.
 */
export function fileRoutes(
  def: unknown,
  { sourceEntityId, target }: DocumentGenerationDeclaration,
): readonly { readonly from: string; readonly to: readonly string[] }[] {
  if (target.kind !== 'create') return [];
  const lineType = (relationId: string) =>
    (
      rowsOf(def, 'relations').find((one) => one.relationId === relationId)
        ?.sourceEntity as Row | undefined
    )?.targetId as string | undefined;
  const into = new Map<string, Set<string>>();
  const add = (from: string | undefined, ...to: (string | undefined)[]) => {
    if (!from) return;
    const known = into.get(from) ?? new Set<string>();
    into.set(from, known);
    for (const one of to) if (one) known.add(one);
  };
  add(sourceEntityId, target.entityId);
  if (target.perLine) add(lineType(target.perLine.relationId), target.entityId);
  if (target.perLinked)
    add(lineType(target.perLinked.relationId), target.entityId);
  for (const list of createdLists(target))
    add(
      lineType(list.fromRelationId),
      target.entityId,
      lineType(list.toRelationId),
    );
  return [...into].map(([from, to]) => ({ from, to: [...to] }));
}

const samePlace = (
  one: DocumentGenerationFilePlace,
  two: DocumentGenerationFilePlace,
) =>
  one.fieldId === two.fieldId &&
  (one.categoryId ?? null) === (two.categoryId ?? null);

/** Whether every file of one place may stand in the other, by type and size. */
export const fitsInto = (from: FilePlace, to: FilePlace): boolean =>
  from.bytes <= to.bytes && from.types.every((one) => to.types.includes(one));

export function createdFilesProblem(
  def: VersionedNormalizedApplicationPackage,
  decl: DocumentGenerationDeclaration & { readonly target: CreateTarget },
): string | null {
  const { files } = decl.target;
  if (!files) return null;
  const routes = fileRoutes(def, decl);
  const places = filePlaces(
    def,
    routes.flatMap(({ from, to }) => [from, ...to]),
  );
  const labelOf = (entityId: string) =>
    String(
      rowsOf(def, 'entities').find((one) => one.entityId === entityId)?.label ??
        entityId,
    );
  const taken = new Set<string>();
  for (const pair of files.places) {
    const from = places.find((one) => samePlace(one, pair.from));
    const route = routes.find((one) => one.from === from?.entityId);
    if (!from || !route)
      return `Choose a place for files of the record “${decl.label}” is on, or of its lines that go along.`;
    const to = places.find((one) => samePlace(one, pair.to));
    if (!to || !route.to.includes(to.entityId))
      return `Choose where the files of ${from.label} go: a place for files of ${route.to.map(labelOf).join(' or of ')}.`;
    if (!fitsInto(from, to))
      return `${from.label} of ${labelOf(from.entityId)} may hold files that ${to.label} of ${labelOf(to.entityId)} does not take, by type or by size. Choose a place that takes all of them.`;
    const key = JSON.stringify([
      from.fieldId,
      from.categoryId ?? null,
      to.entityId,
    ]);
    if (taken.has(key))
      return `The files of ${from.label} go into one place of ${labelOf(to.entityId)}, so that each is there once.`;
    taken.add(key);
  }
  return null;
}
