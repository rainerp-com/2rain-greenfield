/**
 * DOOR-2: which acts an app of the company may do by itself, once its owner
 * ticked and signed them. Worked out from the design alone, for every type
 * alike; what cannot be shown to be harmless is absent, and absent means that a
 * person is asked. The compiler writes the answer beside the act, and the
 * gateway and the database read that one line.
 *
 * Alone is: it makes one record, or changes some of its fields, and nothing
 * else. It can be undone, books nothing, needs no yes and sets nothing off that
 * would. Two kinds of type differ. One with stages is judged while it is in the
 * first: a person takes it further, and what works with it works from there. One
 * without stages counts at once, so only a field that nothing reads is left.
 *
 * On a record that is there an app never changes what it amounts to: no amount, and
 * nothing that could be its currency, its unit or what decides its tax. And what a
 * gate looks at before a move is the answer of a person, on a new record as well.
 */
import { z } from 'zod';

import { ownMoneyOf } from './approval-amount.js';
import {
  fieldIsWorkedWith,
  linkIsMoreThanAName,
  linkUses,
} from './link-start.js';
import { allSettableFields, fieldsWithMeaning } from './linked-step.js';
import {
  startingValueFields,
  startingValueReads,
  startingValues,
  type StartingValueDeclaration,
} from './starting-value-schema.js';
import { proposalProblem } from './workflow-rests.js';
import { actedElsewhere } from './workflow-sources.js';

type Row = Readonly<Record<string, unknown>>;
const isRow = (value: unknown): value is Row =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const rowsOf = (design: unknown, section: string): readonly Row[] => {
  const rows = isRow(design) ? design[section] : undefined;
  return Array.isArray(rows)
    ? rows.filter(isRow).filter(({ lifecycle }) => lifecycle !== 'retired')
    : [];
};
const target = (value: unknown): string =>
  isRow(value) && typeof value.targetId === 'string' ? value.targetId : '';

export interface FirstStage {
  readonly stateFieldId: string;
  readonly stateId: string;
}
export interface ReadForAct {
  readonly entityId: string;
  /** All companies share the list. */
  readonly shared: boolean;
}
export interface AloneAct {
  readonly operationId: string;
  readonly entityId: string;
  /** It makes a record; otherwise it changes one. */
  readonly makes: boolean;
  /** The only fields it may write. */
  readonly fields: readonly string[];
  /** The only links a new record may name. */
  readonly links: readonly string[];
  /** What the platform fills in on a new record, and an app never says. */
  readonly fills?: readonly string[];
  /** The numbers it gives a new record. */
  readonly numbers?: readonly string[];
  /** The types whose records it reads to work the values out. Whoever may not read
   * them all would get a wrong price in silence, so then a person is asked. */
  readonly reads: readonly ReadForAct[];
  /** Only while the record is in this stage. */
  readonly while?: FirstStage;
  /** And only while the record above it is. */
  readonly parents?: readonly (FirstStage & { readonly relationId: string })[];
  /** And only where this app made the record above it and no person changed it. */
  readonly onlyOwn?: true;
  /** Workflows that start by it; each does by itself only what is here too. */
  readonly setsOff?: readonly string[];
}

/** What an act may say of itself and still be no more than its effect. Any
 * other key is an engine, an approval or a second record. */
const PLAIN_ACT: ReadonlySet<string> = new Set([
  'confirmation',
  'effect',
  // What another act may fill in when it makes such a record: nothing of this one.
  'generationTarget',
  'kind',
  'label',
  'lifecycle',
  'module',
  'operationId',
  'permission',
  'precondition',
  'readBack',
  'schemaVersion',
  'tier',
]);
/** Sections that define, store, show or find a record and act on none. Any
 * other that names a type works with its records. */
