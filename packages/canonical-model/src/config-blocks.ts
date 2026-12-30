/**
 * SETUP-CHECK-1: what the blocks there are today state about themselves, one
 * entry each, read from what they already declare. A new block states itself
 * beside its own definition with `registerConfigBlock`, or says with
 * `notKnownYet` in one line why it cannot yet.
 *
 * What a block cannot say from its declaration it says as `open`, and the
 * check then answers "not known": the inside of an engine, a company's own code
 * without a ring (`code-ring.ts`).
 */
import {
  asksNothing,
  notKnownYet,
  OWN,
  registerConfigBlock,
  type Act,
  type ActRight,
  type Approver,
  type Nature,
  type Need,
  type Statement,
  type Want,
  type Where,
} from './config-contract.js';
import { mutualWaits, mutualWaitUnchecked } from './record-hold.js';
import {
  active,
  linkedHereBy,
  rows,
  stateFieldIdOf,
  takenBillingOf,
  takeOperationOf,
  target,
  type Json,
} from './record-fact.js';
import type { MoveConditionDefinition } from './move-condition.js';
import { mergedSteps, stepsOfMove } from './merged-steps.js';
import { codeRingProblem, type CodeRing } from './code-ring.js';
import type { LogicBlockDefinition } from './logic-block.js';
import { guardRefusesState } from './document-posting.js';

/** Neither money nor stock, and nobody may do more through it. */
const PLAIN = { money: false, stock: false, givesRight: false } as const;
const SAME = (...by: readonly string[]) => ({
  changed: { by },
  takenOff: { by },
});
const NODE = { schemaVersion: 'v6' } as const;
/** One row by its ID. The IDs of a section are read once for as many rows as it
 * has, and always from the rows themselves: a design may be changed between two
 * questions. */
const indexes = new WeakMap<
  readonly Json[],
  { readonly size: number; readonly by: ReadonlyMap<string, Json> }
>();
const rowOf = (
  design: unknown,
  section: string,
  key: string,
  id: string,
): Json | undefined => {
  const all = rows(design, section);
  let known = indexes.get(all);
  if (known?.size !== all.length) {
    // The first of two rows with one ID counts, as in a search.
    known = {
      size: all.length,
      by: new Map([...all].reverse().map((row) => [String(row[key]), row])),
    };
    indexes.set(all, known);
  }
  const found = known.by.get(id);
  return found && String(found[key]) === id ? found : undefined;
};
const live = (design: unknown, section: string) =>
  rows(design, section).filter(active);
const labelOf = (design: unknown, entityId: string) =>
  String(rowOf(design, 'entities', 'entityId', entityId)?.label ?? entityId);
const fieldLabel = (design: unknown, id: string): string => {
  const field = rowOf(design, 'fields', 'fieldId', id);
  if (field) return String(field.label);
  const link = rowOf(design, 'relations', 'relationId', id);
  return link ? labelOf(design, target(link.targetEntity)) : id;
};
const entityOfValue = (design: unknown, id: string): string =>
  target(
    rowOf(design, 'fields', 'fieldId', id)?.entity ??
      rowOf(design, 'relations', 'relationId', id)?.sourceEntity,
  );
const effectOf = (op: Json) => op.effect as Json;
const entityOfOp = (design: unknown, op: Json): string =>
  target(effectOf(op).entity) ||
  target(
    rowOf(design, 'queries', 'queryId', target(op.readBack))?.sourceEntity,
  );
const machineOf = (design: unknown, entityId: string) =>
  live(design, 'stateMachines').find((m) => target(m.entity) === entityId);
/** A line table's link to the record its lines stand on. */
const parentOf = (design: unknown, entityId: string) =>
  live(design, 'relations').find(
    (r) =>
      r.ownership === 'parentScopedChild' &&
      target(r.sourceEntity) === entityId,
  );
const rightsOf = (
  ...all: readonly (readonly [permissionId: string, to: ActRight['to']])[]
): ActRight[] =>
  all
    .filter(([id], at) => id && all.findIndex(([other]) => other === id) === at)
    .map(([permissionId, to]) => ({ permissionId, to }));
const withRights = <T extends { readonly rights: readonly ActRight[] }>(
  by: T,
  reads: readonly string[],
): T => ({
  ...by,
  rights: rightsOf(
    ...by.rights.map(({ permissionId, to }) => [permissionId, to] as const),
    ...reads.map((id) => [id, 'read'] as const),
  ),
});
/** The plain read of one record of a type. */
const readOf = (design: unknown, entityId: string) =>
  live(design, 'queries').find(
    (q) =>
      q.queryType === 'get' &&
      q.tier === 'q0' &&
      !q.readModel &&
      target(q.sourceEntity) === entityId,
  );
/** A workflow does one thing with nobody there: it makes a record
 * (`workflow-gateway.ts`, “confirmation-required” for all else). */
const unattended = (op: Json) =>
  op.tier === 'o0' &&
  op.confirmation === 'none' &&
  effectOf(op).kind === 'createRecordEffect'
    ? { unattended: true as const }
    : {};
/** What a press changed is read back in its company, or in none: then every
 * company shares it (`idleRoleRights`, ROLE-SHARED-1). */
const sharedOp = (design: unknown, op: Json): boolean => {
  const query = rowOf(design, 'queries', 'queryId', target(op.readBack));
  return query !== undefined && !query.legalEntityScope;
};
/** Whoever does something with a record has to be able to read it: the page
 * opens it first, and what came of the press is read back. */
const person = (design: unknown, op: Json, narrowed: readonly Json[]) => ({
  kind: 'person' as const,
  rights: rightsOf(
    [target(op.permission), 'press'],
    [
      target(
        rowOf(design, 'queries', 'queryId', target(op.readBack))?.permission,
      ),
      'read',
    ],
  ),
  notRoles: narrowed
    .filter((one) => one.operationId === op.operationId && !one.own)
    .map((one) => String(one.roleKey)),
  ...(sharedOp(design, op) ? { shared: true as const } : {}),
});
const narrowings = (design: unknown) => rows(design, 'operationRoleNarrowings');

const archiveOf = (design: unknown, entityId: string) =>
  String(
    live(design, 'operations').find(
      (op) =>
        effectOf(op).kind === 'archiveRecordEffect' &&
        target(effectOf(op).entity) === entityId,
    )?.operationId,
  );

/** Values no person types: worked out, numbered, looked up or moved. */
function keptFields(design: unknown): ReadonlyMap<string, string> {
  const kept = new Map<string, string>();
  for (const [section, key] of [
    ['rollups', 'fieldId'],
    ['derivedTotals', 'fieldId'],
    ['derivedDecimals', 'fieldId'],
    ['calculatedDisplayFields', 'fieldId'],
    ['resolvedValues', 'referenceValueFieldId'],
    ['resolvedValues', 'basisFieldId'],
  ] as const)
    for (const one of live(design, section))
      if (one[key]) kept.set(String(one[key]), section);
  for (const field of live(design, 'fields'))
    if (field.numbering) kept.set(String(field.fieldId), 'numbering');
  for (const machine of live(design, 'stateMachines'))
    kept.set(stateFieldIdOf(machine), 'stage');
  // An open item's own columns are written by its engine alone.
  for (const item of live(design, 'openItems'))
    for (const key of [
      'numberFieldId',
      'subtotalFieldId',
      'totalFieldId',
      'appliedFieldId',
      'balanceFieldId',
    ])
      if (item[key]) kept.set(String(item[key]), 'openItems');
  return kept;
}

/** Fields a form of the type leaves out. */
function omitted(design: unknown, entityId: string): ReadonlySet<string> {
  const queries = new Set(
    live(design, 'queries')
      .filter((q) => target(q.sourceEntity) === entityId)
      .map((q) => String(q.queryId)),
  );
  return new Set(
    live(design, 'surfaces').flatMap((s) =>
      s.form && queries.has(target(s.dataSource))
        ? (((s.form as Json).omit as string[] | undefined) ?? [])
        : [],
    ),
  );
}

