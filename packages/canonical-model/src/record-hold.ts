import { compiledMoveConditions, linkedStatesOf } from './move-condition.js';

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

/** One of a type's own moves whose linked step moves the bookable record. */
export interface HoldStep<M extends HoldMove> {
  readonly own: M;
  /** The linked record's stages the step goes between. */
  readonly from: string;
  readonly to: string;
}

/** A stage of which nobody could say whether a record in it holds. */
export interface UnclearHold<M extends HoldMove> {
  readonly stage: string;
  /** A move that leaves the record holding there. */
  readonly holding: M;
  /** One that leaves it not holding; null when a record starts there. */
  readonly free: M | null;
  /** `back`: whether `free` goes on or back cannot be told either;
   * `never`: from the stage no move ever lets go. */
  readonly why: 'both' | 'back' | 'never';
}

/**
 * The rule (review round 3): a record holds the bookable record from the move
 * that takes it out until the move that gives it back or passes it on. The
 * move that brought the record to its stage decides, not what may follow:
 * - into a stopped stage from a free one takes; out of the stopped stages
 *   gives back; a move without a step changes nothing; cancelling lets go;
 * - between two stopped stages a record that does not hold takes. One that
 *   holds passes it on, unless the step is on the way to its own give-back
 *   (made ready, then out): then it goes on holding. A later step back to
 *   where the record has been (an undo) is no such way;
 * - a stage after which the record never moves the other one holds nothing;
 * - a stage reached both holding and not holding is `unclear`: such a design
 *   is refused. One that is live already holds there, unless a step of its
 *   own let go on the way into the stage.
 */
