/**
 * FIELD-ID-CHOICE-1: the one authoring rule that gives an added field or
 * record type a fresh identity when the identity its label gives is taken by
 * storage of another shape that no live item of this application holds (a
 * change that was abandoned, refused, or another company's). The identity is
 * decided here once, when the change is drafted, and stored in the change as
 * its `key`; replay, the worker, an upgrade and a second author read the
 * stored key and never decide again. The label stays what the owner typed.
 *
 * Shape is the physical column's PostgreSQL type, in the catalog's spelling
 * (the caller normalises the compiled plan with the materializer's own
 * `catalogType`). An abandoned item of the same shape keeps its identity (its
 * column is reused, as before); a numbered identity of the same shape is
 * shared the same way. Nothing of another type is ever chosen, so nothing
 * that ever held a record is reused for another type. The type does not tell a
 * currency or a unit: `returnedAmountProblem` refuses the reuse that would
 * change one, and `returnedNameProblem` one under another name.
 *
 * ROLLBACK-DRIFT-2: the first lines of a record type have the ID
 * `<type>_lines` whatever their name, so no other label helps. When other
 * lines had it before (another name in this company, or another shape on the
 * database), the new lines get an ID of their own name, stored the same way.
 */
import {
  physicalNameFor,
  type StorageTargetPayloadV1,
} from '@north-star/compiler';
import {
  LABEL_KEY_MAXIMUM_SUFFIX,
  labelKeyFor,
} from '../../canonical-model/src/record-members.js';
import { currencyBindingOf } from '../../canonical-model/src/line-totals.js';
import type { VersionedNormalizedApplicationPackage } from '../../canonical-model/src/schemas.js';
import type { CustomizationPatch, SingleCustomizationPatch } from './patch.js';
import { relationLabels } from './relation-labels.js';
import {
  TENANT_LOCAL_PREFIX,
  isTenantId,
  lineTableEntityId,
  localOf,
  recordTypeEntityId,
  slug,
} from './apply/shared.js';

type StorageEntity = StorageTargetPayloadV1['entities'][number];
type Definition = Extract<
  VersionedNormalizedApplicationPackage,
  { languageVersion: 'v6' }
>;

/** What the numbers of one decimal field are: a quantity in a unit, money in a
 * currency, or neither. All are stored in the same column type. */
function measureOf(def: Definition, field: Definition['fields'][number]) {
  const kind = field.fieldType.kind;
  if (field.fieldType.kind === 'quantityFieldType')
    return `unit:${field.fieldType.baseUnit.targetId}`;
  return kind === 'exactDecimalFieldType' || kind === 'moneyFieldType'
    ? (currencyBindingOf(def as never, field as never) ?? 'number')
    : undefined;
}
function measureWords(
  measure: string,
  def: Definition,
  field: Definition['fields'][number],
): string {
  if (measure.startsWith('unit:')) {
    const declared = def.logicalFields?.find(
      (logical) => logical.fieldId === field.fieldId,
    );
    return `quantities in ${declared && 'unitLabel' in declared ? String(declared.unitLabel) : localOf(measure.slice('unit:'.length))}`;
  }
  return measure === 'number'
    ? 'plain numbers'
    : measure.startsWith('fixed:')
      ? `amounts in ${measure.slice('fixed:'.length)}`
      : 'amounts in the currency each record names';
}

/** The decimal, quantity and money fields `next` declares and `live` does not, by ID. */
export function addedMeasuredFieldIds(live: unknown, next: unknown): string[] {
  const held = new Set((live as Definition).fields.map((f) => f.fieldId));
  return (next as Definition).fields
    .filter(
      (f) =>
        !held.has(f.fieldId) && measureOf(next as Definition, f) !== undefined,
    )
    .map((f) => f.fieldId);
}

/**
 * EXT-FIELDS-1 (review round 1, B2): the second half of the rule, for any
 * change that adds a decimal, quantity or money field, by itself, with its
 * record type or in a line table. Every currency and unit is stored in the same column type, so an
 * added field whose identity was live before finds the numbers typed then. As
 * the same measure they return, which is wanted; as another they would read,
 * and be billed, as amounts nobody typed: 85.00 CAD as 85.00 USD. `earlier`
 * holds the definitions of this company's releases that were live. Null, or
 * the sentence that refuses the change.
 */