/** Records, fields and links: what the forms of a type show and fill in. */
registerConfigBlock({
  block: 'record',
  nature: {
    ...PLAIN,
    // A new record type brings rights that “everything” holds at once.
    givesRight: true,
    changed: {
      by: ['addField', 'addChoice', 'arrangeLayout'],
      but: 'whether a live box or link is a must',
    },
    takenOff: {
      none: 'No change takes a record type or a box off a live design.',
    },
  },
  reads: [
    'entities',
    'fields',
    'relations',
    'operations',
    'surfaces',
    'createOnlyFields',
    'operations.effect',
    'operations.precondition',
  ],
  states: (design): Statement => {
    const kept = keptFields(design);
    const narrowed = narrowings(design);
    const createOnly = new Set(
      rows(design, 'createOnlyFields').map((one) => String(one.fieldId)),
    );
    const entities = new Set(
      live(design, 'entities').map((e) => String(e.entityId)),
    );
    const byEntity = new Map<string, Json[]>();
    for (const f of live(design, 'fields')) {
      const of = target(f.entity);
      byEntity.set(of, [...(byEntity.get(of) ?? []), f]);
    }
    const links = new Map<string, Json[]>();
    for (const r of live(design, 'relations')) {
      const of = target(r.sourceEntity);
      links.set(of, [...(links.get(of) ?? []), r]);
    }
    const acts: Act[] = [];
    for (const op of live(design, 'operations')) {
      const { kind } = effectOf(op) as { kind: string };
      if (
        ![
          'createRecordEffect',
          'updateRecordEffect',
          'archiveRecordEffect',
          'restoreRecordEffect',
        ].includes(kind)
      )
        continue;
      const entityId = target(effectOf(op).entity);
      if (!entities.has(entityId)) continue;
      const making = kind === 'createRecordEffect';
      const editing = kind === 'updateRecordEffect';
      const machine = machineOf(design, entityId);
      const hidden = omitted(design, entityId);
      const boxes =
        making || editing
          ? [
              ...(byEntity.get(entityId) ?? [])
                .filter(
                  (f) =>
                    !kept.has(String(f.fieldId)) &&
                    !hidden.has(String(f.fieldId)) &&
                    (making || !createOnly.has(String(f.fieldId))),
                )
                .map((f) => ({
                  value: String(f.fieldId),
                  must: f.presence === 'required',
                })),
              ...(links.get(entityId) ?? [])
                // An edit never takes a link: `parseMutationInput` gives it none.
                // One that may change later has an act of its own below.
                .filter((r) => making && !hidden.has(String(r.relationId)))
                .map((r) => ({
                  value: String(r.relationId),
                  must: r.required === true,
                })),
            ]
          : [];
      const needs: Need[] = making
        ? [
            ...(byEntity.get(entityId) ?? [])
              .filter((f) => f.presence === 'required')
              .map((f) => ({ id: String(f.fieldId), label: String(f.label) })),
            ...(links.get(entityId) ?? [])
              .filter((r) => r.required === true)
              .map((r) => ({
                id: String(r.relationId),
                label: labelOf(design, target(r.targetEntity)),
              })),
          ].map(({ id, label }) => ({
            block: 'record',
            says: `“${label}” has to be filled in`,
            where: OWN,
            want: { kind: 'filled', value: id },
            otherwise: 'refuse',
            cure: `Show “${label}” on the form of ${labelOf(design, entityId)}, give it a starting value, or make it optional.`,
          }))
        : [];
      // A required link asks for a record to choose.
      if (making)
        for (const r of links.get(entityId) ?? [])
          if (r.required === true)
            needs.push({
              block: 'record',
              says: `there has to be a ${labelOf(design, target(r.targetEntity))} to choose`,
              where: { at: 'linked', relationId: String(r.relationId) },
              want: { kind: 'some' },
              otherwise: 'refuse',
              cure: `Let somebody make a ${labelOf(design, target(r.targetEntity))}, or make the link optional.`,
            });
      // The stages in which the platform lets the record be edited; a line is
      // edited wherever its record is (`opened-stages.ts`).
      let from: string[] | undefined;
      if (editing && machine && op.precondition) {
        const stateField = stateFieldIdOf(machine);
        from = rows(machine, 'states')
          .map((s) => String(s.stateId))
          .filter((s) => !guardRefusesState(op.precondition, stateField, s));
      }
      const parent = parentOf(design, entityId);
      const over = parent && target(parent.targetEntity);
      const head = over ? machineOf(design, over) : undefined;
      const headUpdate =
        head &&
        live(design, 'operations').find(
          (one) =>
            effectOf(one).kind === 'updateRecordEffect' &&
            target(effectOf(one).entity) === over,
        );
      const archiving = kind === 'archiveRecordEffect';
      // `restrict`: whatever links to it keeps it, its own lines too.
      if (archiving)
        for (const r of live(design, 'relations'))
          if (
            target(r.targetEntity) === entityId &&
            r.archiveBehavior === 'restrict'
          )
            needs.push({
              block: 'record',
              says: `no ${labelOf(design, target(r.sourceEntity))} may still link to it`,
              where: { at: 'here', relationId: String(r.relationId) },
              want: { kind: 'none' },
              otherwise: 'refuse',
              cure: 'Let what links to it be archived first.',
            });
      if (head && headUpdate?.precondition) {
        const stateField = stateFieldIdOf(head);
        const open = rows(head, 'states')
          .map((s) => String(s.stateId))
          .filter(
            (s) => !guardRefusesState(headUpdate.precondition, stateField, s),
          );
        needs.push({
          block: 'record',
          says: `the lines of ${labelOf(design, over!)} can be written only while it can be edited`,
          where: { at: 'linked', relationId: String(parent!.relationId) },
          want: { kind: 'stage', stateIds: open },
          otherwise: 'refuse',
          cure: `Open one more stage of ${labelOf(design, over!)} for editing.`,
        });
      }
      const verb = making
        ? 'New'
        : editing
          ? 'Edit'
          : kind === 'archiveRecordEffect'
            ? 'Archive'
            : 'Restore';
      acts.push({
        actId: String(op.operationId),
        block: 'record',
        label: String(op.label ?? `${verb} ${labelOf(design, entityId)}`),
        entityId,
        by: making
          ? withRights(
              person(design, op, narrowed),
              // Whoever has to choose a record has to be able to see one.
              (links.get(entityId) ?? [])
                .filter(
                  (r) =>
                    r.required === true && r.ownership !== 'parentScopedChild',
                )
                .map((r) => readOf(design, target(r.targetEntity)))
                .filter((read) => read?.legalEntityScope)
                .map((read) => target(read!.permission)),
            )
          : person(design, op, narrowed),
        ...unattended(op),
        ...(making ? { makes: true as const } : {}),
        ...(making || editing ? {} : { unasked: true as const }),
        ...(kind === 'restoreRecordEffect'
          ? { after: archiveOf(design, entityId) }
          : {}),
        ...(from ? { from } : {}),
        shows: boxes,
        fills: making
          ? (byEntity.get(entityId) ?? [])
              .filter((f) => f.defaultValue !== undefined)
              .map((f) => ({
                value: String(f.fieldId),
                with: 'its starting value',
                from: [],
                mayFail: false,
              }))
          : [],
        needs,
      });
    }
    return {
      acts,
      keeps: [...kept].flatMap(([id]) => {
        const field = rowOf(design, 'fields', 'fieldId', id);
        return field
          ? [
              {
                entityId: target(field.entity),
                value: id,
                only: true as const,
              },
            ]
          : [];
      }),
    };
  },
});

