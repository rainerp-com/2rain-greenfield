/**
 * JOB-RIGHT-1: what an owner says of records that must outlast a change of
 * another one. Both rules stand on the Archive operation of the record type
 * they are about, so a type without one compiles to the bytes it had.
 *
 * - `whileLinked`: while the record this one links to is in one of the named
 *   states, a record of this type in one of its own named states stays as it
 *   is ("while the Job is Agreed, a Section that is Part of the job"): no edit,
 *   archive, restore or other link, and no write of its lines. Nothing joins
 *   or leaves them either: an action into or out of those states is refused
 *   but for the ones the owner names (an extra is approved, and withdrawn),
 *   and a new record is linked there only where such an action lets it in.
 *   Work on it goes on: an action of a line, or one between two of the named
 *   states, is judged by its result. It is refused only when it changes a
 *   held figure (`heldFigures`): what the linked record takes from this one,
 *   and this one's own totals in money. An action the owner names may do so.
 *   Hours, counts and quantities the linked record does not take show
 *   progress, and stay free.
 * - `afterArchive`: links to this type that stay when a record of it is
 *   archived ("a labour type is no longer offered"). Old records keep it and
 *   can still be edited and restored; a new choice of it is refused, as of any
 *   archived record.
 */
import { z } from 'zod';

import {
  active,
  isBookedType,
  linkedStateSource,
  rows,
  target,
  type Json,
} from './record-fact.js';

/** A lower runtime would archive what was agreed. */
export const KEPT_RECORDS_OPERATION_READER = 217;

/** The writer's one refusal code for a write `whileLinked` holds back. */
export const RECORD_KEPT = 'MODULE_RECORD_KEPT';
export const MAX_KEPT_WHILE = 4;
export const MAX_KEPT_LINKS = 40;

// The language schemas import this file, so it declares its own ID shape.
const id = z
  .string()
  .min(5)
  .max(180)
  .regex(
    /^[a-z][a-z0-9]*(?:\.[a-z][a-z0-9]*)+:[a-z][a-z0-9]*(?:[._-][a-z0-9]+)*$/u,
  );
const ids = (most: number) => z.array(id).min(1).max(most);

const declaredWhile = {
  /** A single stored link of the record type. */
  relationId: id,
  /** States of the linked record type. */
  linkedStateIds: ids(12),
  /** States of this record type. */
  stateIds: ids(12),
  /** Transitions of this type into, out of or between those states that may
   * change what is agreed. */
  transitionIds: z.array(id).max(24),
};
export const KeptWhileDefinition = z.strictObject(declaredWhile);
export type KeptWhileDefinition = z.infer<typeof KeptWhileDefinition>;
export const KeptRecordsDefinition = z.strictObject({
  whileLinked: z
    .array(KeptWhileDefinition)
    .min(1)
    .max(MAX_KEPT_WHILE)
    .optional(),
  afterArchive: ids(MAX_KEPT_LINKS).optional(),
});
export type KeptRecordsDefinition = z.infer<typeof KeptRecordsDefinition>;

const some = z.array(id).max(64);
const CompiledKeptWhile = z.strictObject({
  ...declaredWhile,
  /** The figures an action that is not named may not change. */
  held: z.strictObject({
    /** Totals of the linked record over records of this type. */
    given: some,
    /** Totals of this record over its lines. */
    totals: some,
    /** Stored values that make money of such totals. */
    values: some,
  }),
  stateFieldId: id,
  linkedEntityId: id,
  linkedStateFieldId: id,
  /** One of the named actions lets a record in from outside, so a new one may
   * be linked while the linked record stands there. */
  open: z.boolean(),
  /** Its line tables, and the line tables of those, each by its parent link. */
  lines: z.array(
    z.strictObject({ entityId: id, relationId: id, parentEntityId: id }),
  ),
});
export type CompiledKeptWhile = z.infer<typeof CompiledKeptWhile>;
/** The compiled rules an Archive operation's catalog effect carries. */
export const CompiledKeptRecords = z.strictObject({
  whileLinked: z.array(CompiledKeptWhile).min(1).max(MAX_KEPT_WHILE).optional(),
  afterArchive: ids(MAX_KEPT_LINKS).optional(),
});
export type CompiledKeptRecords = z.infer<typeof CompiledKeptRecords>;

