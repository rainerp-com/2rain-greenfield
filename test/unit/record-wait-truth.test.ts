/**
 * FACTS-1 (review round 2, B1): what is refused, compared with a truth worked
 * out apart from the packet's code: a plain search over one linked record and
 * two that link to it, through every state they can be in together. Dead is a
 * design in which FEWER of the two come to an end than without the rule over
 * many: none where one could before, or one where both could (review round 3).
 * A second truth knows no action at all: a stage that somebody could come to
 * without the rule, and nobody with it, is never accepted.
 *
 * Three answers count as agreement, and each is counted: a rule that asks for
 * a stage nothing leads to (the owner's own dead end, accepted), an action
 * that nobody could make even without the rule, and one that nobody can make
 * because of it although another action ends in the same stage (both refused).
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  mutualWaitProblem,
  mutualWaitUnchecked,
} from '../../packages/canonical-model/src/record-hold.js';

interface Move {
  readonly n: string;
  readonly from: string;
  readonly to: string;
  readonly cancels?: boolean;
  /** A move of the linked record, by name; `goesOn`: it may stay undone. */
  readonly step?: string;
  readonly goesOn?: boolean;
  readonly waits?: readonly string[] | undefined;
  readonly every?: readonly string[] | undefined;
}
interface Design {
  readonly own: readonly Move[];
  readonly linked: readonly Move[];
  readonly first: readonly [own: string, linked: string];
}

function revision({ own, linked, first }: Design) {
  const ref = (targetId: string) => ({ targetId });
  const types = [
    ['V', own, first[0]],
    ['L', linked, first[1]],
  ] as const;
  const condition = (kind: string, stateIds?: readonly string[]) =>
    stateIds ? [{ kind, relationId: 'r', stateIds, otherwise: 'refuse' }] : [];
  return {
    entities: types.map(([entityId]) => ({
      entityId,
      label: entityId,
      companyOwnership: 'entityOwned',
    })),
    queries: types.map(([of]) => ({
      queryId: `${of}.get`,
      queryType: 'get',
      tier: 'q0',
      sourceEntity: ref(of),
    })),
    relations: [
      {
        relationId: 'r',
        cardinality: 'manyToOne',
        ownership: 'reference',
        sourceEntity: ref('V'),
        targetEntity: ref('L'),
      },
    ],
    stateMachines: types.map(([of, moves, initial]) => ({
      machineId: `t.x:machine.${of}`,
      entity: ref(of),
      initialState: ref(initial),
      states: [
        ...new Set([initial, ...moves.flatMap((m) => [m.from, m.to])]),
      ].map((stateId) => ({ stateId, label: stateId })),
      transitions: moves.map((m) => ({
        transitionId: `${of}.${m.n}`,
        label: m.n,
        fromState: ref(m.from),
        toState: ref(m.to),
        ...(m.cancels ? { meaning: 'cancels' } : {}),
        ...(m.step
          ? {
              linkedSteps: [
                {
                  operationKind: 'move',
                  relationId: 'r',
                  operationId: `L.${m.step}`,
                  ...(m.goesOn ? { whenRefused: 'goOn' } : {}),
                },
              ],
            }
          : {}),
        conditions: [
          ...condition('linkedIn', m.waits),
          ...condition('linkedHereIn', m.every),
        ],
      })),
    })),
    operations: types.flatMap(([of, moves]) =>
      moves.map((m) => ({
        operationId: `${of}.${m.n}`,
        effect: { transition: ref(`${of}.${m.n}`) },
      })),
    ),
  };
}

/** `x,y|z`: the two and the linked one; `-` is not there yet. */
type State = `${string},${string}|${string}`;
interface Way {
  readonly rules: boolean;
  readonly cancels: boolean;
  readonly added?: boolean;
}
const parts = (state: State) => {
  const [two, linked] = state.split('|') as [string, string];
  return { two: two.split(',') as [string, string], linked };
};
function presses(d: Design, state: State, way: Way): State[] {
  const { two, linked } = parts(state);
  const found: State[] = [];
  const met = (m: Move, all: readonly string[]) =>
    !way.rules ||
    !m.every ||
    all.every((one) => one === '-' || m.every!.includes(one));
  for (const i of [0, 1] as const) {
    const other = two[1 - i]!;
    const put = (own: string, to: string) =>
      found.push(i === 0 ? `${own},${other}|${to}` : `${other},${own}|${to}`);
    if (two[i] === '-') {
      if (way.added) put(d.first[0], linked);
      continue;
    }
    for (const m of d.own) {
      if (m.from !== two[i] || (m.cancels && !way.cancels)) continue;
      if (m.waits && !m.waits.includes(linked)) continue;
      const step = d.linked.find((one) => one.n === m.step);
      if (!step || linked === step.to) put(m.to, linked);
      else if (linked === step.from && met(step, [m.to, other]))
        put(m.to, step.to);
      else if (m.goesOn) put(m.to, linked);
    }
  }
  for (const m of d.linked)
    if (m.from === linked && (!m.cancels || way.cancels) && met(m, two))
      found.push(`${two[0]},${two[1]}|${m.to}`);
  return found;
}
function everyState(d: Design, from: State, way: Way): Set<State> {
  const seen = new Set([from]);
  for (const at of seen) for (const next of presses(d, at, way)) seen.add(next);
  return seen;
}
const leadsTo = (d: Design, from: string, cancels: boolean) => {
  const seen = new Set([from]);
  for (const at of seen)
    for (const m of d.own)
      if (m.from === at && (cancels || !m.cancels)) seen.add(m.to);
  return seen;
};
/** How many of the two come to an end by `move`, at best: a record has, when it
 * came to its stage; when one did, the other also by leaving for good. */