const SHOWS_ONLY: ReadonlySet<string> = new Set([
  'assertions',
  'changeHistories',
  'createOnlyFields',
  'dateTimeFields',
  'derivedTotals',
  'documentCategories',
  'documentFields',
  'documentTemplatePointers',
  'documentTemplateRevisions',
  'entities',
  'fields',
  'fileImports',
  'firstPages',
  'logicalFields',
  'mapPlacements',
  'menuCounts',
  'modules',
  'operations',
  'ownPages',
  'permissions',
  'queries',
  'recordCodes',
  'relations',
  'roleReads',
  'rollups',
  'staffRoles',
  'stateMachines',
  'storageMappings',
  'surfaces',
  // Judged by what they set off, below.
  'workflows',
]);
/** Kept in one column, so that the database can hold each value to its field. */
const ONE_COLUMN: ReadonlySet<string> = new Set([
  'booleanFieldType',
  'dateFieldType',
  'dateTimeFieldType',
  'enumFieldType',
  'exactDecimalFieldType',
  'integerFieldType',
  'textFieldType',
  'timeFieldType',
]);
const FIGURE: ReadonlySet<string> = new Set([
  'exactDecimalFieldType',
  'integerFieldType',
  'moneyFieldType',
  'quantityFieldType',
]);
/** Words, and moments that no price goes by. */
const NO_MEASURE: ReadonlySet<string> = new Set([
  'dateFieldType',
  'dateTimeFieldType',
  'textFieldType',
  'timeFieldType',
]);
/** What works with a draft only when a person presses it, or while a person
 * fills in another record: harmless for a record in its first stage. */
const AFTER_A_PRESS: ReadonlySet<string> = new Set([
  'calculatedDisplayFields',
  'derivedDecimals',
  'documentGenerations',
  'formulaRules',
  'resolvedValues',
]);

/** The permissions of the acts an app may ask a person for: what one yes does
 * whole. The same acts as a workflow may prepare, and making a record; also of a
 * list that all companies share (contacts, items), which an app never does alone. */
export function askableActs(design: unknown): ReadonlySet<string> {
  const queries = rowsOf(design, 'queries');
  const listed = new Set(
    queries.map(({ sourceEntity }) => target(sourceEntity)),
  );
  const readBack = new Map(
    queries.map(({ queryId, sourceEntity }) => [
      String(queryId),
      target(sourceEntity),
    ]),
  );
  return new Set(
    rowsOf(design, 'operations').flatMap((operation) => {
      const effect = isRow(operation.effect) ? operation.effect : {};
      const type =
        target(effect.entity) ||
        (actedElsewhere(operation) ?? readBack.get(target(operation.readBack)));
      const may =
        effect.kind === 'createRecordEffect'
          ? Object.keys(operation).every((key) => PLAIN_ACT.has(key))
          : effect.kind !== 'archiveRecordEffect' &&
            effect.kind !== 'restoreRecordEffect' &&
            // A change that a person has to confirm (opening a closed month) is
            // theirs from the start.
            (effect.kind !== 'updateRecordEffect' ||
              operation.confirmation === 'none') &&
            proposalProblem(design, String(operation.operationId)) === null;
      return may && type && listed.has(type)
        ? [target(operation.permission)]
        : [];
    }),
  );
}

const STARTS_BY_A_RECORD: ReadonlySet<string> = new Set([
  'conditionOnRecord',
  'recordCreated',
  'scheduledOnField',
]);

/** Where a rule that fills in a value names what a person types. Whatever else
 * it names is its proof (who chose another price, from which list), and only the
 * platform writes that. */
const TYPED_FOR_A_VALUE: ReadonlySet<string> = new Set([
  'fieldId',
  'headerDateFieldId',
  'headerFieldId',
  'quantityFieldId',
  'referenceFieldId',
]);
function namedForAValue(rules: readonly Row[]): Set<string> {
  const found = new Set<string>();
  const walk = (value: unknown, key: string): void => {
    if (typeof value === 'string') {
      if (!TYPED_FOR_A_VALUE.has(key)) found.add(value);
    } else if (Array.isArray(value)) for (const one of value) walk(one, key);
    else if (isRow(value))
      for (const [below, one] of Object.entries(value)) walk(one, below);
  };
  walk(rules, '');
  return found;
}
function proofFields(design: unknown): ReadonlySet<string> {
  const rules = rowsOf(design, 'resolvedValues');
  const found = namedForAValue(rules);
  for (const { reads } of startsOf(rules))
    for (const id of reads) found.add(id);
  return found;
}
/** What these rules write on the record they are about: of a value that starts
 * from another record its own field and its evidence, of any other its proof. */