export function returnedAmountProblem(
  live: unknown,
  next: unknown,
  earlier: readonly unknown[],
): string | null {
  const def = next as Definition;
  const added = new Set(addedMeasuredFieldIds(live, next));
  for (const field of def.fields) {
    if (!added.has(field.fieldId)) continue;
    const now = measureOf(def, field)!;
    for (const past of earlier as readonly Definition[]) {
      const before = past.fields.find((f) => f.fieldId === field.fieldId);
      const held = before && measureOf(past, before);
      if (held === undefined || held === now) continue;
      return `"${field.label}" held ${measureWords(held, past, before!)} before it was taken away, and they would come back as ${measureWords(now, def, field)}. Choose another name.`;
    }
  }
  return null;
}

/** A name as a person reads it: neither capitals nor how its words are joined
 * make another one ("On-hold", "On hold"). Signs do ("A+", "A-"). */
const spoken = (label: unknown): string =>
  String(label)
    .normalize('NFKC')
    .trim()
    .toLowerCase()
    .replace(/(?<=[\p{L}\p{N}])[\s_-]+(?=[\p{L}\p{N}])/gu, ' ');

/** The last name an ID had before, when none of them was this one. */
const anotherName = (
  before: readonly string[] | undefined,
  label: unknown,
): string | undefined =>
  before?.every((one) => spoken(one) !== spoken(label))
    ? before.at(-1)
    : undefined;

type Choice = { readonly optionId: string; readonly label: string };
const choicesOf = (field: Definition['fields'][number]): readonly Choice[] =>
  field.fieldType.kind === 'enumFieldType' ? field.fieldType.options : [];

/** The record types, line tables, fields, choices and links `next` declares and
 * `live` does not, by ID. A stage of a lifecycle is a choice of its status field. */
export function addedNameIds(live: unknown, next: unknown): string[] {
  const ids = (def: Definition) => [
    ...def.entities.map((entity) => entity.entityId as string),
    ...def.fields.flatMap((field) => [
      field.fieldId as string,
      ...choicesOf(field).map((choice) => choice.optionId),
    ]),
    ...def.relations.map((relation) => relation.relationId as string),
  ];
  const held = new Set(ids(live as Definition));
  return ids(next as Definition).filter((id) => !held.has(id));
}

/**
 * ROLLBACK-DRIFT-2: the same question for names. An ID is made of the letters
 * and digits of a name, so two names can have the same one ("A+" and "A-", or
 * two names in a script without Latin letters). Added after the other was
 * taken away, the field or the choice finds the values kept under it, and they
 * would read as what nobody typed. A name that any earlier release gave the ID
 * returns, as it always did. Null, or the sentence that refuses the change.
 * The same holds for a record type and for lines, whose ID may not come from
 * their name at all.
 */
