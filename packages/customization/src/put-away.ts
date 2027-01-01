/**
 * UPGRADE-REPAIR-1: what holds saved values is never dropped with a change that
 * a company leaves out of a newer version of ours. It is PUT AWAY: it stays in
 * the design as retired, asks nothing of a new record and stands on no page. So
 * its column stays with every value, and the version before shows them again.
 *
 * No list of kinds: the design that is live and the new one are compared. Only
 * what a company made is put away. That ours loses nothing is ours to see to,
 * and the compiler refuses it as before.
 */
import { isTenantId, type Json } from './apply/shared.js';

const rows = (design: Json, table: string): Json[] =>
  (design[table] ?? []) as Json[];
const target = (reference: unknown): string =>
  String((reference as Json | undefined)?.targetId);

/** What is stored, with its ID and what it cannot be read without. */
const STORED = [
  ['modules', 'moduleId'],
  ['storageMappings', 'storageMappingId'],
  ['entities', 'entityId'],
  ['relations', 'relationId'],
  ['fields', 'fieldId'],
] as const;
/** The tables that say how a field is stored. */
const HOW_STORED = ['logicalFields', 'dateTimeFields', 'connectorBindings'];

/** What was put away, by the IDs of its record types, links, fields, choices. */
export interface PutAway {
  readonly ids: readonly string[];
}

export function putAway(
  design: Json,
  live: Json,
  /** The stored form of the live design: only there stands the column a
   * record type keeps its stage in. */
  stored: Json,
  /** CHANGE-1: a must that is new was asked for, with a word on the records
   * that are there. */
  mustAsked = false,
): PutAway {
  const ids: string[] = [];
  const machines = new Set(
    rows(design, 'stateMachines').map(({ machineId }) => stageField(machineId)),
  );
  const stages = rows(stored, 'fields').filter(
    ({ fieldId }) =>
      String(fieldId).includes(STAGE) && !machines.has(String(fieldId)),
  );
  live = {
    ...live,
    fields: [
      // Of a type that has its stages again it is made from them.
      ...rows(live, 'fields').filter(
        ({ fieldId }) => !machines.has(String(fieldId)),
      ),
      ...stages,
    ],
  };
  const has = new Map<string, Set<string>>(
    STORED.map(([table, key]) => [
      table,
      new Set(rows(design, table).map((row) => String(row[key]))),
    ]),
  );
  const standing = new Set(has.get('entities'));
  for (const [table, key] of STORED)
    for (const row of rows(live, table)) {
      const id = String(row[key]);
      if (has.get(table)!.has(id) || !isTenantId(id.replace(STAGE, ':')))
        continue;
      has.get(table)!.add(id);
      putBack(design, table, row, live, standing);
      if (table !== 'modules' && table !== 'storageMappings') ids.push(id);
    }
  // What may be empty in the live design may be empty in the records: it does
  // not become a must again because the change that let it be empty goes.
  for (const field of mustAsked ? [] : rows(design, 'fields')) {
    const now = rows(live, 'fields').find(
      ({ fieldId }) => fieldId === field.fieldId,
    );
    if (
      now &&
      isTenantId(String(field.fieldId)) &&
      field.presence === 'required' &&
      (now.presence ?? 'optional') !== 'required'
    )
      Object.assign(field, {
        presence: 'optional',
        defaultSemantics: now.defaultSemantics ?? 'nullable',
      });
  }
  // A link that may be empty today, as an item that is chosen later, too.
  for (const link of mustAsked ? [] : rows(design, 'relations')) {
    const now = rows(live, 'relations').find(
      ({ relationId }) => relationId === link.relationId,
    );
    if (
      now &&
      isTenantId(String(link.relationId)) &&
      link.required === true &&
      now.required !== true
    )
      link.required = false;
  }
  ids.push(...keepChoices(design, live));
  carryMarks(design, live);
  return { ids };
}

/** CHANGE-1: what was said about the records of before stands on a field of the
 * live design. No recorded change holds it in this form, so it is carried over
 * wherever a design is made again, for as long as the field is a must. */