function writtenFields(rules: readonly Row[]): ReadonlySet<string> {
  const starting = startingValues(rules as readonly StartingValueDeclaration[]);
  const found = namedForAValue(
    rules.filter((rule) => !(starting as readonly unknown[]).includes(rule)),
  );
  for (const { writes } of startsOf(rules))
    for (const id of writes) found.add(id);
  return found;
}
/** What each value or link that starts from another record is written to, its
 * evidence too, and all that it may start from: the first place and those after
 * it ("where there is none, take it from ..."). */
const startsOf = (rules: readonly Row[]) =>
  startingValues(rules as readonly StartingValueDeclaration[]).map((rule) => ({
    writes: startingValueFields(rule),
    reads: startingValueReads(rule),
  }));

/** Whether a role that names these permissions reads all that the act works with.
 * The twin of the database's `program_role_selection`. */
export const readsForAct = (
  act: AloneAct,
  permissionIds: ReadonlySet<string>,
  sharedToo: boolean,
): boolean =>
  act.reads.every(
    ({ entityId, shared }) =>
      permissionIds.has(
        `${entityId.replace(':entity.', ':permission.')}_read`,
      ) &&
      (sharedToo || !shared),
  );
/** Where a design says what has to hold before somebody may act. */
const GATE = /condition|guard|eligib/iu;
/** Values that are worked out from others; a gate on one looks at those too. */
const WORKED_OUT = [
  'calculatedDisplayFields',
  'derivedDecimals',
  'derivedTotals',
  'rollups',
] as const;

/** Every ID that a gate looks at: the condition of an act or a button, a condition
 * of a move, a rule that is asked at a move. A rule that is asked when a record is
 * saved can only refuse that record; but what it reads of ANOTHER one, through a
 * link or in a total over the records that link to it, lets a colleague's next
 * record pass, so that counts too. Not what a line reads of the record it stands
 * in, nor a total over a record's own lines: that is the same draft. Where what is
 * looked at, a field or a link, starts from others, those count wherever they
 * stand: nobody may have looked at what was filled in. A form for strangers asks
 * this too, for each field and each link. */
export function gateIds(design: unknown): ReadonlySet<string> {
  const found = new Set<string>();
  const take = (value: unknown): void => {
    if (typeof value === 'string') found.add(value);
    else if (Array.isArray(value)) value.forEach(take);
    else if (isRow(value)) Object.values(value).forEach(take);
  };
  const look = (value: unknown): void => {
    if (Array.isArray(value)) value.forEach(look);
    else if (isRow(value))
      for (const [key, one] of Object.entries(value))
        if (GATE.test(key)) take(one);
        else look(one);
  };
  const operations = rowsOf(design, 'operations');
  look(operations);
  look(rowsOf(design, 'stateMachines'));
  look(rowsOf(design, 'documentGenerations'));
  const saves = new Set(
    operations.flatMap(({ effect, operationId }) =>
      isRow(effect) &&
      ['createRecordEffect', 'updateRecordEffect'].includes(String(effect.kind))
        ? [operationId]
        : [],
    ),
  );
  const worked = WORKED_OUT.flatMap((section) => rowsOf(design, section));
  const starts = startsOf(rowsOf(design, 'resolvedValues'));
  const takeStarts = (id: string): void => {
    for (const { reads, writes } of starts)
      if (writes.includes(id)) take(reads);
  };
  const toItsHeader = new Set(
    rowsOf(design, 'relations')
      .filter(({ ownership }) => ownership === 'parentScopedChild')
      .map(({ relationId }) => relationId),
  );
  /** The fields of other records that a rule reads, itself or by a value of its own
   * record that is worked out from them. */
  const takeLinked = (rule: Row): void => {
    const seen = new Set<Row>();
    const walk = (value: unknown): void => {
      if (typeof value === 'string') {
        takeStarts(value);
        for (const one of worked)
          if (one.fieldId === value && !seen.has(one)) {
            seen.add(one);
            // A total or a count over the records that link to this one: what it
            // adds up, what it counts by, its period and the link itself.
            if (
              one.relationId !== undefined &&
              !toItsHeader.has(one.relationId)
            )
              take(one);
            else walk(one);
          }
      } else if (Array.isArray(value)) value.forEach(walk);
      else if (isRow(value)) {
        const { fieldId, relationIds } = value;
        if (!Array.isArray(relationIds)) {
          Object.values(value).forEach(walk);
          return;
        }
        // Which record it reads is what the link was filled in with.
        for (const id of relationIds) takeStarts(String(id));
        if (relationIds.every((id) => toItsHeader.has(id))) walk(fieldId);
        else take(fieldId);
      }
    };
    walk(rule);
  };
  for (const rule of rowsOf(design, 'formulaRules'))
    if (Array.isArray(rule.boundOperationIds)) {
      // TOTALS-RULE-1: a limit on what others take is asked when one of them is
      // saved, so both its sides let a colleague's record pass.
      if (
        rule.taken === true ||
        rule.boundOperationIds.some((id) => !saves.has(id))
      )
        take(rule);
      else takeLinked(rule);
    }
  for (let before = -1; before !== found.size;) {
    before = found.size;
    for (const one of worked) if (found.has(String(one.fieldId))) take(one);
    for (const id of [...found]) takeStarts(id);
  }
  return found;
}