/** A link that may be changed or filled in on a saved record: its own act. */
registerConfigBlock({
  block: 'link later',
  nature: { ...PLAIN, givesRight: true, ...SAME('declareLinkLater') },
  reads: ['relations'],
  states: (design): Statement => ({
    acts: live(design, 'operations').flatMap((op): Act[] => {
      const effect = effectOf(op);
      if (effect.kind !== 'setRelationEffect' || effect.later !== true)
        return [];
      const entityId = target(effect.entity);
      const machine = machineOf(design, entityId);
      const update = live(design, 'operations').find(
        (one) =>
          effectOf(one).kind === 'updateRecordEffect' &&
          target(effectOf(one).entity) === entityId,
      );
      const guards = [op.precondition, update?.precondition].filter(Boolean);
      const from =
        machine && guards.length
          ? rows(machine, 'states')
              .map((s) => String(s.stateId))
              .filter((s) =>
                guards.every(
                  (one) => !guardRefusesState(one, stateFieldIdOf(machine), s),
                ),
              )
          : undefined;
      const own = person(design, op, narrowings(design));
      const to = target(
        rowOf(design, 'relations', 'relationId', String(effect.relationId))
          ?.targetEntity,
      );
      const read = readOf(design, to);
      return [
        {
          actId: String(op.operationId),
          block: 'link later',
          label: String(op.label),
          entityId,
          // Whoever chooses the other record has to be able to open it; one
          // that every company shares no role can (`sharedOp`).
          by: {
            ...own,
            rights: rightsOf(
              ...own.rights.map(
                ({ permissionId, to: does }) => [permissionId, does] as const,
              ),
              [target(read?.permission), 'read'],
            ),
            ...(read && !read.legalEntityScope
              ? { shared: true as const }
              : {}),
          },
          ...(from ? { from } : {}),
          ...unattended(op),
          shows: [{ value: String(effect.relationId), must: false }],
          fills: [],
          needs: [],
        },
      ];
    }),
  }),
});

/** Values that start by themselves, are worked out, numbered or looked up. */
registerConfigBlock({
  block: 'filler',
  nature: {
    ...PLAIN,
    changed: {
      by: ['declareStartingValue', 'declareNumbering'],
      but: 'a value that is worked out',
    },
    takenOff: {
      by: ['declareStartingValue', 'declareNumbering'],
      but: 'a value that is worked out',
    },
  },
  reads: [
    'rollups',
    'derivedTotals',
    'derivedDecimals',
    'calculatedDisplayFields',
    'resolvedValues',
    'quantityEntries',
    'dateTimeFields',
    'logicalFields',
    'fields.numbering',
    'fields.defaultValue',
  ],
  states: (design): Statement => ({
    keeps: live(design, 'resolvedValues')
      .filter((one) => one.fieldId !== undefined)
      .flatMap((one) =>
        typeof one.entityId === 'string'
          ? [{ entityId: one.entityId, value: String(one.fieldId) }]
          : [],
      ),
  }),
});

/** Which act makes a move of a lifecycle: its own, or an engine's. */
function movers(design: unknown): ReadonlyMap<string, readonly Json[]> {
  const by = new Map<string, Json[]>();
  const add = (transitionId: string, op: Json) =>
    by.set(transitionId, [...(by.get(transitionId) ?? []), op]);
  const operations = live(design, 'operations');
  for (const op of operations) {
    const effect = effectOf(op);
    if (target(effect.transition)) add(target(effect.transition), op);
    for (const one of rows(effect, 'transitions')) add(target(one), op);
  }
  for (const item of live(design, 'openItems'))
    for (const act of [item.issue, item.void] as (Json | undefined)[]) {
      const op = operations.find((o) => o.operationId === act?.operationId);
      if (op && !by.get(String(act!.transitionId))?.includes(op))
        add(String(act!.transitionId), op);
    }
  return by;
}

/** Stages and the actions between them, with the values an action asks for. */
registerConfigBlock({
  block: 'stage',
  nature: {
    ...PLAIN,
    givesRight: true,
    changed: { by: ['extendLifecycle'], but: 'what is there already' },
    takenOff: {
      none: 'No change takes a stage or an action off a live design.',
    },
  },
  reads: ['stateMachines', 'stateMachines.transitions.argumentFields'],
  states: (design): Statement => {
    const by = movers(design);
    const narrowed = narrowings(design);
    const acts: Act[] = [];
    const open: NonNullable<Statement['open']>[number][] = [];
    for (const machine of live(design, 'stateMachines')) {
      const entityId = target(machine.entity);
      for (const t of rows(machine, 'transitions')) {
        const id = String(t.transitionId);
        const ops = by.get(id) ?? [];
        // Its own action was taken off: nobody and nothing does it any more.
        const off = rows(design, 'operations').some(
          (op) => !active(op) && target(effectOf(op).transition) === id,
        );
        if (!ops.length && !off) {
          // Something moves it, or the stage would not be there: it helps.
          acts.push({
            actId: id,
            block: 'stage',
            label: String(t.label),
            entityId,
            by: { kind: 'step', says: 'an engine' },
            from: [target(t.fromState)],
            to: target(t.toState),
            shows: [],
            fills: [],
            needs: [],
          });
          open.push({
            block: 'stage',
            entityId,
            subject: id,
            why: `Nothing of the design says who or what does “${String(t.label)}” on ${labelOf(design, entityId)}.`,
          });
        }
        const asks = [
          ...rows(t, 'argumentFields'),
          ...rows(t.approval, 'argumentFields'),
        ].map(target);
        for (const op of ops) {
          const own = effectOf(op).kind === 'transitionStateEffect';
          if (!own && !open.some((one) => one.subject === `engine ${entityId}`))
            open.push({
              block: 'stage',
              entityId,
              subject: `engine ${entityId}`,
              why: `${labelOf(design, entityId)}: an engine makes some of its moves, such as “${String(t.label)}”; what it asks for inside is stated by no declaration yet.`,
            });
          acts.push({
            actId: own
              ? String(op.operationId)
              : `${String(op.operationId)} ${id}`,
            block: 'stage',
            label: String(t.label),
            entityId,
            by: person(design, op, narrowed),
            from: [target(t.fromState)],
            to: target(t.toState),
            ...(t.meaning === 'cancels' ? { cancels: true as const } : {}),
            ...unattended(op),
            shows: [...new Set(asks)].map((one) => ({
              value: one,
              must: true,
            })),
            fills: [],
            needs: [],
          });
        }
      }
    }
    // The stages an open item goes through when it is paid.
    for (const item of live(design, 'openItems')) {
      const states = item.states as Record<string, string>;
      const applies = [
        ...live(design, 'openItemApplications').flatMap((one) =>
          [one.applyOperationId].filter(Boolean).map(String),
        ),
      ];
      for (const [from, to] of [
        ['open', 'partiallySettled'],
        ['open', 'settled'],
        ['partiallySettled', 'settled'],
        ['partiallySettled', 'open'],
        ['settled', 'open'],
      ] as const)
        if (states[from] && states[to])
          acts.push({
            actId: `${String(item.entityId)} ${from} ${to}`,
            block: 'stage',
            label: 'Paid',
            entityId: String(item.entityId),
            by: { kind: 'step', says: 'a payment that is used for it' },
            from: [states[from]],
            to: states[to],
            shows: [],
            fills: [],
            needs: [
              {
                block: 'stage',
                says: 'a payment has to be used for it',
                where: OWN,
                want: { kind: 'settled', by: applies },
                otherwise: 'refuse',
                cure: 'Add the record that uses a payment for it.',
              },
            ],
          });
    }
    return {
      acts,
      open,
      stages: live(design, 'stateMachines').map((machine) => ({
        entityId: target(machine.entity),
        initial: target(machine.initialState),
        states: rows(machine, 'states').map((s) => ({
          stateId: String(s.stateId),
          label: String(s.label),
          ...(s.terminal === true ? { end: true as const } : {}),
        })),
      })),
    };
  },
});

