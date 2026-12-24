/**
 * FACTS-1 (review B1): a rule over MANY records that waits for itself.
 *
 * `record-hold.ts` walks one record of each of two types. A rule on every
 * record that links here is about many of them, so what one record alone could
 * still do, two together cannot: "Close the job waits for every visit
 * Finished", while finishing a visit closes the job, works with one visit and
 * never with two. This asks one question of every such design, whatever its
 * shape: can a record that the rule looks at ever make its move while it still
 * stands where the move begins, or does everything that would allow it need
 * that very move first? It follows rules, linked steps and any number of
 * record types in between; no shape is listed.
 *
 * Every other record is assumed to help as much as it can (a stage it once
 * reached counts as reached), so a refusal is never a guess about the order of
 * work. What only the order of work makes impossible is asked of three real
 * records in `record-wait-states.ts`, not here. A move marked "cancels" helps
 * nobody to finish, and a step that may stay undone (`goesOn`) is no wait. A
 * stage nothing leads to is the owner's own dead end, not a ring.
 * Records of the types in between are taken to be linked to each other; two
 * links from one type to the same other type are taken to name two records.
 * Lines and rules that only warn are not looked at.
 */
import { active, rows, target, type Json } from './record-fact.js';
import {
  ThreeRecords,
  TooManyToCheck,
  WaitBudget,
  type BothStuck,
  type RingHold,
} from './record-wait-states.js';

/** What the walk needs of a move; `record-hold.ts` reads it from the design. */
export interface RingMove {
  readonly id: string;
  readonly label: string;
  readonly from: string;
  readonly to: string;
  /** What the move waits for: a link, or `here:` and a link that points here. */
  readonly waits: ReadonlyMap<
    string,
    readonly { readonly states: readonly string[] }[]
  >;
  /** Every move of a linked record the action makes, in its order. */
  readonly steps: readonly RingStep[];
  readonly cancels?: boolean;
}
export interface RingStep {
  readonly relationId: string;
  readonly move: string;
  /** The owner's word: after it this record still has the linked one. */
  readonly keeps?: true;
  /** The action goes on without it when the linked record refuses. */
  readonly goesOn?: true;
  /** COMPANY-RULES-1: a rule's step never makes this record have the other. */
  readonly neverTakes?: true;
}
export interface RingType {
  readonly entityId: string;
  readonly label: string;
  readonly initial: string;
  readonly moves: readonly RingMove[];
  readonly name: (stateId: string) => string;
}
/** The same link, asked from the record it points to. */
export const waitsHere = (relationId: string) => `here:${relationId}`;
const linkOf = (key: string) => key.replace(/^here:/u, '');

/** One record of the walk, and the record each of its links leads to. */
interface Node {
  readonly type: RingType;
  readonly to: Map<string, Node>;
}
/** One reason a move cannot be made: a phrase, and the record it waits for. */
interface Need {
  readonly phrase: string;
  readonly on: Node;
  readonly states: readonly string[];
  readonly here?: true;
  readonly step?: RingMove;
}

const either = (labels: readonly string[]) =>
  labels.length <= 1
    ? (labels[0] ?? '')
    : `${labels.slice(0, -1).join(', ')} or ${labels.at(-1)!}`;

/** Whether `goal` is reached from `state` by the type's own moves. */
function leads(type: RingType, state: string, goal: string): boolean {
  const seen = new Set([state]);
  for (const at of seen)
    for (const move of type.moves) if (move.from === at) seen.add(move.to);
  return seen.has(goal);
}

