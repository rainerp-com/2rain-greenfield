import { compiledMoveConditions, linkedStatesOf } from './move-condition.js';

/**
 * BOOKING-EDGES-1, round 5: what a linked step does to a hold. A record HAS a
 * bookable record when that is stored (`platform.record_holds`, migration
 * 0261), never because of the shape of a design. The state writer, the review
 * and the check for two records that wait for each other ask these functions.
 */
export interface StepEdge {
  /** The linked record's stages the step goes between. */
  readonly from: string;
  readonly to: string;
  /** The owner's word on a step between two stages that stop bookings. */
  readonly keeps?: boolean | undefined;
}

/**
 * `keeps`: after the step this record has the other one: it takes it out of
 * the stages that can be booked, or the owner said it still has it. `lets`:
 * it has it no longer. `other`: the step has nothing to do with bookings.
 */
export type StepDoes = 'keeps' | 'lets' | 'other';
export function stepDoes(
  step: StepEdge,
  /** The record's own move cancels it: whatever it does, it lets go. */
  cancels: boolean,
  stopped: ReadonlySet<string>,
): StepDoes {
  if (!stopped.has(step.from) && !stopped.has(step.to)) return 'other';
  return stopped.has(step.to) &&
    !cancels &&
    (!stopped.has(step.from) || step.keeps === true)
    ? 'keeps'
    : 'lets';
}

/**
 * Whether the step takes a linked record anew: only one that starts where it
 * can be booked. `keeps` alone also says of a step between two stopped stages
 * that this record still has the one it has. Where a booking exchanged that
 * one and is over by now, a step that takes begins again with the link; every
 * other step is about the one the record has (`record_hold_takes`, 0261).
 */
export const takesAnew = (
  does: StepDoes,
  from: string,
  stopped: ReadonlySet<string>,
): boolean => does === 'keeps' && !stopped.has(from);

/** The linked record as it stands when the step is pressed. */
export interface StepNow {
  readonly state: string | null;
  /** This record has it. */
  readonly has: boolean;
  /** This record had one over this link before, whether it has it now or not. */
  readonly had: boolean;
  /** Other records have it. */
  readonly others: boolean;
}

/**
 * What the step does then. `free`, `stillHeld` and `elsewhere` let go without
 * the step's own move; `goesOn` keeps it where it is; `held` and `wrongState`
 * refuse. A record that has the linked one is never refused for where it
 * stands, so whoever has it can always finish.
 */
export function stepOutcome(
  does: StepDoes,
  { from, to }: StepEdge,
  stopped: ReadonlySet<string>,
  { state, has, had, others }: StepNow,
):
  | 'move'
  | 'alreadyMoved'
  | 'wrongState'
  | 'held'
  | 'goesOn'
  | 'free'
  | 'stillHeld'
  | 'elsewhere' {
  const at =
    state === from ? 'move' : state === to ? 'alreadyMoved' : 'wrongState';
  if (does === 'other' || state === null) return at;
  if (does === 'keeps') {
    if (has) return at === 'wrongState' && stopped.has(state) ? 'goesOn' : at;
    // Two jobs on one machine is real; taking it a second time is not.
    return had && others ? 'held' : at;
  }
  if (at === 'alreadyMoved') return at;
  if (at !== 'move' && !stopped.has(state)) return 'free';
  // A record that has nothing to let go moves it between two stopped stages
  // as it always did; out of them nobody does while another has it.
  if (others && (has || at !== 'move' || !stopped.has(to))) return 'stillHeld';
  return at === 'move' ? at : 'elsewhere';
}

/** The states of a type, by its state field, in which it cannot be booked. */
export function blockedStatesOf(
  operations: readonly unknown[],
  entityId: string,
  stateFieldId: string,
): ReadonlySet<string> {
  const blocked = new Set<string>();
  for (const operation of operations) {
    const { booking: b, lifecycle } = operation as {
      lifecycle?: string;
      booking?: {
        resourceEntity?: string;
        resourceBlocks?: { fieldId: string; values: readonly string[] };
        memberEntity?: string;
        memberBlocks?: { fieldId: string; values: readonly string[] };
      };
    };
    if (lifecycle === 'retired' || !b) continue;
    for (const [entity, block] of [
      [b.resourceEntity, b.resourceBlocks],
      [b.memberEntity, b.memberBlocks],
    ] as const)
      if (entity === entityId && block?.fieldId === stateFieldId)
        for (const value of block.values) blocked.add(value);
  }
  return blocked;
}

