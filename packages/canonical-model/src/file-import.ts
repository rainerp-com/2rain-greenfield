import { z } from 'zod';

import { canShowChanges } from './change-history.js';
import { active, rows, target, type Json } from './record-fact.js';
import { recordReadQuery } from './record-read-query.js';
import { isCompanyEntity } from './role-choices.js';
import { ASKED, rowStepOf, type RowStep } from './row-step.js';
import { rowsTakenOf, type RowsTaken } from './rows-taken.js';

/**
 * IMPORT-FILE-1: the record types whose list takes a file of records. A type
 * that is not named here has no such page and compiles to the bytes it had.
 */

/** A lower runtime does not know the key and would show no page. */
export const FILE_IMPORT_OPERATION_READER = 271;
export const MAX_FILE_IMPORTS = 128;

/** A runtime below it would read the rows and leave out what was asked. */
export const FILE_IMPORT_DESIGN_OPERATION_READER = 276;
/** EXCEL-IN-1: a runtime below it would make a record of every row, or refuse a
 * name that the company said may be made. */
export const FILE_IMPORT_LINES_OPERATION_READER = 290;
/** BOOKS-IN-1: a runtime below it would leave out what every record has, take
 * two columns for one, or make a record with its lines and not do its step. */
export const FILE_IMPORT_ENTRIES_OPERATION_READER = 291;
/** BOOKS-IN-1, part 2: a runtime below it would take a list of balances for
 * journals somebody posts, or an account for a new company. */
export const FILE_IMPORT_MOVING_OPERATION_READER = 292;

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
  readonly step?:
    | {
        readonly operationId: string;
        /** Which one, where the operation has several (`RowStep.byKind`). */
        readonly kind?: string | undefined;
      }
    | undefined;
  /** EXCEL-IN-1: rows that agree in `same` are one record, and each of them one
   * line of this kind. A column is then the record's or the line's own. */
  readonly lines?: { readonly entityId: string } | undefined;
  /** BOOKS-IN-1: what every record of the page has, without a column. */
  readonly fixed?:
    readonly { readonly column: string; readonly value: string }[] | undefined;
  /** An amount whose choice is said by where it stands: a column for each
   * choice (Debit, Credit), or one amount whose sign says it. */
  readonly sides?:
    { readonly amount: string; readonly side: string } | undefined;
  /** What becomes of a name no record has: without a word here its row is
   * refused; `make` makes that record, with its name alone. */
  readonly links?:
    | readonly { readonly column: string; readonly missing: 'make' }[]
    | undefined;
}
export interface FileImportDeclaration extends FileImportDesign {
  readonly entityId: string;
  /** A type may have several pages. The first from before IMPORT-BOOKS-1 has no
   * ID of its own and goes by its type's. */
  readonly id?: string | undefined;
}
export const importIdOf = (one: {
  readonly entityId: string;
  readonly id?: string | undefined;
}): string => one.id ?? one.entityId;
export const FILE_IMPORT_WORDS = Object.freeze({ title: 80, button: 60 });

const columnId = z.string().min(1).max(256);
const words = (most: number) =>
  z
    .string()
    .min(1)
    .max(most)
    .refine((text) => text.trim() === text, 'no spaces at the ends');
/** What a company says of one page, without whose it is: the bytes a change
 * that brings a page of its own holds, written when it was drafted. */
