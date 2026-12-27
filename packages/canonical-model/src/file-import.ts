import { z } from 'zod';

import { canShowChanges } from './change-history.js';
import { active, rows, target, type Json } from './record-fact.js';
import { recordReadQuery } from './record-read-query.js';
import { ASKED, rowStepOf, type RowStep } from './row-step.js';

/**
 * IMPORT-FILE-1: the record types whose list takes a file of records. A type
 * that is not named here has no such page and compiles to the bytes it had.
 */

/** A lower runtime does not know the key and would show no page. */
export const FILE_IMPORT_OPERATION_READER = 271;
export const MAX_FILE_IMPORTS = 128;

/** A runtime below it would read the rows and leave out what was asked. */
export const FILE_IMPORT_DESIGN_OPERATION_READER = 272;

/**
 * IMPORT-BOOKS-1: what a company says of the rows, each only when it says it.
 * A column is a field or a link of the record type, or what the step asks for
 * (`asked.number`).
 */
export interface FileImportDesign {
  /** The words of the link, the page and the button. */
  readonly title?: string | undefined;
  readonly button?: string | undefined;
  /** Which columns, in this order; rows without headings are read so. */
  readonly columns?:
    | readonly {
        readonly column: string;
        readonly label?: string | undefined;
        /** A date that stands for its whole month. */
        readonly month?: true | undefined;
      }[]
    | undefined;
  /** The headings are values of this column: one column for each month. */
  readonly across?: string | undefined;
  /** The columns whose sum a person types; rows that do not add up stay out. */
  readonly totals?:
    | readonly {
        readonly column: string;
        readonly must?: true | undefined;
      }[]
    | undefined;
  /** What makes a row the same as a record that is there. */
  readonly same?:
    | {
        readonly columns: readonly string[];
        readonly then: 'refuse' | 'replace';
      }
    | undefined;
  /** The one entry of the step catalogue that runs on each record made. */
  readonly step?: { readonly operationId: string } | undefined;
}
export interface FileImportDeclaration extends FileImportDesign {
  readonly entityId: string;
}
export const FILE_IMPORT_WORDS = Object.freeze({ title: 80, button: 60 });

const columnId = z.string().min(1).max(256);
const words = (most: number) =>
  z
    .string()
    .min(1)
    .max(most)
    .refine((text) => text.trim() === text, 'no spaces at the ends');
export const fileImportSchemas = (id: z.ZodType<string>) => ({
  fileImports: z
    .array(
      z.strictObject({
        entityId: id,
        title: words(FILE_IMPORT_WORDS.title).optional(),
        button: words(FILE_IMPORT_WORDS.button).optional(),
        columns: z
          .array(
            z.strictObject({
              column: columnId,
              label: words(80).optional(),
              month: z.literal(true).optional(),
            }),
          )
          .min(1)
          .max(40)
          .optional(),
        across: columnId.optional(),
        totals: z
          .array(
            z.strictObject({
              column: columnId,
              must: z.literal(true).optional(),
            }),
          )
          .min(1)
          .max(4)
          .optional(),
        same: z
          .strictObject({
            columns: z.array(columnId).min(1).max(4),
            then: z.enum(['refuse', 'replace']),
          })
          .optional(),
        step: z.strictObject({ operationId: id }).optional(),
      }),
    )
    .min(1)
    .max(MAX_FILE_IMPORTS)
    .refine(
      (all) => new Set(all.map((one) => one.entityId)).size === all.length,
      'fileImports: one entry per record type',
    )
    .optional(),
});

export const fileImportDeclarations = (
  def: unknown,
): readonly FileImportDeclaration[] =>
  rows(def, 'fileImports') as unknown as readonly FileImportDeclaration[];
/** Whether a design says more of its rows than that it takes a file. */
export const declaresFileImportDesign = (def: unknown): boolean =>
  rows(def, 'fileImports').some((row) => Object.keys(row).length > 1);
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
  /** Types that post are offered only with a step that posts them. */
  step?: RowStep,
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
    !step?.posts &&
    (BOOKED_SECTIONS.some((section) => rows(def, section).some(own)) ||
      // STAGE-BILLS-1: what a stage bills by the marks of its lines.
      rows(def, 'documentGenerations').some(
        (row) => row.rules !== undefined && row.sourceEntityId === entityId,
      ) ||
      actions.some((op) =>
        BOOKED_ACTIONS.some((key) => Object.hasOwn(op, key)),
      ) ||
      rows(def, 'documentTemplateRevisions').some(
        (row) =>
          JSON.stringify(row).includes(`"${entityId}"`) &&
          /"kind":"signature/u.test(JSON.stringify(row)),
      ))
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
  for (const one of fileImportDeclarations(def)) {
    const { entityId } = one;
    const why = fileImportRefusal(def, entityId, stepOf(def, one));
    const problem = why
      ? `This list cannot take a file of records, because ${why}.`
      : fileImportDesignProblem(def, one);
    if (problem) return { entityId, message: problem };
  }
  return null;
}

