import { compiledMoveConditions, linkedStatesOf } from './move-condition.js';
import { mergedSteps, stepsOfMove, type MergedDesign } from './merged-steps.js';
import type { RingHold } from './record-wait-states.js';
import {
  manyWaitProblem,
  TOO_MANY_WAITS,
  waitsHere,
  type RingStep,
  type WaitProblem,
} from './record-wait-ring.js';

/**
 * BOOKING-EDGES-1, round 5: what a linked step does to a hold. A record HAS a
 * bookable record when that is stored (`platform.record_holds`, migration
 * 0264), never because of the shape of a design. The state writer, the review
 * and the check for two records that wait for each other ask these functions.
 */
export interface StepEdge {
  /** The linked record's stages the step goes between. */
  readonly from: string;
  readonly to: string;
  /** The owner's word on a step between two stages that stop bookings. */
  readonly keeps?: boolean | undefined;
  /** COMPANY-RULES-1: a company rule asks for the step. */
  readonly asked?: boolean | undefined;
}

/**
 * `keeps`: after the step this record has the other one: it takes it out of
 * the stages that can be booked, or the owner said it still has it. `lets`:
 * it has it no longer. `other`: the step has nothing to do with bookings.
 * `asked` (COMPANY-RULES-1): a rule's step around those stages. It never takes
 * the other one and lets go of it as `lets` does; but it is exactly its own
 * move, or already done, and never anything else (`stepOutcome`).
 */
