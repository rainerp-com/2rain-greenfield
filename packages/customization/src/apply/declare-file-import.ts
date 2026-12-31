import {
  designProblemIn,
  fileImportDeclarations,
  fileImportProblem,
  importIdOf,
  refusalIn,
  typeDesigns,
  type FileImportDeclaration,
  type FileImportDesign,
} from '../../../canonical-model/src/file-import.js';
import type { SingleCustomizationPatch } from '../patch.js';
import {
  type Json,
  type Outcome,
  list,
  localOf,
  namespaceOf,
  refusal,
  slug,
} from './shared.js';

type Patch = Extract<SingleCustomizationPatch, { kind: 'declareFileImport' }>;

/** What the member says of the rows, as the design keeps it: copied, never
 * looked up. Its names were read against the columns when it was drafted. */
function designOf(patch: Patch): FileImportDesign | string {
  const names = new Map(
    patch.labels?.map(({ column, label }) => [column, label]),
  );
  const months = new Set(patch.months);
  if ([...months, ...names.keys()].some((c) => !patch.columns?.includes(c)))
    return 'A date that stands for its month is one of the named columns, and so is a column with a name of its own.';
  if (patch.mustTotal && !patch.totals?.length)
    return 'Choose the column whose total has to be typed.';
  if (Boolean(patch.side) !== Boolean(patch.sideAmount))
    return 'Two columns for one amount need both: the amount, and the choice that says which column it stands in.';
  if (patch.ifSame && !patch.same?.length)
    return 'Choose the columns that make a row the same as a record that is there.';
  return {
    ...(patch.title && { title: patch.title }),
    ...(patch.buttonText && { button: patch.buttonText }),
    ...(patch.columns?.length && {
      columns: patch.columns.map((column) => ({
        column,
        ...(names.has(column) && { label: names.get(column)! }),
        ...(months.has(column) && { month: true as const }),
      })),
    }),
    ...(patch.across && { across: patch.across }),
    ...(patch.totals?.length && {
      totals: patch.totals.map((column) => ({
        column,
        ...(patch.mustTotal && { must: true as const }),
      })),
    }),
    ...(patch.same?.length && {
      same: { columns: patch.same, then: patch.ifSame ?? 'refuse' },
    }),
    ...(patch.step && {
      step: {
        operationId: patch.step,
        ...(patch.stepKind && { kind: patch.stepKind }),
      },
    }),
    ...(patch.lineType && { lines: { entityId: patch.lineType } }),
    ...(patch.fixed?.length && { fixed: patch.fixed }),
    ...(patch.side &&
      patch.sideAmount && {
        sides: { amount: patch.sideAmount, side: patch.side },
      }),
    ...(patch.makeMissing?.length && {
      links: patch.makeMissing.map((column) => ({
        column,
        missing: 'make' as const,
      })),
    }),
  };
}

/** A page another change holds, whole, for a type that has none yet. */
export function addPage(
  authored: Json,
  entityId: string,
  page: FileImportDesign,
): void {
  const all = fileImportDeclarations(authored);
  if (!all.some((one) => one.entityId === entityId))
    keep(authored, [...all, { entityId, ...page }]);
}

/** One entry in `fileImports`, added or taken off. No permission, action, field
 * or stored value is written. A type may have several (IMPORT-BOOKS-1): each
 * has its own ID, but the first keeps none, as it was stored before. */
export function applyFileImport(authored: Json, patch: Patch): Outcome | null {
  const refuse = (sentence: string) =>
    refusal('CUSTOMIZE_FILE_IMPORT_INVALID', sentence);
  const entity = list(authored, 'entities').find(
    (row) => row.entityId === patch.entity,
  );
  if (!entity)
    return refuse(`Choose a record type that is in use (${patch.entity}).`);
  const type = String(entity.label);
  const all = fileImportDeclarations(authored);
  const own = all.filter((one) => one.entityId === patch.entity);
  const named =
    patch.page === undefined
      ? patch.take
        ? undefined
        : (own.find((one) => one.id === undefined) ??
          (own.length === 1 ? own[0] : undefined))
      : own.find((one) => importIdOf(one) === patch.page);
  if (patch.page !== undefined && !named)
    return refuse(`“${type}” has no such page for rows.`);
  if (!patch.take) {
    if (!named)
      return refuse(
        own.length
          ? `“${type}” has several pages for rows. Say which one goes.`
          : `The list of “${type}” does not take a file of records.`,
      );
    return keep(
      authored,
      all.filter((one) => one !== named),
    );
  }
  const parts = typeDesigns(authored)(patch.entity);
  // What a step of the catalogue asks may change after this was published. So
  // applying never judges a page by its step: a new one is judged when it is
  // drafted (`fileImportDraftProblem`), and one that no longer fits is idle.
  const why = patch.step ? null : refusalIn(parts, patch.entity);
  if (why)
    return refuse(
      `The list of “${type}” cannot take a file of records, because ${why}.`,
    );
  const design = designOf(patch);
  if (typeof design === 'string') return refuse(design);
  if (!named && own.length && !design.title)
    return refuse(
      `The list of “${type}” already takes a file of records. Give another page a name of its own.`,
    );
  const id = named
    ? named.id
    : own.length
      ? `${namespaceOf(authored)}:fileimport.${localOf(patch.entity)}_${slug(design.title!)}`
      : undefined;
  const next: FileImportDeclaration = {
    entityId: patch.entity,
    ...(id !== undefined && { id }),
    ...design,
  };
  const others = own.filter((one) => one !== named);
  if (others.some((one) => importIdOf(one) === importIdOf(next)))
    return refuse(`“${type}” has a page called “${design.title!}” already.`);
  if (others.some((one) => one.title === next.title))
    return refuse('Two pages of one list need two names.');
  if (named && JSON.stringify(named) === JSON.stringify(next))
    return refuse(`This page of “${type}” says all of that already.`);
  const problem = patch.step ? null : designProblemIn(parts, next);
  if (problem) return refuse(problem);
  return keep(
    authored,
    named ? all.map((one) => (one === named ? next : one)) : [...all, next],
  );
}
/** Why the pages a new change writes cannot be published, asked once it was
 * applied to the live design, or null. */
export function fileImportDraftProblem(
  authored: Readonly<Record<string, unknown>>,
  members: readonly SingleCustomizationPatch[],
): string | null {
  const types = new Set(
    members.flatMap((one) =>
      (one.kind === 'declareFileImport' && one.take) ||
      ((one.kind === 'declareOpenItemCarryIn' ||
        one.kind === 'declareBudget') &&
        one.writes)
        ? [one.entity]
        : [],
    ),
  );
  return types.size
    ? (fileImportProblem(authored, types)?.message ?? null)
    : null;
}
function keep(authored: Json, all: readonly FileImportDeclaration[]): null {
  if (all.length) authored.fileImports = all;
  else delete authored.fileImports;
  return null;
}