function howMany(d: Design, from: State, move: Move, way: Way): number {
  const flags = (state: State, before: string) =>
    parts(state)
      .two.map((at, i) => (at === move.to || before[i] === '1' ? '1' : '0'))
      .join('');
  const left = (one: string) => !leadsTo(d, one, way.cancels).has(move.from);
  const seen = new Set<string>();
  let best = 0;
  const open: [State, string][] = [[from, flags(from, '00')]];
  for (let at = open.pop(); at; at = open.pop()) {
    const [state, been] = at;
    if (seen.has(`${state} ${been}`)) continue;
    seen.add(`${state} ${been}`);
    if (been.includes('1'))
      best = Math.max(
        best,
        parts(state).two.filter((one, i) => been[i] === '1' || left(one))
          .length,
      );
    for (const next of presses(d, state, way))
      open.push([next, flags(next, been)]);
  }
  return best;
}
const firstDay = ({ first }: Design): State =>
  `${first[0]},${first[0]}|${first[1]}`;

/** Where two stand of which fewer can make a move, only for the rule. */
function dead(d: Design): string | null {
  const real = everyState(d, `-,-|${d.first[1]}`, {
    rules: true,
    cancels: true,
    added: true,
  });
  for (const m of d.own) {
    const step = m.goesOn
      ? undefined
      : d.linked.find((one) => one.n === m.step);
    const starts: State[] = step || m.waits ? [firstDay(d)] : [];
    const begun: State = `${m.from},${m.from}|${step?.from ?? ''}`;
    if (step?.every && real.has(begun)) starts.push(begun);
    const cancels = m.cancels === true;
    for (const start of starts)
      if (
        howMany(d, start, m, { rules: true, cancels }) <
        howMany(d, start, m, { rules: false, cancels })
      )
        return `${m.n} from ${start}`;
  }
  return null;
}
/** The second truth: the stages that somebody comes to, whichever action leads
 * there; a cancelling one is no way to an end. */
function lost(d: Design): string | null {
  const come = (rules: boolean) =>
    new Set(
      [...everyState(d, firstDay(d), { rules, cancels: false })].flatMap(
        (state) => parts(state).two,
      ),
    );
  const still = come(true);
  return [...come(false)].find((stage) => !still.has(stage)) ?? null;
}
/** The design as it works: an action whose own step brings the linked record
 * there does not wait for it, unless that step may stay undone (STEPS-1). */
const asItWorks = (d: Design): Design => ({
  ...d,
  own: d.own.map((m) =>
    !m.goesOn &&
    m.waits?.includes(d.linked.find((one) => one.n === m.step)?.to ?? '')
      ? { ...m, waits: undefined }
      : m,
  ),
});
/** Without the rules that ask for stages nothing leads to. */
const withoutDeadEnds = (d: Design): Design => {
  const led = leadsTo(d, d.first[0], true);
  return {
    ...d,
    linked: d.linked.map((m) =>
      m.every?.some((one) => led.has(one)) ? m : { ...m, every: undefined },
    ),
  };
};
/** Whether one of two that are there from the first day ever does it. */
function made(d: Design, name: string, rules: boolean): boolean {
  const move = d.own.find((m) => m.n === name)!;
  const way = { rules, cancels: move.cancels === true };
  return [...everyState(d, firstDay(d), way)].some((state) =>
    presses({ ...d, own: [move], linked: d.linked }, state, way).some(
      (next) => next.split('|')[0] !== state.split('|')[0],
    ),
  );
}

function compare(designs: Iterable<Design>) {
  const count = { designs: 0, refused: 0, deadEnd: 0, action: 0, anyway: 0 };
  for (const design of designs) {
    count.designs += 1;
    const of = revision(design);
    const found = mutualWaitProblem(of);
    assert.equal(mutualWaitUnchecked(of), false);
    const d = asItWorks(design);
    const truth = dead(d);
    if (found) count.refused += 1;
    else
      assert.equal(
        lost(withoutDeadEnds(d)),
        null,
        `accepted, and nobody comes to a stage any more: ${JSON.stringify(design)}`,
      );
    if (Boolean(found) === Boolean(truth)) continue;
    const told = `${found?.rule ?? 'accepted'} / ${truth ?? 'can end'}: ${JSON.stringify(design)}`;
    if (Boolean(dead(withoutDeadEnds(d))) === Boolean(found))
      count.deadEnd += 1;
    else {
      assert.ok(
        found,
        `accepted, and fewer of two can finish than without the rule: ${told}`,
      );
      const name = found.subject.slice(2);
      if (!made(d, name, false)) count.anyway += 1;
      else {
        assert.ok(!made(d, name, true), `refused, and it can end: ${told}`);
        count.action += 1;
      }
    }
  }
  return count;
}