export type StepDoes = 'keeps' | 'lets' | 'asked' | 'other';
export function stepDoes(
  step: StepEdge,
  /** The record's own move cancels it: whatever it does, it lets go. */
  cancels: boolean,
  stopped: ReadonlySet<string>,
): StepDoes {
  if (!stopped.has(step.from) && !stopped.has(step.to)) return 'other';
  // The database reads who has a record from the actions' own steps.
  if (step.asked) return 'asked';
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
 * other step is about the one the record has (`record_hold_takes`, 0264).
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
  // What a rule asks for happens as the approver read it, or the whole press is
  // refused: never “finish all the same”, never another way there, and never
  // on a record that another one still has.
  if (does === 'asked') return at === 'move' && others ? 'held' : at;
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

/**
 * HIRE-RIGHT-1: does this move bring a booked thing into a status that lets a
 * later booking stand? Then the bookings that wait are said before the yes,
 * whether or not the owner asked for that warning on the action.
 */
export function sendsWhereLaterIsBooked(
  operations: readonly unknown[],
  effect: unknown,
): boolean {
  const to = effect as {
    kind?: string;
    entity?: { targetId?: string };
    stateFieldId?: string;
    toStateId?: string;
    conditions?: readonly { kind: string; askedWhen?: unknown }[];
  };
  if (
    to.kind !== 'transitionStateEffect' ||
    // OUTSIDE-1-A1: a rule asked only of some says nothing of the others.
    to.conditions?.some((c) => c.kind === 'notBooked' && !c.askedWhen)
  )
    return false;
  return operations.some((operation) => {
    const { booking: b, lifecycle } = operation as {
      lifecycle?: string;
      booking?: {
        resourceEntity?: string;
        resourceBlocks?: { fieldId: string; later?: readonly string[] };
      };
    };
    return (
      lifecycle !== 'retired' &&
      b?.resourceEntity === to.entity?.targetId &&
      b?.resourceBlocks?.fieldId === to.stateFieldId &&
      b?.resourceBlocks?.later?.includes(to.toStateId ?? '') === true
    );
  });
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
  /** FACTS-1: every linked move of the action, in its order. */
  readonly steps: readonly RingStep[];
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

function typeOf(design: MergedDesign, machine: Json): Type {
  const revision: unknown = design;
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
    const steps = stepsOfMove(design, transition).flatMap((one): RingStep[] => {
      const moved = operations.find((op) => op.operationId === one.operationId);
      return one.operationKind === 'move' && moved
        ? [
            {
              relationId: String(one.relationId),
              move: target((moved.effect as Json).transition),
              ...(one.keeps === true ? { keeps: true as const } : {}),
              // COMPANY-RULES-1: a rule may answer no, and the action goes on.
              ...(one.whenRefused === 'goOn' || one.rule
                ? { goesOn: true as const }
                : {}),
              ...(one.rule ? { asked: true as const } : {}),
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
      retired: !own.length && rows(revision, 'operations').some(isOwn),
      waits,
      steps,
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

/** GREEN-TAG-1: over which links a record that a step opens has the linked
 * one from its first stage on, as `holdLinks` finds them in a release. */
function openedLinks(revision: unknown): ReadonlySet<string> {
  return new Set(
    rows(revision, 'operations')
      .filter(live)
      .flatMap((operation) => {
        const opens = operation.opens as Json | undefined;
        return opens
          ? [
              ...rows(opens, 'header').map((one) => one.to),
              ...rows(opens, 'links')
                .filter((one) => one.to === 'booked')
                .map((one) => one.relationId),
            ].map((link) => `${String(opens.entityId)} ${String(link)}`)
          : [];
      }),
  );
}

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
  const { pairs, many } = waitsOf(revision, true);
  return many && many !== TOO_MANY_WAITS
    ? [...pairs, { ...many, older: false }]
    : pairs;
}
/**
 * The pairs alone, for the compiler, which judges recorded changes again at
 * every compile. FACTS-1's rule over many records is asked by Customize, of
 * the change that is being saved: so it can still be made stricter later
 * without locking a company out of its own design.
 */
export const pairWaits = (revision: unknown): readonly MutualWait[] =>
  waitsOf(revision, false).pairs;
/** The first of them, for whoever needs one sentence. */
export const mutualWaitProblem = (revision: unknown): MutualWait | null =>
  mutualWaits(revision)[0] ?? null;
/** FACTS-1: the design has more rules and steps between its record types than
 * are followed, so whether they wait for each other for good is not known. */
export const mutualWaitUnchecked = (revision: unknown): boolean =>
  waitsOf(revision, true).many === TOO_MANY_WAITS;

function waitsOf(
  revision: unknown,
  many: boolean,
): {
  readonly pairs: readonly MutualWait[];
  readonly many: WaitProblem | null | typeof TOO_MANY_WAITS;
} {
  const found: MutualWait[] = [];
  const design = mergedSteps(revision);
  const machines = rows(design, 'stateMachines').filter(live);
  const relations = rows(revision, 'relations').filter(live);
  const types = new Map<string, Type>();
  const type = (entityId: string) => {
    const known = types.get(entityId);
    const machine = machines.find((m) => target(m.entity) === entityId);
    if (known || !machine) return known;
    const read = typeOf(design, machine);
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
  if (!many) return { pairs: found, many: null };
  // FACTS-1 (B1): a rule over many records that waits for itself. An action
  // that was taken off is pressed by nobody.
  const pressed = new Map<string, Type>();
  const ofMany = (entityId: string) => {
    const own = pressed.get(entityId) ?? type(entityId);
    if (own && !pressed.has(entityId))
      pressed.set(entityId, {
        ...own,
        moves: own.moves.filter((move) => !move.retired),
      });
    return pressed.get(entityId);
  };
  const opened = openedLinks(revision);
  return {
    pairs: found,
    many: manyWaitProblem(revision, ofMany, (own, to, link): RingHold => {
      const blocked = blockedStatesOf(
        rows(revision, 'operations'),
        to.entityId,
        type(to.entityId)!.stateField,
      );
      return {
        blocked,
        opened: opened.has(`${own.entityId} ${link}`),
        does: (move, step, edge) =>
          stepDoes(
            {
              from: edge.from,
              to: edge.to,
              keeps: step.keeps,
              asked: step.asked,
            },
            move.cancels === true,
            blocked,
          ),
        outcome: (does, edge, now) => stepOutcome(does, edge, blocked, now),
      };
    }),
  };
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
  // Wherever it stands in the action's list: it moves a record once at most.
  const overLink = (move: Move) =>
    move.steps.find((one) => one.relationId === link);
  const movedBy = (move: Move) =>
    b.moves.find((m) => m.id === overLink(move)?.move);
  const moves = a.moves.filter((move) => !move.retired);
  const does = (move: Move, step: Move) =>
    stepDoes(
      {
        from: step.from,
        to: step.to,
        keeps: overLink(move)?.keeps,
        asked: overLink(move)?.asked,
      },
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
      // COMPANY-RULES-1: the rule may answer no; nothing is moved or let go.
      const asked = overLink(move)?.asked === true;
      if (asked) found.push({ move, pair: [move.to, y, has && !move.cancels] });
      const it = does(move, step);
      const outcome = stepOutcome(it, step, blocked, {
        state: y,
        has,
        had: has,
        others: false,
      });
      if (
        outcome === 'wrongState' ||
        (outcome === 'move' && waits(step, move.to))
      ) {
        // STEPS-1: the action goes on without a step that may stay undone. It
        // takes nothing then, and lets go of what it lets go of.
        if (overLink(move)?.goesOn && !asked)
          found.push({ move, pair: [move.to, y, it === 'keeps' && has] });
        continue;
      }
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