export function returnedNameProblem(
  live: unknown,
  next: unknown,
  earlier: readonly unknown[],
): string | null {
  const added = new Set(addedNameIds(live, next));
  if (added.size === 0) return null;
  const before = new Map<string, string[]>();
  for (const past of earlier as readonly Definition[]) {
    for (const entity of past.entities)
      if (added.has(entity.entityId))
        before.set(entity.entityId, [
          ...(before.get(entity.entityId) ?? []),
          String(entity.label),
        ]);
    for (const field of past.fields)
      for (const [id, label] of [
        [field.fieldId as string, field.label],
        ...choicesOf(field).map(
          (choice) => [choice.optionId, choice.label] as const,
        ),
      ] as const)
        if (added.has(id))
          before.set(id, [...(before.get(id) ?? []), String(label)]);
  }
  const other = (id: string, label: string): string | undefined => {
    const labels = before.get(id);
    // A name of ours that we reworded keeps its ID though its letters changed:
    // it is the same thing under a newer word, never another one.
    return labels?.every(
      (one) => spoken(one) !== spoken(label) && slug(one) === slug(label),
    )
      ? labels.at(-1)
      : undefined;
  };
  const def = next as Definition;
  for (const entity of def.entities) {
    const parent = def.relations.find(
      (relation) =>
        relation.ownership === 'parentScopedChild' &&
        relation.sourceEntity.targetId === entity.entityId,
    )?.targetEntity.targetId;
    if (parent === undefined) {
      const was = other(entity.entityId, entity.label);
      if (was !== undefined)
        return `"${entity.label}" would show the records of "${was}" from before that was taken away. Choose another name.`;
      continue;
    }
    const was = anotherName(before.get(entity.entityId), entity.label);
    if (was === undefined) continue;
    const header = def.entities.find((one) => one.entityId === parent);
    return `"${entity.label}" would show the lines of "${was}" from before those were taken away. ${
      entity.entityId !== lineTableEntityId(parent)
        ? 'Choose another name.'
        : added.has(parent)
          ? `Give "${String(header?.label)}" another name.`
          : 'Make this change again: the new lines are then kept apart.'
    }`;
  }
  for (const field of def.fields) {
    const was = other(field.fieldId, field.label);
    if (was !== undefined)
      return `"${field.label}" would show what was typed in "${was}" before that was taken away. Choose another name.`;
    for (const choice of choicesOf(field)) {
      const had = other(choice.optionId, choice.label);
      if (had !== undefined)
        return `Records kept with "${had}" in "${field.label}", from before that was taken away, would read "${choice.label}". Choose another name for it.`;
    }
  }
  return null;
}

/**
 * What `next` adds that one of the `earlier` releases had and `live` has not,
 * in words: a record type by itself, else its field, choice or link. What was
 * typed there then shows again (`withReturningSentence`).
 */
export function returningNames(
  live: unknown,
  next: unknown,
  earlier: readonly unknown[],
): string[] {
  const def = next as Definition;
  const added = new Set(addedNameIds(live, next));
  const past = earlier as readonly Definition[];
  const had = new Set(past.flatMap((one) => addedNameIds(live, one)));
  const back = (id: string) => added.has(id) && had.has(id);
  const held = new Set((live as Definition).entities.map((e) => e.entityId));
  const pastTypes = new Set(
    past.flatMap((one) => one.entities.map((e) => e.entityId)),
  );
  const labels = new Map(def.entities.map((e) => [e.entityId, e.label]));
  const on = (entityId: string) =>
    ` on ${String(labels.get(entityId as never))}`;
  const linkLabel = relationLabels(next);
  return [
    ...def.entities
      .filter((e) => !held.has(e.entityId) && pastTypes.has(e.entityId))
      .map((e) => `“${e.label}”`),
    ...def.fields
      .filter((field) => held.has(field.entity.targetId))
      .flatMap((field) =>
        back(field.fieldId)
          ? [`“${field.label}”${on(field.entity.targetId)}`]
          : choicesOf(field)
              .filter((choice) => back(choice.optionId))
              .map((choice) => `“${choice.label}” in “${field.label}”`),
      ),
    ...def.relations
      .filter((r) => held.has(r.sourceEntity.targetId) && back(r.relationId))
      .map((r) => `“${linkLabel(r.relationId)}”${on(r.sourceEntity.targetId)}`),
  ];
}

/** The field ID `addField` gives a label (or key) on a record type. */
export function addedFieldId(
  namespace: string,
  entityId: string,
  identity: string,
): string {
  const entityLocal = localOf(entityId);
  return `${namespace}:field.${isTenantId(entityId) ? '' : TENANT_LOCAL_PREFIX}${entityLocal}_${identity}`;
}

/** Physical tables, by name, whose columns the rule reads: every table the
 *  change's added fields and record types would use, and every table a
 *  numbered record-type identity could take. */
