import {
  columnsIn,
  designProblemIn,
  fileImportDeclarations,
  importIdOf,
  refusalIn,
  typeDesigns,
  type FileImportDeclaration,
  type FileImportDesign,
} from '../../../canonical-model/src/file-import.js';
import { rowStepOf } from '../../../canonical-model/src/row-step.js';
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

/** “Amount left = Balance”: the names a company gives its columns, a line for
 * each. A line that names no column, or none twice, is said back. */
function namesOf(
  patch: Patch,
  labels: ReadonlyMap<string, string>,
): ReadonlyMap<string, string> | string {
  const names = new Map<string, string>();
  for (const line of (patch.names ?? '').split('\n')) {
    if (!line.trim()) continue;
    const at = line.indexOf('=');
    const [from, to] = [line.slice(0, at), line.slice(at + 1)].map((part) =>
      part.trim().replace(/\s+/gu, ' '),
    ) as [string, string];
    const same = (patch.columns ?? []).filter(
      (column) => labels.get(column)?.toLowerCase() === from.toLowerCase(),
    );
    if (at < 1 || !to || same.length !== 1)
      return `The line “${line.trim()}” names no column. Write the column, “=” and its new name, for example “Amount left = Balance”.`;
    if (to.length > 80 || names.has(same[0]!))
      return `The name of “${from}” stands there twice or is longer than 80 characters.`;
    names.set(same[0]!, to);
  }
  return names;
}

/** What the member says of the rows, as the design keeps it. */
function designOf(authored: Json, patch: Patch): FileImportDesign | string {
  const step = patch.step && rowStepOf(authored, patch.entity, patch.step);
  if (patch.step && !step)
    return 'Choose a step this record type offers for a new record.';
  const labels = new Map(
    columnsIn(authored, patch.entity, step || undefined).map((c) => [
      c.column,
      c.label,
    ]),
  );
  const names = namesOf(patch, labels);
  if (typeof names === 'string') return names;
  const months = new Set(patch.months);
  if ([...months].some((column) => !patch.columns?.includes(column)))
    return 'A date that stands for its month is one of the named columns.';
  if (patch.mustTotal && !patch.totals?.length)
    return 'Choose the column whose total has to be typed.';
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
    ...(step && { step: { operationId: step.operationId } }),
  };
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
  const step =
    (patch.step && rowStepOf(parts, patch.entity, patch.step)) || undefined;
  const why = refusalIn(parts, patch.entity, step);
  if (why)
    return refuse(
      `The list of “${type}” cannot take a file of records, because ${why}.`,
    );
  const design = designOf(parts, patch);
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
  const problem = designProblemIn(parts, next);
  if (problem) return refuse(problem);
  return keep(
    authored,
    named ? all.map((one) => (one === named ? next : one)) : [...all, next],
  );
}
function keep(authored: Json, all: readonly FileImportDeclaration[]): null {
  if (all.length) authored.fileImports = all;
  else delete authored.fileImports;
  return null;
}