const stepOf = (def: unknown, one: FileImportDeclaration) =>
  one.step && rowStepOf(def, one.entityId, one.step.operationId);

/** A column a row may have: a field or link the ordinary form fills, or what
 * the step asks. What the step writes itself is none. */
export interface FileImportColumnChoice {
  readonly column: string;
  readonly label: string;
  /** A field's own kind; `link`. */
  readonly kind: string;
  readonly required: boolean;
  readonly linkTo?: string;
}
export function fileImportColumns(
  def: unknown,
  entityId: string,
  step?: RowStep,
): readonly FileImportColumnChoice[] {
  const own = (row: Json, key: string) =>
    active(row) && target(row[key]) === entityId;
  const machine = rows(def, 'stateMachines').filter((m) => own(m, 'entity'));
  const links = rows(def, 'relations').filter((r) => own(r, 'sourceEntity'));
  const labelOf = links.length ? linkLabels(def) : () => '';
  const written = new Set<string>([
    ...(step?.writes ?? []),
    ...machine.flatMap((m) => {
      const field = m.stateField as Json | undefined;
      const [namespace, name] = String(m.machineId).split(':');
      return [
        String(field?.fieldId ?? field?.targetId ?? ''),
        `${namespace!}:derived_state_field.${name!}`,
      ];
    }),
    ...[
      'calculatedDisplayFields',
      'derivedDecimals',
      'derivedTotals',
      'rollups',
    ]
      .flatMap((key) => rows(def, key))
      .map((row) => String(row.fieldId)),
  ]);
  return [
    ...(step?.asks ?? []).map((ask) => ({
      column: ask.column,
      label: ask.label,
      kind: ask.kind,
      required: true,
    })),
    ...links
      .filter((r) => !written.has(String(r.relationId)))
      .map((r) => ({
        column: String(r.relationId),
        label: labelOf(r),
        kind: 'link',
        required: r.required === true || r.presence === 'required',
        linkTo: target(r.targetEntity),
      })),
    ...rows(def, 'fields')
      .filter(
        (f) =>
          own(f, 'entity') &&
          !written.has(String(f.fieldId)) &&
          f.numbering === undefined &&
          COLUMN_KINDS.has(String((f.fieldType as Json).kind)),
      )
      .map((f) => ({
        column: String(f.fieldId),
        label: String(f.label),
        kind: String((f.fieldType as Json).kind),
        required: f.presence === 'required',
      })),
  ];
}
const COLUMN_KINDS: ReadonlySet<string> = new Set([
  'textFieldType',
  'enumFieldType',
  'booleanFieldType',
  'dateFieldType',
  'integerFieldType',
  'exactDecimalFieldType',
  'moneyFieldType',
  'quantityFieldType',
]);
const NUMBERS: ReadonlySet<string> = new Set([
  'exactDecimalFieldType',
  'moneyFieldType',
  'quantityFieldType',
  'integerFieldType',
]);
/** The name a person gave a link stands on the pages that show it; a link no
 * page names is called by what it leads to. */
function linkLabels(def: unknown): (relation: Json) => string {
  const known = new Map<string, string>();
  const walk = (node: unknown): void => {
    if (Array.isArray(node)) return node.forEach(walk);
    if (!node || typeof node !== 'object') return;
    const row = node as Json;
    const at = row.field ?? row.fieldId;
    if (
      typeof at === 'string' &&
      at.includes(':relation.') &&
      typeof row.label === 'string' &&
      !known.has(at)
    )
      known.set(at, row.label);
    Object.values(row).forEach(walk);
  };
  walk(rows(def, 'surfaces'));
  return (relation) =>
    known.get(String(relation.relationId)) ??
    String(
      rows(def, 'entities').find(
        (e) => e.entityId === target(relation.targetEntity),
      )?.label ?? relation.relationId,
    );
}