/** Acts of engines: whose they are is said here, what they ask inside is not. */
const ENGINE_KEYS = [
  'booking',
  'documentPosting',
  'timeClock',
  'lineStock',
  'stockCost',
  'gatheredCost',
  'structure',
] as const;
registerConfigBlock({
  block: 'engine act',
  nature: {
    ...{ money: true, stock: true, givesRight: true },
    changed: { none: 'Each engine is changed by changes of its own.' },
    takenOff: { none: 'Each engine is taken off by changes of its own.' },
  },
  reads: ENGINE_KEYS.map((key) => `operations.${key}`),
  states: (design): Statement => {
    const narrowed = narrowings(design);
    const acts: Act[] = [];
    const inside = new Map<
      string,
      { key: string; entityId: string; labels: Set<string> }
    >();
    for (const op of live(design, 'operations')) {
      if (effectOf(op).kind !== 'registeredCapabilityEffect') continue;
      const entityId = entityOfOp(design, op);
      const booking = op.booking as Json | undefined;
      const posting = op.documentPosting as Json | undefined;
      const state = posting?.state as Json | undefined;
      const generation = rows(design, 'documentGenerations').some(
        (one) => one.operationId === op.operationId,
      );
      if (generation) continue;
      const key: string =
        ENGINE_KEYS.find((one) => op[one] !== undefined) ??
        target(effectOf(op).capability);
      const label = String(op.label ?? op.operationId);
      const of = String(booking?.ownerEntity ?? entityId);
      {
        const at = `${key} ${of}`;
        const known = inside.get(at) ?? {
          key,
          entityId: of,
          labels: new Set<string>(),
        };
        known.labels.add(label);
        inside.set(at, known);
      }
      acts.push({
        actId: String(op.operationId),
        block: 'engine act',
        label,
        entityId: of,
        by: person(design, op, narrowed),
        ...unattended(op),
        ...(state ? { from: [String(state.from)], to: String(state.to) } : {}),
        shows: [],
        fills: [],
        needs: [],
      });
    }
    return {
      acts,
      open: [...inside.values()].map(({ key, entityId, labels }) => ({
        block: 'engine act',
        entityId,
        subject: `${key} ${entityId}`,
        why: `${labelOf(design, entityId)}: what ${String(labels.size)} acts of the engine “${key}” ask for inside (${[...labels].slice(0, 3).join(', ')}${labels.size > 3 ? ', …' : ''}) is stated by no declaration yet.`,
      })),
    };
  },
});

/** The operations that make this move, as acts of the walk. */
const actsOfMove = (design: unknown, transitionId: string): string[] =>
  (movers(design).get(transitionId) ?? []).map((op) =>
    effectOf(op).kind === 'transitionStateEffect'
      ? String(op.operationId)
      : `${String(op.operationId)} ${transitionId}`,
  );
const eachMove = <T>(
  design: unknown,
  each: (machine: Json, transition: Json, actIds: readonly string[]) => T[],
): T[] => {
  const by = movers(design);
  return live(design, 'stateMachines').flatMap((machine) =>
    rows(machine, 'transitions').flatMap((t) =>
      each(
        machine,
        t,
        (by.get(String(t.transitionId)) ?? []).map((op) =>
          effectOf(op).kind === 'transitionStateEffect'
            ? String(op.operationId)
            : `${String(op.operationId)} ${String(t.transitionId)}`,
        ),
      ),
    ),
  );
};

/** One entry for each condition of an action: a new one is one line here. */
type Kind = MoveConditionDefinition['kind'];
type Of<K extends Kind> = Extract<MoveConditionDefinition, { kind: K }>;
interface Asks {
  /** A link it cannot be asked without. */
  readonly over?: string;
  readonly where: Where;
  readonly want: Want;
  readonly says: string;
  readonly cure: string;
}
const operationsWith = (
  design: unknown,
  test: (op: Json) => boolean,
): string[] =>
  live(design, 'operations')
    .filter(test)
    .map((op) => String(op.operationId));
const stageNames = (design: unknown, stateIds: readonly string[]) =>
  stateIds
    .map((id) =>
      String(
        rows(design, 'stateMachines')
          .flatMap((m) => rows(m, 'states'))
          .find((s) => s.stateId === id)?.label ?? id,
      ),
    )
    .join(' or ');
const updateOf = (design: unknown, entityId: string) =>
  operationsWith(
    design,
    (op) =>
      effectOf(op).kind === 'updateRecordEffect' &&
      target(effectOf(op).entity) === entityId,
  );
const linkTo = (design: unknown, relationId: string) =>
  target(rowOf(design, 'relations', 'relationId', relationId)?.targetEntity);