const effectOf = (operation: Json) => operation.effect as Json | undefined;
/** The live Archive operation of a record type, in a design or a catalog. */
export const archiveOperationOf = (
  source: unknown,
  entityId: string,
): Json | undefined =>
  rows(source, 'operations').find(
    (op) =>
      active(op) &&
      effectOf(op)?.kind === 'archiveRecordEffect' &&
      target(effectOf(op)!.entity) === entityId,
  );
const keepsOf = (operation: Json) =>
  effectOf(operation)?.keeps as KeptRecordsDefinition | undefined;

/** Presence is decided from the declaration, never from a floor. */
export const declaresKeptRecords = (revision: unknown): boolean =>
  rows(revision, 'operations').some((op) => active(op) && keepsOf(op));

/** Every link that stays when the record it names is archived. */
export const linksKeptAfterArchive = (source: unknown): ReadonlySet<string> =>
  new Set(
    rows(source, 'operations').flatMap((op) =>
      active(op) ? (keepsOf(op)?.afterArchive ?? []) : [],
    ),
  );

const machineOf = (revision: unknown, entityId: string) =>
  rows(revision, 'stateMachines').find(
    (m) => active(m) && target(m.entity) === entityId,
  );
const stateIdsOf = (machine: Json) =>
  rows(machine, 'states').map((s) => String(s.stateId));

function linesOf(revision: unknown, entityId: string) {
  const found: CompiledKeptWhile['lines'] = [];
  const parents = [entityId];
  for (const parent of parents)
    for (const r of rows(revision, 'relations')) {
      const line = target(r.sourceEntity);
      if (
        !active(r) ||
        r.ownership !== 'parentScopedChild' ||
        target(r.targetEntity) !== parent ||
        parents.includes(line)
      )
        continue;
      parents.push(line);
      found.push({
        entityId: line,
        relationId: String(r.relationId),
        parentEntityId: parent,
      });
    }
  return found;
}

/** A link of this type the first rule can be put on. */
export interface KeptWhileLink {
  readonly relationId: string;
  readonly linkedEntityId: string;
  readonly linkedStateFieldId: string;
  readonly stateFieldId: string;
  /** The states either side offers: never the first one. */
  readonly linkedStateIds: readonly string[];
  readonly stateIds: readonly string[];
  /** Every action of this record type. */
  readonly transitions: readonly {
    readonly id: string;
    readonly label: string;
    readonly from: string;
    readonly to: string;
  }[];
}
/** Actions a customer decides on a link: the database makes them itself and
 * asks no rule of an action, so they are never the ones that are stopped. */
const decidedByCustomer = (revision: unknown): ReadonlySet<string> => {
  const operations = new Set(
    rows(revision, 'customerLinks').flatMap((link) => {
      const purpose = link.purpose as Json | undefined;
      return purpose?.kind === 'decide' && active(link)
        ? [
            String(purpose.approveOperationId),
            String(purpose.declineOperationId),
          ]
        : [];
    }),
  );
  return new Set(
    rows(revision, 'operations')
      .filter((op) => operations.has(String(op.operationId)))
      .map((op) => target(effectOf(op)?.transition)),
  );
};
/** The actions of a rule that a customer decides and the owner has not named:
 * the database makes them itself and compares no figure either. */
export const decidedAcross = (
  revision: unknown,
  link: Pick<KeptWhileLink, 'transitions'>,
  rule: Pick<KeptWhileDefinition, 'stateIds' | 'transitionIds'>,
) => {
  const decided = decidedByCustomer(revision);
  return touching(link.transitions, rule.stateIds).filter(
    ({ id }) => decided.has(id) && !rule.transitionIds.includes(id),
  );
};
/** The actions that lead into or out of a set of stages. */
export const crossing = (
  transitions: KeptWhileLink['transitions'],
  stateIds: readonly string[],
) =>
  transitions.filter(
    ({ from, to }) => stateIds.includes(from) !== stateIds.includes(to),
  );
/** Those, and the ones between two stages of the set: all an owner can name. */
export const touching = (
  transitions: KeptWhileLink['transitions'],
  stateIds: readonly string[],
) =>
  transitions.filter(
    ({ from, to }) => stateIds.includes(from) || stateIds.includes(to),
  );