export const fileImportDesignShape = (id: z.ZodType<string>) => ({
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
  step: z
    .strictObject({
      operationId: id,
      kind: z
        .string()
        .regex(/^[a-z][A-Za-z]{0,39}$/u)
        .optional(),
    })
    .optional(),
  lines: z.strictObject({ entityId: id }).optional(),
  fixed: z
    .array(
      z.strictObject({ column: columnId, value: z.string().min(1).max(256) }),
    )
    .min(1)
    .max(12)
    .optional(),
  sides: z.strictObject({ amount: columnId, side: columnId }).optional(),
  links: z
    .array(z.strictObject({ column: columnId, missing: z.literal('make') }))
    .min(1)
    .max(12)
    .optional(),
});
export const fileImportSchemas = (id: z.ZodType<string>) => ({
  fileImports: z
    .array(
      z.strictObject({
        entityId: id,
        id: id.optional(),
        ...fileImportDesignShape(id),
      }),
    )
    .min(1)
    .max(MAX_FILE_IMPORTS)
    .refine(
      (all) =>
        new Set(all.map((one) => one.id ?? one.entityId)).size === all.length,
      'fileImports: each entry has an ID of its own',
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
/** Whether rows become lines, or names nobody has become records. */
export const declaresFileImportLines = (def: unknown): boolean =>
  rows(def, 'fileImports').some(
    (row) => row.lines !== undefined || row.links !== undefined,
  );
/** Whether a page asks what only BOOKS-IN-1 knows. */
export const declaresFileImportEntries = (def: unknown): boolean =>
  rows(def, 'fileImports').some(
    (row) =>
      row.fixed !== undefined ||
      row.sides !== undefined ||
      (row.lines !== undefined && row.step !== undefined),
  );
/** Whether a page brings in balances or accounts. */
export const declaresFileImportMoving = (def: unknown): boolean =>
  rows(def, 'fileImports').some(
    (row) =>
      (row.step as Json | undefined)?.kind !== undefined ||
      isCompanyEntity(String(row.entityId)),
  );
export const fileImportsOf = (def: unknown): readonly string[] => [
  ...new Set(rows(def, 'fileImports').map((row) => String(row.entityId))),
];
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
  'gatheredCost',
  'custody',
  'progress',
] as const;

/** The parts of a design a type's rows are judged by, for one type at a time.
 * One walk of the design serves every type and every entry: a change is applied
 * in a sandbox with a limit, and a design has hundreds of types. */
export type TypeDesigns = (entityId: string) => Json;
export function typeDesigns(def: unknown): TypeDesigns {
  const found = new Map<string, Record<string, Json[]>>();
  const add = (entityId: string, section: string, row: Json) => {
    if (!entityId) return;
    const own = found.get(entityId) ?? {};
    found.set(entityId, own);
    (own[section] ??= []).push(row);
  };
  const entities = rows(def, 'entities');
  const labels = new Map(entities.map((e) => [String(e.entityId), e]));
  for (const row of entities) add(String(row.entityId), 'entities', row);
  const ofField = new Map<string, string>();
  for (const row of rows(def, 'fields')) {
    ofField.set(String(row.fieldId), target(row.entity));
    add(target(row.entity), 'fields', row);
  }
  for (const row of rows(def, 'relations')) {
    const from = target(row.sourceEntity);
    add(from, 'relations', row);
    const to = labels.get(target(row.targetEntity));
    if (to && target(row.targetEntity) !== from) add(from, 'entities', to);
  }
  const ofQuery = new Map<string, string>();
  for (const row of rows(def, 'queries')) {
    ofQuery.set(String(row.queryId), target(row.sourceEntity));
    add(target(row.sourceEntity), 'queries', row);
  }
  for (const row of rows(def, 'surfaces'))
    add(ofQuery.get(target(row.dataSource)) ?? '', 'surfaces', row);
  const ofTransition = new Map<string, string>();
  for (const row of rows(def, 'stateMachines')) {
    add(target(row.entity), 'stateMachines', row);
    for (const transition of rows(row, 'transitions'))
      ofTransition.set(String(transition.transitionId), target(row.entity));
  }
  for (const row of rows(def, 'operations')) {
    const effect = row.effect as Json | undefined;
    const back = ofQuery.get(target(row.readBack)) ?? '';
    add(
      target(effect?.entity) ||
        (ofTransition.get(target(effect?.transition)) ??
          // An engine's own operation says itself which type it posts.
          String(
            (
              (row.documentPosting as Json | undefined)?.header as
                Json | undefined
            )?.entity ?? '',
          )) ||
        // One that acts on the company itself: the record it is read back by.
        (isCompanyEntity(back) ? back : ''),
      'operations',
      row,
    );
  }
  for (const section of WORKED_OUT)
    for (const row of rows(def, section))
      add(ofField.get(String(row.fieldId)) ?? '', section, row);
  for (const section of BOOKED_SECTIONS)
    for (const row of rows(def, section)) {
      const own = [
        ...new Set(
          [
            row.entityId,
            target(row.entity),
            row.openItemEntityId,
            row.sourceTypeId,
            row.sourceEntityId,
          ].filter((id) => typeof id === 'string' && id !== ''),
        ),
      ] as string[];
      for (const id of own) add(id, section, row);
    }
  // SCAN-1: whether its new records can bring a code.
  for (const row of rows(def, 'recordCodes'))
    add(String(row.entityId), 'recordCodes', row);
  for (const row of rows(def, 'documentGenerations'))
    add(String(row.sourceEntityId), 'documentGenerations', row);
  for (const row of rows(def, 'documentTemplateRevisions')) {
    const text = JSON.stringify(row);
    if (/"kind":"signature/u.test(text))
      for (const id of new Set(
        [...text.matchAll(/"([^"\\]*:entity\.[^"\\]+)"/gu)].map((m) => m[1]!),
      ))
        add(id, 'signedPapers', row);
  }
  const taken = rowsTakenOf(def);
  const children = new Map<string, Json[]>();
  for (const row of rows(def, 'relations'))
    if (active(row) && row.ownership === 'parentScopedChild') {
      const to = target(row.targetEntity);
      children.set(to, [...(children.get(to) ?? []), row]);
    }
  const kindsOf = (entityId: string): readonly LineKind[] =>
    (children.get(entityId) ?? []).flatMap((link) => {
      const line = target(link.sourceEntity);
      const own = found.get(line) ?? {};
      const entity = own.entities?.find((e) => e.entityId === line);
      const creates = (own.operations ?? []).filter(
        (op) =>
          active(op) &&
          (op.effect as Json).kind === 'createRecordEffect' &&
          op.opens === undefined &&
          op.approval === undefined,
      );
      return active(entity) && creates.length === 1
        ? [
            {
              entityId: line,
              label: String(entity.label),
              relationId: String(link.relationId),
              columns: columnsIn(own, line).filter(
                ({ column }) => column !== link.relationId,
              ),
            },
          ]
        : [];
    });
  return (entityId) => ({
    ...found.get(entityId),
    ...(children.has(entityId) && { lineKinds: () => kindsOf(entityId) }),
    // What an engine says of the rows of this type, where none of its steps
    // follows on them.
    ...(taken.has(entityId) && { rowsTaken: taken.get(entityId) }),
  });
}
/** EXCEL-IN-1: a kind of lines a record of this type has, and what a row may
 * say of one. */
export interface LineKind {
  readonly entityId: string;
  readonly label: string;
  /** The link from such a line to its record. */
  readonly relationId: string;
  readonly columns: readonly FileImportColumnChoice[];
}
/** The kinds a page may have; with a step, those it acts on, without what it
 * writes itself. */
export const lineKindsIn = (def: Json, step?: RowStep): readonly LineKind[] =>
  (
    (def.lineKinds as (() => readonly LineKind[]) | undefined)?.() ?? []
  ).flatMap((kind) =>
    (step?.asks.length && !step.lines) ||
    (step?.lines && step.lines !== kind.relationId)
      ? []
      : [
          {
            ...kind,
            columns: kind.columns.filter(
              ({ column }) => !step?.writes.includes(column),
            ),
          },
        ],
  );
const takenIn = (def: Json) => def.rowsTaken as RowsTaken | undefined;
/** The page an engine would start with for rows of this type, if one has any:
 * the one of the step that follows, or of the type itself. */
export const startingPage = (
  def: Json,
  step?: RowStep,
): FileImportDesign | null =>
  (step ? step.starts : takenIn(def)?.starts)?.() ?? null;
const WORKED_OUT = [
  'calculatedDisplayFields',
  'derivedDecimals',
  'derivedTotals',
  'rollups',
] as const;

const PAPER =
  'its records are issued, signed, posted or counted, and a file never does that. Bring the names in from a file, and make each paper by hand';

/** Null: a file can make these records. Otherwise why not, as part of a
 * sentence ("..., because it has no list of its own"). */
export const fileImportRefusal = (
  def: unknown,
  entityId: string,
  step?: RowStep,
): string | null => refusalIn(typeDesigns(def)(entityId), entityId, step);

/**
 * The door between a list and rows from outside. A type that is issued, posted
 * or counted opens only with a step that the engine which books it offers for
 * its new records (`rowStepsOf`), never with another step; nothing here goes by
 * the name of a type or an engine.
 */
export function refusalIn(
  def: Json,
  entityId: string,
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
  if (
    !name.startsWith('custom_') &&
    !BUILT_IN_LISTS.has(name) &&
    !step?.builtIn
  )
    return PAPER;
  const own = (row: Json) =>
    row.entityId === entityId || target(row.entity) === entityId;
  if (
    step &&
    !rowStepOf(
      def,
      entityId,
      step.operationId,
      step.byKind ? step.kind : undefined,
    )
  )
    return 'the chosen step is not offered for its new records';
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
  // An act on the company makes no record of the type.
  if (!step?.act && creates.length !== 1)
    return 'it does not have exactly one ordinary way to add a record';
  if (
    !step?.act &&
    (creates[0]!.opens !== undefined || creates[0]!.approval !== undefined)
  )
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

/** What does not hold together, in words, or null. A new change is asked this
 * when it is drafted (`only`: the types it names). */
export function fileImportProblem(
  def: unknown,
  only?: ReadonlySet<string>,
): { readonly entityId: string; readonly message: string } | null {
  const designs = typeDesigns(def);
  for (const one of fileImportDeclarations(def)) {
    if (only && !only.has(one.entityId)) continue;
    const message = entryProblem(designs(one.entityId), one);
    if (message) return { entityId: one.entityId, message };
  }
  return null;
}
/** What stops a release. A page with a step does not: what its entry of the
 * catalogue asks may change after the company published it, and then the page is
 * idle, never the company's next change (`pinnedRowStep`, `stepStands`). */
export function fileImportStops(
  def: unknown,
): { readonly entityId: string; readonly message: string } | null {
  const designs = typeDesigns(def);
  for (const one of fileImportDeclarations(def)) {
    const message =
      one.step === undefined && entryProblem(designs(one.entityId), one);
    if (message) return { entityId: one.entityId, message };
  }
  return null;
}
function entryProblem(design: Json, one: FileImportDeclaration): string | null {
  const why = refusalIn(design, one.entityId, stepOf(design, one));
  return why
    ? `This list cannot take a file of records, because ${why}.`
    : designProblemIn(design, one);
}
/** Why a page of the design does nothing now, or null. */
export const pageIdle = (
  design: Json,
  one: FileImportDeclaration,
): string | null => (one.step ? entryProblem(design, one) : null);

/** Whether a page still says all its step needs: each ask has its column, and
 * a row that posts is known again by the step's own key. */
export function stepStands(page: FileImportDesign, step: RowStep): boolean {
  const columns = page.columns?.map(({ column }) => column);
  return (
    (page.columns ?? []).every(
      ({ column }) =>
        !column.startsWith(ASKED) ||
        step.asks.some((ask) => ask.column === column),
    ) &&
    step.asks.every(
      (ask) => ask.optional || !columns || columns.includes(ask.column),
    ) &&
    (!step.posts ||
      (page.same !== undefined &&
        page.same.then === 'refuse' &&
        step.key.every((column) => page.same!.columns.includes(column))))
  );
}

const stepOf = (def: Json, one: FileImportDeclaration) =>
  one.step && rowStepOf(def, one.entityId, one.step.operationId, one.step.kind);

/** A column a row may have: a field or link the ordinary form fills, or what
 * the step asks. What the step writes itself is none. */
export interface FileImportColumnChoice {
  readonly column: string;
  readonly label: string;
  /** A field's own kind; `link`. */
  readonly kind: string;
  readonly required: boolean;
  readonly linkTo?: string;
  /** An amount: the field of the record that holds its currency. */
  readonly currencyFieldId?: string;
  /** The choices of a list. */
  readonly options?: readonly {
    readonly optionId: string;
    readonly label: string;
  }[];
}
export const fileImportColumns = (
  def: unknown,
  entityId: string,
  step?: RowStep,
): readonly FileImportColumnChoice[] =>
  columnsIn(typeDesigns(def)(entityId), entityId, step);
export function columnsIn(
  def: Json,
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
    ...WORKED_OUT.flatMap((key) => rows(def, key)).map((row) =>
      String(row.fieldId),
    ),
  ]);
  const amounts = rows(
    rows(def, 'entities').find((e) => e.entityId === entityId)?.reportSource,
    'amounts',
  );
  const currencyOf = (fieldId: string) => {
    const said = amounts.find((one) => one.fieldId === fieldId)?.currency as
      Json | undefined;
    return said?.kind === 'stored' && !said.via
      ? { currencyFieldId: String(said.fieldId) }
      : {};
  };
  const asked = (step?.asks ?? []).map((ask) => ({
    column: ask.column,
    label: ask.label,
    kind: ask.kind,
    required: ask.optional !== true,
    ...(ask.currencyFieldId && { currencyFieldId: ask.currencyFieldId }),
    ...(ask.options && { options: ask.options }),
  }));
  // An act on the company makes no record, so none of its fields is filled in.
  if (step?.act) return asked;
  return [
    ...asked,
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
        ...currencyOf(String(f.fieldId)),
        ...((f.fieldType as Json).kind === 'enumFieldType' && {
          options: rows(f.fieldType, 'options').map((option) => ({
            optionId: String(option.optionId),
            label: String(option.label),
          })),
        }),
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
export const fileImportDesignProblem = (
  def: unknown,
  one: FileImportDeclaration,
): string | null => designProblemIn(typeDesigns(def)(one.entityId), one);
export function designProblemIn(
  def: Json,
  one: FileImportDeclaration,
): string | null {
  const step = stepOf(def, one);
  if (one.step && !step)
    return 'Choose a step this record type offers for a new record.';
  const lines =
    one.lines &&
    lineKindsIn(def, step).find(
      ({ entityId }) => entityId === one.lines!.entityId,
    );
  if (one.lines && step?.asks.length && !step.lines)
    return 'This step asks something of each record that rows which are its lines do not say. Choose another step, or leave the lines out.';
  if (one.lines && !lines)
    return step?.lines
      ? 'This step acts on another kind of lines of the record. Choose that one.'
      : 'Choose a kind of lines that a record of this type has.';
  if (step?.lines && !one.lines)
    return 'This step acts on a record with its lines: say that rows which are the same are one record, and which lines they are.';
  const choices = new Map(
    [
      ...columnsIn(def, one.entityId, step),
      ...(lines?.columns ?? []).map((c) => ({
        ...c,
        label: `${lines!.label}: ${c.label}`,
      })),
    ].map((c) => [c.column, c]),
  );
  const named = one.columns?.map(({ column }) => column);
  const labels = (one.columns ?? []).map(({ column, label }) =>
    (label ?? choices.get(column)?.label ?? '').trim().toLowerCase(),
  );
  const fixed = new Map(one.fixed?.map(({ column, value }) => [column, value]));
  const has = (column: string) =>
    choices.has(column) &&
    !fixed.has(column) &&
    (!named || named.includes(column));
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
        !fixed.has(c.column) &&
        // Said once for all rows, beside the amounts.
        !named.some(
          (column) =>
            choices.get(column)?.currencyFieldId === c.column ||
            step?.amounts?.some(
              (one) =>
                one.fieldId === column && one.currencyFieldId === c.column,
            ),
        ),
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
    const odd = one.same.columns.find((column) => !has(column));
    if (odd !== undefined)
      return `What makes two rows the same is one of the columns; ${label(odd)} is none.`;
    if (new Set(one.same.columns).size !== one.same.columns.length)
      return 'Each column that makes two rows the same is named once.';
    if (one.same.then === 'replace') {
      if (step)
        return 'A record that did a step is not replaced by a row: leave the step out, or let the row be refused.';
      if (!editOf(def, one.entityId))
        return 'A row can replace a record only where a person can edit one.';
    }
  }
  for (const [column, value] of fixed) {
    const choice = choices.get(column);
    if (!choice || named?.includes(column) || fixed.size !== one.fixed!.length)
      return `What every record has is said once and is no column: ${label(column)}.`;
    if (
      choice.kind === 'enumFieldType'
        ? !choice.options!.some(({ optionId }) => optionId === value)
        : choice.kind !== 'textFieldType'
    )
      return `Every record can have the same text or the same choice of a list; ${label(column)} has no “${value}”.`;
  }
  if (one.sides) {
    const { amount, side } = one.sides;
    const two = choices.get(side)?.options?.length === 2;
    if (
      !has(amount) ||
      !has(side) ||
      !NUMBERS.has(choices.get(amount)!.kind) ||
      !two ||
      one.across !== undefined ||
      lines?.columns.some(({ column }) => column === amount) !==
        lines?.columns.some(({ column }) => column === side)
    )
      return `Two columns can stand for one amount where a list of exactly two choices says which it is, both on the same record: ${label(amount)} and ${label(side)}.`;
  }
  if (one.lines) {
    if (one.across !== undefined)
      return 'Rows that are lines of one record have no column for each month or choice.';
    if (!one.same)
      return 'Say by which columns rows belong to one record: those are the ones that make two rows the same.';
    if (one.same.then === 'replace')
      return 'A row cannot replace a record that has lines: let the row be refused.';
    const own = new Set(lines!.columns.map(({ column }) => column));
    const odd = one.same.columns.find((column) => own.has(column));
    if (odd !== undefined)
      return `Rows belong to one record by what the record says; ${label(odd)} is on its lines.`;
    if (one.links?.length)
      return 'Where rows are lines of one record, a name that no record has is always refused: leave out that a missing record may be made.';
  }
  for (const { column } of one.links ?? []) {
    if (!has(column) || choices.get(column)!.kind !== 'link')
      return `Only a link can make the record that is missing; ${label(column)} is none.`;
    if (step)
      return 'Where a step follows, a name that no record has is always refused.';
  }
  // Without it, the same list with another heading would be new records.
  if (step?.posts) {
    const key = [...new Set([...step.key, ...(one.same?.columns ?? [])])];
    if (!one.same || key.length !== one.same.columns.length)
      return `Each record is posted, so a row has to be known again when the list comes a second time: say that rows are the same when ${step.key.length ? `${step.key.map(label).join(' and ')} ${step.key.length === 1 ? 'agrees' : 'agree'}` : 'the columns agree that name one record'}.`;
  }
  if (takenIn(def)?.readAsFigures && !one.same)
    return 'Its rows are read as figures, and two rows for one place would be read as none: say which columns make two rows the same.';
  return null;
}
/** The type's own ordinary Edit. */
export const editOf = (def: Json, entityId: string): Json | undefined => {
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
/** One column as the page shows it, in the company's order and words. One the
 * step asks for has no word here unless the company or its change wrote it. */
export interface BoundFileImportColumn {
  readonly column: string;
  readonly label?: string | undefined;
  readonly month?: true;
}
export interface BoundFileImport extends Omit<FileImportDesign, 'columns'> {
  readonly entityId: string;
  readonly id?: string | undefined;
  readonly columns?: readonly BoundFileImportColumn[];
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
  bindWith(typeDesigns(def), def);
const bindWith = (
  designs: TypeDesigns,
  def: unknown,
): readonly BoundFileImport[] =>
  fileImportDeclarations(def).map((one) => {
    const { entityId, columns, ...design } = one;
    const own = designs(entityId);
    const labels = new Map(
      [
        ...columnsIn(own, entityId),
        ...(one.lines
          ? (lineKindsIn(own, stepOf(own, one)).find(
              (kind) => kind.entityId === one.lines!.entityId,
            )?.columns ?? [])
          : []),
      ].map((c) => [c.column, c.label]),
    );
    const read = recordReadQuery(
      { operations: rows(own, 'operations'), queries: rows(own, 'queries') },
      entityId,
    ) as Json | undefined;
    const companion = companionOf(def, entityId);
    return {
      entityId,
      permissionId: target(read?.permission),
      ...(companion && { companion }),
      ...design,
      ...(columns && {
        columns: columns.map(({ column, label, month }) => {
          const name = label ?? labels.get(column);
          return {
            column,
            ...(name !== undefined && { label: name }),
            ...(month && { month }),
          };
        }),
      }),
    };
  });

/** The entries of one type in a pinned surface payload, in their order. */
export const fileImportsFor = (
  surfacePayload: unknown,
  entityId: string,
): readonly BoundFileImport[] =>
  (
    surfacePayload as {
      readonly fileImports?: readonly BoundFileImport[];
    } | null
  )?.fileImports?.filter((one) => one.entityId === entityId) ?? [];
/** One entry: the one of this ID, or a type's first. */
export const fileImportOf = (
  surfacePayload: unknown,
  entityId: string,
  id?: string,
): BoundFileImport | undefined => {
  const all = fileImportsFor(surfacePayload, entityId);
  return id === undefined ? all[0] : all.find((one) => importIdOf(one) === id);
};