export const CONDITION_ASKS: {
  readonly [K in Kind]: (design: unknown, entityId: string, c: Of<K>) => Asks;
} = {
  linkedIn: (design, _entityId, c) => ({
    where: { at: 'linked', relationId: c.relationId },
    want: { kind: 'stage', stateIds: c.stateIds },
    says: `the linked ${labelOf(design, linkTo(design, c.relationId))} has to be ${stageNames(design, c.stateIds)}`,
    cure: 'Ask for a stage the linked record can reach, or let the rule only warn.',
  }),
  linkedHereIn: (design, entityId, c) => {
    const from = linkedHereBy(design, entityId, c);
    return {
      where: {
        at: 'here',
        relationId: c.throughLines
          ? `${c.relationId} ${from?.throughLines?.parentRelationId ?? ''}`
          : c.relationId,
        ...(c.whenNone ? { none: 'meets' as const } : {}),
      },
      want: { kind: 'stage', stateIds: c.stateIds },
      says: `every ${from?.label ?? 'record'} that links to it has to be ${stageNames(design, c.stateIds)}`,
      cure: 'Ask for a stage those records can reach, or let the rule only warn.',
    };
  },
  linesIn: (design, _entityId, c) => ({
    where: {
      at: 'here',
      relationId: c.relationId,
      ...(c.whenNone || c.whenFieldId ? { none: 'meets' as const } : {}),
    },
    want: { kind: 'answer', value: c.fieldId, values: c.values },
    says: `every line needs one of the asked answers in “${fieldLabel(design, c.fieldId)}”`,
    cure: `Let “${fieldLabel(design, c.fieldId)}” be filled in on the lines while the record stands there, or let the rule only warn.`,
  }),
  hasLine: (_design, _entityId, c) => ({
    where: { at: 'here', relationId: c.relationId },
    want: { kind: 'some' },
    says: 'it needs at least one line',
    cure: 'Let lines be added in that stage, or in one before it.',
  }),
  textGiven: (design, _entityId, c) => ({
    where: OWN,
    want: { kind: 'filled', value: c.fieldId },
    says: `“${fieldLabel(design, c.fieldId)}” has to be filled in`,
    cure: `Show “${fieldLabel(design, c.fieldId)}” where the record can still be edited, open that stage for editing, or let the action ask for it itself.`,
  }),
  notBooked: (design, entityId) => ({
    where: OWN,
    want: {
      kind: 'settled',
      by: operationsWith(design, (op) => {
        const b = op.booking as Json | undefined;
        return (
          (b?.resourceEntity === entityId || b?.memberEntity === entityId) &&
          ['cancel', 'return'].includes(String(b.operation))
        );
      }),
    },
    says: 'nothing may have it booked',
    cure: 'Give somebody the action that returns or cancels the booking.',
  }),
  partsTaken: (design, entityId) => ({
    where: OWN,
    want: {
      kind: 'settled',
      by: [takeOperationOf(design, entityId)].filter((one) => one !== null),
    },
    says: 'what its lines ask for has to be taken from stock',
    cure: 'Give somebody the action that takes the lines from stock.',
  }),
  partsBack: (design, entityId) => ({
    where: OWN,
    want: {
      kind: 'settled',
      by: live(design, 'operations').flatMap((op) => {
        const stock = op.lineStock as Json | undefined;
        const back = (stock?.return as Json | undefined)?.returnOperation;
        return (stock?.host as Json | undefined)?.entity === entityId && back
          ? [String(back)]
          : [];
      }),
    },
    says: 'nothing taken from stock may still be out',
    cure: 'Give somebody the action that puts it back.',
  }),
  partsBilled: (design, entityId) => ({
    where: OWN,
    want: {
      kind: 'settled',
      by: rows(design, 'documentGenerations')
        .filter(
          (one) =>
            one.sourceEntityId === entityId &&
            takenBillingOf(design, entityId).some(
              ({ label }) => label === one.label,
            ),
        )
        .map((one) => String(one.operationId)),
    },
    says: 'what was taken from stock has to be billed',
    cure: 'Give somebody the button that bills it.',
  }),
  clocksStopped: (design, entityId) => ({
    where: OWN,
    want: {
      kind: 'settled',
      by: operationsWith(design, (op) => {
        const clock = op.timeClock as Json | undefined;
        return clock?.operation === 'clockOut' && clock.entityId === entityId;
      }),
    },
    says: 'nobody may be clocked in on it',
    cure: 'Give somebody the action that clocks out.',
  }),
  countedInFull: (design, _entityId, c) => ({
    where: OWN,
    want: {
      kind: 'settled',
      by: rows(design, 'progressLinks')
        .filter((l) => l.measureId === c.measureId && l.kind !== 'reduce')
        .flatMap((l) => actsOfMove(design, String(l.applyTransition))),
    },
    says: 'its lines have to be counted in full',
    cure: 'Give somebody the action that counts them.',
  }),
  linkedActive: (design, _entityId, c) => ({
    where: { at: 'linked', relationId: c.relationId },
    want: { kind: 'some' },
    says: `the linked ${labelOf(design, linkTo(design, c.relationId))} has to be there still`,
    cure: 'Let another record be chosen, or let the rule only warn.',
  }),
  linksAgree: (design, _entityId, c) => ({
    where: OWN,
    want: {
      kind: 'changed',
      values: [c.ownRelationId, c.relationId, c.theirRelationId],
    },
    says: `“${fieldLabel(design, c.ownRelationId)}” has to be the one that “${fieldLabel(design, c.relationId)}” names`,
    cure: 'Let one of the links be changed in that stage, or let the rule only warn.',
  }),
  noOther: (_design, _entityId, c) => ({
    where: OWN,
    want: { kind: 'changed', values: [...c.fieldIds, ...c.relationIds] },
    says: 'no other record may say the same',
    cure: 'Let what has to differ be corrected in that stage, or give the record a way back.',
  }),
  creditLimit: (_design, _entityId, c) => ({
    over: c.relationId,
    where: OWN,
    want: {
      kind: 'changed',
      values: [c.limitFieldId, c.amount.fieldId, c.relationId],
    },
    says: 'the customer has to stay within the credit limit',
    cure: 'Let somebody change the limit, or let the rule only warn on one action.',
  }),
  billsPaid: (design) => ({
    where: OWN,
    want: {
      kind: 'settled',
      by: live(design, 'openItemApplications').map((one) =>
        String(one.applyOperationId),
      ),
    },
    says: 'its bills have to be paid',
    cure: 'Add the record that uses a payment for a bill.',
  }),
};
/** Which of them stop something for money or stock; a new one has to say. */
const CONDITION_LOOKS_AT: {
  readonly [K in Kind]: Partial<Pick<Nature, 'money' | 'stock'>>;
} = {
  ...{ linkedIn: {}, linkedHereIn: {}, linesIn: {}, hasLine: {} },
  ...{ textGiven: {}, linkedActive: {}, linksAgree: {}, noOther: {} },
  ...{ clocksStopped: {}, notBooked: { stock: true } },
  ...{ partsTaken: { stock: true }, partsBack: { stock: true } },
  ...{ partsBilled: { money: true, stock: true }, countedInFull: {} },
  ...{ creditLimit: { money: true }, billsPaid: { money: true } },
};
for (const kind of Object.keys(CONDITION_ASKS) as Kind[])
  registerConfigBlock({
    block: `condition ${kind}`,
    nature: {
      ...{ ...PLAIN, ...CONDITION_LOOKS_AT[kind] },
      changed: { none: 'No change alters a condition of a live action.' },
      takenOff: { none: 'No change takes a condition off a live action.' },
    },
    reads: [`stateMachines.transitions.conditions.${kind}`],
    states: (design): Statement => ({
      needs: eachMove(design, (machine, t, actIds) =>
        rows(t, 'conditions')
          .filter((c) => c.kind === kind)
          .flatMap((c) => {
            const { over, ...asks } = CONDITION_ASKS[kind](
              design,
              target(machine.entity),
              c as never,
            );
            const link: Asks[] = over
              ? [
                  {
                    where: OWN,
                    want: { kind: 'filled', value: over },
                    says: `“${fieldLabel(design, over)}” has to be filled in, because the rule looks there`,
                    cure: `Make “${fieldLabel(design, over)}” a must, or let the rule only warn.`,
                  },
                ]
              : [];
            return actIds.flatMap((actId) =>
              [asks, ...link].map((one) => ({
                actId,
                need: {
                  ...one,
                  block: `condition ${kind}`,
                  otherwise: c.otherwise as 'refuse' | 'warn',
                },
              })),
            );
          }),
      ),
    }),
  });

/** A check of the owner's own, at a save or before an action. */
registerConfigBlock({
  block: 'rule',
  nature: {
    ...PLAIN,
    changed: { none: 'No change alters a check of a live design.' },
    takenOff: { none: 'No change takes a check off a live design.' },
  },
  reads: ['formulaRules'],
  states: (design): Statement => {
    const moves = new Set(
      live(design, 'operations')
        .filter((op) => effectOf(op).kind === 'transitionStateEffect')
        .map((op) => String(op.operationId)),
    );
    return {
      needs: live(design, 'formulaRules').flatMap((rule) =>
        ((rule.boundOperationIds as string[] | undefined) ?? []).map(
          (actId) => ({
            actId,
            need: {
              block: 'rule',
              says: `the check “${String(rule.message)}” has to pass`,
              where: OWN,
              want: {
                kind: 'holds' as const,
                predicate: rule.predicate,
                // X3: a check before an action takes a plain yes alone.
                strict: moves.has(actId),
              },
              otherwise:
                rule.effect === 'refuse'
                  ? ('refuse' as const)
                  : ('warn' as const),
              cure: 'Change the check so that a record can pass it, or take it off.',
            },
          }),
        ),
      ),
    };
  },
});

const stepsOf = (approval: Json): readonly Approver[] => {
  const own = [
    ...(approval.lines ? [(approval.lines as Json).approver as Approver] : []),
    ...rows(approval, 'steps').map((one) => one.approver as Approver),
  ];
  if (own.length) return own;
  return [(approval.approver as Approver | undefined) ?? { kind: 'anybody' }];
};
/** Somebody else says yes first. */
registerConfigBlock({
  block: 'approval',
  nature: { ...PLAIN, givesRight: true, ...SAME('requireApproval') },
  reads: ['stateMachines.transitions.approval', 'operations.changeApproval'],
  states: (design): Statement => {
    const need = (approval: Json, label: string): Need => ({
      block: 'approval',
      says: `“${label}” needs a yes from somebody who may give it`,
      where: OWN,
      want: {
        kind: 'yes',
        permissionId: target(approval.decider),
        steps: stepsOf(approval),
        alone: approval.requesterMayDecide === true,
      },
      otherwise: 'refuse',
      cure: 'Give the right to approve to a role that somebody else holds, name another approver, or let whoever asks approve as well.',
    });
    return {
      needs: [
        ...eachMove(design, (_machine, t, actIds) =>
          t.approval
            ? actIds.map((actId) => ({
                actId,
                need: need(t.approval as Json, String(t.label)),
              }))
            : [],
        ),
        // Edits that need a yes only in some stages stand open: there a change
        // is proposed, so an edit of its own is another act of that stage.
        ...live(design, 'operations').flatMap((op) =>
          op.changeApproval
            ? [
                {
                  actId: String(op.operationId),
                  need: need(op.changeApproval as Json, 'Changes'),
                },
              ]
            : [],
        ),
      ],
    };
  },
});