export function keptWhileLinks(
  revision: unknown,
  entityId: string,
  /** The compiler's census of lifecycles only a person's own action moves; a
   * writer of the platform (an invoice that is issued) asks no such rule. */
  guardable?: ReadonlySet<string>,
): KeptWhileLink[] {
  const machine = machineOf(revision, entityId);
  if (
    !machine ||
    (guardable && !guardable.has(String(machine.machineId))) ||
    !/:entity\.custom_/u.test(entityId) ||
    !archiveOperationOf(revision, entityId) ||
    rows(revision, 'relations').some(
      (r) =>
        active(r) &&
        r.ownership === 'parentScopedChild' &&
        target(r.sourceEntity) === entityId,
    )
  )
    return [];
  const later = (of: Json) =>
    stateIdsOf(of).filter((state) => state !== target(of.initialState));
  return rows(revision, 'relations').flatMap((r) => {
    // Asked first: only a link of this type leads anywhere.
    if (target(r.sourceEntity) !== entityId) return [];
    const relationId = String(r.relationId);
    const source = linkedStateSource(revision, entityId, relationId);
    const linked = source && machineOf(revision, source.targetEntityId);
    return source && linked && r.ownership !== 'parentScopedChild'
      ? [
          {
            relationId,
            linkedEntityId: source.targetEntityId,
            linkedStateFieldId: source.stateFieldId,
            stateFieldId: String(
              (machine.stateField as Json | undefined)?.fieldId ??
                String(machine.machineId).replace(':', ':derived_state_field.'),
            ),
            linkedStateIds: later(linked),
            stateIds: later(machine),
            transitions: rows(machine, 'transitions').map((t) => ({
              id: String(t.transitionId),
              label: String(t.label),
              from: target(t.fromState),
              to: target(t.toState),
            })),
          },
        ]
      : [];
  });
}

const LOOKS_AT_ARCHIVED = new Set<unknown>(['linkedActive', 'linksAgree']);
/** Every ID a part of the design names, but in what only shows or reads it. */
function namedIn(revision: unknown): ReadonlySet<string> {
  const shown = new Set([
    'relations',
    'fields',
    'surfaces',
    'queries',
    'permissions',
    'entities',
    'formulaRules',
    'package',
  ]);
  const found = new Set<string>();
  const walk = (value: unknown): void => {
    if (typeof value === 'string') found.add(value);
    else if (Array.isArray(value)) value.forEach(walk);
    // SMALL-GAPS-275: these two look at an archived record themselves.
    else if (LOOKS_AT_ARCHIVED.has((value as Json | null)?.kind)) return;
    else if (value && typeof value === 'object')
      for (const [key, part] of Object.entries(value))
        // The generic "set this link", and these rules themselves.
        if (key !== 'keeps') walk(part);
  };
  for (const [key, part] of Object.entries(revision as Json))
    if (!shown.has(key))
      walk(
        key === 'operations'
          ? rows(revision, 'operations').map((op) =>
              effectOf(op)?.kind === 'setRelationEffect'
                ? null
                : // What an input or a formula reads stays readable.
                  { ...op, inputContract: null },
            )
          : part,
      );
  return found;
}

/**
 * The links to a record type that may stay when a record of it is archived.
 * A type that is booked or whose link something else rests on (a posting, a
 * stock slip, a count, a linked step, a rule on an action) is not offered:
 * there an archived record would be missed by more than a list.
 */
export function endingLinks(revision: unknown, entityId: string): Json[] {
  if (
    !/:entity\.custom_/u.test(entityId) ||
    !archiveOperationOf(revision, entityId) ||
    isBookedType(revision, entityId)
  )
    return [];
  const links = rows(revision, 'relations').filter(
    (r) =>
      active(r) &&
      r.cardinality === 'manyToOne' &&
      r.ownership === 'reference' &&
      r.archiveBehavior === 'restrict' &&
      target(r.targetEntity) === entityId &&
      target(r.sourceEntity) !== entityId &&
      /:entity\.custom_/u.test(target(r.sourceEntity)),
  );
  if (!links.length) return [];
  const named = namedIn(revision);
  // The first rule reads the linked record's stage, so that record stays live.
  const kept = new Set(
    rows(revision, 'operations').flatMap((op) =>
      (keepsOf(op)?.whileLinked ?? []).map((one) => one.relationId),
    ),
  );
  return links.filter((r) => {
    const relationId = String(r.relationId);
    return !named.has(relationId) && !kept.has(relationId);
  });
}

