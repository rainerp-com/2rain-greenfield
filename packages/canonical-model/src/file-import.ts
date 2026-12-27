import { z } from 'zod';

import { canShowChanges } from './change-history.js';
import { active, rows, target, type Json } from './record-fact.js';
import { recordReadQuery } from './record-read-query.js';

/**
 * IMPORT-FILE-1: the record types whose list takes a file of records. A type
 * that is not named here has no such page and compiles to the bytes it had.
 */

/** A lower runtime does not know the key and would show no page. */
export const FILE_IMPORT_OPERATION_READER = 271;
export const MAX_FILE_IMPORTS = 128;

export const fileImportSchemas = (id: z.ZodType<string>) => ({
  fileImports: z
    .array(z.strictObject({ entityId: id }))
    .min(1)
    .max(MAX_FILE_IMPORTS)
    .refine(
      (all) => new Set(all.map((one) => one.entityId)).size === all.length,
      'fileImports: one entry per record type',
    )
    .optional(),
});

export const fileImportsOf = (def: unknown): readonly string[] =>
  rows(def, 'fileImports').map((row) => String(row.entityId));
export const declaresFileImport = (def: unknown): boolean =>
  fileImportsOf(def).length > 0;

const local = (entityId: string) => entityId.split(':entity.')[1] ?? '';

/** The built-in lists people keep: customers and suppliers, items, places.
 * Every other built-in type is a paper, stock or the books. */
const BUILT_IN_LISTS: ReadonlySet<string> = new Set([
  'party',
  'item',
  'location',
]);

/** The declarations whose own record type bills, posts, counts or moves. */
const BOOKED_SECTIONS = [
  'openItems',
  'openItemPostings',
  'openItemApplications',
  'openItemCarryIns',
  'postingRules',
  'documentTaxes',
  'documentMatches',
] as const;
const BOOKED_ACTIONS = [
  'documentPosting',
  'openItem',
  'openItemApplication',
  'lineStock',
  'stockCost',
  'custody',
  'progress',
] as const;

const PAPER =
  'its records are issued, signed, posted or counted, and a file never does that. Bring the names in from a file, and make each paper by hand';

/** Null: a file can make these records. Otherwise why not, as part of a
 * sentence ("..., because it has no list of its own"). */
export function fileImportRefusal(
  def: unknown,
  entityId: string,
): string | null {
  const entity = rows(def, 'entities').find((e) => e.entityId === entityId);
  if (!active(entity)) return 'it is not in use';
  if (
    rows(def, 'relations').some(
      (r) =>
        active(r) &&
        r.ownership === 'parentScopedChild' &&
        target(r.sourceEntity) === entityId,
    )
  )
    return 'its records are lines of another record';
  const name = local(entityId);
  if (!name.startsWith('custom_') && !BUILT_IN_LISTS.has(name)) return PAPER;
  const own = (row: Json) =>
    row.entityId === entityId || target(row.entity) === entityId;
  const actions = rows(def, 'operations').filter(
    (op) =>
      active(op) &&
      target((op.effect as Json | undefined)?.entity) === entityId,
  );
  if (
    BOOKED_SECTIONS.some((section) => rows(def, section).some(own)) ||
    // STAGE-BILLS-1: what a stage bills by the marks of its lines.
    rows(def, 'documentGenerations').some(
      (row) => row.rules !== undefined && row.sourceEntityId === entityId,
    ) ||
    actions.some((op) =>
      BOOKED_ACTIONS.some((key) => Object.hasOwn(op, key)),
    ) ||
    ((def as Json | null)?.companyBudget !== undefined &&
      JSON.stringify((def as Json).companyBudget).includes(`"${entityId}"`)) ||
    rows(def, 'documentTemplateRevisions').some(
      (row) =>
        JSON.stringify(row).includes(`"${entityId}"`) &&
        /"kind":"signature/u.test(JSON.stringify(row)),
    )
  )
    return PAPER;
  const creates = actions.filter(
    (op) => (op.effect as Json).kind === 'createRecordEffect',
  );
  if (creates.length !== 1)
    return 'it does not have exactly one ordinary way to add a record';
  if (creates[0]!.opens !== undefined || creates[0]!.approval !== undefined)
    return 'adding one record does more than add it';
  if (
    !canShowChanges(def, entityId) ||
    !rows(def, 'surfaces').some(
      (surface) =>
        active(surface) &&
        surface.surfaceRole === 'list' &&
        rows(def, 'queries').some(
          (query) =>
            query.queryId === target(surface.dataSource) &&
            target(query.sourceEntity) === entityId,
        ),
    )
  )
    return 'it has no list and page of its own';
  return null;
}

/** What does not hold together, in words, or null. */
export function fileImportProblem(
  def: unknown,
): { readonly entityId: string; readonly message: string } | null {
  for (const entityId of fileImportsOf(def)) {
    const why = fileImportRefusal(def, entityId);
    if (why)
      return {
        entityId,
        message: `This list cannot take a file of records, because ${why}.`,
      };
  }
  return null;
}

/** Fields of the role a customer or supplier is added with, in the same step. */
export interface FileImportCompanion {
  readonly entityId: string;
  readonly relationId: string;
  readonly kindFieldId: string;
  readonly statusFieldId: string;
  readonly activeOptionId: string;
  readonly kinds: readonly {
    readonly optionId: string;
    readonly label: string;
  }[];
}
export interface BoundFileImport {
  readonly entityId: string;
  /** The type's own read right: who may see where a record came from. */
  readonly permissionId: string;
  readonly companion?: FileImportCompanion;
}

/** A person is a customer or a supplier by a role beside their name. A file of
 * them says once which it holds, and each is added with that role. */
function companionOf(def: unknown, entityId: string) {
  if (local(entityId) !== 'party') return undefined;
  const at = (kind: string, name: string) =>
    entityId.replace(':entity.party', `:${kind}.party_role${name}`);
  const role = at('entity', '');
  const relation = rows(def, 'relations').find(
    (r) => active(r) && r.relationId === at('relation', '_party'),
  );
  const field = (id: string) =>
    rows(def, 'fields').find((f) => active(f) && f.fieldId === id);
  const options = (row: Json | undefined) =>
    rows(row?.fieldType, 'options').map((option) => ({
      optionId: String(option.optionId),
      label: String(option.label),
    }));
  const kind = field(at('field', '_kind'));
  const status = options(field(at('field', '_status'))).find((option) =>
    option.optionId.endsWith('option.active'),
  );
  if (!relation || !kind || !status) return undefined;
  return {
    entityId: role,
    relationId: String(relation.relationId),
    kindFieldId: String(kind.fieldId),
    statusFieldId: at('field', '_status'),
    activeOptionId: status.optionId,
    kinds: options(kind),
  };
}

export const bindFileImports = (def: unknown): readonly BoundFileImport[] =>
  fileImportsOf(def).map((entityId) => {
    const read = recordReadQuery(
      { operations: rows(def, 'operations'), queries: rows(def, 'queries') },
      entityId,
    ) as Json | undefined;
    const companion = companionOf(def, entityId);
    return {
      entityId,
      permissionId: target(read?.permission),
      ...(companion && { companion }),
    };
  });

/** The declaration of one type in a pinned surface payload. */
export const fileImportOf = (
  surfacePayload: unknown,
  entityId: string,
): BoundFileImport | undefined =>
  (
    surfacePayload as {
      readonly fileImports?: readonly BoundFileImport[];
    } | null
  )?.fileImports?.find((one) => one.entityId === entityId);
