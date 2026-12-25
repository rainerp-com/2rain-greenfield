/**
 * FACTS-1 (review round 2, B1): two records and the one they both link to,
 * followed through every state they can be in together.
 *
 * `record-wait-ring.ts` asks whether a stage was ever reached. A stage a record
 * comes out of again (a cancelled visit planned again, a machine that is free,
 * in repair and free again) was reached once and helps nobody now. So a rule
 * over many records is also asked of three real ones: can both of the two still
 * make the move, from where they stand? It is a refusal only when fewer of them
 * can than without the rule, and when they can really come to stand there.
 *
 * Every OTHER record is assumed to help, and so is every rule that asks about
 * one: what is refused here is dead whatever the others do. A move marked
 * "cancels" does not count as a way to finish, unless the move asked about
 * cancels itself. A record that leaves for good by an ordinary move (one quote
 * rejected, the other accepted) is settled and does not have to come back.
 */
import type { StepDoes, StepNow, stepOutcome } from './record-hold.js';
import type { RingMove, RingStep, RingType } from './record-wait-ring.js';

/** What a type's steps on one link do to who has the linked record: the
 * answers of `record-hold.ts`, which the state writer asks too. */
export interface RingHold {
  /** The linked record's stages that stop bookings. */
  readonly blocked: ReadonlySet<string>;
  /** A step of another record opens this one, which has the linked one then
   * until no action is left on it. */
  readonly opened: boolean;
  readonly does: (move: RingMove, step: RingStep, edge: RingMove) => StepDoes;
  readonly outcome: (
    does: StepDoes,
    edge: RingMove,
    now: StepNow,
  ) => ReturnType<typeof stepOutcome>;
}

/** The work one design may cost; counted, never timed, so that every place
 * that asks gets the same answer. */