interface Figure {
  readonly id: string;
  readonly label: string;
}
export interface HeldFigures {
  readonly given: readonly Figure[];
  readonly totals: readonly Figure[];
  readonly values: readonly Figure[];
  /** Its other totals, which an action may still change. */
  readonly free: readonly Figure[];
  /** A held total over records that only link to it: nothing keeps those. */
  readonly loose: (Figure & { readonly of: string }) | null;
}
/**
 * The figures a rule holds: every total the linked record takes over records
 * of this type, with the totals each is made of, and this type's own totals in
 * money. Read from the design, so that the approver reads what the writer
 * compares.
 */
export function heldFigures(
  definition: unknown,
  entityId: string,
  rule: Pick<CompiledKeptWhile, 'relationId' | 'linkedEntityId'>,
): HeldFigures {
  const fields = new Map(
    rows(definition, 'fields').map((f) => [String(f.fieldId), f]),
  );
  const logical = new Set(
    rows(definition, 'logicalFields')
      .filter((f) => f.logicalType === 'money')
      .map((f) => String(f.fieldId)),
  );
  const rollups = new Map(
    rows(definition, 'rollups').map((r) => [String(r.fieldId), r]),
  );
  const made = new Map(
    [
      ...rows(definition, 'derivedDecimals'),
      ...rows(definition, 'derivedTotals'),
    ].map((one) => [String(one.fieldId), one]),
  );
  const figure = (of: string): Figure => ({
    id: of,
    label: String(
      (rollups.get(of) ?? made.get(of))?.label ?? fields.get(of)?.label ?? of,
    ),
  });
  /** The fields a term or a condition reads. */
  const reads = (value: unknown): string[] =>
    Array.isArray(value)
      ? value.flatMap(reads)
      : value && typeof value === 'object'
        ? Object.entries(value).flatMap(([key, part]) =>
            key === 'fieldId' ? [String(part)] : reads(part),
          )
        : [];
  const isMoney = (of: string, seen: readonly string[] = []): boolean => {
    if (seen.includes(of)) return false;
    const type = fields.get(of)?.fieldType as Json | undefined;
    if (type?.kind === 'moneyFieldType' || logical.has(of)) return true;
    const total = rollups.get(of);
    if (total)
      return (
        total.operator !== 'count' &&
        isMoney(String(total.aggregandFieldId), [...seen, of])
      );
    // A figure that is only shown has no type of its own: money in, money out.
    return (
      type === undefined &&
      reads(made.get(of)?.expression).some((one) => isMoney(one, [...seen, of]))
    );
  };
  const own = [...rollups.values()].filter(
    // Clocked time is no record of a type.
    (r) => r.entityId === entityId && r.relationId !== undefined,
  );
  const ownIds = new Set(own.map((r) => String(r.fieldId)));
  /** Everything of this record that a figure is made of. */
  const parts = (of: string, found = new Set<string>()): Set<string> => {
    if (found.has(of)) return found;
    found.add(of);
    const one = made.get(of);
    if (one?.entityId === entityId)
      for (const part of reads(one.expression)) parts(part, found);
    return found;
  };
  const given = [...rollups.values()].filter(
    (r) =>
      r.entityId === rule.linkedEntityId && r.relationId === rule.relationId,
  );
  const held = new Set<string>();
  const values = new Set<string>();
  for (const total of given)
    for (const of of reads([
      { fieldId: total.aggregandFieldId ?? '' },
      total.filter,
      total.window,
    ]))
      for (const part of parts(of)) if (ownIds.has(part)) held.add(part);
  for (const of of ownIds) if (isMoney(of)) held.add(of);
  for (const [of, one] of made) {
    if (one.entityId !== entityId || !isMoney(of)) continue;
    const all = parts(of);
    if (![...all].some((part) => ownIds.has(part))) continue;
    for (const part of all)
      if (ownIds.has(part)) held.add(part);
      else if (fields.get(part)?.entityId === entityId || made.has(part))
        values.add(part);
  }
  const lines = new Set(
    rows(definition, 'relations')
      .filter((r) => r.ownership === 'parentScopedChild')
      .map((r) => String(r.relationId)),
  );
  const loose = own.find(
    (r) => held.has(String(r.fieldId)) && !lines.has(String(r.relationId)),
  );
  return {
    given: given.map((r) => figure(String(r.fieldId))),
    totals: [...held].map(figure),
    // A figure that is only shown is made anew from the others.
    values: [...values].filter((of) => fields.has(of)).map(figure),
    free: [...ownIds].filter((of) => !held.has(of)).map(figure),
    loose: loose
      ? {
          ...figure(String(loose.fieldId)),
          of: target(
            rows(definition, 'relations').find(
              (r) => r.relationId === loose.relationId,
            )?.sourceEntity,
          ),
        }
      : null,
  };
}

