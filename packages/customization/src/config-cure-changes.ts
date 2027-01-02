/**
 * CURE-1: what a proposed fix really changes, read from the two designs and never
 * from the fix's own words. All of it is told to whoever is asked: what is asked no
 * more, what can now be reached without it, who may do something new, what touches
 * money or stock, and every part of the design that differs beside a short list of
 * harmless ones. It also says why a fix is never offered: it gives a right,
 * shows more to somebody, or keeps what is stored in another way.
 */
import {
  together,
  type Whole,
} from '../../canonical-model/src/config-check.js';
import {
  configBlocks,
  natureOf,
  type Act,
  type Approver,
  type Need,
  type Stages,
  type Want,
} from '../../canonical-model/src/config-contract.js';
import {
  byNameOnlyPermissions,
  selectionHolds,
} from '../../canonical-model/src/permission-by-name.js';
import {
  active,
  rows,
  target,
  type Json,
} from '../../canonical-model/src/record-fact.js';
import { relationLabels } from './relation-labels.js';

export type Design = Readonly<Record<string, unknown>>;

export interface CureChanges {
  /** What was asked, shown or done, and is not any more, or can be gone round. */
  readonly drops: readonly string[];
  /** Stages that can now be reached without what stood before them (C3). */
  readonly reaches: readonly string[];
  /** What somebody may do that nobody could, and under which right. */
  readonly opens: readonly string[];
  /** Record types of money or stock that it touches. */
  readonly money: readonly string[];
  /** What somebody took off and what comes back, or takes its place. */
  readonly returns: readonly string[];
  /** Records that could be made and brought to an end, and no longer can; and
   * what an act asks for that it did not. */
  readonly closes: readonly string[];
  /** Every part of the design that differs, but for the harmless ones (C2). */
  readonly touches: readonly string[];
}

const same = (a: unknown, b: unknown) =>
  JSON.stringify(a) === JSON.stringify(b);
const label = (design: Design, id: string): string =>
  String(
    rows(design, 'entities').find((one) => one.entityId === id)?.label ?? id,
  );

/** The rows of a section by their own ID. */
const KEYS = {
  entities: 'entityId',
  fields: 'fieldId',
  relations: 'relationId',
  stateMachines: 'machineId',
  operations: 'operationId',
  queries: 'queryId',
  permissions: 'permissionId',
} as const;
type Section = keyof typeof KEYS;
const byId = (design: Design, section: Section) =>
  new Map(
    rows(design, section).map((row) => [String(row[KEYS[section]]), row]),
  );

/** What of a row says how records are kept, or guards them. The rest (words,
 * order, what a page shows) may change. */
const KEPT: Readonly<Record<Section, (row: Json) => unknown>> = {
  entities: ({ companyOwnership, storage }) => [companyOwnership, storage],
  // A list of answers may grow; that is asked by itself below.
  fields: ({ entity, fieldType, presence, numbering, defaultValue }) => [
    target(entity),
    (fieldType as Json).kind === 'enumFieldType' ? 'choice' : fieldType,
    presence,
    numbering,
    defaultValue,
  ],
  relations: ({
    sourceEntity,
    targetEntity,
    required,
    ownership,
    cardinality,
    archiveBehavior,
  }) => [
    target(sourceEntity),
    target(targetEntity),
    required,
    ownership,
    cardinality,
    archiveBehavior,
  ],
  stateMachines: ({ entity, initialState }) => [
    target(entity),
    target(initialState),
  ],
  // Whose right it takes, what it does, and every engine that hangs on it.
  operations: (row) =>
    Object.fromEntries(
      Object.entries(row).filter(
        ([key]) => !['label', 'precondition', 'changeApproval'].includes(key),
      ),
    ),
  queries: ({ legalEntityScope, permission, sourceEntity }) => [
    legalEntityScope,
    target(permission),
    target(sourceEntity),
  ],
  permissions: ({ action, resource, byNameOnly }) => [
    action,
    target(resource),
    byNameOnly,
  ],
};
const answersOf = (field: Json) =>
  rows(field.fieldType, 'options')
    .filter(active)
    .map((one) => String(one.optionId));
const statesOf = (machine: Json) => [
  ...rows(machine, 'states').map((one) => String(one.stateId)),
  ...rows(machine, 'transitions').map(
    (one) =>
      `${String(one.transitionId)} ${target(one.fromState)} ${target(one.toState)} ${target(one.permission)}`,
  ),
];

/**
 * Why a cure is closed: something that is live is gone, or is kept or guarded
 * in another way than the change itself asked for. Null: nothing stored moves.
 */
export function storedProblem(
  live: Design,
  asked: Design,
  cured: Design,
): string | null {
  for (const section of Object.keys(KEYS) as Section[]) {
    const wanted = byId(asked, section);
    const now = byId(cured, section);
    for (const [id, row] of byId(live, section)) {
      if (!active(row)) continue;
      const next = now.get(id);
      const asks = wanted.get(id);
      if (!next || (!active(next) && (!asks || active(asks))))
        return `${id} is live and would be gone`;
      const kept = KEPT[section];
      if (
        !same(kept(next), kept(row)) &&
        (!asks || !same(kept(next), kept(asks)))
      )
        return `${id} is live and would be kept in another way`;
      const has = new Set(
        section === 'fields'
          ? answersOf(next)
          : section === 'stateMachines'
            ? statesOf(next)
            : [],
      );
      const had =
        section === 'fields'
          ? answersOf(row)
          : section === 'stateMachines'
            ? statesOf(row)
            : [];
      const lost = had.find((one) => !has.has(one));
      if (lost) return `${lost} is live and would be gone`;
    }
  }
  return null;
}