export class WaitBudget {
  #left: number;
  constructor(steps: number) {
    this.#left = steps;
  }
  spend(steps: number): void {
    this.#left -= steps;
    if (this.#left < 0) throw new TooManyToCheck();
  }
}
export class TooManyToCheck extends Error {}

/** Fewer of two make `move` than without the rule over many. */
export interface BothStuck {
  readonly move: RingMove;
  /** Its step on the linked record, when it begins where that one begins. */
  readonly step?: RingMove;
  /** The linked record's move that the rule over many stops. */
  readonly stopped: RingMove;
  /** One of the two still can, the other then never. */
  readonly one: boolean;
}

/** Stage numbers: 0 is a record that is not there yet. */
interface Three {
  readonly a: number;
  readonly b: number;
  readonly to: number;
  /** Which of the two have the linked record: 1 the first, 2 the second. */
  readonly has: number;
}
interface Way {
  readonly rules: boolean;
  readonly cancels: boolean;
  /** The two may be made at any moment, not only before the first move. */
  readonly added?: boolean;
}

const stagesOf = (type: RingType) => [
  ...new Set([type.initial, ...type.moves.flatMap((m) => [m.from, m.to])]),
];

export class ThreeRecords {
  readonly #own: readonly string[];
  readonly #linked: readonly string[];
  /** The linked record's moves that wait for every one of the two. */
  readonly #every = new Map<RingMove, readonly ReadonlySet<string>[]>();
  readonly #stopped = new Set<RingMove>();
  constructor(
    readonly type: RingType,
    readonly to: RingType,
    readonly link: string,
    here: string,
    readonly hold: RingHold,
    readonly budget: WaitBudget,
  ) {
    this.#own = stagesOf(type);
    this.#linked = stagesOf(to);
    // A stage nothing leads to is the owner's own dead end, not a wait.
    const met = this.#lead([type.initial], true);
    for (const move of to.moves) {
      const waits = (move.waits.get(here) ?? []).filter(({ states }) =>
        states.some((state) => met.has(state)),
      );
      if (waits.length)
        this.#every.set(
          move,
          waits.map(({ states }) => new Set(states)),
        );
    }
  }
  get ruled(): boolean {
    return this.#every.size > 0;
  }
  ruledMove(move: RingMove): boolean {
    return this.#every.has(move);
  }
  /** The stages a record gets to from these by its own moves. */
  #lead(from: readonly string[], cancels: boolean): Set<string> {
    const seen = new Set(from);
    for (const at of seen)
      for (const m of this.type.moves)
        if (m.from === at && (cancels || !m.cancels)) seen.add(m.to);
    return seen;
  }
  #index(stages: readonly string[], state: string): number {
    return stages.indexOf(state);
  }
  /** The states one press leads to. */
  #next(three: Three, way: Way): Three[] {
    // One unit is about one look at a move of `record-wait-ring.ts`.
    this.budget.spend((this.type.moves.length * 2 + this.to.moves.length) / 8);
    const found: Three[] = [];
    const stage = (own: number) => (own === 0 ? null : this.#own[own - 1]!);
    const linked = this.#linked[three.to]!;
    const every = (move: RingMove, ...records: (string | null)[]) => {
      if (!way.rules) return true;
      const met = (this.#every.get(move) ?? []).every((states) =>
        records.every((at) => at === null || states.has(at)),
      );
      if (!met) this.#stopped.add(move);
      return met;
    };
    for (const which of ['a', 'b'] as const) {
      const other = stage(three[which === 'a' ? 'b' : 'a']);
      const bit = which === 'a' ? 1 : 2;
      const at = stage(three[which]);
      if (at === null) {
        const made = {
          ...three,
          [which]: this.#index(this.#own, this.type.initial) + 1,
        };
        if (way.added) {
          found.push(made);
          if (this.hold.opened && this.hold.blocked.has(linked))
            found.push({ ...made, has: three.has | bit });
        }
        continue;
      }
      for (const move of this.type.moves) {
        if (move.from !== at || (move.cancels && !way.cancels)) continue;
        if (
          (move.waits.get(this.link) ?? []).some(
            ({ states }) => !states.includes(linked),
          )
        )
          continue;
        const left = this.#steps(
          move,
          {
            state: linked,
            has: (three.has & bit) !== 0,
            others: (three.has & ~bit) !== 0,
          },
          other,
          every,
        );
        if (left !== null)
          found.push({
            ...three,
            [which]: this.#index(this.#own, move.to) + 1,
            to: this.#index(this.#linked, left.state),
            has: left.has ? three.has | bit : three.has & ~bit,
          });
      }
    }
    const [a, b] = [stage(three.a), stage(three.b)];
    const { blocked } = this.hold;
    for (const move of this.to.moves)
      if (
        move.from === linked &&
        (way.cancels || !move.cancels) &&
        !(blocked.has(linked) && !blocked.has(move.to) && three.has !== 0) &&
        every(move, a, b)
      )
        found.push({ ...three, to: this.#index(this.#linked, move.to) });
    return found;
  }
  /** Where all steps of the action leave the linked record, in their order,
   * and whether this record has it then; null when one of them stops the
   * action. */
  #steps(
    move: RingMove,
    now: Omit<StepNow, 'state' | 'had'> & { readonly state: string },
    other: string | null,
    every: (move: RingMove, ...records: (string | null)[]) => boolean,
  ): { readonly state: string; readonly has: boolean } | null {
    let { state, has } = now;
    let stepped = false;
    for (const step of move.steps) {
      const edge =
        step.relationId === this.link &&
        this.to.moves.find((m) => m.id === step.move);
      if (!edge) continue;
      const does = this.hold.does(move, step, edge);
      const outcome = this.hold.outcome(does, edge, {
        state,
        has,
        had: has,
        others: now.others,
      });
      // This record stands in its new stage when the step is made.
      if (
        outcome === 'wrongState' ||
        outcome === 'held' ||
        (outcome === 'move' && !every(edge, move.to, other))
      ) {
        if (step.goesOn) continue;
        return null;
      }
      stepped = true;
      if (outcome === 'move') state = edge.to;
      if (does !== 'other') has = does === 'keeps';
    }
    // Cancelled it lets go of all it has; opened by a step, also when it ends.
    if (
      move.cancels ||
      (!stepped &&
        this.hold.opened &&
        !this.type.moves.some((m) => m.from === move.to))
    )
      has = false;
    return { state, has };
  }
  /** Follows every state from `start`, until `done` says so. */
  #walk(
    start: Three,
    way: Way,
    done: (three: Three, flags: number) => boolean,
    goal: number = -1,
  ): boolean {
    const [own, linked] = [this.#own.length + 1, this.#linked.length];
    const seen = new Uint8Array(own * own * linked * 16);
    const open: { three: Three; flags: number }[] = [];
    const add = (three: Three, before: number) => {
      const flags =
        before | (three.a === goal ? 1 : 0) | (three.b === goal ? 2 : 0);
      const key =
        (((three.a * own + three.b) * linked + three.to) * 4 + three.has) * 4 +
        flags;
      if (seen[key]) return;
      seen[key] = 1;
      open.push({ three, flags });
    };
    this.budget.spend(seen.length / 256);
    add(start, 0);
    for (let at = open.pop(); at; at = open.pop()) {
      if (done(at.three, at.flags)) return true;
      for (const next of this.#next(at.three, way)) add(next, at.flags);
    }
    return false;
  }
  /** How many of the two make `move` from `start`, at best. */
  #howMany(move: RingMove, start: Three, rules: boolean): 0 | 1 | 2 {
    const cancels = move.cancels === true;
    const goal = this.#index(this.#own, move.to) + 1;
    // Left for good by an ordinary move: it does not come back to this one.
    const settled = this.#own.map(
      (state) => !this.#lead([state], cancels).has(move.from),
    );
    let one = false;
    const both = ({ a, b }: Three, flags: number) => {
      if (flags) one = true;
      return (
        flags === 3 ||
        (flags === 1 && settled[b - 1]!) ||
        (flags === 2 && settled[a - 1]!)
      );
    };
    if (this.#walk(start, { rules, cancels }, both, goal)) return 2;
    return one ? 1 : 0;
  }
  /** Whether fewer of the two make `move` from `start` because of a rule over
   * many; `one`: one of them still can. What another rule of the owner's
   * already keeps from the second is no excuse for keeping it from both. */
  #stuck(move: RingMove, start: Three): { readonly one: boolean } | null {
    const many = this.#howMany(move, start, true);
    return many < 2 && many < this.#howMany(move, start, false)
      ? { one: many === 1 }
      : null;
  }
  #at(own: string, linked: string, has = 0): Three {
    const at = this.#index(this.#own, own) + 1;
    return { a: at, b: at, to: this.#index(this.#linked, linked), has };
  }
  /** Whether the two can come to stand there from the first day. */
  #comesTo(start: Three): boolean {
    return this.#walk(
      { a: 0, b: 0, to: this.#index(this.#linked, this.to.initial), has: 0 },
      { rules: true, cancels: true, added: true },
      ({ a, b, to, has }) =>
        a === start.a && b === start.b && to === start.to && has === start.has,
    );
  }

  /** Both stand where an action begins that also makes a move of the linked
   * record, and that move waits for every one of them. */
  stepStuck(): BothStuck | null {
    for (const move of this.type.moves)
      for (const { relationId, move: id, goesOn } of move.steps) {
        const step = this.to.moves.find((m) => m.id === id);
        if (
          relationId !== this.link ||
          goesOn ||
          !step ||
          !this.#every.has(step)
        )
          continue;
        // Either of the two, both or none may have the linked record there.
        for (const has of this.hold.blocked.size ? [0, 1, 3] : [0]) {
          const start = this.#at(move.from, step.from, has);
          const stuck = this.#stuck(move, start);
          if (stuck && this.#comesTo(start))
            return { move, step, stopped: step, ...stuck };
        }
      }
    return null;
  }

  /** The same from the first day, for any move that needs the linked record. */
  startStuck(): BothStuck | null {
    const start = this.#at(this.type.initial, this.to.initial);
    for (const move of this.type.moves) {
      const steps = move.steps.filter(
        (one) => one.relationId === this.link && !one.goesOn,
      );
      const waits = move.waits.get(this.link) ?? [];
      if (!steps.length && !waits.length) continue;
      this.#stopped.clear();
      const stuck = this.#stuck(move, start);
      if (!stuck) continue;
      // The stopped move that would bring the linked record there.
      const wanted = new Set([
        ...waits.flatMap(({ states }) => states),
        ...this.to.moves
          .filter((m) => steps.some((one) => one.move === m.id))
          .map((m) => m.from),
      ]);
      const stopped = [...this.#stopped];
      return {
        move,
        stopped: stopped.find((m) => wanted.has(m.to)) ?? stopped[0]!,
        ...stuck,
      };
    }
    return null;
  }
}