/** Why a total cannot stand beside a rule: it adds records nothing keeps. */
export function keptTotalProblem(
  definition: unknown,
): { readonly subject: string; readonly rule: string } | null {
  for (const operation of rows(definition, 'operations').filter(active)) {
    const entityId = target(effectOf(operation)?.entity);
    for (const { relationId } of keepsOf(operation)?.whileLinked ?? []) {
      const linkedEntityId = target(
        rows(definition, 'relations').find((r) => r.relationId === relationId)
          ?.targetEntity,
      );
      const { loose, given } = heldFigures(definition, entityId, {
        relationId,
        linkedEntityId,
      });
      if (!loose) continue;
      const label = (of: string) =>
        String(
          rows(definition, 'entities').find((e) => e.entityId === of)?.label,
        );
      const [type, linked, of] = [entityId, linkedEntityId, loose.of].map(
        label,
      );
      return {
        subject: String(operation.operationId),
        rule: `A ${type!} record stays as it was agreed with its ${linked!}, but its total “${loose.label}” adds ${of!} records that only link to it. Those can still be changed, and what was agreed would change with them${
          given.length
            ? ` (${quoted(
                given.map((one) => one.label),
                'and',
              )} of the ${linked!})`
            : ''
        }. Make them lines of the ${type!} record, leave that total out, or do without the rule that keeps the record.`,
      };
    }
  }
  return null;
}

/** Why a declared rule cannot be kept, or null (the compiler). */
export function keptRecordsProblem(
  revision: unknown,
  guardable?: ReadonlySet<string>,
): { readonly subject: string; readonly rule: string } | null {
  for (const operation of rows(revision, 'operations').filter(active)) {
    const keeps = keepsOf(operation);
    if (!keeps) continue;
    const subject = String(operation.operationId);
    const entityId = target(effectOf(operation)!.entity);
    const links = keptWhileLinks(revision, entityId, guardable);
    const whole = (keeps.whileLinked ?? []).every((one) => {
      const link = links.find((l) => l.relationId === one.relationId);
      return (
        link &&
        one.stateIds.every((state) => link.stateIds.includes(state)) &&
        one.linkedStateIds.every((state) =>
          link.linkedStateIds.includes(state),
        ) &&
        one.transitionIds.every((move) =>
          touching(link.transitions, one.stateIds).some(
            ({ id }) => id === move,
          ),
        ) &&
        !decidedAcross(revision, link, one).length
      );
    });
    if (
      !whole ||
      new Set((keeps.whileLinked ?? []).map((one) => one.relationId)).size !==
        (keeps.whileLinked ?? []).length
    )
      return {
        subject,
        rule: 'a record is kept while a record it links to is in a stage: one link each, from a type only its own actions move, to a type with stages that the same company owns and people can read, never in the first stage of either type, and with actions only that lead into, out of or between the kept stages; an action a customer decides on a link is one of them',
      };
    const ending = new Set(
      endingLinks(revision, entityId).map((r) => String(r.relationId)),
    );
    if ((keeps.afterArchive ?? []).some((one) => !ending.has(one)))
      return {
        subject,
        rule: 'a link stays after an archive only where it is an optional or required reference from a record type the owner built, to one that is not booked, and no posting, stock slip, count, linked step or rule on an action rests on it. Leave the link out, or take off first what rests on it',
      };
  }
  return keptTotalProblem(revision);
}