/** A need, whatever its words are, and whether a wider one stands for it. */
const covers = (old: Need, now: Need): boolean => {
  if (now.block !== old.block || !same(now.where, old.where)) return false;
  const [was, is] = [old.want, now.want];
  if (was.kind !== is.kind) return false;
  // One more way to settle it lets go of nothing.
  if (was.kind === 'settled' && is.kind === 'settled')
    return was.by.every((one) => is.by.includes(one));
  if (was.kind === 'filled' && is.kind === 'filled')
    return was.value === is.value;
  return same(was, is);
};
/** All it refuses for, also what the check cannot follow: gone, it is told. */
const asks = (act: Act) =>
  act.needs.filter(
    ({ otherwise, want }) => otherwise === 'refuse' && want.kind !== 'met',
  );
const stillAsks = (now: Act, need: Need) =>
  asks(now).some((one) => covers(need, one));
/** The same thing of the same record, and not for the same: an approval of another
 * role, one stage more. */
const asksOtherwise = (now: Act, need: Need) =>
  asks(now).some(
    (one) =>
      one.block === need.block &&
      one.want.kind === need.want.kind &&
      ['yes', 'stage', 'settled', 'limit'].includes(one.want.kind) &&
      same(one.where, need.where),
  );
/** The same of the record beside it, and in more stages than before. */
const widened = (now: Act, { block, want, where }: Need) =>
  want.kind !== 'stage' || where.at === 'own'
    ? undefined
    : asks(now).flatMap((one) =>
        one.block === block &&
        one.want.kind === 'stage' &&
        same(one.where, where) &&
        want.stateIds.every((id) =>
          (one.want as typeof want).stateIds.includes(id),
        )
          ? [
              (one.want as typeof want).stateIds.filter(
                (id) => !want.stateIds.includes(id),
              ),
            ]
          : [],
      )[0];
/** Where a link leads, seen from the record that has the need. */
function otherEnd(design: Design, where: Need['where']): string {
  if (where.at === 'own') return '';
  const link = byId(design, 'relations').get(where.relationId);
  return target(where.at === 'here' ? link?.sourceEntity : link?.targetEntity);
}
/** Who is asked for a yes, by what people call them. */
const approver = (design: Design, one: Approver): string =>
  one.kind === 'owner'
    ? 'the owner'
    : one.kind === 'anybody'
      ? 'somebody else who may approve it'
      : `the role “${String(rows(design, 'staffRoles').find(({ roleKey }) => roleKey === one.roleKey)?.label ?? one.roleKey)}”`;
/** Everybody who was asked for a yes and is not any more, one for one. */
function unasked(now: Act, { block, want }: Need): readonly Approver[] {
  if (want.kind !== 'yes') return [];
  const left = asks(now).flatMap((one) =>
    one.block === block && one.want.kind === 'yes' ? one.want.steps : [],
  );
  return want.steps.filter((step) => {
    const at = left.findIndex((one) => same(one, step));
    if (at >= 0) left.splice(at, 1);
    return at < 0;
  });
}
/** Its yes may come from the very person who asks. */
const ownYes = (now: Act, { block }: Need): boolean =>
  asks(now).some(
    ({ block: by, want }) => by === block && want.kind === 'yes' && want.alone,
  );
/** Somebody does it: no step of an engine, and nothing that runs by itself. */
const pressed = (act: Act) => act.by.kind === 'person' && !act.runs;
const nameOf = (design: Design, act: Act) => {
  const of = label(design, act.entityId);
  return of === act.entityId ? `“${act.label}”` : `“${act.label}” on ${of}`;
};
/** A link as the check calls it, by where it leads; where two of a type lead
 * there, the name of its box stands with it. */
export function linkName(design: Design, link: Json): string {
  const to = target(link.targetEntity);
  const more = rows(design, 'relations').some(
    (one) =>
      one.relationId !== link.relationId &&
      target(one.sourceEntity) === target(link.sourceEntity) &&
      target(one.targetEntity) === to,
  );
  const of = label(design, to);
  return more
    ? `${relationLabels(design)(String(link.relationId))} (${of})`
    : of;
}
/** A box, a link or a type by its name; else what stands for it. */
function thing(design: Design, id: string): string {
  const field = rows(design, 'fields').find(({ fieldId }) => fieldId === id);
  const link = rows(design, 'relations').find(
    ({ relationId }) => relationId === id,
  );
  return String(field?.label ?? (link ? linkName(design, link) : id));
}

/** A need whose field or link was taken off could not be met by anybody. */
const gone = (design: Design, { want }: Need): boolean =>
  want.kind === 'filled' &&
  !['fields', 'relations'].some((section) =>
    rows(design, section).some(
      (row) =>
        active(row) && [row.fieldId, row.relationId].includes(want.value),
    ),
  );