type Json = Record<string, unknown>;
const rows = (source: unknown, key: string): Json[] => {
  const value = (source as Json | null)?.[key];
  return Array.isArray(value) ? (value as Json[]) : [];
};
const target = (value: unknown) =>
  String((value as Json | undefined)?.targetId ?? '');
const live = (row: Json) => row.lifecycle !== 'retired';

interface Wait {
  readonly states: readonly string[];
  /** An older guard rule: it also stops the move that brings it there. */
  readonly guard: boolean;
}
interface Move {
  readonly from: string;
  readonly to: string;
  readonly cancels: boolean;
  readonly label: string;
  /** What the move waits for, by link. */
  readonly waits: ReadonlyMap<string, readonly Wait[]>;
  readonly step?: {
    readonly relationId: string;
    readonly move: string;
    readonly keeps: boolean;
  };
  readonly id: string;
  /** Its action was taken off: nobody can press it. */
  readonly retired: boolean;
}
interface Type {
  readonly entityId: string;
  readonly label: string;
  readonly initial: string;
  readonly stateField: string;
  readonly moves: readonly Move[];
  readonly name: (stateId: string) => string;
}

function typeOf(revision: unknown, machine: Json): Type {
  const entityId = target(machine.entity);
  const operations = rows(revision, 'operations').filter(live);
  const moves = rows(machine, 'transitions').map((transition): Move => {
    const id = String(transition.transitionId);
    const isOwn = (op: Json) =>
      target((op.effect as Json | undefined)?.transition) === id;
    const own = operations.filter(isOwn).map((op) => String(op.operationId));
    const waits = new Map<string, Wait[]>();
    const add = (relationId: string, wait: Wait) =>
      waits.set(relationId, [...(waits.get(relationId) ?? []), wait]);
    for (const c of compiledMoveConditions(
      revision,
      machine as { entity: { targetId: string } },
      transition,
    ) ?? [])
      if (c.kind === 'linkedIn' && c.otherwise === 'refuse')
        add(c.relationId, { states: c.stateIds, guard: false });
    for (const rule of rows(revision, 'formulaRules')) {
      if (
        !live(rule) ||
        rule.effect !== 'refuse' ||
        !own.some((op) =>
          (rule.boundOperationIds as readonly string[] | undefined)?.includes(
            op,
          ),
        )
      )
        continue;
      const shape = linkedStatesOf(rule.predicate);
      if (shape) add(shape.relationId, { states: shape.stateIds, guard: true });
    }
    const step = rows(transition, 'linkedSteps').find(
      (one) => one.operationKind === 'move',
    );
    const moved = operations.find((op) => op.operationId === step?.operationId);
    return {
      id,
      label: String(transition.label),
      from: target(transition.fromState),
      to: target(transition.toState),
      cancels: transition.meaning === 'cancels',
      retired: !own.length && rows(revision, 'operations').some(isOwn),
      waits,
      ...(step && moved
        ? {
            step: {
              relationId: String(step.relationId),
              move: target((moved.effect as Json).transition),
              keeps: step.keeps === true,
            },
          }
        : {}),
    };
  });
  const states = rows(machine, 'states');
  return {
    entityId,
    label: String(
      rows(revision, 'entities').find((e) => e.entityId === entityId)?.label ??
        entityId,
    ),
    initial: target(machine.initialState),
    stateField: String(
      (machine.stateField as Json | undefined)?.fieldId ??
        String(machine.machineId).replace(':', ':derived_state_field.'),
    ),
    moves,
    name: (stateId) =>
      String(states.find((s) => s.stateId === stateId)?.label ?? stateId),
  };
}

const either = (labels: readonly string[]) =>
  labels.length <= 1
    ? (labels[0] ?? '')
    : `${labels.slice(0, -1).join(', ')} or ${labels.at(-1)!}`;