/** What an action does as well, its own steps and those a rule may ask for. */
registerConfigBlock({
  block: 'linked step',
  nature: {
    ...{ money: true, stock: true, givesRight: true },
    ...SAME('addLinkedStep'),
  },
  reads: ['stateMachines.transitions.linkedSteps'],
  states: (design): Statement => {
    const merged = mergedSteps(design);
    const made = new Set(
      rows(design, 'documentGenerations')
        .filter((one) => (one.target as Json).kind === 'create')
        .map((one) => String(one.operationId)),
    );
    return {
      open: live(merged, 'stateMachines').flatMap((machine) =>
        rows(machine, 'transitions').flatMap((t) => {
          const step = stepsOfMove(merged, t).find(
            (one) =>
              one.operationKind !== 'move' &&
              !one.setField &&
              !made.has(one.operationId),
          );
          return step
            ? [
                {
                  block: 'linked step',
                  entityId: target(machine.entity),
                  subject: String(t.transitionId),
                  why: `“${String(t.label)}” also presses a button of an engine; what that asks for inside is stated by no declaration yet.`,
                },
              ]
            : [];
        }),
      ),
    };
  },
});
/** The steps of every action, for the walk (`also`). */
export function alsoOf(
  design: unknown,
): ReadonlyMap<string, NonNullable<Act['also']>> {
  const merged = mergedSteps(design);
  return new Map(
    eachMove(design, (machine, t, actIds) => {
      const own = rows(merged, 'stateMachines').find(
        (m) => m.machineId === machine.machineId,
      )!;
      const move = rows(own, 'transitions').find(
        (one) => one.transitionId === t.transitionId,
      );
      const steps = stepsOfMove(merged, move);
      return steps.length
        ? actIds.map(
            (actId) =>
              [
                actId,
                steps.map((step) => ({
                  actId: step.operationId,
                  where: step.relationId
                    ? { at: 'linked' as const, relationId: step.relationId }
                    : OWN,
                  ...(step.rule ? { ifSaid: step.rule.logicBlockId } : {}),
                  ...(step.setField ? { sets: step.setField.fieldId } : {}),
                  ...(step.whenRefused === 'goOn' || step.rule || step.madeBy
                    ? { mayStay: true as const }
                    : {}),
                })),
              ] as const,
          )
        : [];
    }),
  );
}
registerConfigBlock({
  block: 'step over a link',
  nature: { ...PLAIN, ...SAME('addLinkedStep') },
  reads: ['stateMachines.transitions.linkedSteps.whenLinkEmpty'],
  states: (design): Statement => ({
    // A rule may answer no, so its step asks for the link only sometimes.
    needs: eachMove(mergedSteps(design), (_machine, t, actIds) =>
      stepsOfMove(mergedSteps(design), t)
        .filter(
          (step) =>
            step.relationId && step.whenLinkEmpty === 'stop' && !step.rule,
        )
        .flatMap((step) =>
          actIds.map((actId) => ({
            actId,
            need: {
              block: 'step over a link',
              says: `“${fieldLabel(design, String(step.relationId))}” has to be filled in, because the action also does something there`,
              where: OWN,
              want: {
                kind: 'filled' as const,
                value: String(step.relationId),
              },
              otherwise: 'refuse' as const,
              cure: 'Let the link be a must when the record is made, or take the step off the action.',
            },
          })),
        ),
    ),
  }),
});

/** A button that makes a record out of this one. */
registerConfigBlock({
  block: 'button',
  nature: {
    ...{ money: true, stock: true, givesRight: true },
    changed: {
      by: ['declareDocumentGeneration'],
      but: 'what it copies and where to',
    },
    takenOff: { none: 'No change takes a button off a live design.' },
  },
  reads: ['documentGenerations'],
  states: (design): Statement => {
    const narrowed = narrowings(design);
    const acts: Act[] = [];
    const open: NonNullable<Statement['open']>[number][] = [];
    for (const one of live(design, 'documentGenerations')) {
      const op = live(design, 'operations').find(
        (o) => o.operationId === one.operationId,
      );
      if (!op) continue;
      const goal = one.target as Json;
      const entityId = String(one.sourceEntityId);
      const facts = rows(one.gateWhen, 'facts').map((fact): unknown => {
        const field = {
          ...NODE,
          kind: 'field',
          fieldId: fact.field,
          select: 'value',
        };
        const asked =
          fact.kind === 'link'
            ? { ...NODE, kind: 'link', relationId: fact.link }
            : field;
        const given = { ...NODE, kind: 'required', operand: asked };
        const is = (value: unknown, kind: string) => ({
          ...NODE,
          kind: 'comparison',
          operator: 'equal',
          left: field,
          right: { ...NODE, kind: 'literal', scalar: { kind, value } },
        });
        return fact.kind === 'choice'
          ? {
              ...NODE,
              kind: 'any',
              terms: (fact.options as string[]).map((id) => is(id, 'text')),
            }
          : fact.kind === 'yes'
            ? is(true, 'boolean')
            : fact.is === 'filled'
              ? given
              : { ...NODE, kind: 'not', term: given };
      });
      const there = new Set(
        rows(one.gateWhen, 'facts')
          .filter(({ kind, is }) => kind === 'choice' || is === 'filled')
          .map((fact) => String(fact.field ?? fact.link)),
      );
      const makes = String(goal.entityId ?? goal.documentEntityId ?? '');
      // One record for each that links here: their values are copied then.
      const each = (goal.perLinked ?? goal.perLine) as Json | undefined;
      const eachOf =
        each &&
        target(
          rowOf(design, 'relations', 'relationId', String(each.relationId))
            ?.sourceEntity,
        );
      const copiedFrom = (id: string): Where =>
        each && entityOfValue(design, id) === eachOf
          ? { at: 'here', relationId: String(each.relationId), none: 'meets' }
          : OWN;
      const required = (id: string) =>
        rowOf(design, 'fields', 'fieldId', id)?.presence === 'required' ||
        rowOf(design, 'relations', 'relationId', id)?.required === true;
      acts.push({
        actId: String(one.operationId),
        block: 'button',
        label: String(one.label),
        entityId,
        by: person(design, op, narrowed),
        ...unattended(op),
        ...(one.gateStateIds
          ? { from: [...(one.gateStateIds as string[])] }
          : {}),
        shows: [],
        fills: [],
        needs: [
          ...(facts.length
            ? [
                {
                  block: 'button',
                  says: `the button “${String(one.label)}” is there only when its own condition holds`,
                  where: OWN,
                  want: {
                    kind: 'holds' as const,
                    strict: true,
                    there: true as const,
                    predicate:
                      facts.length === 1
                        ? facts[0]
                        : { ...NODE, kind: 'all', terms: facts },
                  },
                  otherwise: 'refuse' as const,
                  cure: 'Change when the button is there, or let the record get those values.',
                },
              ]
            : []),
          // What the new record has to have is copied from here, so it has to
          // be filled in here first, wherever that is.
          ...rows(goal, 'header')
            .filter((pair) => required(String(pair.to)))
            .map((pair) => ({
              block: 'button',
              says: `“${fieldLabel(design, String(pair.from))}” has to be filled in, because the new ${labelOf(design, makes)} needs it`,
              where: copiedFrom(String(pair.from)),
              want: {
                kind: 'filled' as const,
                value: String(pair.from),
                // Empty, the button is not there: then it asks nobody.
                ...(!each && there.has(String(pair.from))
                  ? { asked: false as const }
                  : {}),
              },
              otherwise: 'refuse' as const,
              cure: `Let “${fieldLabel(design, String(pair.from))}” be filled in while the button is there, or make it optional on ${labelOf(design, makes)}.`,
            })),
        ],
        ...(makes
          ? {
              alsoMakes: [
                {
                  entityId: makes,
                  // Only a new record says all it puts in; what an engine puts
                  // on a bill is its own.
                  ...(goal.kind === 'create'
                    ? {
                        copies: rows(goal, 'header').map((pair) => ({
                          to: String(pair.to),
                          from: String(pair.from),
                        })),
                        gives: [
                          ...[
                            goal.backLinkRelationId,
                            ...((goal.stampFieldIds as string[] | undefined) ??
                              []),
                          ]
                            .filter((to) => typeof to === 'string')
                            .map((to) => ({ to })),
                          ...(goal.mark
                            ? [
                                {
                                  to: String((goal.mark as Json).fieldId),
                                  answer: String((goal.mark as Json).optionId),
                                },
                              ]
                            : []),
                        ],
                        ...(each ? { each: String(each.relationId) } : {}),
                      }
                    : {}),
                },
              ],
            }
          : {}),
      });
      if (goal.kind !== 'create')
        open.push({
          block: 'button',
          entityId,
          subject: String(one.operationId),
          why: `“${String(one.label)}” reads what an engine keeps (“${String(goal.kind)}”); what it asks for inside is stated by no declaration yet.`,
        });
    }
    return { acts, open };
  },
});