function dropped(
  before: Whole,
  after: Whole,
  design: Design,
): { readonly drops: string[]; readonly returns: string[] } {
  const drops: string[] = [];
  const returns: string[] = [];
  /** One sentence for all that can be done in one stage more. */
  const wider = new Map<string, readonly string[]>();
  const alsoWhile = (act: Act, of: string, more: readonly string[]) => {
    const states = after.stages.get(of)?.states ?? [];
    const then = `${label(design, act.entityId)} can then also be done while ${label(design, of)} is ${more.map((id) => `“${states.find(({ stateId }) => stateId === id)?.label ?? id}”`).join(' or ')}`;
    wider.set(then, [...(wider.get(then) ?? []), `“${act.label}”`]);
  };
  for (const [actId, act] of before.acts) {
    if (!pressed(act)) continue;
    const now = after.acts.get(actId);
    const name = nameOf(design, act);
    if (!now) {
      drops.push(`${name} is not there any more`);
      continue;
    }
    // A stage that is new is told by itself.
    const states = before.stages.get(act.entityId)?.states ?? [];
    const later = writes(act)
      ? added(act, now, states).filter((id) =>
          states.some(({ stateId }) => stateId === id),
        )
      : [];
    if (later.length) alsoWhile(act, act.entityId, later);
    for (const need of asks(act)) {
      if (stillAsks(now, need)) continue;
      const more = widened(now, need);
      if (more) {
        alsoWhile(act, otherEnd(design, need.where), more);
        continue;
      }
      if (asksOtherwise(now, need)) {
        for (const one of unasked(now, need))
          drops.push(
            `${approver(design, one)} is not asked for a yes to ${name} any more`,
          );
        drops.push(
          need.want.kind === 'yes' && !need.want.alone && ownYes(now, need)
            ? `whoever asks for ${name} can then say yes to it alone, and no second person looks at it`
            : `${name} asks for this in another way: ${need.says}`,
        );
        continue;
      }
      const instead =
        gone(design, need) &&
        now.needs.some(
          (one) =>
            one.block === need.block &&
            one.want.kind === need.want.kind &&
            !act.needs.some((old) => covers(old, one)),
        );
      if (instead)
        returns.push(
          `${name} asks for something new in place of what was taken off: ${need.says}`,
        );
      // The same box, said in another way: a check in place of a must.
      else if (!otherwiseAsked(now, need.want, need))
        drops.push(`${name} no longer asks for this: ${need.says}`);
    }
    // C1: what it shows is part of what it asks a person.
    for (const box of act.shows) {
      const shown = now.shows.find(({ value }) => value === box.value);
      if (!shown)
        drops.push(`${name} no longer shows “${thing(design, box.value)}”`);
      else if (box.must && !shown.must)
        drops.push(
          `“${thing(design, box.value)}” no longer has to be filled in for ${name}`,
        );
    }
    for (const step of act.also ?? []) {
      if (
        now.also?.some(
          (one) => one.actId === step.actId && same(one.where, step.where),
        )
      )
        continue;
      const other = before.acts.get(step.actId);
      if (!other && (now.also?.length ?? 0) >= act.also!.length)
        returns.push(
          `${name} does another step in place of one that was taken off`,
        );
      else
        drops.push(
          `${name} no longer does “${other?.label ?? 'what was taken off'}” as well`,
        );
    }
  }
  for (const [then, all] of wider) drops.push(`${all.join(', ')} on ${then}`);
  // What works by itself: a workflow, and a value that is filled in.
  for (const run of before.runs) {
    const now = after.runs.find(({ runId }) => runId === run.runId);
    const does = (one: typeof run) => [...one.does, ...one.proposes];
    if (!now) drops.push(`the workflow “${run.label}” is not there any more`);
    else if (does(run).some((id) => !does(now).includes(id)))
      drops.push(`the workflow “${run.label}” does less`);
  }
  for (const id of before.keeps.keys())
    if (!after.keeps.has(id))
      drops.push(`“${thing(design, id)}” is no longer filled in by itself`);
  return { drops, returns };
}
/** It has to be filled in all the same, where the act itself asks for it now. */
const otherwiseAsked = (now: Act, want: Want, { where }: Need): boolean =>
  want.kind === 'filled' &&
  where.at === 'own' &&
  (now.shows.some(({ value, must }) => must && value === want.value) ||
    asks(now).some(
      (one) =>
        one.where.at === 'own' &&
        one.want.kind === 'filled' &&
        one.want.value === want.value,
    ));