/** What works with a field, said to whoever lets a program fill it in. */
const WORKS_IN: readonly (readonly [RegExp, string])[] = [
  [/^formulaRules$/u, 'a rule of yours asks it'],
  [
    /^(?:derivedDecimals|calculatedDisplayFields|derivedTotals|rollups)$/u,
    'a figure is worked out from it',
  ],
  [/^resolvedValues$/u, 'another value starts from it'],
  [/^documentGenerations$/u, 'a button copies it into what it makes'],
  [/^workflows$/u, 'a workflow goes by it'],
  [/credit|budget|limit/iu, 'a limit goes by it'],
  [/due|term|rhythm|billing|price/iu, 'what is billed, or when, goes by it'],
];
export interface NamedField {
  readonly fieldId: string;
  readonly label: string;
  /** It is money, so a program fills it in only where it is what is counted. */
  readonly amount?: true;
  /** What works with it, in words; empty: nothing but people. */
  readonly worksWith: readonly string[];
}
/** STANDING-YES-1: the fields of a type that an owner may let a program of theirs
 * fill in, each by its name, with what works with it. Absent is what no program
 * decides whatever is signed: a tax, a currency, a unit, the stage, a number the
 * platform gives, an approval, and who sees a record. */
export function namedFields(
  design: unknown,
  entityId: string,
): readonly NamedField[] {
  const gates = gateIds(design);
  const money = new Set(
    ownMoneyOf(design as Parameters<typeof ownMoneyOf>[0], entityId).map(
      ({ id }) => id,
    ),
  );
  const names = (value: unknown, id: string) =>
    (JSON.stringify(value) ?? '').includes(`"${id}"`);
  const without = (row: Row, keys: readonly string[]) =>
    Object.fromEntries(
      Object.entries(row).filter(([key]) => !keys.includes(key)),
    );
  const said = (id: string) =>
    Object.entries(isRow(design) ? design : {})
      .filter(
        ([section, rows]) =>
          !SHOWS_ONLY.has(section) &&
          section !== 'outsideViews' &&
          Array.isArray(rows) &&
          rows.some((one) => names(one, id)),
      )
      .map(
        ([section]) =>
          WORKS_IN.find(([one]) => one.test(section))?.[1] ??
          'another part of the application works by it',
      );
  const decides = (id: string): boolean =>
    rowsOf(design, 'logicalFields').some(
      ({ fieldId, allowedValues }) =>
        fieldId === id && allowedValues !== undefined,
    ) ||
    rowsOf(design, 'documentTaxes').some((one) => names(one, id)) ||
    rowsOf(design, 'roleReads').some((one) =>
      names(without(one, ['hiddenFieldIds', 'shownFieldIds']), id),
    ) ||
    rowsOf(design, 'outsideViews').some((one) =>
      names(without(one, ['parts', 'order', 'title']), id),
    ) ||
    rowsOf(design, 'operations').some(({ changeApproval }) =>
      names(changeApproval, id),
    ) ||
    rowsOf(design, 'stateMachines').some(
      ({ stateField, transitions }) =>
        names(stateField, id) ||
        (Array.isArray(transitions) ? transitions.filter(isRow) : []).some(
          ({ approval }) => names(approval, id),
        ),
    );
  const meant = fieldsWithMeaning(design);
  const worked = new Set([
    ...proofFields(design),
    ...rowsOf(design, 'derivedDecimals').map(({ fieldId }) => String(fieldId)),
  ]);
  return rowsOf(design, 'fields').flatMap((field): NamedField[] => {
    const fieldId = String(field.fieldId);
    const kind = isRow(field.fieldType) ? String(field.fieldType.kind) : '';
    if (
      target(field.entity) !== entityId ||
      !ONE_COLUMN.has(kind === 'moneyFieldType' ? 'textFieldType' : kind) ||
      field.numbering !== undefined ||
      meant.has(fieldId) ||
      worked.has(fieldId) ||
      decides(fieldId)
    )
      return [];
    const why = fieldIsWorkedWith(design, fieldId);
    const words = new Set(said(fieldId));
    // A more exact word was found: the general one says nothing beside it.
    if (why && (!words.size || !why.startsWith('another part'))) words.add(why);
    if (gates.has(fieldId)) words.add('what may be done next asks it');
    return [
      {
        fieldId,
        label: String(field.label ?? fieldId),
        ...(money.has(fieldId) && { amount: true as const }),
        worksWith: [...words].sort(),
      },
    ];
  });
}