const heldIds = (
  revision: unknown,
  entityId: string,
  link: Pick<KeptWhileLink, 'relationId' | 'linkedEntityId'>,
): CompiledKeptWhile['held'] => {
  const { given, totals, values } = heldFigures(revision, entityId, link);
  const ids = (of: readonly Figure[]) => of.map(({ id }) => id).sort();
  return { given: ids(given), totals: ids(totals), values: ids(values) };
};

/** The compiled rules; null when a declared one cannot be compiled. */
export function compiledKeptRecords(
  revision: unknown,
  entityId: string,
  keeps: KeptRecordsDefinition,
): CompiledKeptRecords | null {
  const links = keptWhileLinks(revision, entityId);
  const whileLinked = (keeps.whileLinked ?? []).flatMap((one) => {
    const link = links.find((l) => l.relationId === one.relationId);
    return link
      ? [
          {
            relationId: one.relationId,
            linkedStateIds: [...one.linkedStateIds],
            stateIds: [...one.stateIds],
            transitionIds: [...one.transitionIds],
            open: link.transitions.some(
              ({ id, from, to }) =>
                one.transitionIds.includes(id) &&
                one.stateIds.includes(to) &&
                !one.stateIds.includes(from),
            ),
            stateFieldId: link.stateFieldId,
            linkedEntityId: link.linkedEntityId,
            linkedStateFieldId: link.linkedStateFieldId,
            held: heldIds(revision, entityId, link),
            lines: linesOf(revision, entityId),
          },
        ]
      : [];
  });
  if (whileLinked.length !== (keeps.whileLinked ?? []).length) return null;
  return {
    ...(whileLinked.length ? { whileLinked } : {}),
    ...(keeps.afterArchive ? { afterArchive: [...keeps.afterArchive] } : {}),
  };
}

const list = (labels: readonly string[], word: 'and' | 'or') =>
  labels.length <= 1
    ? (labels[0] ?? '')
    : `${labels.slice(0, -1).join(', ')} ${word} ${labels.at(-1)!}`;