/** A new action where the press of an old one was taken off. */
function comesBack(asked: Design, cured: Design): string[] {
  const off = new Set(
    rows(asked, 'operations')
      .filter((op) => op.lifecycle === 'retired')
      .map((op) => target((op.effect as Json).transition)),
  );
  return rows(cured, 'stateMachines').flatMap((machine) => {
    const old = rows(
      byId(asked, 'stateMachines').get(String(machine.machineId)),
      'transitions',
    );
    const known = new Set(old.map(({ transitionId }) => transitionId));
    return rows(machine, 'transitions')
      .filter(({ transitionId }) => !known.has(transitionId))
      .flatMap((fresh) =>
        old
          .filter(
            (one) =>
              off.has(String(one.transitionId)) &&
              target(one.fromState) === target(fresh.fromState) &&
              target(one.toState) === target(fresh.toState),
          )
          .map(
            (one) =>
              `“${String(one.label)}” was taken off, and “${String(fresh.label)}” goes the same way; what else “${String(one.label)}” asked for or did is not part of it`,
          ),
      );
  });
}

/**
 * C3: which stages can be reached without a need that stood on every way there.
 * For each need of a move the stages are walked without the moves that ask it,
 * before and after. A new way is held against the old ones besides, and a stage in
 * which a record can be changed again tells what was asked before it.
 */
function reached(before: Whole, after: Whole, design: Design): string[] {
  const told: string[] = [];
  const moves = (whole: Whole, entityId: string) =>
    (whole.of.get(entityId) ?? []).filter(
      (act) => act.to !== undefined && act.by.kind === 'person' && !act.runs,
    );
  const walk = (
    whole: Whole,
    entityId: string,
    through: (act: Act) => boolean,
    start = whole.stages.get(entityId)?.initial ?? '',
  ): ReadonlySet<string> => {
    const at = new Set([start]);
    const own = moves(whole, entityId).filter(through);
    for (const from of at)
      for (const act of own)
        if (!act.from || act.from.includes(from)) at.add(act.to!);
    return at;
  };
  for (const [entityId, { states }] of after.stages) {
    if (!before.stages.has(entityId)) continue;
    const old = moves(before, entityId);
    const now = moves(after, entityId);
    const stage = (id: string) =>
      `“${states.find(({ stateId }) => stateId === id)?.label ?? id}”`;
    const all = walk(before, entityId, () => true);
    const without = (whole: Whole, need: Need) =>
      walk(whole, entityId, (act) => !stillAsks(act, need));
    const seen = new Set<string>();
    const round = new Set<string>();
    const roundKey = (need: Need, id: string) =>
      JSON.stringify([need.block, need.where, need.want, id]);
    // What an act itself asks no more is told of the act (`dropped`).
    const kept = (act: Act, need: Need) => {
      const then = after.acts.get(act.actId);
      return then !== undefined && stillAsks(then, need);
    };
    for (const act of old)
      for (const need of asks(act).filter((one) => kept(act, one))) {
        const key = JSON.stringify([need.block, need.where, need.want]);
        if (seen.has(key)) continue;
        seen.add(key);
        const was = without(before, need);
        for (const id of without(after, need))
          if (all.has(id) && !was.has(id)) {
            round.add(roundKey(need, id));
            told.push(
              `${label(design, entityId)} can now get to ${stage(id)} without this, which “${act.label}” asks for: ${need.says}`,
            );
          }
      }
    // A new way, or an old one from one stage more: each need by itself may have
    // been gone round before, by a way that asked for something else. So it is
    // held against every way that led there, and told what it does not ask. Where
    // nothing led there, against the ways on from the same place.
    const known = new Map(old.map((act) => [act.actId, act]));
    for (const fresh of now) {
      const from = added(known.get(fresh.actId), fresh, states);
      if (!from.length) continue;
      const to = fresh.to!;
      const on = new Set(
        from.flatMap((id) => [
          ...walk(before, entityId, ({ cancels }) => !cancels, id),
        ]),
      );
      const beside = old.filter(
        (act) =>
          act.actId !== fresh.actId &&
          (all.has(to)
            ? (!act.from || act.from.some((id) => all.has(id))) &&
              walk(before, entityId, () => true, act.to).has(to)
            : !act.cancels && (!act.from || act.from.some((id) => on.has(id)))),
      );
      /** All that the old way asks, makes and does, and the new one does not. */
      const less = (act: Act): string[] => {
        const does = `“${fresh.label}” brings ${label(design, entityId)} to ${stage(to)}`;
        return [
          ...asks(act).flatMap((need) =>
            stillAsks(fresh, need) || round.has(roundKey(need, to))
              ? []
              : `${does} without this, which “${act.label}” asks for: ${need.says}`,
          ),
          ...act.shows.flatMap(({ must, value }) =>
            !must || mustGive(fresh, value)
              ? []
              : `${does} and does not ask for “${thing(design, value)}”, which “${act.label}” asks for`,
          ),
          ...(act.also ?? []).flatMap(({ actId }) =>
            fresh.also?.some((one) => one.actId === actId)
              ? []
              : `${does} and does not do “${before.acts.get(actId)?.label ?? actId}”, which “${act.label}” does`,
          ),
          ...(act.alsoMakes ?? []).flatMap(({ entityId: made }) =>
            fresh.alsoMakes?.some((one) => one.entityId === made)
              ? []
              : `${does} and makes no ${label(design, made)}, which “${act.label}” makes`,
          ),
        ];
      };
      // What was asked once may hold no longer: a yes is for one press, a value
      // can be changed, and a step taken back. So it counts as met only where one
      // could go on from the very same stage already without being asked.
      const free = (id: string) =>
        walk(before, entityId, (act) => !less(act).length, id).has(to);
      const onTheWay = (act: Act) =>
        from.some((id) => {
          const ahead = walk(before, entityId, () => true, id);
          return (
            !ahead.has(to) || (act.from ?? [id]).some((at) => ahead.has(at))
          );
        });
      if (!from.every(free))
        for (const act of beside)
          if (!all.has(to) || onTheWay(act)) told.push(...less(act));
    }
    // What was asked before a stage holds no longer once it can be edited there.
    for (const id of reopened(before, after, design, entityId))
      for (const act of old) {
        if (
          (act.from && !act.from.some((one) => all.has(one))) ||
          !walk(before, entityId, () => true, act.to).has(id)
        )
          continue;
        const asked = [
          ...asks(act).map(({ says }) => says),
          ...act.shows
            .filter(({ must }) => must)
            .map(
              ({ value }) => `“${thing(design, value)}” has to be filled in`,
            ),
        ];
        for (const says of asked)
          told.push(
            `${label(design, entityId)} can be changed again while it is ${stage(id)}, and nobody asks again there for this, which “${act.label}” asks for: ${says}`,
          );
      }
  }
  return [...new Set(told)];
}
const mustGive = (act: Act, value: string): boolean =>
  act.shows.some((box) => box.must && box.value === value) ||
  asks(act).some(
    ({ where, want }) =>
      where.at === 'own' && want.kind === 'filled' && want.value === value,
  );