export function labelKeyTables(
  change: CustomizationPatch,
  namespace: string,
  candidate: readonly StorageEntity[],
): string[] {
  const tables = new Set<string>();
  for (const member of membersOf(change)) {
    if (member.kind === 'addField' && member.key === undefined) {
      const entity = candidate.find((e) => e.entityId === member.entity);
      if (entity) tables.add(entity.physicalTableName);
    }
    for (const id of lineTableIds(member))
      tables.add(physicalNameFor('table', id));
    if (member.kind === 'addRecordType' && member.key === undefined) {
      tables.add(
        physicalNameFor('table', recordTypeEntityId(namespace, member.label)),
      );
      for (let n = 2; n <= LABEL_KEY_MAXIMUM_SUFFIX; n += 1)
        tables.add(
          physicalNameFor(
            'table',
            recordTypeEntityId(
              namespace,
              member.label,
              labelKeyFor(member.label, n),
            ),
          ),
        );
    }
  }
  return [...tables].sort();
}

/** `<type>_lines` and every ID of their own name lines without a key could get. */
function lineTableIds(member: SingleCustomizationPatch): string[] {
  if (member.kind !== 'addLineTable' || member.key !== undefined) return [];
  return [
    lineTableEntityId(member.entity),
    ...ownLineKeys(member.label).map((key) =>
      lineTableEntityId(member.entity, undefined, key),
    ),
  ];
}
const ownLineKeys = (label: string): string[] => [
  slug(label),
  ...Array.from({ length: LABEL_KEY_MAXIMUM_SUFFIX - 1 }, (_, index) =>
    labelKeyFor(label, index + 2),
  ),
];

/** Those IDs, for a caller that asks what they were before. */
export const lineTableIdsOf = (change: CustomizationPatch): string[] => [
  ...new Set(membersOf(change).flatMap(lineTableIds)),
];

/** One column as the storage check expects it of a table. */
export interface ExpectedColumn {
  readonly name: string;
  readonly postgresqlType: string;
  readonly nullable: boolean;
}

/** What is known of the tables lines could get (ROLLBACK-DRIFT-2). */
export interface LineTableFacts {
  /** record types the live release gives lines */
  readonly headers: ReadonlySet<string>;
  /** every column of the lines a change compiles to, by entity ID */
  readonly expected: ReadonlyMap<string, readonly ExpectedColumn[]>;
  /** columns that exist and may not be empty: table -> column */
  readonly required: ReadonlyMap<string, ReadonlySet<string>>;
  /** tables that hold, or held, a row */
  readonly used: ReadonlySet<string>;
  /** the names an entity ID had in this company's releases that were live */
  readonly earlier: ReadonlyMap<string, readonly string[]>;
}

export interface LabelKeyInput {
  readonly change: CustomizationPatch;
  readonly namespace: string;
  /** the drafted candidate's storage target, compiled without keys; column
   *  types in PostgreSQL's catalog spelling (the caller normalises them) */
  readonly candidate: readonly StorageEntity[];
  /** the storage target of the release the change is drafted on */
  readonly live: readonly StorageEntity[];
  /** every entity and field ID the candidate definition declares */
  readonly declaredIds: ReadonlySet<string>;
  /** what exists physically: table -> column -> PostgreSQL type */
  readonly physical: ReadonlyMap<string, ReadonlyMap<string, string>>;
  /** record types compiled under a numbered key, by entity ID (same
   *  spelling as `candidate`); a numbered table that exists is compared with
   *  the record type compiled under that number */
  readonly numbered?: ReadonlyMap<string, StorageEntity>;
  /** what decides whether new lines may have `<type>_lines`; without it they do */
  readonly lines?: LineTableFacts;
}

export type LabelKeyOutcome =
  | { readonly status: 'unchanged' }
  | { readonly status: 'keyed'; readonly change: CustomizationPatch }
  | { readonly status: 'exhausted'; readonly label: string }
  /** a member needs a fresh identity but other members of the same change
   *  name it by its label's identity: refused plainly, never compiled */
  | { readonly status: 'twoSteps'; readonly label: string }
  /** the same for lines, whose other name would not help */
  | { readonly status: 'linesTwoSteps'; readonly label: string }
  /** compile `change` (the record type or lines under the key to compare) and
   *  ask again with its storage in `numbered` (lines: `lines.expected`) */
  | {
      readonly status: 'compile';
      readonly change: CustomizationPatch;
      readonly entityId: string;
    };