/** What does not hold together in what a company says of its rows, or null. */
export function fileImportDesignProblem(
  def: unknown,
  one: FileImportDeclaration,
): string | null {
  const step = stepOf(def, one);
  if (one.step && !step)
    return 'Choose a step this record type offers for a new record.';
  const choices = new Map(
    fileImportColumns(def, one.entityId, step).map((c) => [c.column, c]),
  );
  const named = one.columns?.map(({ column }) => column);
  const labels = (one.columns ?? []).map(({ column, label }) =>
    (label ?? choices.get(column)?.label ?? '').trim().toLowerCase(),
  );
  const has = (column: string) =>
    choices.has(column) && (!named || named.includes(column));
  const label = (column: string) => `“${choices.get(column)?.label ?? column}”`;
  if (named?.some((column) => !choices.has(column)))
    return 'A column is not a field or a link of this record type that a person fills in, or the step writes it itself.';
  if (
    new Set(named).size !== (named?.length ?? 0) ||
    new Set(labels).size !== labels.length
  )
    return 'Each column stands there once, and no two have the same name.';
  if (named) {
    const missing = [...choices.values()].filter(
      (c) =>
        (c.required || step?.needs.includes(c.column)) &&
        !named.includes(c.column) &&
        // Said once for all rows, beside the amounts.
        !step?.asks.some((ask) => ask.currencyFieldId === c.column),
    );
    if (missing.length)
      return `Every record needs ${missing.map((c) => label(c.column)).join(', ')}: name ${missing.length === 1 ? 'that column' : 'those columns'} too.`;
  }
  const wrongMonth = one.columns?.find(
    (c) => c.month && choices.get(c.column)!.kind !== 'dateFieldType',
  );
  if (wrongMonth)
    return `Only a date can stand for its month; ${label(wrongMonth.column)} is not a date.`;
  if (one.across !== undefined) {
    const month = one.columns?.find((c) => c.column === one.across)?.month;
    const { kind } = choices.get(one.across) ?? {};
    if (!has(one.across) || !(month || kind === 'enumFieldType'))
      return 'The headings can be the months of a date that stands for its month, or the choices of a list.';
    const numbers = (named ?? []).filter((c) =>
      NUMBERS.has(choices.get(c)!.kind),
    );
    if (numbers.length !== 1)
      return 'With a column for each month or choice, exactly one column holds a number.';
  }
  const total = one.totals?.find(
    ({ column }) => !has(column) || !NUMBERS.has(choices.get(column)!.kind),
  );
  if (total)
    return `Only a column of numbers has a total; ${label(total.column)} is none.`;
  if (
    one.totals &&
    new Set(one.totals.map(({ column }) => column)).size !== one.totals.length
  )
    return 'A column has one total.';
  if (one.same) {
    const odd = one.same.columns.find(
      (column) => !has(column) || column.startsWith(ASKED),
    );
    if (odd !== undefined)
      return `What makes two rows the same is one of the columns that a record keeps; ${label(odd)} is none.`;
    if (new Set(one.same.columns).size !== one.same.columns.length)
      return 'Each column that makes two rows the same is named once.';
    if (one.same.then === 'replace') {
      if (step)
        return 'A record that did a step is not replaced by a row: leave the step out, or refuse the row.';
      if (!editOf(def, one.entityId))
        return 'A row can replace a record only where a person can edit one.';
    }
  }
  return null;
}
/** The type's own ordinary Edit. */
export const editOf = (def: unknown, entityId: string): Json | undefined => {
  const found = rows(def, 'operations').filter(
    (op) =>
      active(op) &&
      (op.effect as Json | undefined)?.kind === 'updateRecordEffect' &&
      target((op.effect as Json).entity) === entityId,
  );
  return found.length === 1 ? found[0] : undefined;
};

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
/** One column as the page shows it, in the company's order and words. */
export interface BoundFileImportColumn {
  readonly column: string;
  readonly label: string;
  readonly month?: true;
}
export interface BoundFileImport extends Omit<
  FileImportDesign,
  'columns' | 'step'
> {
  readonly entityId: string;
  readonly columns?: readonly BoundFileImportColumn[];
  readonly step?: RowStep;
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
  fileImportDeclarations(def).map((one) => {
    const { entityId, columns, step: _named, ...design } = one;
    const step = stepOf(def, one);
    const labels = new Map(
      fileImportColumns(def, entityId, step).map((c) => [c.column, c.label]),
    );
    const read = recordReadQuery(
      { operations: rows(def, 'operations'), queries: rows(def, 'queries') },
      entityId,
    ) as Json | undefined;
    const companion = companionOf(def, entityId);
    return {
      entityId,
      permissionId: target(read?.permission),
      ...(companion && { companion }),
      ...design,
      ...(columns && {
        columns: columns.map(({ column, label, month }) => ({
          column,
          label: label ?? labels.get(column)!,
          ...(month && { month }),
        })),
      }),
      ...(step && { step }),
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