/** The stages from which an act can be done, and could not. */
function added(
  was: Act | undefined,
  is: Act,
  states: Stages['states'],
): readonly string[] {
  const every = states.map(({ stateId }) => stateId);
  const had = new Set(was ? (was.from ?? every) : []);
  return (is.from ?? every).filter((id) => !had.has(id));
}
/** It leaves the record where it stands, and may write it. */
const writes = (act: Act) => !act.to && !act.makes;
/** A new way on from a stage in which the work had ended. */
function goesOn(before: Whole, after: Whole, design: Design): string[] {
  return [...after.acts.values()].flatMap((act) => {
    const stages = before.stages.get(act.entityId);
    if (before.acts.has(act.actId) || !act.to || !act.from || !stages)
      return [];
    return stages.states
      .filter(({ stateId, end }) => end && act.from!.includes(stateId))
      .map(
        (one) =>
          `“${act.label}” goes on with a ${label(design, act.entityId)} that is “${one.label}”, which was the last stage of its work`,
      );
  });
}
/** The stages of a record in which it, or what hangs on it, can be written from
 * now on and could not before. */
function reopened(
  before: Whole,
  after: Whole,
  design: Design,
  entityId: string,
): ReadonlySet<string> {
  const found = new Set<string>();
  const states = after.stages.get(entityId)?.states ?? [];
  for (const act of after.acts.values()) {
    const was = before.acts.get(act.actId);
    if (act.entityId === entityId && writes(act) && (act.from || was?.from))
      for (const id of added(was, act, states)) found.add(id);
    for (const need of was ? asks(was) : [])
      if (need.where.at !== 'own' && otherEnd(design, need.where) === entityId)
        for (const id of act.to ? [] : (widened(act, need) ?? []))
          found.add(id);
  }
  return found;
}

/** Every act that is new, and who may do it. */
function opened(
  before: Whole,
  after: Whole,
  asked: Design,
  cured: Design,
): string[] {
  const stood = new Set(byId(asked, 'permissions').keys());
  const rightOf = new Map(
    rows(cured, 'permissions').map((one) => [
      String(one.permissionId),
      String(one.label),
    ]),
  );
  return [...after.acts.values()].flatMap((act) => {
    if (before.acts.has(act.actId) || !pressed(act) || act.by.kind !== 'person')
      return [];
    const rights = act.by.rights
      .filter(({ to }) => to === 'press')
      .map(
        ({ permissionId }) =>
          `“${rightOf.get(permissionId) ?? permissionId}”${stood.has(permissionId) ? '' : ', a new right, which only those have who hold every right'}`,
      );
    const not = (act.by.notRoles ?? []).map(
      (key) =>
        `“${String(rows(cured, 'staffRoles').find(({ roleKey }) => roleKey === key)?.label ?? key)}”`,
    );
    return [
      `${nameOf(cured, act)} can be done by whoever holds ${rights.join(' and ') || 'no right at all'}${not.length ? `, and not by the role ${not.join(' or ')}` : ''}`,
    ];
  });
}

/** Who works there and what they see, and what somebody outside gets to see. No
 * fix writes there, whatever it writes. */
const PEOPLE_SECTIONS = [
  'staffRoles',
  'operationRoleNarrowings',
  'roleReads',
  'customerLinks',
  'outsideViews',
  'outsidePages',
  'outsideForms',
  'documentEmails',
] as const;
/** The roles that one action under this right is taken from: whoever holds the
 * right may not do it all the same. */