export interface MutualWait {
  readonly subject: string;
  readonly rule: string;
  /** Only the older guard rule waits: such a design may be live already. */
  readonly older: boolean;
}

/**
 * Pairs of records of a design that would wait for each other for good, each
 * in one sentence naming both changes. The owner's own rules can still do
 * this: a record that waits for a stage the linked one reaches only when the
 * record itself lets go. One record of each type, linked to each other, is
 * walked through every order of moves: a problem is a pair from which the
 * holder can never let go although it could if the other did not wait for it,
 * or a move that never comes for the same reason. A dead end that is not
 * mutual (a scrapped unit) is the owner's.
 */
export function mutualWaits(revision: unknown): readonly MutualWait[] {
  const found: MutualWait[] = [];
  const machines = rows(revision, 'stateMachines').filter(live);
  const relations = rows(revision, 'relations').filter(live);
  const types = new Map<string, Type>();
  const type = (entityId: string) => {
    const known = types.get(entityId);
    const machine = machines.find((m) => target(m.entity) === entityId);
    if (known || !machine) return known;
    const read = typeOf(revision, machine);
    types.set(entityId, read);
    return read;
  };
  for (const relation of relations) {
    const [a, b] = [
      type(target(relation.sourceEntity)),
      type(target(relation.targetEntity)),
    ];
    if (!a || !b || a === b) continue;
    const link = String(relation.relationId);
    const back = relations
      .filter(
        (r) =>
          target(r.sourceEntity) === b.entityId &&
          target(r.targetEntity) === a.entityId,
      )
      .map((r) => String(r.relationId));
    if (
      !a.moves.some((m) => m.waits.has(link)) &&
      !b.moves.some((m) => back.some((r) => m.waits.has(r)))
    )
      continue;
    const blocked = blockedStatesOf(
      rows(revision, 'operations'),
      b.entityId,
      b.stateField,
    );
    for (const reverse of back.length ? back : [null]) {
      const problem = pairProblem(a, b, link, reverse, blocked);
      if (problem) found.push(problem);
    }
  }
  return found;
}

/** Both stages, and whether the first record has the second. */
type Pair = readonly [a: string, b: string, has: boolean];
const keyOf = (pair: Pair) => pair.map(String).join('\u0000');