/** Workflows: what starts one, and what it may do or propose. */
registerConfigBlock({
  block: 'workflow',
  nature: {
    ...{ money: true, stock: true, givesRight: true },
    ...SAME('saveWorkflow'),
  },
  reads: ['workflows'],
  states: (design): Statement => ({
    runs: rows(design, 'workflows').map((one) => {
      const trigger = one.trigger as Json | string;
      const grants = one.grants as {
        operations: string[];
        proposes?: string[];
      };
      const at = typeof trigger === 'string' ? undefined : trigger;
      return {
        runId: String(one.workflowId),
        block: 'workflow',
        label: String(one.workflowId),
        startedBy:
          at?.kind === 'recordCreated'
            ? { makes: String(at.recordTypeId) }
            : at?.kind === 'recordTransitioned'
              ? {
                  entersStage: String(at.toStateId),
                  entityId: String(at.recordTypeId),
                }
              : { other: at ? String(at.kind) : String(trigger) },
        does: grants.operations,
        proposes: grants.proposes ?? [],
        decides: true,
      };
    }),
    open: rows(design, 'workflows')
      .filter((one) => (one.grants as Json).proposes !== undefined)
      .map((one) => ({
        block: 'workflow',
        subject: String(one.workflowId),
        entityIds: [String((one.trigger as Json).recordTypeId ?? '')].filter(
          Boolean,
        ),
        why: `The workflow “${String(one.workflowId)}” may wait for an answer; for how long stands in its own code and in no declaration.`,
      })),
  }),
});

/** A paper that goes out by email: to whom, and which paper. */
registerConfigBlock({
  block: 'sent paper',
  nature: {
    ...PLAIN,
    money: true,
    givesRight: true,
    ...SAME('declareDocumentEmail'),
  },
  reads: ['documentEmails'],
  states: (design): Statement => ({
    acts: rows(design, 'documentEmails').map((one): Act => {
      const entityId = String(one.entityId);
      const issue = live(design, 'openItems').find(
        (item) => item.entityId === entityId,
      )?.issue as Json | undefined;
      const final = one.final as Json | undefined;
      const op = live(design, 'operations').find(
        (o) => o.operationId === (final?.operationId ?? issue?.operationId),
      );
      const states = live(design, 'openItems').find(
        (item) => item.entityId === entityId,
      )?.states as Json | undefined;
      const from = final
        ? (final.stateIds as string[])
        : states
          ? ['open', 'partiallySettled', 'settled']
              .map((key) => states[key])
              .filter((id): id is string => typeof id === 'string')
          : undefined;
      return {
        actId: `send ${String(one.templateId)} ${entityId}`,
        block: 'sent paper',
        label: 'Send by email',
        entityId,
        by: op
          ? person(design, op, narrowings(design))
          : { kind: 'person', rights: [] },
        ...(from ? { from } : {}),
        shows: [],
        fills: [],
        needs: one.customerRelationId
          ? [
              {
                block: 'sent paper',
                says: `“${fieldLabel(design, String(one.customerRelationId))}” has to be filled in, because the paper goes there`,
                where: OWN,
                want: { kind: 'filled', value: String(one.customerRelationId) },
                otherwise: 'refuse',
                cure: 'Make the link to the customer required, or let it be filled in before the paper is final.',
              },
            ]
          : [],
      };
    }),
  }),
});

/** A company's own code at a save: what it reads has to be there. */
registerConfigBlock({
  block: 'own code',
  nature: {
    ...{ money: true, stock: true, givesRight: false },
    changed: { by: ['saveLogicBlock'] },
    takenOff: { by: ['removeCompanyRule', 'saveLogicBlock'] },
  },
  // `codeRings`: what programs state, until the piece RING gives it a place.
  reads: ['logicBlocks', 'codeRings'],
  states: (design): Statement => {
    const needs: NonNullable<Statement['needs']>[number][] = [];
    const keeps: NonNullable<Statement['keeps']>[number][] = [];
    const open: NonNullable<Statement['open']>[number][] = [];
    for (const block of rows(design, 'logicBlocks'))
      for (const use of rows(block, 'uses')) {
        const entityId = String(use.entityId);
        const actIds = use.proposes
          ? actsOfMove(design, String((use.proposes as Json).transitionId))
          : operationsWith(
              design,
              (op) =>
                ['createRecordEffect', 'updateRecordEffect'].includes(
                  String(effectOf(op).kind),
                ) && target(effectOf(op).entity) === entityId,
            );
        for (const input of rows(use, 'inputs')) {
          const port = rows(block, 'inputs').find((p) => p.key === input.port);
          if (!port || port.optional === true || input.link) continue;
          for (const actId of actIds)
            needs.push({
              actId,
              need: {
                block: 'own code',
                says: `“${fieldLabel(design, String(input.fieldId))}” has to be filled in, because “${String(block.label)}” reads it`,
                where: OWN,
                want: { kind: 'filled', value: String(input.fieldId) },
                otherwise: 'refuse',
                cure: `Make “${fieldLabel(design, String(input.fieldId))}” a must on the form, or let “${String(block.label)}” work without it.`,
              },
            });
        }
        const ring = (rows(design, 'codeRings') as unknown as CodeRing[]).find(
          (one) => one.logicBlockId === block.logicBlockId,
        );
        for (const set of rows(use, 'sets')) {
          const said = ring?.answers[String(set.port)];
          keeps.push({
            entityId,
            value: String(set.fieldId),
            by: String(block.label),
            ...(set.when === 'always' ? { only: true as const } : {}),
            ...(said
              ? {
                  answers:
                    said.kind === 'between' && Number(set.decimals) > 0
                      ? { ...said, places: Number(set.decimals) }
                      : said,
                }
              : {}),
          });
        }
        if (use.proposes) continue; // a rule that fails is gone on without
        if (!ring) {
          open.push({
            block: 'own code',
            entityId,
            subject: String(block.logicBlockId),
            why: `“${String(block.label)}” can refuse a save, and it does not say what helps then.`,
          });
          continue;
        }
        const wrong = codeRingProblem(
          block as unknown as LogicBlockDefinition,
          ring,
        );
        const add = (want: Want, says: string, cure: string) =>
          needs.push(
            ...actIds.map((actId) => ({
              actId,
              need: {
                block: 'own code',
                says,
                where: OWN,
                want,
                otherwise: 'refuse' as const,
                cure,
              },
            })),
          );
        if (wrong)
          add(
            { kind: 'never', why: wrong },
            `“${String(block.label)}” has to state what it may answer`,
            'Let the program state it, and save it again.',
          );
        for (const { says, helps } of ring.refuses)
          if (helps.kind === 'act')
            add(
              { kind: 'settled', by: [helps.actId] },
              `“${String(block.label)}” may answer “${says}”, and what helps then has to be possible`,
              'Name something that somebody can do, or give somebody the right to do it.',
            );
          else
            for (const id of helps.fieldIds)
              add(
                { kind: 'filled', value: id, asked: false },
                `“${String(block.label)}” may answer “${says}”, and “${fieldLabel(design, id)}” has to be there to change`,
                'Show that field on the form, or name another way to help.',
              );
      }
    return { needs, keeps, open };
  },
});