export function takenFrom(
  design: Design,
  permissionId: string,
): ReadonlySet<string> {
  const ops = new Set(
    rows(design, 'operations')
      .filter((op) => target(op.permission) === permissionId)
      .map(({ operationId }) => operationId),
  );
  return new Set(
    rows(design, 'operationRoleNarrowings')
      .filter(({ operationId }) => ops.has(operationId))
      .map(({ roleKey }) => String(roleKey)),
  );
}
/** Links by which it is decided whose records somebody sees. */
const SEEN_BY = ['roleReads', 'customerLinks'] as const;
const decidesWhoSees = (design: Design): ReadonlySet<string> =>
  new Set(
    JSON.stringify(SEEN_BY.map((section) => rows(design, section))).match(
      /[a-z.]+:relation\.[a-z0-9_.-]+/gu,
    ) ?? [],
  );
/** What an act writes, by itself or from whoever does it. */
const writesOf = (act: Act | undefined): ReadonlySet<string> =>
  new Set(
    [...(act?.shows ?? []), ...(act?.fills ?? [])].map(({ value }) => value),
  );
/** A new action stands under a right that is there, and not under the limits that
 * others under the same right have; and who sees what hangs on links. */
function givenByAnAct(asked: Design, cured: Design): string | null {
  const [before, after] = [together(asked), together(cured)];
  const sees = decidesWhoSees(cured);
  const limits = rows(cured, 'operationRoleNarrowings');
  const known = byId(asked, 'operations');
  for (const op of rows(cured, 'operations')) {
    if (known.has(String(op.operationId)) || !active(op)) continue;
    const free = [...takenFrom(asked, target(op.permission))].find(
      (roleKey) =>
        !limits.some(
          (one) =>
            one.operationId === op.operationId && one.roleKey === roleKey,
        ),
    );
    if (free !== undefined)
      return `it lets the role “${String(rows(cured, 'staffRoles').find(({ roleKey }) => roleKey === free)?.label ?? free)}” do something that was taken from it`;
  }
  for (const act of after.acts.values()) {
    const was = before.acts.get(act.actId);
    const states = after.stages.get(act.entityId)?.states ?? [];
    if (!pressed(act) || act.makes) continue;
    const had = was && !added(was, act, states).length ? writesOf(was) : null;
    for (const value of writesOf(act))
      if (sees.has(value) && !had?.has(value))
        return 'it lets somebody change a link by which a role or a customer sees their own records';
  }
  return null;
}

/**
 * Why a fix is never offered, whoever asks: it gives somebody a right or shows
 * somebody more. Less for a role is no right given. A new right belongs to
 * nobody but those who hold all of them; that is told (`opened`).
 */
export function rightProblem(asked: Design, cured: Design): string | null {
  const stood = new Set(
    rows(asked, 'permissions')
      .filter(active)
      .map(({ permissionId }) => String(permissionId)),
  );
  const held = (design: Design) => {
    const byName = byNameOnlyPermissions(design);
    const all = rows(design, 'permissions')
      .filter(active)
      .map((one) => String(one.permissionId));
    return new Map(
      rows(design, 'staffRoles').map((role) => [
        String(role.roleKey),
        new Set(
          all.filter((id) =>
            selectionHolds(
              role.applicationPermissions as 'all' | string[],
              id,
              byName,
            ),
          ),
        ),
      ]),
    );
  };
  const before = held(asked);
  for (const [key, holds] of held(cured)) {
    const role = rows(cured, 'staffRoles').find(
      ({ roleKey }) => roleKey === key,
    )!;
    const named = role.applicationPermissions !== 'all';
    const more = [...holds].find(
      (id) => !before.get(key)?.has(id) && (named || stood.has(id)),
    );
    if (more)
      return `it gives the role “${String(role.label)}” the right “${String(rows(cured, 'permissions').find(({ permissionId }) => permissionId === more)?.label ?? more)}”`;
  }
  for (const section of PEOPLE_SECTIONS) {
    const plain = (design: Design) =>
      rows(design, section).map((row) => {
        if (section !== 'staffRoles') return row;
        const { applicationPermissions: _rights, ...rest } = row;
        void _rights;
        return rest;
      });
    // An action that is new may be kept from a role; nothing that stood goes.
    const known = byId(asked, 'operations');
    const kept =
      section === 'operationRoleNarrowings'
        ? plain(cured).filter((one) => known.has(String(one.operationId)))
        : plain(cured);
    if (!same(plain(asked), kept))
      return 'it changes what somebody may see or do';
  }
  return givenByAnAct(asked, cured);
}

/** Where a design says that a record type is about money or stock: in what a
 * kind of block that touches either has for itself (`natureOf`; one that does not
 * say counts as both), and in these, which others read too. */