type StorageColumn = StorageEntity['columns'][number];

/** A column the catalog holds under the same name with another type. */
function otherType(
  present: ReadonlyMap<string, string>,
  columns: readonly StorageColumn[],
): boolean {
  return columns.some(
    (c) =>
      present.has(c.physicalName) &&
      present.get(c.physicalName) !== c.postgresqlType,
  );
}

/** Whether lines of another shape than `expected` stand in a table: a column is
 * missing or of another type, or one that may not be empty would stay empty. */
function otherLines(
  present: ReadonlyMap<string, string>,
  required: ReadonlySet<string> | undefined,
  expected: readonly ExpectedColumn[],
): boolean {
  const mayBeEmpty = new Map(expected.map((c) => [c.name, c.nullable]));
  return (
    expected.some((c) => present.get(c.name) !== c.postgresqlType) ||
    [...(required ?? [])].some((name) => mayBeEmpty.get(name) !== false)
  );
}

/** A member that names an entity or anything whose ID is made from it. */
function names(member: SingleCustomizationPatch, entityId: string): boolean {
  const local = entityId.split(':entity.')[1]!;
  return new RegExp(`[.:]${local}(?![a-z0-9])`, 'u').test(
    JSON.stringify(member),
  );
}

/**
 * The change with a key on each added field or record type whose label's
 * identity is taken by physical storage of another shape that the release it
 * is drafted on does not hold. The number is the first whose storage does not
 * exist or exists with the same shape (review F2: shared like the unnumbered
 * identity). Members that already carry a key, and every other member, are
 * returned byte for byte.
 */