/** What the release says beside each act: of those that a role for an app names
 * and that the company lets it do by itself. A design without one is as it was. */
export function releasedAloneActs(
  design: unknown,
): ReadonlyMap<string, AloneAct> {
  const named = new Set(
    rowsOf(design, 'staffRoles').flatMap(
      ({ applicationPermissions, choices }) =>
        Array.isArray(choices) &&
        choices.includes('appAlone') &&
        Array.isArray(applicationPermissions)
          ? applicationPermissions.map(String)
          : [],
    ),
  );
  if (!named.size) return new Map();
  const permission = new Map(
    rowsOf(design, 'operations').map((one) => [
      String(one.operationId),
      target(one.permission),
    ]),
  );
  return new Map(
    [...aloneActs(design)].filter(([id]) =>
      named.has(permission.get(id) ?? ''),
    ),
  );
}

const canonicalId = z.string().regex(/^[a-z][a-z0-9.]*:[a-z][a-z0-9._-]*$/u);
const stage = { stateFieldId: canonicalId, stateId: canonicalId };
export const AloneActSchema = z.strictObject({
  operationId: canonicalId,
  entityId: canonicalId,
  makes: z.boolean(),
  fields: z.array(canonicalId),
  links: z.array(canonicalId),
  fills: z.array(canonicalId).min(1).optional(),
  numbers: z.array(canonicalId).min(1).optional(),
  reads: z.array(
    z.strictObject({ entityId: canonicalId, shared: z.boolean() }),
  ),
  while: z.strictObject(stage).optional(),
  parents: z
    .array(z.strictObject({ relationId: canonicalId, ...stage }))
    .min(1)
    .optional(),
  onlyOwn: z.literal(true).optional(),
  setsOff: z.array(z.string()).min(1).optional(),
});