const MONEY_SECTIONS = [
  'openItems',
  'openItemApplications',
  'catalogPricing',
  'orderedCosts',
  'companyBudget',
] as const;
const MONEY_KEYS = [
  'documentPosting',
  'lineStock',
  'stockCost',
  'gatheredCost',
] as const;
/** What is no record type's money by itself, though no other kind speaks of it. */
const NO_MONEY: ReadonlySet<string> = new Set(PEOPLE_SECTIONS);
function moneySections(): readonly string[] {
  const by = new Map<string, boolean>();
  for (const block of configBlocks()) {
    const { money, stock } = natureOf(block);
    for (const key of [
      block.reads,
      block.open ?? {},
      ...Object.values(block.quiet ?? {}),
    ].flatMap((all) => Object.keys(all))) {
      const section = key.split('.')[0]!;
      by.set(section, (by.get(section) ?? true) && (money || stock));
    }
  }
  return [
    ...new Set([
      ...MONEY_SECTIONS,
      ...[...by].flatMap(([section, all]) =>
        all && !NO_MONEY.has(section) ? [section] : [],
      ),
    ]),
  ];
}
export function moneyTypes(design: Design): ReadonlySet<string> {
  const text = JSON.stringify([
    ...moneySections().flatMap((section) => rows(design, section)),
    ...rows(design, 'operations')
      .filter(active)
      .flatMap((op) => MONEY_KEYS.map((key) => op[key]).filter(Boolean)),
    ...rows(design, 'documentGenerations').flatMap((one) =>
      ['bill', 'credit', 'collect'].includes(
        String((one.target as Json | undefined)?.kind),
      )
        ? [one.sourceEntityId, one.target]
        : [],
    ),
  ]);
  const found = new Set(text.match(/[a-z.]+:entity\.[a-z0-9_.-]+/gu) ?? []);
  // The lines of such a record are of it, and it is of its lines.
  for (const one of rows(design, 'relations'))
    if (one.ownership === 'parentScopedChild')
      for (const [a, b] of [
        [target(one.sourceEntity), target(one.targetEntity)],
        [target(one.targetEntity), target(one.sourceEntity)],
      ] as const)
        if (found.has(a)) found.add(b);
  return found;
}

/** The record types whose own rows differ between two designs. */
function touched(asked: Design, cured: Design): ReadonlySet<string> {
  const found = new Set<string>();
  const ofRow = (design: Design, row: Json): string[] => {
    const effect = row.effect as Json | undefined;
    const moved = effect && target(effect.transition);
    return [
      target(row.entity),
      String(row.entityId ?? ''),
      target(row.sourceEntity),
      String(row.sourceEntityId ?? ''),
      target(effect?.entity),
      ...(moved
        ? rows(design, 'stateMachines')
            .filter((one) =>
              rows(one, 'transitions').some((t) => t.transitionId === moved),
            )
            .map((one) => target(one.entity))
        : []),
      ...rows(row, 'uses').map((one) => String(one.entityId)),
    ].filter(Boolean);
  };
  for (const section of new Set([
    ...Object.keys(asked),
    ...Object.keys(cured),
  ])) {
    if (['surfaces', 'queries', 'package'].includes(section)) continue;
    const [before, after] = [rows(asked, section), rows(cured, section)];
    const [had, has] = [before, after].map(
      (list) => new Set(list.map((one) => JSON.stringify(one))),
    );
    for (const [design, list, other] of [
      [asked, before, has!],
      [cured, after, had!],
    ] as const)
      for (const row of list)
        if (!other.has(JSON.stringify(row)))
          for (const one of ofRow(design, row)) found.add(one);
  }
  return found;
}

/** A box that becomes a must closes the way for a new record without it: always
 * told, and where such a record gets to an end today, that too. */
function closed(before: Whole, after: Whole, design: Design): string[] {
  const needed = (act: Act) =>
    new Set(
      asks(act).flatMap(({ want }) =>
        want.kind === 'filled' && want.asked !== false ? [want.value] : [],
      ),
    );
  return [...after.acts.values()].flatMap((act) => {
    const old = act.makes ? before.acts.get(act.actId) : undefined;
    if (!old) return [];
    const had = needed(old);
    return [...needed(act)]
      .filter((id) => !had.has(id))
      .flatMap((id) => {
        const stages = before.stages.get(act.entityId);
        const others = before.of.get(act.entityId) ?? [];
        const moves = others.filter(
          (one) => one.to && !one.cancels && !needsValue(one, id),
        );
        const at = new Set([stages?.initial ?? '']);
        for (const from of at)
          for (const one of moves)
            if (one.from?.includes(from)) at.add(one.to!);
        const end = stages?.states.find(
          ({ stateId, end: is }) => is && at.has(stateId),
        );
        return [
          `a new ${label(design, act.entityId)} can be made without “${thing(design, id)}” today${end ? ` and get to ${end.label}` : ''}, and no longer can`,
        ];
      });
  });
}
/** Whether an act needs this value, also where only its check says so. */
const needsValue = (act: Act, id: string): boolean =>
  asks(act).some(
    ({ want }) =>
      (want.kind === 'filled' && want.value === id) ||
      (want.kind === 'holds' &&
        JSON.stringify(want.predicate).includes(`"${id}"`)),
  );

/** What an act asks for now that it did not: refused without it from today. */
function demanded(before: Whole, after: Whole, design: Design): string[] {
  return [...after.acts.values()].flatMap((act) => {
    const old = before.acts.get(act.actId);
    // A new record that needs more is told by what it closes.
    if (!old || act.makes || !pressed(act)) return [];
    return asks(act)
      .filter((need) => !stillAsks(old, need) && !asksOtherwise(old, need))
      .map((need) => `${nameOf(design, act)} asks for more then: ${need.says}`);
  });
}