/** The walk for one move `f` of the record `mover`. */
class Walk {
  readonly #reached = new Map<Node, Set<string>>();
  /** Moves that a step of an ordinary action makes. */
  readonly #stepped: ReadonlySet<string>;
  constructor(
    nodes: readonly Node[],
    readonly mover: Node,
    readonly f: RingMove,
    /** Without the rules over many records: what the design allows else. */
    readonly free: boolean,
    /** Stages no record of a type ever reaches, rules over many or not. */
    readonly dead: (on: Node, states: readonly string[]) => boolean,
    readonly budget: WaitBudget,
  ) {
    this.#stepped = new Set(
      nodes.flatMap(({ type }) =>
        type.moves.flatMap((move) =>
          move === f || move.cancels ? [] : move.steps.map((one) => one.move),
        ),
      ),
    );
    for (const node of nodes)
      this.#reached.set(node, new Set([node.type.initial]));
    for (let grew = true; grew;) {
      grew = false;
      for (const node of nodes)
        for (const move of node.type.moves) {
          const reached = this.#reached.get(node)!;
          if (
            (node === mover && move === f) ||
            !this.helps(move) ||
            !reached.has(move.from) ||
            reached.has(move.to) ||
            this.unmet(node, move).length
          )
            continue;
          reached.add(move.to);
          grew = true;
        }
    }
  }
  /** A cancelling move is no way to finish, unless `f` cancels itself or an
   * ordinary action makes it by its step. */
  helps(move: RingMove): boolean {
    return (
      !move.cancels || this.f.cancels === true || this.#stepped.has(move.id)
    );
  }
  reached(node: Node, state: string): boolean {
    return this.#reached.get(node)!.has(state);
  }
  /** A stage the record can be in; the mover's, and be back where `f` begins. */
  #canBe(on: Node, states: readonly string[]): boolean {
    return states.some(
      (state) =>
        this.reached(on, state) &&
        (on !== this.mover || leads(on.type, state, this.f.from)),
    );
  }
  #waits(node: Node, move: RingMove, of: string): Need[] {
    return [...move.waits].flatMap(([key, waits]) => {
      const on = node.to.get(key);
      const here = key !== linkOf(key);
      return on && !(here && this.free)
        ? waits.flatMap(({ states }) =>
            here && this.dead(on, states)
              ? []
              : [
                  {
                    phrase: `“${move.label}” on ${of} waits until ${here ? `every ${on.type.label} record that links to it` : `the linked ${on.type.label}`} is ${either(states.map((s) => on.type.name(s)))}`,
                    on,
                    states,
                    ...(here ? { here: true as const } : {}),
                  },
                ],
          )
        : [];
    });
  }
  /** Why `move` cannot be made by this record; empty when it can. */
  unmet(node: Node, move: RingMove): readonly Need[] {
    this.budget.spend(1 + move.waits.size + move.steps.length);
    return [
      ...this.#waits(node, move, node.type.label).filter(
        (need) => !this.#canBe(need.on, need.states),
      ),
      ...move.steps.flatMap((step) => this.#stops(node, move, step)),
    ];
  }
  /** Why a linked step of the move cannot be made. */
  #stops(node: Node, move: RingMove, { relationId, ...of }: RingStep): Need[] {
    const on = node.to.get(relationId);
    const step = on?.type.moves.find((one) => one.id === of.move);
    // The step is left out when the linked record is already there.
    if (!on || !step || of.goesOn || this.#canBe(on, [step.to])) return [];
    const phrase = `“${move.label}” on ${node.type.label} also does “${step.label}” on the linked ${on.type.label}`;
    const waits = this.#waits(on, step, on.type.label).filter((need) =>
      // The step comes after the move itself: this record stands in its new
      // stage. The others that link there are `record-wait-states.ts`'s.
      need.on === node
        ? !need.states.includes(move.to)
        : !this.#canBe(need.on, need.states),
    );
    return [
      ...(this.#canBe(on, [step.from])
        ? []
        : [{ phrase, on, states: [step.from], step }]),
      ...waits.map((need) => ({
        ...need,
        phrase: `${phrase}, and ${need.phrase}`,
        step,
      })),
    ];
  }
  /** The needs from `f` back to the mover, through a rule over many. */
  ring(): readonly Need[] | null {
    // A type linked to itself has one list of moves for both its records.
    const key = (node: Node, move: RingMove) =>
      `${node === this.mover ? 'mover ' : ''}${move.id}`;
    const seen = new Set([key(this.mover, this.f)]);
    const follow = (
      node: Node,
      move: RingMove,
      path: readonly Need[],
    ): readonly Need[] | null => {
      for (const need of this.unmet(node, move)) {
        const next = [...path, need];
        if (need.on === this.mover) {
          if (next.some((one) => one.here)) return next;
          continue;
        }
        for (const one of need.on.type.moves) {
          if (
            seen.has(key(need.on, one)) ||
            !this.helps(one) ||
            !need.states.some((state) => leads(need.on.type, one.to, state))
          )
            continue;
          seen.add(key(need.on, one));
          const found = follow(need.on, one, next);
          if (found) return found;
        }
      }
      return null;
    };
    return follow(this.mover, this.f, []);
  }
}