/** The labels a sentence about `whileLinked` needs, from any definition. */
export function keptWhileWords(
  definition: unknown,
  entityId: string,
  rule: Pick<
    CompiledKeptWhile,
    | 'relationId'
    | 'linkedStateIds'
    | 'stateIds'
    | 'transitionIds'
    | 'linkedEntityId'
  >,
  /** Where the two records stand, for a refusal; the linked one's stage is null
   * where the person may not open it. */
  at?: { readonly own: string | null; readonly linked: string | null },
) {
  const label = (of: string) =>
    String(
      rows(definition, 'entities').find((e) => e.entityId === of)?.label ??
        'record',
    );
  const machine = (of: string) => machineOf(definition, of) ?? {};
  const states = (of: string, wanted: readonly string[]) =>
    rows(machine(of), 'states')
      .filter((s) => wanted.includes(String(s.stateId)))
      .map((s) => String(s.label));
  const moves = rows(machine(entityId), 'transitions').map((t) => ({
    id: String(t.transitionId),
    label: String(t.label),
    from: target(t.fromState),
    to: target(t.toState),
  }));
  const across = crossing(moves, rule.stateIds);
  const names = (of: readonly { readonly label: string }[]) => [
    ...new Set(of.map((move) => move.label)),
  ];
  const isNamed = ({ id }: { readonly id: string }) =>
    rule.transitionIds.includes(id);
  const backMoves = rows(machine(rule.linkedEntityId), 'transitions').map(
    (t) => ({
      label: String(t.label),
      from: target(t.fromState),
      to: target(t.toState),
    }),
  );
  /** The stages of the linked type from which its own actions lead out. */
  const out = new Set(
    backMoves
      .filter(({ to }) => !rule.linkedStateIds.includes(to))
      .map(({ from }) => from),
  );
  for (const state of out)
    for (const { from, to } of backMoves) if (to === state) out.add(from);
  const held = heldFigures(definition, entityId, rule);
  const labels = (of: readonly Figure[]) => [
    ...new Set(of.map((one) => one.label)),
  ];
  return {
    type: label(entityId),
    linked: label(rule.linkedEntityId),
    held: {
      given: labels(held.given),
      own: labels([...held.totals, ...held.values]),
      free: labels(held.free),
    },
    states: states(entityId, rule.stateIds),
    linkedStates: states(rule.linkedEntityId, rule.linkedStateIds),
    /** Its named actions, and the ones into or out of the kept stages that are
     * not: still possible, and not. */
    allowed: names(touching(moves, rule.stateIds).filter(isNamed)),
    stopped: names(across.filter((move) => !isNamed(move))),
    /** Its other actions, from one kept stage to another. */
    between: names(
      moves.filter(
        (move) =>
          !isNamed(move) &&
          rule.stateIds.includes(move.from) &&
          rule.stateIds.includes(move.to),
      ),
    ),
    /** The actions of its lines, by the line type. */
    lines: linesOf(definition, entityId).flatMap((line) => {
      const actions = names(
        rows(machine(line.entityId), 'transitions').map((t) => ({
          label: String(t.label),
        })),
      );
      return actions.length ? [{ type: label(line.entityId), actions }] : [];
    }),
    open: across.some(
      (move) => isNamed(move) && rule.stateIds.includes(move.to),
    ),
    /** Its named actions that are possible from where it stands. */
    instead: names(
      moves.filter((move) => isNamed(move) && move.from === at?.own),
    ),
    /** The linked type's actions out of its named stages; from where the
     * record stands, the ones that lead there, at once or in the end. */
    back: names(
      backMoves.filter(({ from, to }) =>
        at?.linked
          ? from === at.linked &&
            (!rule.linkedStateIds.includes(to) || out.has(to))
          : rule.linkedStateIds.includes(from) &&
            !rule.linkedStateIds.includes(to),
      ),
    ),
    known: at ? at.linked !== null : true,
  };
}
type Words = ReturnType<typeof keptWhileWords>;
/** The labels of figures by their ids, from any definition that has them. */
export const figureLabels = (
  definition: unknown,
  ids: readonly string[],
): string[] => [
  ...new Set(
    [...rows(definition, 'rollups'), ...rows(definition, 'fields')]
      .filter((one) => ids.includes(String(one.fieldId)))
      .map((one) => String(one.label)),
  ),
];
const quoted = (labels: readonly string[], word: 'and' | 'or') =>
  list(
    labels.map((one) => `“${one}”`),
    word,
  );
const wayBack = (w: Words) =>
  !w.known
    ? ` Ask somebody who may open the ${w.linked}.`
    : w.back.length
      ? ` To change it, first use ${quoted(w.back, 'or')} on the ${w.linked}.`
      : ` No action of the ${w.linked} leads back from where it is now.`;

/** The actions that are judged by what they change, and what that is. */
const judged = (w: Words) => [
  ...(w.between.length ? [quoted(w.between, 'and')] : []),
  ...w.lines.map(
    ({ type, actions }) => `${quoted(actions, 'and')} on its ${type}`,
  ),
];
const JUDGED = (w: Words) => {
  const held = [
    ...(w.held.given.length
      ? [`${quoted(w.held.given, 'or')} of the ${w.linked}`]
      : []),
    ...(w.held.own.length
      ? [`${quoted(w.held.own, 'or')} of the ${w.type} record`]
      : []),
  ];
  return [
    held.length
      ? `, but one is refused when it would change ${list(held, 'or')}, or which lines count there.`
      : '.',
    ...(w.held.free.length
      ? [
          `${quoted(w.held.free, 'and')} of the ${w.type} record can still change.`,
        ]
      : []),
  ].join(' ');
};