export function chooseLabelKeys(input: LabelKeyInput): LabelKeyOutcome {
  const { namespace, candidate, live, declaredIds, physical } = input;
  const members = membersOf(input.change);
  const chosen = new Set<string>();
  const headers = new Set(input.lines?.headers);
  let keyed = false;
  let stop: Exclude<LabelKeyOutcome, { status: 'unchanged' | 'keyed' }> | null =
    null;
  const next = members.map((member, at): SingleCustomizationPatch => {
    if (stop !== null) return member;
    if (member.kind === 'addLineTable') {
      const first = !headers.has(member.entity);
      headers.add(member.entity);
      const usual = lineTableEntityId(member.entity);
      const { lines } = input;
      const table = physical.get(physicalNameFor('table', usual));
      const expected = lines?.expected.get(usual);
      if (
        member.key !== undefined ||
        !lines ||
        !table ||
        !expected ||
        lineTableEntityId(member.entity, first ? undefined : member.label) !==
          usual ||
        live.some((e) => e.entityId === usual)
      )
        return member;
      const required = (id: string) =>
        lines.required.get(physicalNameFor('table', id));
      const renamed =
        anotherName(lines.earlier.get(usual), member.label) !== undefined;
      if (!renamed && !otherLines(table, required(usual), expected))
        return member;
      if (members.some((one, i) => i !== at && names(one, usual))) {
        // Lines nobody ever had live, and empty, are brought up to date.
        const settles =
          !lines.earlier.has(usual) &&
          !lines.used.has(physicalNameFor('table', usual)) &&
          expected.every(
            (c) => (table.get(c.name) ?? c.postgresqlType) === c.postgresqlType,
          );
        if (!settles) stop = { status: 'linesTwoSteps', label: member.label };
        return member;
      }
      for (const key of ownLineKeys(member.label)) {
        const id = lineTableEntityId(member.entity, undefined, key);
        if (id === usual || declaredIds.has(id) || chosen.has(id)) continue;
        const taken = physical.get(physicalNameFor('table', id));
        if (taken) {
          if (anotherName(lines.earlier.get(id), member.label) !== undefined)
            continue;
          const under = lines.expected.get(id);
          if (!under) {
            stop = {
              status: 'compile',
              change: rebuilt(
                input.change,
                members.map((one, i) => (i === at ? { ...member, key } : one)),
              ),
              entityId: id,
            };
            return member;
          }
          if (otherLines(taken, required(id), under)) continue;
        }
        chosen.add(id);
        keyed = true;
        return { ...member, key };
      }
      stop = { status: 'exhausted', label: member.label };
      return member;
    }
    if (member.kind === 'addField' && member.key === undefined) {
      if ('legacy' in member) return member;
      const fieldId = addedFieldId(
        namespace,
        member.entity,
        slug(member.field.label),
      );
      const entity = candidate.find((e) => e.entityId === member.entity);
      const columns =
        entity?.columns.filter((c) => c.canonicalFieldId === fieldId) ?? [];
      const held = live
        .find((e) => e.entityId === member.entity)
        ?.columns.some((c) => c.canonicalFieldId === fieldId);
      const present = entity ? physical.get(entity.physicalTableName) : null;
      if (!entity || held || !present || !otherType(present, columns))
        return member;
      // Review F4: other members name the field by its label's identity.
      if (members.length > 1) {
        stop = { status: 'twoSteps', label: member.field.label };
        return member;
      }
      for (let n = 2; n <= LABEL_KEY_MAXIMUM_SUFFIX; n += 1) {
        const key = labelKeyFor(member.field.label, n);
        const id = addedFieldId(namespace, member.entity, key);
        if (declaredIds.has(id) || chosen.has(id)) continue;
        // Review F2: a numbered column of the same type is taken (the same
        // identity, as for the unnumbered one); one of another type never.
        const physicalName = physicalNameFor('column', id);
        if (
          present.has(physicalName) &&
          columns.some((c) => present.get(physicalName) !== c.postgresqlType)
        )
          continue;
        chosen.add(id);
        keyed = true;
        return { ...member, key };
      }
      stop = { status: 'exhausted', label: member.field.label };
      return member;
    }
    if (member.kind === 'addRecordType' && member.key === undefined) {
      const entityId = recordTypeEntityId(namespace, member.label);
      const entity = candidate.find((e) => e.entityId === entityId);
      const present = entity ? physical.get(entity.physicalTableName) : null;
      if (
        !entity ||
        live.some((e) => e.entityId === entityId) ||
        !present ||
        !otherType(present, entity.columns)
      )
        return member;
      // Review F4: lines, links and sets name the record type by its label.
      if (members.length > 1) {
        stop = { status: 'twoSteps', label: member.label };
        return member;
      }
      for (let n = 2; n <= LABEL_KEY_MAXIMUM_SUFFIX; n += 1) {
        const key = labelKeyFor(member.label, n);
        const id = recordTypeEntityId(namespace, member.label, key);
        if (declaredIds.has(id) || chosen.has(id)) continue;
        // Review F2: a numbered table is taken when it has no column of
        // another type than the record type compiled under that number.
        const table = physical.get(physicalNameFor('table', id));
        if (table) {
          const compiled = input.numbered?.get(id);
          if (!compiled) {
            stop = {
              status: 'compile',
              change: rebuilt(input.change, [{ ...member, key }]),
              entityId: id,
            };
            return member;
          }
          if (otherType(table, compiled.columns)) continue;
        }
        chosen.add(id);
        keyed = true;
        return { ...member, key };
      }
      stop = { status: 'exhausted', label: member.label };
      return member;
    }
    return member;
  });
  if (stop !== null) return stop;
  if (!keyed) return { status: 'unchanged' };
  return { status: 'keyed', change: rebuilt(input.change, next) };
}

/** `members` in the shape of `change` (a set stays a set). */
function rebuilt(
  change: CustomizationPatch,
  members: readonly SingleCustomizationPatch[],
): CustomizationPatch {
  return change.kind === 'changeSet'
    ? { ...change, patches: members as never }
    : members[0]!;
}

function membersOf(
  change: CustomizationPatch,
): readonly SingleCustomizationPatch[] {
  return change.kind === 'changeSet'
    ? (change.patches as readonly SingleCustomizationPatch[])
    : [change];
}