/** Every choice of one link among those between the same two types. */
function* choices(
  groups: readonly (readonly string[])[],
): Generator<ReadonlySet<string>> {
  const [first, ...rest] = groups;
  if (!first) return yield new Set();
  for (const others of choices(rest))
    for (const one of first) yield new Set([one, ...others]);
}

interface Link {
  readonly id: string;
  readonly source: RingType;
  readonly to: RingType;
}
/** The links that lie on a ring of types that wait for each other; a link
 * beside it can only help, and following it costs a choice for nothing. */
function onRing(links: readonly Link[]): readonly Link[] {
  const needs = new Map<RingType, Set<RingType>>();
  const add = (from: RingType, to: RingType) =>
    needs.set(from, (needs.get(from) ?? new Set()).add(to));
  const asked = links.filter(({ id, source, to }) => {
    const there = source.moves.some(
      (m) => m.waits.has(id) || m.steps.some((s) => s.relationId === id),
    );
    const here = to.moves.some((m) => m.waits.has(waitsHere(id)));
    if (there) add(source, to);
    if (here) add(to, source);
    return there || here;
  });
  const reach = new Map(
    [...needs].map(([type, first]) => {
      const seen = new Set(first);
      for (const at of seen)
        for (const next of needs.get(at) ?? []) seen.add(next);
      return [type, seen];
    }),
  );
  return asked.filter(
    ({ source, to }) =>
      reach.get(source)?.has(to) && reach.get(to)?.has(source),
  );
}

export interface WaitProblem {
  readonly subject: string;
  readonly rule: string;
}
/** What one design may cost, counted: about a second on a slow computer. */
export const MAX_WAIT_WORK = 1_000_000;
/** More rules and steps between record types than are followed. */
export const TOO_MANY_WAITS = 'tooMany';

/** The ring, in one sentence naming every change in it; null when there is
 * none; `TOO_MANY_WAITS` when the design has too many to follow them all.
 * Customize asks it of the change that is being saved, never of a recorded
 * one (`recorded`, `apply.ts`), and the compiler does not ask it. */
export function manyWaitProblem(
  revision: unknown,
  typeOf: (entityId: string) => RingType | undefined,
  holdOf: (type: RingType, to: RingType, relationId: string) => RingHold,
): WaitProblem | null | typeof TOO_MANY_WAITS {
  const asked = rows(revision, 'stateMachines')
    .filter(active)
    .some((machine) =>
      rows(machine, 'transitions').some((t) =>
        rows(t, 'conditions').some(
          (c) => c.kind === 'linkedHereIn' && c.otherwise === 'refuse',
        ),
      ),
    );
  if (!asked) return null;
  const links = rows(revision, 'relations')
    .filter(active)
    .flatMap((relation: Json): Link[] => {
      const [source, to] = [
        typeOf(target(relation.sourceEntity)),
        typeOf(target(relation.targetEntity)),
      ];
      const id = String(relation.relationId);
      return source && to ? [{ id, source, to }] : [];
    });
  const budget = new WaitBudget(MAX_WAIT_WORK);
  try {
    return (
      threeProblem(links, holdOf, budget, (three) => three.stepStuck()) ??
      ringProblem(onRing(links), budget) ??
      threeProblem(links, holdOf, budget, (three) => three.startStuck())
    );
  } catch (error) {
    if (error instanceof TooManyToCheck) return TOO_MANY_WAITS;
    throw error;
  }
}

/** Two records and the one they both link to, for every rule over many. */
function threeProblem(
  links: readonly Link[],
  holdOf: (type: RingType, to: RingType, relationId: string) => RingHold,
  budget: WaitBudget,
  ask: (three: ThreeRecords) => BothStuck | null,
): WaitProblem | null {
  for (const { id, source, to } of links) {
    if (!to.moves.some((m) => m.waits.has(waitsHere(id)))) continue;
    const three = new ThreeRecords(
      source,
      to,
      id,
      waitsHere(id),
      holdOf(source, to, id),
      budget,
    );
    const stuck = ask(three);
    if (stuck) return stuckSentence(source, to, id, stuck);
  }
  return null;
}