export function carryMarks(design: Json, live: Json): void {
  const marked = new Set(
    rows(live, 'fields')
      .filter(({ askedOfOld }) => askedOfOld === true)
      .map(({ fieldId }) => fieldId),
  );
  for (const field of rows(design, 'fields')) {
    const must = field.presence === 'required' && field.lifecycle !== 'retired';
    if (must && marked.has(field.fieldId)) field.askedOfOld = true;
    else if (!must) delete field.askedOfOld;
  }
}

/** One row of what is stored comes back into a design, as retired. */
function putBack(
  design: Json,
  table: string,
  row: Json,
  from: Json,
  standing: ReadonlySet<string>,
): void {
  const kept = retired(table, row, standing);
  const siblings = rows(design, table).filter(
    (one) => ownerOf(table, one) === ownerOf(table, row),
  );
  // The order says nothing of what nobody sees; it only must be its own.
  if (
    row.orderKey !== undefined &&
    siblings.some((one) => one.orderKey === row.orderKey)
  )
    kept.orderKey =
      Math.max(...siblings.map((one) => Number(one.orderKey) || 0)) + 10;
  design[table] = [...rows(design, table), kept];
  if (table === 'fields')
    for (const how of HOW_STORED)
      for (const says of rows(from, how))
        if (
          says.fieldId === row.fieldId &&
          !rows(design, how).some((one) => one.fieldId === row.fieldId)
        )
          design[how] = [...rows(design, how), structuredClone(says)];
}

/**
 * CHANGE-1: a change that ended is passed over where a chain is made again. The
 * record types, links and fields that it made there, and that are in the design
 * after it and not in the one before it, are put away at that place already:
 * the live design had them when the later changes were made.
 */
export function putAwayHere(design: Json, after: Json, before: Json): void {
  const standing = new Set(
    rows(design, 'entities')
      .filter(({ lifecycle }) => lifecycle !== 'retired')
      .map(({ entityId }) => String(entityId)),
  );
  for (const [table, key] of STORED) {
    const there = new Set(rows(design, table).map((row) => row[key]));
    const stood = new Set(rows(before, table).map((row) => row[key]));
    for (const row of rows(after, table))
      if (
        !there.has(row[key]) &&
        !stood.has(row[key]) &&
        isTenantId(String(row[key]))
      )
        putBack(design, table, row, after, standing);
  }
}

/** The column a record type keeps its stage in is named after its machine. */
const STAGE = ':derived_state_field.';
const stageField = (machineId: unknown) =>
  String(machineId).replace(':', STAGE);

/**
 * A choice, or a stage, that records can hold: its column goes on knowing it.
 * It stays with its name, so that whatever names it finds it, and people can
 * still pick it. Gives the IDs of those that were put back.
 */
export function keepChoices(design: Json, live: Json): string[] {
  const kept: string[] = [];
  const keep = (now: unknown, then: unknown, list: string, key: string) => {
    const here = now as Json | undefined;
    if (!here || !Array.isArray(here[list])) return;
    const has = new Set(rows(here, list).map((one) => one[key]));
    for (const one of rows(then as Json, list)) {
      if (has.has(one[key]) || !isTenantId(String(one[key]))) continue;
      const there = rows(here, list);
      const named = String(one.label).toLowerCase();
      here[list] = [
        ...there,
        {
          ...structuredClone(one),
          // Ours can bring one of the same name: two cannot be told apart.
          ...(there.some(
            ({ label }) => String(label).toLowerCase() === named,
          ) && {
            label: String(one.label).slice(0, 100) + BEFORE,
          }),
          ...(there.some(({ orderKey }) => orderKey === one.orderKey) && {
            orderKey:
              Math.max(...there.map((row) => Number(row.orderKey) || 0)) + 10,
          }),
        },
      ];
      kept.push(String(one[key]));
    }
  };
  for (const field of rows(live, 'fields'))
    keep(
      rows(design, 'fields').find(({ fieldId }) => fieldId === field.fieldId)
        ?.fieldType,
      field.fieldType,
      'options',
      'optionId',
    );
  for (const machine of rows(live, 'stateMachines'))
    keep(
      rows(design, 'stateMachines').find(
        ({ machineId }) => machineId === machine.machineId,
      ),
      machine,
      'states',
      'stateId',
    );
  return kept;
}
const BEFORE = ' (before)';