/** Parts that are written with a design and ask, show and allow nothing by
 * themselves. Every other part that differs is told, also one of next month. */
const HARMLESS: ReadonlySet<string> = new Set([
  ...['package', 'modules', 'storageMappings', 'impactAnalyses'],
  ...['assertions', 'capabilityRequirements'],
]);
/** Names and numbers that are written anew with every change of a row. */
const COUNTED: ReadonlySet<string> = new Set([
  ...['orderKey', 'revision', 'digest', 'layoutRevision', 'predecessor'],
]);
const SAID: Readonly<Record<string, string>> = Object.freeze({
  entities: 'the record type',
  fields: 'the box',
  relations: 'the link',
  operations: 'the action',
  stateMachines: 'the stages of',
  permissions: 'the right',
  queries: 'the list',
  surfaces: 'the page',
  formulaRules: 'the check',
  workflows: 'the workflow',
  logicBlocks: 'the program',
  staffRoles: 'the role',
  documentGenerations: 'the button',
  documentFields: 'the files box',
  operationRoleNarrowings: 'which roles may not do',
});
/** Whether nothing that stood in it is gone or is another: only more stands there. */
function onlyMore(was: unknown, is: unknown): boolean {
  if (Array.isArray(was)) {
    if (!Array.isArray(is)) return false;
    let from = 0;
    return was.every((one) => {
      const at = is.findIndex(
        (other, index) => index >= from && onlyMore(one, other),
      );
      from = at + 1;
      return at >= 0;
    });
  }
  if (was && typeof was === 'object')
    return (
      is !== null &&
      typeof is === 'object' &&
      !Array.isArray(is) &&
      Object.entries(was).every(
        ([key, one]) => COUNTED.has(key) || onlyMore(one, (is as Json)[key]),
      )
    );
  return was === is;
}
/** C2: every row that differs, by what people call it. A page on which only more
 * stands is not told: what is new there is told where it is made. */
function touchedParts(asked: Design, cured: Design, { acts }: Whole): string[] {
  const told: string[] = [];
  for (const section of new Set([
    ...Object.keys(asked),
    ...Object.keys(cured),
  ])) {
    if (HARMLESS.has(section)) continue;
    const said = SAID[section] ?? `what “${section}” holds for`;
    const [was, is] = [asked[section], cured[section]];
    if (!Array.isArray(was ?? []) || !Array.isArray(is ?? [])) {
      if (!same(was, is)) told.push(`${said} the whole application is changed`);
      continue;
    }
    const [before, after] = [rows(asked, section), rows(cured, section)];
    const keyOf = (row: Json) => {
      const own = KEYS[section as Section] as string | undefined;
      const key =
        own ?? Object.keys(row).find((one) => /(?:Id|Key)$/u.test(one));
      return key === undefined ? JSON.stringify(row) : String(row[key]);
    };
    const named = (design: Design, row: Json) =>
      section === 'stateMachines'
        ? label(design, target(row.entity))
        : `“${String(
            row.label ??
              acts.get(keyOf(row))?.label ??
              row.title ??
              row.message ??
              (section === 'relations'
                ? label(design, target(row.targetEntity))
                : (keyOf(row).split(/[:.]/u).at(-1) ?? section)),
          )}”`;
    // Several rows can stand under one key: each is matched once.
    const left = [...after];
    const changed: [Json, Json][] = [];
    for (const row of before) {
      const at = left.findIndex((one) => same(one, row));
      if (at >= 0) {
        left.splice(at, 1);
        continue;
      }
      const next = left.findIndex((one) => keyOf(one) === keyOf(row));
      if (next < 0) told.push(`${said} ${named(asked, row)} is gone`);
      else changed.push([row, left.splice(next, 1)[0]!]);
    }
    for (const [row, next] of changed)
      if (active(row) && !active(next))
        told.push(`${said} ${named(asked, row)} is put away`);
      else if (section !== 'surfaces' || !onlyMore(row, next))
        told.push(
          `${said} ${named(cured, next)} ${section === 'stateMachines' ? 'are' : 'is'} changed`,
        );
    for (const row of left)
      if (section !== 'surfaces' && section !== 'queries')
        told.push(`${said} ${named(cured, row)} is new`);
  }
  return [...new Set(told)];
}

/** Between the change as it was asked for and with its cure. */
export function readChanges(asked: Design, cured: Design): CureChanges {
  const [before, after] = [together(asked), together(cured)];
  const about = moneyTypes(cured);
  const { drops, returns } = dropped(before, after, asked);
  const each = (all: readonly string[]) => [...new Set(all)];
  return {
    drops: each(drops),
    reaches: each(reached(before, after, cured)),
    opens: each(opened(before, after, asked, cured)),
    returns: each([
      ...returns,
      ...comesBack(asked, cured),
      ...goesOn(before, after, cured),
    ]),
    closes: each([
      ...closed(before, after, asked),
      ...demanded(before, after, cured),
    ]),
    money: each(
      [...touched(asked, cured)]
        .filter((one) => about.has(one))
        .map((one) => label(cured, one)),
    ),
    touches: each(touchedParts(asked, cured, after)),
  };
}