export function holdSteps<M extends HoldMove>(
  steps: readonly HoldStep<M>[],
  moves: readonly M[],
  blocked: ReadonlySet<string>,
): {
  /** Also the steps that go on holding, which are among `gives` too. */
  readonly takes: readonly M[];
  readonly gives: readonly M[];
  /** The takes from a stage in which a record may have let go before. */
  readonly again: readonly M[];
  readonly states: readonly string[];
  readonly unclear: UnclearHold<M> | null;
} {
  const own = (of: readonly HoldStep<M>[]) => of.map((s) => s.own);
  const into = steps.filter((s) => blocked.has(s.to));
  const between = into.filter((s) => blocked.has(s.from));
  const first = own(into.filter((s) => !blocked.has(s.from)));
  const back = own(
    steps.filter((s) => blocked.has(s.from) && !into.includes(s)),
  );
  const stepping = new Set([...own(into), ...back]);
  const plain = moves.filter((m) => !stepping.has(m) && !m.cancels);
  const reach = (
    from: Iterable<string>,
    over: readonly M[],
    without?: string,
  ) => {
    const seen = new Set([...from].filter((state) => state !== without));
    for (const state of seen)
      for (const m of over)
        if (m.from === state && m.to !== without) seen.add(m.to);
    return seen;
  };

  // Where a record surely does not hold: where it begins, and where it let go.
  const taken = new Set(own(into).map((m) => m.to));
  const given = back.map((m) => m.to);
  const begins = [...first, ...moves]
    .map((m) => m.from)
    .filter((state) => !taken.has(state) && !moves.some((m) => m.to === state));
  // Without a stage nothing leads to, the ones it takes from: rather one that
  // no record comes to after it gave back.
  const takenFrom = first.map((m) => m.from).filter((s) => !taken.has(s));
  const returned = [new Set(reach(given, plain)), new Set(given), new Set()];
  const starts = new Set(
    [
      begins,
      ...returned.map((not) => takenFrom.filter((s) => !not.has(s))),
    ].find((stages) => stages.length),
  );
  const begun = reach(starts, moves);
  for (const { own: m } of between)
    if (!begun.has(m.from) && !taken.has(m.from)) starts.add(m.from);
  const letGo = new Set([
    ...given,
    ...moves.filter((m) => m.cancels).map((m) => m.to),
  ]);

  let held = new Set<string>();
  let free = new Set<string>();
  let retakes: M[] = [];
  let onward: M[] = [];
  let passes: M[] = [];
  let unsure: UnclearHold<M> | null = null;
  // Each round knows at least the stages let go in of the one before.
  for (let round = 0; round <= moves.length * 2 + 2; round += 1) {
    free = reach(
      [...starts, ...letGo],
      plain.filter((m) => !first.some((take) => take.to === m.to)),
    );
    const isFree = (state: string) =>
      starts.has(state) ||
      letGo.has(state) ||
      (free.has(state) && !held.has(state));
    retakes = own(between).filter((m) => isFree(m.from));
    const roots = [...first, ...retakes].map((m) => m.to);
    onward = [];
    passes = [];
    unsure = null;
    const seen = new Set(roots);
    for (const state of seen)
      for (const m of moves) {
        if (m.from !== state) continue;
        if (plain.includes(m)) {
          if (!starts.has(m.to) && !letGo.has(m.to)) seen.add(m.to);
          continue;
        }
        const step = between.find((s) => s.own === m);
        if (!step || retakes.includes(m)) continue;
        const later = steps.filter(
          (s) => s.from === step.to && reach([m.to], plain).has(s.own.from),
        );
        const goesBack = (to: string) =>
          starts.has(to) || !reach(roots, moves, to).has(m.to);
        const goesOn = (to: string) =>
          !starts.has(to) &&
          !(reach(roots, moves, m.to).has(to) && reach([to], moves).has(m.to));
        const on = later.some((s) => goesOn(s.own.to));
        // Where another way there leaves it free, this one lets go too.
        const doubtful =
          on || free.has(m.to)
            ? undefined
            : later.find((s) => !goesBack(s.own.to) || !blocked.has(s.to));
        if (on || doubtful) {
          if (doubtful)
            unsure ??= {
              stage: m.to,
              holding: m,
              free: doubtful.own,
              why: 'back',
            };
          onward.push(m);
          seen.add(m.to);
        } else passes.push(m);
      }
    const known = letGo.size;
    for (const m of passes) letGo.add(m.to);
    const same = held.size === seen.size && [...seen].every((s) => held.has(s));
    held = seen;
    if (same && known === letGo.size) break;
  }

  // A record that never moves the other one again holds nothing.
  const states = [...held].filter((state) =>
    [...reach([state], plain)].some((s) =>
      [...stepping].some((m) => m.from === s),
    ),
  );
  const holds = new Set(states);
  const takes = [...first, ...retakes, ...onward];
  const gives = [...back, ...passes, ...onward];
  const after = reach(
    [...back, ...passes].map((m) => m.to),
    plain,
  );
  const unclear = (): UnclearHold<M> | null => {
    if (!gives.length) return null;
    if (unsure) return unsure;
    for (const stage of new Set([...states, ...letGo, ...starts])) {
      if (
        ![...reach([stage], plain)].some((s) =>
          [...stepping].some((m) => m.from === s),
        )
      )
        continue;
      const ins = moves.filter((m) => m.to === stage);
      const holding = ins.find(
        (m) => takes.includes(m) || (plain.includes(m) && holds.has(m.from)),
      );
      const loose = ins.find(
        (m) =>
          m.cancels ||
          (gives.includes(m) && !takes.includes(m)) ||
          (plain.includes(m) && free.has(m.from) && !holds.has(m.from)),
      );
      if (holding && (loose || starts.has(stage)))
        return { stage, holding, free: loose ?? null, why: 'both' };
    }
    for (const stage of states)
      if ([...reach([stage], moves)].every((state) => holds.has(state)))
        return {
          stage,
          holding: moves.find((m) => m.to === stage)!,
          free: null,
          why: 'never',
        };
    return null;
  };
  return {
    takes,
    gives,
    again: [...first, ...retakes].filter((m) => after.has(m.from)),
    states,
    unclear: unclear(),
  };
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

/** What the steps of one type do to the record one of its links names. */
function holdsOver(
  a: Type,
  b: Type,
  link: string,
  blocked: ReadonlySet<string>,
) {
  const moves = a.moves.filter((move) => !move.retired);
  return holdSteps(
    moves.flatMap((own) => {
      const step =
        own.step?.relationId === link
          ? b.moves.find((m) => m.id === own.step!.move)
          : undefined;
      return step ? [{ own, from: step.from, to: step.to }] : [];
    }),
    moves,
    blocked,
  );
}

function unclearProblem(
  a: Type,
  b: Type,
  { stage, holding, free, why }: UnclearHold<Move>,
): { readonly subject: string; readonly rule: string } {
  const on = `on ${a.label}`;
  const at = a.name(stage);
  if (why === 'never')
    return {
      subject: holding.id,
      rule: `“${holding.label}” ${on} leaves the linked ${b.label} held in ${at}, and no action after it ever lets it go. Put a linked step that gives the ${b.label} back on an action after ${at}.`,
    };
  if (why === 'back')
    return {
      subject: free!.id,
      rule: `After “${holding.label}” ${on} nobody could tell whether the record still holds its ${b.label}: “${free!.label}” may go on from ${at} or back. Take the linked step off “${free!.label}”, or let “${holding.label}” lead to a stage of its own.`,
    };
  // The action without a step is the one to change, else the one that lets go.
  const change = holding.step || !free ? (free ?? holding) : holding;
  return {
    subject: change.id,
    rule: `A record of ${a.label} in ${at} could hold its ${b.label} or not: ${
      free
        ? `after “${holding.label}” it does, after “${free.label}” it does not`
        : `it starts there without it, and after “${holding.label}” it still holds it`
    }. Nobody could tell which. Change “${change.label}” ${on}: ${
      change.step
        ? ''
        : `give it, in the same change, a linked step that moves the ${b.label} too, or `
    }let it lead to a stage of its own.`,
  };
}

/**
 * A design in which nobody could tell when a record holds the one it links
 * to, or in which two wait for each other for good; one sentence, or null.
 */
export function recordHoldProblem(
  revision: unknown,
): { readonly subject: string; readonly rule: string } | null {
  const machines = rows(revision, 'stateMachines').filter(live);
  const typeFor = (entityId: string) => {
    const machine = machines.find((m) => target(m.entity) === entityId);
    return machine ? typeOf(revision, machine) : null;
  };
  const stepping = new Set(
    machines.flatMap((machine) =>
      rows(machine, 'transitions').flatMap((t) =>
        rows(t, 'linkedSteps')
          .filter((step) => step.operationKind === 'move')
          .map((step) => String(step.relationId)),
      ),
    ),
  );
  for (const relation of rows(revision, 'relations').filter(live)) {
    if (!stepping.has(String(relation.relationId))) continue;
    const [a, b] = [
      typeFor(target(relation.sourceEntity)),
      typeFor(target(relation.targetEntity)),
    ];
    if (!a || !b) continue;
    const blocked = blockedStatesOf(
      rows(revision, 'operations'),
      b.entityId,
      b.stateField,
    );
    if (!blocked.size) continue;
    const { unclear } = holdsOver(a, b, String(relation.relationId), blocked);
    if (unclear) return unclearProblem(a, b, unclear);
  }
  return mutualWaitProblem(revision);
}

/**
 * Two records of a design that would wait for each other for good, in one
 * sentence naming both changes; null when there are none. One record of each
 * type, linked to each other, is walked through every order of moves: a
 * refusal is a pair from which the holder can never let go although it could
 * if the other did not wait for it, or a move that never comes for the same
 * reason. A dead end that is not mutual (a scrapped unit) is the owner's.
 */
export function mutualWaitProblem(
  revision: unknown,
): { readonly subject: string; readonly rule: string } | null {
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
  return null;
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
  const held = holdsOver(a, b, link, blocked);
  const { states } = held;
  // A step that goes on holding is refused like any other that takes.
  const gives = held.gives.filter((move) => !held.takes.includes(move));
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