/** Stages are declared again where they were put away. Their column is one and
 * the same, and a record can stand at an old stage: those come into the new
 * machine as they were, without a step to them, so that a step out of them can
 * be added. The column starts a record where it always did. Gives the name of
 * the stage that has to be the first one, where another was chosen. */
export function stagesComeBack(design: Json, machine: Json): string | null {
  const id = stageField(machine.machineId);
  const away = rows(design, 'fields').find(
    ({ fieldId, lifecycle }) => fieldId === id && lifecycle === 'retired',
  );
  if (!away) return null;
  const old = (away.fieldType as Json).options as Json[];
  const first = (away.defaultValue as Json).value;
  if (target(machine.initialState) !== first)
    return String(old.find(({ optionId }) => optionId === first)!.label);
  const declared = machine.states as Json[];
  let last = Math.max(...old.map(({ orderKey }) => Number(orderKey)));
  machine.states = [
    ...old.map(({ optionId, label, orderKey, schemaVersion }) => ({
      kind: 'stateDefinition',
      schemaVersion,
      stateId: optionId,
      terminal: true,
      ...declared.find(({ stateId }) => stateId === optionId),
      label,
      orderKey,
    })),
    ...declared
      .filter(
        ({ stateId }) => !old.some(({ optionId }) => optionId === stateId),
      )
      .map((state) => ({ ...state, orderKey: (last += 10) })),
  ];
  design.fields = rows(design, 'fields').filter((one) => one !== away);
  return null;
}

/** On a newer version the stages that were put away come into the design at the
 * very end. A change that declares stages again finds them only if they are
 * there before: they are lent to it, and what it did not take goes again. */
export function stagesAway(design: Json, before: Json): () => void {
  const lent = rows(before, 'fields').filter(
    ({ fieldId, lifecycle, entity }) =>
      lifecycle === 'retired' &&
      String(fieldId).includes(STAGE) &&
      isTenantId(String(fieldId).replace(STAGE, ':')) &&
      !rows(design, 'fields').some((one) => one.fieldId === fieldId) &&
      !rows(design, 'stateMachines').some(
        ({ machineId }) => stageField(machineId) === fieldId,
      ) &&
      rows(design, 'entities').some(
        ({ entityId }) => entityId === target(entity),
      ),
  );
  if (lent.length)
    design.fields = [...rows(design, 'fields'), ...structuredClone(lent)];
  return () => {
    if (lent.length)
      design.fields = rows(design, 'fields').filter(
        ({ fieldId, lifecycle }) =>
          lifecycle !== 'retired' ||
          !lent.some((one) => one.fieldId === fieldId),
      );
  };
}

const ownerOf = (table: string, row: Json): string =>
  table === 'fields'
    ? target(row.entity)
    : table === 'relations'
      ? target(row.sourceEntity)
      : table === 'entities'
        ? target(row.module)
        : '';

function retired(
  table: string,
  row: Json,
  standing: ReadonlySet<string>,
): Json {
  const kept = structuredClone(row);
  if (table === 'storageMappings') return kept;
  kept.lifecycle = 'retired';
  // Nobody can fill it in any more, so no new record waits for it. Of a record
  // type that goes as a whole there is no new record.
  if (!standing.has(ownerOf(table, row))) return kept;
  // One that the database fills in by itself stops no new record either.
  if (
    table === 'fields' &&
    row.presence === 'required' &&
    row.defaultValue === undefined
  )
    Object.assign(kept, { presence: 'optional', defaultSemantics: 'nullable' });
  if (table === 'relations' && row.required === true) kept.required = false;
  return kept;
}