function pairProblem(
  a: Type,
  b: Type,
  link: string,
  reverse: string | null,
  blocked: ReadonlySet<string>,
): MutualWait | null {
  const movedBy = (move: Move) =>
    move.step?.relationId === link
      ? b.moves.find((m) => m.id === move.step!.move)
      : undefined;
  const moves = a.moves.filter((move) => !move.retired);
  const does = (move: Move, step: Move) =>
    stepDoes(
      { from: step.from, to: step.to, keeps: move.step!.keeps },
      move.cancels,
      blocked,
    );
  const gives = moves.filter((move) => {
    const step = movedBy(move);
    return step && does(move, step) === 'lets';
  });
  const unmet = (move: Move, by: string | null, state: string) =>
    (by === null ? [] : (move.waits.get(by) ?? [])).find(
      (wait) => !wait.states.includes(state),
    );
  interface Without {
    readonly holds?: true;
    readonly backWaits?: true;
  }
  /** The pairs one press leads to, each with the move that led there. */
  const next = ([x, y, has]: Pair, without: Without) => {
    const found: { readonly move: Move; readonly pair: Pair }[] = [];
    const waits = (move: Move, state: string) =>
      !without.backWaits && unmet(move, reverse, state) !== undefined;
    for (const move of a.moves) {
      if (move.from !== x || unmet(move, link, y)) continue;
      const step = movedBy(move);
      if (!step) {
        found.push({ move, pair: [move.to, y, has && !move.cancels] });
        continue;
      }
      const it = does(move, step);
      const outcome = stepOutcome(it, step, blocked, {
        state: y,
        has,
        had: has,
        others: false,
      });
      if (outcome === 'wrongState') continue;
      if (outcome === 'move' && waits(step, move.to)) continue;
      found.push({
        move,
        pair: [move.to, outcome === 'move' ? step.to : y, it === 'keeps'],
      });
    }
    for (const move of b.moves)
      if (
        move.from === y &&
        !waits(move, x) &&
        !(!without.holds && has && blocked.has(y) && !blocked.has(move.to))
      )
        found.push({ move, pair: [x, move.to, has] });
    return found;
  };
  const walk = (from: readonly Pair[], without: Without) => {
    const seen = new Map(from.map((pair) => [keyOf(pair), pair]));
    const pressed = new Set<Move>();
    for (const pair of seen.values())
      for (const { move, pair: to } of next(pair, without)) {
        pressed.add(move);
        seen.set(keyOf(to), seen.get(keyOf(to)) ?? to);
      }
    return { pairs: [...seen.values()], pressed };
  };
  const wanted = (type: Type, wait: Wait) =>
    either(wait.states.map((state) => type.name(state)));

  // 1. A holder that can never let go.
  const everyB = [b.initial, ...b.moves.flatMap((m) => [m.from, m.to])];
  const started = [...new Set(everyB)].map((y): Pair => [a.initial, y, false]);
  const letsGo = (pair: Pair, without: Without) =>
    walk([pair], without).pairs.some(([, , has]) => !has);
  for (const pair of walk(started, {}).pairs) {
    const [, y, has] = pair;
    const give = gives.find((m) => !m.cancels) ?? gives[0];
    if (!give || !has || !blocked.has(y) || letsGo(pair, {})) continue;
    if (letsGo(pair, { holds: true })) {
      const held = walk([pair], {}).pairs;
      const waiting = [...gives, ...a.moves].find((m) =>
        held.some(([p, q]) => m.from === p && unmet(m, link, q)),
      );
      if (!waiting) continue;
      const wait = unmet(waiting, link, y) ?? waiting.waits.get(link)![0]!;
      const own = movedBy(waiting);
      return {
        older: wait.guard,
        subject: waiting.id,
        rule: `“${waiting.label}” on ${a.label} waits until the linked ${b.label} is ${wanted(b, wait)}, but the linked step of “${give.label}” on ${a.label} is what lets the ${b.label} go from ${b.name(y)}. Neither could ever be done. ${
          wait.guard && own && wait.states.includes(own.to)
            ? `Make the rule leave out a record with no ${b.label} linked: then it does not stop the action that brings the ${b.label} there itself. If that rule is live already, leave the linked step off “${give.label}” instead.`
            : `Let the rule wait for a stage the ${b.label} can reach before that, or take the linked step off “${give.label}”.`
        }`,
      };
    }
    if (reverse === null || !letsGo(pair, { backWaits: true })) continue;
    const step = movedBy(give)!;
    const wait = (step.waits.get(reverse) ?? []).find(
      (one) => !one.states.includes(give.to),
    );
    if (wait)
      return {
        older: wait.guard,
        subject: step.id,
        rule: `“${step.label}” on ${b.label} waits until the linked ${a.label} is ${wanted(a, wait)}, but the linked step of “${give.label}” on ${a.label} does it while the ${a.label} goes to ${a.name(give.to)}. Neither could ever be done. Let the rule wait for ${a.name(give.to)} too, or take the linked step off “${give.label}”.`,
      };
  }

  // 2. Two rules that wait for each other from the first day.
  if (reverse === null) return null;
  const first: Pair[] = [[a.initial, b.initial, false]];
  const both = walk(first, {}).pressed;
  const alone = walk(first, { backWaits: true }).pressed;
  for (const move of a.moves) {
    const wait = move.waits.get(link)?.[0];
    if (!wait || both.has(move) || !alone.has(move)) continue;
    const other = b.moves.find((m) => m.waits.has(reverse) && !both.has(m));
    if (!other) continue;
    return {
      older: wait.guard && other.waits.get(reverse)![0]!.guard,
      subject: move.id,
      rule: `“${move.label}” on ${a.label} waits until the linked ${b.label} is ${wanted(b, wait)}, and “${other.label}” on ${b.label} waits until the linked ${a.label} is ${wanted(a, other.waits.get(reverse)![0]!)}. Neither could ever be done. Change one of the two rules.`,
    };
  }
  return null;
}