export const KEPT_SENTENCES = Object.freeze({
  /** What the owner, the assistant and the approver read. */
  whileLinked: (w: Words) =>
    [
      `While the linked ${w.linked} is ${list(w.linkedStates, 'or')}, a ${w.type} record that is ${list(w.states, 'or')} stays as it is: nobody can edit, archive or restore it, link it to another ${w.linked}, or add, change or remove its lines.`,
      ...(w.stopped.length
        ? [
            `${quoted(w.stopped, 'and')} ${w.stopped.length > 1 ? 'are' : 'is'} refused then too.`,
          ]
        : []),
      ...(w.allowed.length
        ? [
            `${quoted(w.allowed, 'and')} still ${w.allowed.length > 1 ? 'work' : 'works'}, and ${w.allowed.length > 1 ? 'change' : 'changes'} what is ${list(w.states, 'or')}.`,
          ]
        : []),
      ...(judged(w).length
        ? [`${list(judged(w), 'and')} still work${JUDGED(w)}`]
        : []),
      w.open
        ? `A new ${w.type} record can still be made there.`
        : `No other ${w.type} record can be made or linked there.`,
    ].join(' '),
  whileLinkedEnds: (w: Words) =>
    `A ${w.type} record no longer stays as it is while the linked ${w.linked} is ${list(w.linkedStates, 'or')}: it can be edited, archived and restored again, and others can join it.`,
  /** The refusals. They say the rule and not where the linked record stands,
   * which the person may not be allowed to know. */
  refused: (w: Words) =>
    `This ${w.type} record is ${list(w.states, 'or')}. While its ${w.linked} is ${list(w.linkedStates, 'or')} it stays as it was agreed, with its lines. Nothing was changed.${wayBack(w)}`,
  /** An action that is judged by its result: the figures it would change. */
  figures: (w: Words, changed: readonly string[]) =>
    `This would change ${quoted(changed, 'and')}. While a ${w.linked} is ${list(w.linkedStates, 'or')}, a ${w.type} record that is ${list(w.states, 'or')} stays as it was agreed. Nothing was changed.${
      w.instead.length
        ? ` Use ${quoted(w.instead, 'or')} on the ${w.type} record instead.`
        : wayBack(w)
    }`,
  joins: (w: Words) =>
    `While a ${w.linked} is ${list(w.linkedStates, 'or')}, no ${w.type} record joins it or leaves it. Nothing was changed.${wayBack(w)}`,
  busy: (w: Words) =>
    `Somebody is working on this ${w.linked} at the moment. Nothing was changed. Try again.`,
  afterArchive: (type: string, holders: readonly string[]) =>
    `A ${type} record can be archived while ${list(holders, 'and')} still name it: it is then no longer offered. Old ${list(holders, 'and')} keep it, with its name and what they read from it, and can still be edited. Nobody can choose it for a new one. Restoring it offers it again.`,
  afterArchiveEnds: (type: string, holders: readonly string[]) =>
    `A ${type} record can no longer be archived while ${list(holders, 'or')} name it. One that is archived already stays archived.`,
});

/** What a change adds to or takes off these rules, in words (render.ts). */
export function keptRecordLines(from: unknown, to: unknown): string[] {
  const said = (definition: unknown) => {
    const found = new Map<
      string,
      { readonly now: string; readonly over: string }
    >();
    for (const operation of rows(definition, 'operations').filter(active)) {
      const keeps = keepsOf(operation);
      if (!keeps) continue;
      const entityId = target(effectOf(operation)!.entity);
      for (const rule of keeps.whileLinked ?? []) {
        const relation = rows(definition, 'relations').find(
          (r) => r.relationId === rule.relationId,
        );
        const words = keptWhileWords(definition, entityId, {
          ...rule,
          linkedEntityId: target(relation?.targetEntity),
        });
        found.set(`${entityId}:${rule.relationId}`, {
          now: KEPT_SENTENCES.whileLinked(words),
          over: KEPT_SENTENCES.whileLinkedEnds(words),
        });
      }
      if (keeps.afterArchive) {
        const label = (of: string) =>
          String(
            rows(definition, 'entities').find((e) => e.entityId === of)?.label,
          );
        const holders = [
          ...new Set(
            rows(definition, 'relations')
              .filter((r) => keeps.afterArchive!.includes(String(r.relationId)))
              .map((r) => label(target(r.sourceEntity))),
          ),
        ];
        found.set(`${entityId}:after`, {
          now: KEPT_SENTENCES.afterArchive(label(entityId), holders),
          over: KEPT_SENTENCES.afterArchiveEnds(label(entityId), holders),
        });
      }
    }
    return found;
  };
  const before = said(from);
  const after = said(to);
  return [
    ...[...after].flatMap(([key, one]) =>
      before.get(key)?.now === one.now ? [] : [one.now],
    ),
    ...[...before].flatMap(([key, one]) => (after.has(key) ? [] : [one.over])),
  ];
}
