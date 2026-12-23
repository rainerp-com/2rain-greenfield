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
 * work. A stage nothing leads to is the owner's own dead end, not a ring.
 * Records of the types in between are taken to be linked to each other; two
 * links from one type to the same other type are taken to name two records.
 * Lines and rules that only warn are not looked at.
 */
import { active, rows, target, type Json } from './record-fact.js';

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
  readonly step?: { readonly relationId: string; readonly move: string };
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
  /** Another record of the mover's own type, beside the mover. */
  readonly twin?: true;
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
  constructor(
    nodes: readonly Node[],
    readonly mover: Node,
    readonly f: RingMove,
    /** Without the rules over many records: what the design allows else. */
    readonly free: boolean,
    /** Stages no record of a type ever reaches, rules over many or not. */
    readonly dead: (on: Node, states: readonly string[]) => boolean,
  ) {
    for (const node of nodes)
      this.#reached.set(node, new Set([node.type.initial]));
    for (let grew = true; grew;) {
      grew = false;
      for (const node of nodes)
        for (const move of node.type.moves) {
          const reached = this.#reached.get(node)!;
          if (
            (node === mover && move === f) ||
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
  reached(node: Node, state: string): boolean {
    return this.#reached.get(node)!.has(state);
  }
  /** A stage the record can be in; the mover's, and be back where `f` begins. */
  #canBe(on: Node, states: readonly string[], twin?: true): boolean {
    return states.some(
      (state) =>
        this.reached(on, state) &&
        (twin || on !== this.mover || leads(on.type, state, this.f.from)),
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
    const own = this.#waits(node, move, node.type.label).filter(
      (need) => !this.#canBe(need.on, need.states),
    );
    const on = move.step && node.to.get(move.step.relationId);
    const step = on?.type.moves.find((one) => one.id === move.step!.move);
    // The step is left out when the linked record is already there.
    if (!on || !step || this.#canBe(on, [step.to])) return own;
    const phrase = `“${move.label}” on ${node.type.label} also does “${step.label}” on the linked ${on.type.label}`;
    const says = (need: Need) => ({
      ...need,
      phrase: `${phrase}, and ${need.phrase}`,
      step,
    });
    const waits = this.#waits(on, step, on.type.label).flatMap((need) => {
      if (need.on !== node)
        return this.#canBe(need.on, need.states) ? [] : [need];
      // The step comes after the move itself: this record stands in its new
      // stage. Every OTHER record that links there has to be in it already.
      if (!need.here) return need.states.includes(move.to) ? [] : [need];
      return need.states.includes(move.to) && this.#canBe(node, [move.to], true)
        ? []
        : [{ ...need, twin: true as const }];
    });
    const stands = this.#canBe(on, [step.from])
      ? []
      : [{ phrase, on, states: [step.from], step }];
    return [...own, ...stands, ...waits.map(says)];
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

/** The ring, in one sentence naming every change in it, or null. */
export function manyWaitProblem(
  revision: unknown,
  typeOf: (entityId: string) => RingType | undefined,
): { readonly subject: string; readonly rule: string } | null {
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
    .flatMap((relation: Json) => {
      const [source, to] = [
        typeOf(target(relation.sourceEntity)),
        typeOf(target(relation.targetEntity)),
      ];
      const id = String(relation.relationId);
      return source &&
        to &&
        (source.moves.some(
          (m) => m.waits.has(id) || m.step?.relationId === id,
        ) ||
          to.moves.some((m) => m.waits.has(waitsHere(id))))
        ? [{ id, source, to }]
        : [];
    });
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
        const free = new Walk(nodes, mover, f, true, dead);
        if (!free.reached(mover, f.from) || free.unmet(mover, f).length)
          continue;
        const ring = new Walk(nodes, mover, f, false, dead).ring();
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
  const twin = ring.some((need) => need.twin);
  const said = [...new Set(ring.map((need) => need.phrase))];
  const many = twin
    ? `With two open ${mover.type.label} records, neither could ever do “${f.label}”.`
    : `${said.length > 2 ? 'None of them' : 'Neither'} could ever be done.`;
  return {
    subject: f.id,
    rule: `${said.join('. ')}. ${many} ${
      stepped
        ? `Leave the linked step off and do “${stepped.step!.label}” by hand, or let the rule only warn.`
        : 'Let one of these rules only warn, or take one of them off.'
    }`,
  };
}