function stuckSentence(
  type: RingType,
  to: RingType,
  link: string,
  { move, step, stopped, one }: BothStuck,
): WaitProblem {
  const names = (of: RingType, states: readonly string[]) =>
    either(states.map((state) => of.name(state)));
  const every = `“${stopped.label}” on ${to.label} waits until every ${type.label} record that links to it is ${names(type, stopped.waits.get(waitsHere(link))![0]!.states)}`;
  const does = move.steps.flatMap(
    (s) => to.moves.find((m) => s.relationId === link && m.id === s.move) ?? [],
  )[0];
  const also = `“${move.label}” on ${type.label} also does “${(step ?? does)?.label ?? ''}” on the linked ${to.label}`;
  const wait = move.waits.get(link)?.[0];
  const said = step
    ? `${also}, and ${every}.`
    : `${wait ? `“${move.label}” on ${type.label} waits until the linked ${to.label} is ${names(to, wait.states)}` : also}. ${every}.`;
  return {
    subject: move.id,
    rule: `${said} With two open ${type.label} records, ${one ? 'they could never both' : 'neither could ever'} do “${move.label}”. ${step ? stepOff(step) : ONE_WARNS}`,
  };
}
/** Only what can still be done: a rule that is live stays as it is. */
const stepOff = (step: RingMove) =>
  `Leave the linked step off and do “${step.label}” by hand, or let the rule only warn if it is not live yet.`;
const ONE_WARNS =
  'Let the rule you add now only warn, or leave it out: one that is live stays as it is.';

function ringProblem(
  links: readonly Link[],
  budget: WaitBudget,
): WaitProblem | null {
  const join = (from: Node, to: Node, id: string) => {
    from.to.set(id, to);
    to.to.set(waitsHere(id), from);
  };
  const problem = (nodes: readonly Node[]) => {
    const open = new Map(
      nodes.map((node) => [
        node,
        new Set(
          node.type.moves
            .filter((m) => leads(node.type, node.type.initial, m.from))
            .map((m) => m.to)
            .concat(node.type.initial),
        ),
      ]),
    );
    const dead = (on: Node, states: readonly string[]) =>
      !states.some((state) => open.get(on)!.has(state));
    // A ring always passes a record that a rule over many looks at.
    const watched = new Set(
      nodes.flatMap((node) =>
        node.type.moves.flatMap((move) =>
          [...move.waits.keys()].flatMap((key) =>
            key !== linkOf(key) && node.to.has(key) ? [node.to.get(key)!] : [],
          ),
        ),
      ),
    );
    for (const mover of watched)
      for (const f of mover.type.moves) {
        const free = new Walk(nodes, mover, f, true, dead, budget);
        if (!free.reached(mover, f.from) || free.unmet(mover, f).length)
          continue;
        const ring = new Walk(nodes, mover, f, false, dead, budget).ring();
        if (ring) return sentence(mover, f, ring);
      }
    return null;
  };

  // A type linked to itself: the whole and one of its parts.
  for (const { id, source } of links.filter((l) => l.source === l.to)) {
    const part: Node = { type: source, to: new Map() };
    const whole: Node = { type: source, to: new Map() };
    join(part, whole, id);
    const found = problem([part, whole]);
    if (found) return found;
  }
  // One record of each type, once for every choice between parallel links.
  const between = new Map<string, string[]>();
  for (const { id, source, to } of links)
    if (source !== to) {
      const key = `${source.entityId} ${to.entityId}`;
      between.set(key, [...(between.get(key) ?? []), id]);
    }
  for (const chosen of choices([...between.values()])) {
    const nodes = new Map<RingType, Node>();
    const node = (type: RingType) => {
      const known = nodes.get(type) ?? { type, to: new Map<string, Node>() };
      nodes.set(type, known);
      return known;
    };
    for (const { id, source, to } of links)
      if (chosen.has(id)) join(node(source), node(to), id);
    const found = problem([...nodes.values()]);
    if (found) return found;
  }
  return null;
}

function sentence(mover: Node, f: RingMove, ring: readonly Need[]) {
  const stepped = ring.find((need) => need.step);
  const said = [...new Set(ring.map((need) => need.phrase))];
  return {
    subject: f.id,
    rule: `${said.join('. ')}. ${said.length > 2 ? 'None of them' : 'Neither'} could ever be done. ${stepped ? stepOff(stepped.step!) : ONE_WARNS}`,
  };
}
