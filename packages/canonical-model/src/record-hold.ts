import { compiledMoveConditions, linkedStatesOf } from './move-condition.js';
import {
  manyWaitProblem,
  TOO_MANY_WAITS,
  waitsHere,
  type RingStep,
  type WaitProblem,
} from './record-wait-ring.js';

/**
 * BOOKING-EDGES-1: when a record holds the bookable record it links to, and
 * whether a design makes the two wait for each other for good.
 *
 * Nothing here is declared: the owner said which states of the linked type
 * stop bookings, and which moves take the linked record into such a state and
 * out of it. The state writer reads the compiled moves with the same function
 * (`record-holds.ts`), so the refusal of a design and the hold it is about
 * never disagree.
 */
export interface HoldMove {
  readonly from: string;
  readonly to: string;
  readonly cancels?: boolean;
}

/**
 * The states in which a record holds: a taking move leads there and a
 * giving-back move can still be reached. A move that cancels lets go, and a
 * type with no move that gives back never holds anything for good.
 */
export function holdStates(
  takes: readonly HoldMove[],
  gives: readonly HoldMove[],
  moves: readonly HoldMove[],
): readonly string[] {
  if (!takes.length || !gives.length) return [];
  // A step that ends one hold and begins the next lies inside the hold.
  const outside = new Set([
    ...takes.filter((m) => !gives.includes(m)).map((m) => m.from),
    ...gives.filter((m) => !takes.includes(m)).map((m) => m.to),
    ...moves.filter((m) => m.cancels).map((m) => m.to),
  ]);
  const grow = (from: readonly string[], back: boolean) => {
    const seen = new Set(from.filter((state) => !outside.has(state)));
    for (const state of seen)
      for (const m of moves) {
        const [here, next] = back ? [m.to, m.from] : [m.from, m.to];
        if (here === state && !outside.has(next)) seen.add(next);
      }
    return seen;
  };
  const taken = grow(
    takes.map((m) => m.to),
    false,
  );
  const canGive = grow(
    gives.map((m) => m.from),
    true,
  );
  return [...taken].filter((state) => canGive.has(state));
}

/** One of a type's own moves whose linked step moves the bookable record. */
export interface HoldStep<M extends HoldMove> {
  readonly own: M;
  /** The linked record's stages the step goes between. */
  readonly from: string;
  readonly to: string;
}

/**
 * Which of a type's steps on one link take the linked record, which give it
 * back, and the states in between. A hold begins with the step that takes the
 * linked record into a stage that stops bookings, and ends with this record's
 * next step that takes it out of THAT stage, whether or not the new stage
 * stops bookings too (out, then to a check). A step between two such stages
 * that no step of this type put the record in is a taking step; one that a
 * later step takes it out of again ends one hold and begins the next.
 */