export function aloneActs(design: unknown): ReadonlyMap<string, AloneAct> {
  const operations = rowsOf(design, 'operations');
  const fields = rowsOf(design, 'fields');
  const relations = rowsOf(design, 'relations');
  const queries = rowsOf(design, 'queries');
  const settable = new Map(
    allSettableFields(design).map(({ entityId, field }) => [
      field.fieldId,
      entityId,
    ]),
  );
  const stages = new Map(
    rowsOf(design, 'stateMachines').flatMap(
      ({ entity, initialState, stateField }) => {
        const stateFieldId = isRow(stateField) ? stateField.fieldId : undefined;
        return typeof stateFieldId === 'string'
          ? [
              [
                target(entity),
                { stateFieldId, stateId: target(initialState) },
              ] as const,
            ]
          : [];
      },
    ),
  );
  /** Types of which a record can be in its first stage again and still stand on
   * an approval that was given further on. */
  const comesBackApproved = new Set(
    rowsOf(design, 'stateMachines').flatMap(
      ({ entity, initialState, transitions }) => {
        const moves = Array.isArray(transitions)
          ? transitions.filter(isRow)
          : [];
        const first = target(initialState);
        return moves.some(({ toState }) => target(toState) === first) &&
          moves.some(
            ({ approval, fromState }) =>
              approval !== undefined && target(fromState) !== first,
          )
          ? [target(entity)]
          : [];
      },
    ),
  );
  /** TOTALS-RULE-1: the links by which a record takes from another one that has a
   * limit: saving it asks, and holds, that other record. */
  const taking = new Set(
    rowsOf(design, 'formulaRules').flatMap((rule) => {
      if (rule.taken !== true) return [];
      const said = JSON.stringify(rule);
      return ['rollups', 'derivedTotals']
        .flatMap((section) => rowsOf(design, section))
        .flatMap(({ fieldId, relationId }) =>
          said.includes(`"${String(fieldId)}"`) ? [String(relationId)] : [],
        );
    }),
  );
  const uses = linkUses(design);
  const severalColumns = new Set(
    rowsOf(design, 'dateTimeFields').map(({ fieldId }) => String(fieldId)),
  );
  const listed = new Map(
    queries.map(({ queryId, sourceEntity }) => [
      String(queryId),
      target(sourceEntity),
    ]),
  );
  const leadsTo = new Map(
    relations.map(({ relationId, targetEntity }) => [
      String(relationId),
      target(targetEntity),
    ]),
  );
  const typeOfField = new Map(
    fields.map(({ entity, fieldId }) => [String(fieldId), target(entity)]),
  );
  /** The types behind the lists, links and fields that these rules name: a price
   * stands on the rows of a list, and only its fields say so. Its own company
   * everybody reads. */
  const typesRead = (rules: readonly Row[]): readonly string[] => {
    const found = new Set<string>();
    const own = new Set<unknown>();
    const walk = (value: unknown): void => {
      if (typeof value === 'string') {
        const type =
          listed.get(value) ?? leadsTo.get(value) ?? typeOfField.get(value);
        if (type) found.add(type);
      } else if (Array.isArray(value)) value.forEach(walk);
      else if (isRow(value)) {
        own.add(value.companyEntityId);
        if (isRow(value.onlyLists)) own.add(value.onlyLists.entityId);
        Object.values(value).forEach(walk);
      }
    };
    walk(rules);
    return [...found].filter((type) => !own.has(type));
  };
  const proofs = proofFields(design);
  const sections = Object.keys(isRow(design) ? design : {});
  /** The sections that name this ID, but for those that only show it. */
  const worksWith = (() => {
    const text = new Map(
      sections
        .filter((section) => !SHOWS_ONLY.has(section))
        .map((section) => [
          section,
          JSON.stringify(rowsOf(design, section)) ?? '',
        ]),
    );
    return (id: string) =>
      [...text].flatMap(([section, all]) =>
        all.includes(`"${id}"`) ? [section] : [],
      );
  })();
  const gates = gateIds(design);
  const kindOf = ({ fieldType }: Row) =>
    isRow(fieldType) ? String(fieldType.kind) : '';
  /** Worked out by the platform: nobody types it. */
  const calculated = new Set(
    rowsOf(design, 'derivedDecimals').map(({ fieldId }) => String(fieldId)),
  );
  const above = (entityId: string) =>
    relations.filter(
      ({ ownership, sourceEntity }) =>
        ownership === 'parentScopedChild' && target(sourceEntity) === entityId,
    );
  /** The types that hold a figure, in themselves, in their lines or in the record
   * above them: there a choice or a yes-or-no may be its currency, its unit or its
   * tax, and the design does not say which. */
  const figures = new Set(
    fields
      .filter((one) => FIGURE.has(kindOf(one)))
      .map(({ entity }) => target(entity)),
  );
  for (const { ownership, sourceEntity, targetEntity } of relations)
    if (
      ownership === 'parentScopedChild' &&
      (figures.has(target(sourceEntity)) || figures.has(target(targetEntity)))
    )
      figures.add(target(sourceEntity)).add(target(targetEntity));
  /** Texts that hold one of a closed list, as a currency does. */
  const ofAList = new Set(
    rowsOf(design, 'logicalFields')
      .filter(({ allowedValues }) => allowedValues !== undefined)
      .map(({ fieldId }) => String(fieldId)),
  );
  /** Another field that is counted or paid in what this one says. */
  const saidByAField = (id: string) =>
    fields.some(
      ({ fieldId, fieldType }) =>
        fieldId !== id && JSON.stringify(fieldType)?.includes(`"${id}"`),
    );
  const ownBuilt = (id: string) => /:(?:field|entity)\.custom_/u.test(id);

  const judged = (operation: Row): AloneAct | null => {
    const effect = isRow(operation.effect) ? operation.effect : {};
    const makes = effect.kind === 'createRecordEffect';
    const entityId = target(effect.entity);
    const operationId = String(operation.operationId);
    if (
      (!makes && effect.kind !== 'updateRecordEffect') ||
      operation.tier !== 'o0' ||
      operation.confirmation !== 'none' ||
      Object.keys(operation).some((key) => !PLAIN_ACT.has(key)) ||
      Object.keys(effect).some(
        (key) => !['entity', 'kind', 'schemaVersion'].includes(key),
      )
    )
      return null;
    // A type that all companies share is nobody's to change from outside.
    const lists = queries.filter(
      ({ sourceEntity }) => target(sourceEntity) === entityId,
    );
    if (
      !lists.length ||
      lists.some(({ legalEntityScope }) => legalEntityScope === undefined)
    )
      return null;
    // A new record can be put away again.
    if (
      makes &&
      !operations.some(
        (one) =>
          isRow(one.effect) &&
          one.effect.kind === 'archiveRecordEffect' &&
          target(one.effect.entity) === entityId,
      )
    )
      return null;
    if (
      relations.some(
        ({ relationId, sourceEntity }) =>
          target(sourceEntity) === entityId && taking.has(String(relationId)),
      )
    )
      return null;
    const own = stages.get(entityId);
    const over = above(entityId);
    const parents = over.flatMap(({ relationId, targetEntity }) => {
      const stage = stages.get(target(targetEntity));
      return stage ? [{ relationId: String(relationId), ...stage }] : [];
    });
    // A line under a record without stages is as binding as that record.
    if (over.length !== parents.length) return null;
    // Or it may stand on an approval, or a total that is kept on the record above
    // is written with its line.
    if (
      (!makes && comesBackApproved.has(entityId)) ||
      over.some(
        ({ relationId, targetEntity }) =>
          comesBackApproved.has(target(targetEntity)) ||
          rowsOf(design, 'rollups').some(
            (one) =>
              one.materialize === 'stored' && one.relationId === relationId,
          ),
      )
    )
      return null;
    const draft = own !== undefined || parents.length > 0;
    const harmless = (section: string) => draft && AFTER_A_PRESS.has(section);
    if (!worksWith(entityId).every(harmless)) return null;

    const mayWrite = (field: Row): boolean => {
      const id = String(field.fieldId);
      if (
        field.numbering !== undefined ||
        severalColumns.has(id) ||
        !ONE_COLUMN.has(kindOf(field)) ||
        id === own?.stateFieldId ||
        calculated.has(id) ||
        gates.has(id) ||
        proofs.has(id)
      )
        return false;
      if (!worksWith(id).every(harmless)) return false;
      if (draft && makes) return true;
      return (
        settable.get(id) === entityId &&
        // Of a record that is there, code of ours may read any field of ours that
        // the design does not say so of; one the company added it does not know.
        ownBuilt(id) &&
        worksWith(id).length === 0 &&
        !saidByAField(id) &&
        (makes ||
          !figures.has(entityId) ||
          (NO_MEASURE.has(kindOf(field)) && !ofAList.has(id))) &&
        fieldIsWorkedWith(design, id) === null
      );
    };
    const of = fields.filter(({ entity }) => target(entity) === entityId);
    const may = of.filter(mayWrite).map(({ fieldId }) => String(fieldId));
    const links = relations
      .filter(({ sourceEntity }) => target(sourceEntity) === entityId)
      .map(({ relationId }) => String(relationId));
    const mayLink = makes
      ? links.filter(
          (id) =>
            over.some(({ relationId }) => relationId === id) ||
            // That it is linked can be what a move of the other record waits for.
            (!gates.has(id) && linkIsMoreThanAName(design, id, uses) === null),
        )
      : [];
    const must = (one: Row) =>
      one.presence === 'required' || one.required === true;
    if (
      makes
        ? of.some(
            (field) =>
              must(field) &&
              field.numbering === undefined &&
              field.fieldId !== own?.stateFieldId &&
              !may.includes(String(field.fieldId)),
          ) ||
          relations.some(
            (one) =>
              target(one.sourceEntity) === entityId &&
              must(one) &&
              !mayLink.includes(String(one.relationId)),
          )
        : !may.length
    )
      return null;
    const ofType = (section: string) =>
      rowsOf(design, section).filter(
        (rule) =>
          (typeof rule.entityId === 'string'
            ? rule.entityId
            : target(rule.entity) || entityId) === entityId &&
          (!Array.isArray(rule.boundOperationIds) ||
            rule.boundOperationIds.includes(operationId)),
      );
    const valueRules = ofType('resolvedValues');
    // CHOICE-MEMORY-1: what was chosen on earlier records is looked up with the
    // rights of a person, so a person makes such a record.
    if (makes && valueRules.some(({ remembers }) => remembers !== undefined))
      return null;
    const worksOut = ofType('derivedDecimals');
    const reads = new Set([
      entityId,
      ...over.map(({ targetEntity }) => target(targetEntity)),
      ...typesRead([...worksOut, ...ofType('formulaRules'), ...valueRules]),
    ]);
    const ids = (some: readonly Row[]) =>
      some.map(({ fieldId }) => String(fieldId)).sort();
    const numbers = ids(of.filter(({ numbering }) => numbering !== undefined));
    const worked = new Set(worksOut.map(({ fieldId }) => fieldId));
    // Only what a rule writes on this very record, never what others start from.
    const written = writtenFields(valueRules);
    const fills = ids(
      of.filter(
        ({ fieldId }) =>
          !may.includes(String(fieldId)) &&
          (written.has(String(fieldId)) || worked.has(fieldId)),
      ),
    );
    return {
      operationId,
      entityId,
      makes,
      fields: may.sort(),
      links: mayLink.sort(),
      ...(makes && fills.length && { fills }),
      ...(makes && numbers.length && { numbers }),
      reads: [...reads].sort().map((id) => ({
        entityId: id,
        shared: queries.some(
          (one) =>
            target(one.sourceEntity) === id &&
            one.legalEntityScope === undefined,
        ),
      })),
      ...(own && { while: own }),
      ...(parents.length && { parents }),
      ...(makes && parents.length && { onlyOwn: true as const }),
    };
  };

  const found = new Map(
    operations.flatMap((operation) => {
      const act = judged(operation);
      return act ? [[act.operationId, act] as const] : [];
    }),
  );
  // What a record sets off counts as done by who made it. An act stays only
  // while every workflow it starts does no more by itself than acts that stay.
  const starts = rowsOf(design, 'workflows').flatMap(
    ({ workflowId, trigger: by, grants }) => {
      if (!isRow(by)) return [];
      // START-1: a clock that goes over the records of a type is set off by each.
      const trigger = by.kind === 'clock' && isRow(by.each) ? by.each : by;
      return trigger !== by || STARTS_BY_A_RECORD.has(String(by.kind))
        ? [
            {
              workflowId: String(workflowId),
              entityId: String(trigger.recordTypeId),
              onlyNew: by.kind === 'recordCreated',
              does:
                isRow(grants) && Array.isArray(grants.operations)
                  ? grants.operations.map(String)
                  : [],
            },
          ]
        : [];
    },
  );
  const startedBy = ({ entityId, makes }: AloneAct) =>
    starts.filter(
      (one) => one.entityId === entityId && (makes || !one.onlyNew),
    );
  for (let before = -1; before !== found.size;) {
    before = found.size;
    for (const [id, act] of found)
      if (
        startedBy(act).some(({ does }) => does.some((one) => !found.has(one)))
      )
        found.delete(id);
  }
  return new Map(
    [...found].map(([id, act]) => {
      const setsOff = startedBy(act).map(({ workflowId }) => workflowId);
      return [id, setsOff.length ? { ...act, setsOff: setsOff.sort() } : act];
    }),
  );
}