/** That walk compiles every condition, so it cannot be asked of a design with
 * one it does not know; such a one is told as "not known" by itself. */
const knownConditions = (design: unknown): boolean =>
  live(design, 'stateMachines').every((machine) =>
    rows(machine, 'transitions').every((t) =>
      rows(t, 'conditions').every((c) => String(c.kind) in CONDITION_ASKS),
    ),
  );
/** Records of two types that wait for each other: the walk there is already. */
registerConfigBlock({
  block: 'waits for each other',
  nature: {
    ...PLAIN,
    changed: { none: 'It is no block of its own.' },
    takenOff: { none: 'It is no block of its own.' },
  },
  reads: ['stateMachines.transitions.conditions'],
  states: (design): Statement => ({
    open:
      knownConditions(design) && mutualWaitUnchecked(design)
        ? [
            {
              block: 'waits for each other',
              subject: 'stateMachines',
              why: 'The design has more rules and steps between its record types than are followed.',
            },
          ]
        : [],
  }),
});
export const waitsFound = (design: unknown) =>
  knownConditions(design) ? mutualWaits(design) : [];

/** Rights and roles are read by the walk itself (WHO). */
registerConfigBlock({
  block: 'role',
  nature: {
    ...PLAIN,
    givesRight: true,
    changed: {
      by: ['saveStaffRole', 'narrowPermission', 'unNarrowPermission'],
    },
    takenOff: {
      none: 'No change takes a role off a live design; it is taken from people.',
    },
  },
  reads: ['permissions', 'staffRoles', 'operationRoleNarrowings', 'modules'],
  states: () => ({}),
});

const shows = (by: readonly string[], off: Nature['takenOff']): Nature => ({
  ...PLAIN,
  changed: { by },
  takenOff: off,
});
const STAYS = { none: 'No change takes it off a live design.' } as const;
for (const [place, because, nature] of [
  [
    'menuCounts',
    'shows a number beside an entry of the menu, of what the person may read',
    shows(['declareMenuCount'], { by: ['declareMenuCount'] }),
  ],
  ['companyLook', 'colours', shows(['declareCompanyLook'], STAYS)],
  [
    'firstPages',
    'which page a role sees first',
    shows(['declareFirstPage'], { by: ['declareFirstPage'] }),
  ],
  ['groupedReports', 'shows figures', shows(['addReportRevision'], STAYS)],
  [
    'recordCodes',
    'shows a code',
    shows(['declareRecordCodes'], { by: ['declareRecordCodes'] }),
  ],
  [
    'farDates',
    'warns about a date',
    shows(['declareFarDates'], { by: ['declareFarDates'] }),
  ],
  [
    'changeHistories',
    'shows what changed',
    shows(['declareChangeHistory'], { by: ['declareChangeHistory'] }),
  ],
  [
    'newBeside',
    'a second way to an act that states itself',
    shows(['declareNewBeside'], { by: ['declareNewBeside'] }),
  ],
  [
    'documentTemplateRevisions',
    'how a paper looks',
    shows(['addDocumentTemplateRevision'], { by: ['retireDocumentTemplate'] }),
  ],
  [
    'documentTemplatePointers',
    'which paper is in use',
    shows(['addDocumentTemplateRevision'], { by: ['retireDocumentTemplate'] }),
  ],
] as const)
  asksNothing(place, because, nature);

/**
 * Places nobody has stated yet, each with what it would take. The check says
 * "not known" of every design that has one, and each counts as money, as stock
 * and as a right until it says otherwise. Whoever states one takes its line off.
 */
for (const [place, because] of [
  [
    'billingPlans',
    'engine: what a price rule needs of a record before it bills',
  ],
  ['companyBudget', 'which accounts a budget is read against'],
  ['connectorBindings', 'an outside service that fills an address'],
  ['costObjects', 'engine: what a posting has to name'],
  ['customerLinks', 'a customer who answers over a link; it ends by itself'],
  ['documentFields', 'a file or a signature: who gives it, and in which stage'],
  ['documentTaxes', 'engine: the tax code of a line before it is issued'],
  ['dueRules', 'engine: what makes something due again'],
  ['fileImports', 'which boxes a file fills in'],
  ['ledgerDimensions', 'engine: a name on an entry'],
  ['lineFills', 'a button that fills in lines from another record'],
  ['meterReadings', 'engine: a reading needs its record, day and number'],
  ['monthlyBooks', 'which totals are booked each month'],
  ['openItemApplications', 'engine: what using a payment needs'],
  ['openItemPostings', 'engine: accounts for each role before Issue'],
  ['openItems', 'engine: what Issue and Void ask for'],
  ['operations.opens', 'a step that opens a record: its required values'],
  ['operations.workLog', 'engine: what a log entry needs'],
  ['orderedCosts', 'shows a figure of two documents'],
  ['outsidePages', 'what a customer sees and may press'],
  ['outsideViews', 'what a customer sees, and in which stages'],
  ['ownCompanyBills', 'engine: a bill between two companies of one owner'],
  ['partnerCodes', 'a code that has to be known of a partner'],
  ['postingRules', 'engine: which values a posting needs'],
  ['progressLinks', 'a count: a line may not take more than is left'],
  ['progressMeasures', 'a count: what is left, and of what'],
  ['recordCopies', 'a button that copies a record: its required values'],
  ['recordFollowers', 'a record that moves when another one does'],
  ['roleReads', 'what a role does not see, and so cannot fill in'],
  ['stepDeadlines', 'by when a stage has to be done'],
  ['timeClockRules', 'engine: what a clock asks for'],
  ['cardCollections', 'cards that gather records; nobody has tried it'],
  ['documentMatches', 'engine: which papers have to agree, and by how much'],
  ['mapPlacements', 'where a map stands; nobody has tried it'],
  ['ownPages', 'what each part of a page of its own offers to do'],
  ['stockBack', 'within how many days goods may come back'],
  ['formulaRules.taken', 'a total that other records may not take more of'],
] as const)
  notKnownYet(place, because);

/** Parts of a design that are no kind of block: how it is written down, where it
 * is kept, and what reads it. */
export const NO_BLOCK: Readonly<Record<string, string>> = {
  assertions: 'tests of the release',
  catalogPricing: 'which list a price is read from',
  capabilityRequirements: 'which engines the release needs',
  documentCategories: 'names of kinds of files',
  hashAlgorithm: 'how it is written down',
  impactAnalyses: 'what a release changed',
  kind: 'how it is written down',
  languageVersion: 'how it is written down',
  normalizationProfileVersion: 'how it is written down',
  canonicalizationProfileVersion: 'how it is written down',
  package: 'its name',
  schemaVersion: 'how it is written down',
  queries: 'reads; who may read is a right',
  storageMappings: 'where it is kept',
};