export function holdSteps<M extends HoldMove>(
  steps: readonly HoldStep<M>[],
  moves: readonly M[],
  blocked: ReadonlySet<string>,
): {
  readonly takes: readonly M[];
  readonly gives: readonly M[];
  readonly states: readonly string[];
} {
  const into = steps.filter((s) => blocked.has(s.to));
  const between = into.filter((s) => blocked.has(s.from));
  const cancels = moves.filter((m) => m.cancels);
  const free = new Set([
    ...into.filter((s) => !blocked.has(s.from)).map((s) => s.own.from),
    ...steps.filter((s) => !blocked.has(s.to)).map((s) => s.own.to),
    ...cancels.map((m) => m.to),
  ]);
  const stepping = new Set(steps.map((s) => s.own));
  /** The type's states reached after `step` before it steps again. */
  const after = (step: HoldStep<M>) => {
    const seen = new Set(free.has(step.own.to) ? [] : [step.own.to]);
    for (const state of seen)
      for (const m of moves)
        if (m.from === state && !stepping.has(m) && !free.has(m.to))
          seen.add(m.to);
    return seen;
  };
  const takesOut = (next: HoldStep<M>, step: HoldStep<M>) =>
    next.from === step.to && after(step).has(next.own.from);
  const ends = between.filter((s) => into.some((one) => takesOut(s, one)));
  const takes = into
    .filter((s) => !ends.includes(s) || steps.some((one) => takesOut(one, s)))
    .map((s) => s.own);
  const gives = [
    ...steps.filter((s) => blocked.has(s.from) && !blocked.has(s.to)),
    ...ends,
  ].map((s) => s.own);
  return { takes, gives, states: holdStates(takes, gives, moves) };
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
interface Move extends HoldMove {
  readonly label: string;
  /** What the move waits for, by link. */
  readonly waits: ReadonlyMap<string, readonly Wait[]>;
  readonly step?: { readonly relationId: string; readonly move: string };
  /** FACTS-1: every linked move of the action, in its order. */
  readonly steps: readonly RingStep[];
  readonly id: string;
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
    const own = operations
      .filter(
        (op) => target((op.effect as Json | undefined)?.transition) === id,
      )
      .map((op) => String(op.operationId));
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
      else if (c.kind === 'linkedHereIn' && c.otherwise === 'refuse')
        add(waitsHere(c.relationId), { states: c.stateIds, guard: false });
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
    const steps = rows(transition, 'linkedSteps').flatMap((one): RingStep[] => {
      const moved = operations.find((op) => op.operationId === one.operationId);
      return one.operationKind === 'move' && moved
        ? [
            {
              relationId: String(one.relationId),
              move: target((moved.effect as Json).transition),
              ...(one.whenRefused === 'goOn' ? { goesOn: true } : {}),
            },
          ]
        : [];
    });
    return {
      id,
      label: String(transition.label),
      from: target(transition.fromState),
      to: target(transition.toState),
      cancels: transition.meaning === 'cancels',
      waits,
      steps,
      ...(steps[0] ? { step: steps[0] } : {}),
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

/**
 * Two records of a design that would wait for each other for good, in one
 * sentence naming both changes; null when there are none. One record of each
 * type, linked to each other, is walked through every order of moves: a
 * refusal is a pair from which the holder can never let go although it could
 * if the other did not wait for it, or a move that never comes for the same
 * reason. A dead end that is not mutual (a scrapped unit) is the owner's.
 */
export function mutualWaitProblem(revision: unknown): WaitProblem | null {
  const found = waitProblem(revision);
  return found === TOO_MANY_WAITS ? null : found;
}
/** FACTS-1: the design has more rules and steps between its record types than
 * are followed, so whether they wait for each other for good is not known. */
export const mutualWaitUnchecked = (revision: unknown): boolean =>
  waitProblem(revision) === TOO_MANY_WAITS;

function waitProblem(
  revision: unknown,
): WaitProblem | null | typeof TOO_MANY_WAITS {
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
      if (problem) return problem;
    }
  }
  // FACTS-1 (B1): a rule over many records that waits for itself.
  return manyWaitProblem(revision, type, (a, b, link) => {
    const [own, to] = [types.get(a.entityId)!, types.get(b.entityId)!];
    const blocked = blockedStatesOf(
      rows(revision, 'operations'),
      to.entityId,
      to.stateField,
    );
    const { gives, states } = holdSteps(
      own.moves.flatMap((move) =>
        move.steps.flatMap((step) => {
          const does = to.moves.find((m) => m.id === step.move);
          return step.relationId === link && does
            ? [{ own: move, from: does.from, to: does.to }]
            : [];
        }),
      ),
      own.moves,
      blocked,
    );
    return {
      gives: new Set(gives.map((move) => move.id)),
      holding: new Set(states),
      blocked,
    };
  });
}

type Pair = readonly [a: string, b: string];
const keyOf = (pair: Pair) => pair.join('\u0000');

function pairProblem(
  a: Type,
  b: Type,
  link: string,
  reverse: string | null,
  blocked: ReadonlySet<string>,
): { readonly subject: string; readonly rule: string } | null {
  const movedBy = (move: Move) =>
    move.step?.relationId === link
      ? b.moves.find((m) => m.id === move.step!.move)
      : undefined;
  const { gives, states } = holdSteps(
    a.moves.flatMap((own) => {
      const step = movedBy(own);
      return step ? [{ own, from: step.from, to: step.to }] : [];
    }),
    a.moves,
    blocked,
  );
  const holds = new Set(states);
  const unmet = (move: Move, by: string | null, state: string) =>
    (by === null ? [] : (move.waits.get(by) ?? [])).find(
      (wait) => !wait.states.includes(state),
    );
  interface Without {
    readonly holds?: true;
    readonly backWaits?: true;
  }
  /** The pairs one press leads to, each with the move that led there. */
  const next = ([x, y]: Pair, without: Without) => {
    const found: { readonly move: Move; readonly pair: Pair }[] = [];
    const waits = (move: Move, state: string) =>
      !without.backWaits && unmet(move, reverse, state) !== undefined;
    for (const move of a.moves) {
      if (move.from !== x || unmet(move, link, y)) continue;
      const step = movedBy(move);
      if (!step || y === step.to) {
        found.push({ move, pair: [move.to, y] });
      } else if (y === step.from) {
        if (!waits(step, move.to))
          found.push({ move, pair: [move.to, step.to] });
      } else if (gives.includes(move)) found.push({ move, pair: [move.to, y] });
    }
    for (const move of b.moves)
      if (
        move.from === y &&
        !waits(move, x) &&
        !(
          !without.holds &&
          holds.has(x) &&
          blocked.has(y) &&
          !blocked.has(move.to)
        )
      )
        found.push({ move, pair: [x, move.to] });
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
  const started = [...new Set(everyB)].map((y): Pair => [a.initial, y]);
  const letsGo = (pair: Pair, without: Without) =>
    walk([pair], without).pairs.some(([x]) => !holds.has(x));
  for (const pair of walk(started, {}).pairs) {
    const [x, y] = pair;
    if (!holds.has(x) || !blocked.has(y) || letsGo(pair, {})) continue;
    const give = gives.find((m) => !m.cancels) ?? gives[0]!;
    if (letsGo(pair, { holds: true })) {
      const held = walk([pair], {}).pairs;
      const waiting = [...gives, ...a.moves].find((m) =>
        held.some(([p, q]) => m.from === p && unmet(m, link, q)),
      );
      if (!waiting) continue;
      const wait = unmet(waiting, link, y) ?? waiting.waits.get(link)![0]!;
      const own = movedBy(waiting);
      return {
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
        subject: step.id,
        rule: `“${step.label}” on ${b.label} waits until the linked ${a.label} is ${wanted(a, wait)}, but the linked step of “${give.label}” on ${a.label} does it while the ${a.label} goes to ${a.name(give.to)}. Neither could ever be done. Let the rule wait for ${a.name(give.to)} too, or take the linked step off “${give.label}”.`,
      };
  }

  // 2. Two rules that wait for each other from the first day.
  if (reverse === null) return null;
  const first: Pair[] = [[a.initial, b.initial]];
  const both = walk(first, {}).pressed;
  const alone = walk(first, { backWaits: true }).pressed;
  for (const move of a.moves) {
    const wait = move.waits.get(link)?.[0];
    if (!wait || both.has(move) || !alone.has(move)) continue;
    const other = b.moves.find((m) => m.waits.has(reverse) && !both.has(m));
    if (!other) continue;
    return {
      subject: move.id,
      rule: `“${move.label}” on ${a.label} waits until the linked ${b.label} is ${wanted(b, wait)}, and “${other.label}” on ${b.label} waits until the linked ${a.label} is ${wanted(a, other.waits.get(reverse)![0]!)}. Neither could ever be done. Change one of the two rules.`,
    };
  }
  return null;
}