const subsets = <T>(of: readonly T[]) =>
  Array.from({ length: 2 ** of.length }, (_, bits) =>
    of.filter((_one, i) => (bits >> i) & 1),
  );
/** One job and its visits, with everything an owner would think of. */
function* jobs(): Generator<Design> {
  const yes = [false, true];
  const both = yes.flatMap((a) => yes.map((b) => [a, b] as const));
  // What the visit's own actions wait for: nothing, or a stage of the job.
  const own = [undefined, ['Draft', 'Open'], ['Open'], ['Closed']];
  for (const [cancel, again, reopen] of both.flatMap(([a, b]) =>
    yes.map((c) => [a, b, c] as const),
  ))
    for (const second of [null, '', 'Close'])
      for (const start of ['', 'Open'])
        for (const finish of ['', 'Close'])
          for (const [begins, waits] of [undefined, ['Open']].flatMap((a) =>
            own.map((b) => [a, b] as const),
          ))
            for (const every of subsets([
              'Planned',
              'Started',
              'Finished',
              'Cancelled',
            ]))
              if (every.length)
                yield {
                  first: ['Planned', 'Draft'],
                  own: [
                    {
                      n: 'Start',
                      from: 'Planned',
                      to: 'Started',
                      step: start,
                      waits: begins,
                    },
                    {
                      n: 'Finish',
                      from: 'Started',
                      to: 'Finished',
                      step: finish,
                      waits,
                    },
                    ...(cancel
                      ? [
                          {
                            n: 'Cancel',
                            from: 'Planned',
                            to: 'Cancelled',
                            cancels: true,
                          },
                          {
                            n: 'Call off',
                            from: 'Started',
                            to: 'Cancelled',
                            cancels: true,
                          },
                        ]
                      : []),
                    ...(again
                      ? [{ n: 'Again', from: 'Cancelled', to: 'Planned' }]
                      : []),
                    ...(reopen
                      ? [{ n: 'Reopen', from: 'Finished', to: 'Started' }]
                      : []),
                    ...(second === null
                      ? []
                      : [
                          {
                            n: 'Done',
                            from: 'Started',
                            to: 'Finished',
                            step: second,
                          },
                        ]),
                  ],
                  linked: [
                    { n: 'Open', from: 'Draft', to: 'Open' },
                    { n: 'Close', from: 'Open', to: 'Closed', every },
                  ],
                };
}
/** Designs nobody would think of; the same ones on every run. */
function* anything(
  seed: number,
  many: number,
  /** One action in so many waits for a stage of the linked record. */
  ruled = 4,
): Generator<Design> {
  let at = seed;
  const upTo = (n: number) => {
    at = (at + 0x6d2b79f5) | 0;
    let t = Math.imul(at ^ (at >>> 15), 1 | at);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) % n;
  };
  const some = (of: readonly string[]) => {
    const picked = of.filter(() => upTo(2));
    return picked.length ? picked : [of[upTo(of.length)]!];
  };
  const moves = (of: readonly string[], name: string, count: number) =>
    Array.from({ length: count }, (_, i): Move => {
      const from = of[Math.min(i, of.length - 1)]!;
      const to = of[upTo(of.length)]!;
      return {
        n: `${name}${String(i)}`,
        from,
        to: to === from ? of[(of.indexOf(from) + 1) % of.length]! : to,
        ...(upTo(6) === 0 ? { cancels: true } : {}),
      };
    });
  for (let n = 0; n < many; n += 1) {
    const [own, to] = [
      ['a', 'b', 'c', 'd'].slice(0, 2 + upTo(3)),
      ['x', 'y', 'z'].slice(0, 2 + upTo(2)),
    ];
    const linked = moves(to, 'l', 1 + upTo(4)).map((m) =>
      upTo(2) ? { ...m, every: some(own) } : m,
    );
    yield {
      first: ['a', 'x'],
      linked,
      own: moves(own, 'v', 1 + upTo(5)).map((m) => ({
        ...m,
        ...(upTo(2)
          ? { step: linked[upTo(linked.length)]!.n, goesOn: upTo(6) === 0 }
          : {}),
        ...(upTo(ruled) === 0 ? { waits: some(to) } : {}),
      })),
    };
  }
}

test('of every job and its visits, exactly those in which fewer of two can finish are refused', (t) => {
  const count = compare(jobs());
  t.diagnostic(JSON.stringify(count));
  assert.ok(count.refused > 100 && count.refused < count.designs / 2);
});
test('the same of designs nobody would think of', (t) => {
  const count = compare(anything(254, 6_000));
  t.diagnostic(JSON.stringify(count));
  assert.ok(count.refused > 100);
});
test('the same where every other action has a rule of its own', (t) => {
  const count = compare(anything(253, 6_000, 2));
  t.diagnostic(JSON.stringify(count));
  assert.ok(count.refused > 100);
});
