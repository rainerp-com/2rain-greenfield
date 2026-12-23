/**
 * BOOKING-EDGES-1, round 5 (7): who has a unit, against a plain model of the
 * ruling. Small designs are drawn at random (a fixed seed): 2 to 6 stages, a
 * unit taken free or out of a stopped stage, a check of its own or passed on,
 * steps back, skips, write-offs and plain Reopens, cancels. Two records of two
 * designs share two units; the units are moved by hand and the links changed
 * between any two presses, and EVERY state that can be reached is visited.
 * Then: a unit is freed only when nobody has it, a record that let go has
 * nothing, and from every state every record can finish and every unit can
 * become free. The model reads what the owner meant; the product reads the
 * compiled moves. (The table itself is tried on PostgreSQL.)
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  linksThatHold,
  stepOf,
} from '../../packages/postgres-provider/src/record-holds.js';
import { moveStepOn } from '../../packages/postgres-provider/src/linked-step-runner.js';

type Catalog = Parameters<typeof linksThatHold>[0];
type Transition = Parameters<typeof stepOf>[1];

const FREE = 'Free';
const STAGES = [FREE, 'Out', 'Check', 'Repair', 'Prep'] as const;
/** A move of a record. With `unit`, its step moves the unit so, and `has`
 * is what the owner means: does the record have the unit afterwards? */
interface Press {
  readonly label: string;
  readonly from: number;
  readonly to: number;
  readonly cancels?: true;
  readonly unit?: readonly [from: string, to: string];
  readonly has?: boolean;
}
interface Design {
  readonly stages: number;
  readonly moves: readonly Press[];
}

/** The same numbers on every machine. */
function numbers(seed: number) {
  let at = seed;
  return (below: number) => {
    at = (at * 48271) % 2147483647;
    return at % below;
  };
}

/**
 * A design as an owner draws one: where the unit is meant to be, and who has
 * it, at each stage; a move between two stages does what brings the one to
 * the other.
 */
function drawn(next: (below: number) => number): Design {
  const stages = 2 + next(5);
  const last = stages - 1;
  const unit = [next(4) === 0 ? STAGES[1 + next(4)]! : FREE];
  for (let i = 1; i < stages; i += 1) unit.push(STAGES[next(5)]!);
  const has = unit.map(
    (at, i) => i > 0 && at !== FREE && (i < last ? next(4) > 0 : next(6) === 0),
  );
  const moves: Press[] = [];
  const add = (
    label: string,
    from: number,
    to: number,
    bare = false,
    cancels = false,
  ) =>
    moves.push({
      label: `${label} ${String(from)}-${String(to)}`,
      from,
      to,
      ...(cancels ? { cancels: true as const } : {}),
      ...(bare || unit[from] === unit[to]
        ? {}
        : {
            unit: [unit[from]!, unit[to]!] as const,
            // Out of a free stage into a stopped one always takes.
            has:
              !cancels &&
              unit[to] !== FREE &&
              (unit[from] === FREE || has[to]!),
          }),
    });
  for (let i = 0; i < last; i += 1) add('Next', i, i + 1);
  for (let extra = next(4); extra > 0; extra -= 1) {
    const at = next(stages);
    const kind = next(6);
    if (kind === 0 && at > 0) add('Back', at, next(at));
    else if (kind === 1 && at < last - 1) add('Skip', at, at + 2);
    else if (kind === 2 && at < last) add('Write off', at, last, true);
    else if (kind === 3 && last > 0) add('Reopen', last, next(last), true);
    else if (kind === 4 && at < last)
      add('Cancel', at, last, next(2) === 0, true);
    else if (kind === 5 && at > 0) add('Undo', last, next(last));
  }
  // One action of a name.
  return {
    stages,
    moves: moves.filter(
      (m, i) => moves.findIndex((one) => one.label === m.label) === i,
    ),
  };
}

/** By hand a unit goes round, and here and there across. */
const BY_HAND = [
  [FREE, 'Out'],
  ['Out', 'Check'],
  ['Check', 'Repair'],
  ['Repair', 'Prep'],
  ['Prep', FREE],
  ['Out', FREE],
  ['Repair', FREE],
] as const;
const unitMove = (from: string, to: string) => `Unit.${from}.${to}`;
/** The compiled moves of the two designs, as the product reads them. */
function compiled(designs: readonly [Design, Design]): Catalog {
  const move = (
    operationId: string,
    entity: string,
    from: string,
    to: string,
    extra: object = {},
  ) => ({
    operationId,
    lifecycle: 'active',
    readBackQueryId: `get.${entity}`,
    effect: {
      kind: 'transitionStateEffect',
      entity: { targetId: entity },
      stateFieldId: `state.${entity}`,
      fromStateId: from,
      toStateId: to,
      transition: { targetId: operationId },
      ...extra,
    },
  });
  const pairs = new Map<string, readonly [string, string]>();
  for (const pair of [
    ...BY_HAND,
    ...designs.flatMap((d) => d.moves.flatMap((m) => (m.unit ? [m.unit] : []))),
  ])
    pairs.set(unitMove(...pair), pair);
  return [
    ...designs.flatMap((design, at) =>
      design.moves.map((m) =>
        move(
          `R${String(at)}.${m.label}`,
          `R${String(at)}`,
          String(m.from),
          String(m.to),
          {
            ...(m.cancels ? { cancels: true } : {}),
            ...(m.unit
              ? {
                  linkedSteps: [
                    {
                      stepId: `R${String(at)}.${m.label}`,
                      operationKind: 'move',
                      operationId: unitMove(...m.unit),
                      relationId: `R${String(at)}.unit`,
                      targetEntityId: 'Unit',
                      // Said only where the stages do not say it.
                      ...(m.has && m.unit[0] !== FREE ? { keeps: true } : {}),
                    },
                  ],
                }
              : {}),
          },
        ),
      ),
    ),
    ...[...pairs].map(([id, [from, to]]) => move(id, 'Unit', from, to)),
    {
      operationId: 'book',
      lifecycle: 'active',
      booking: {
        resourceEntity: 'Unit',
        resourceBlocks: { fieldId: 'state.Unit', values: STAGES.slice(1) },
      },
      effect: { kind: 'registeredCapabilityEffect' },
    },
  ] as unknown as Catalog;
}

/** What the ruling says of a step, by what the owner meant. */
function ruled(
  m: Press,
  now: { unit: string; has: boolean; had: boolean; others: boolean },
): { readonly goes: boolean; readonly unit: string } {
  const [from, to] = m.unit!;
  const stays = { goes: true, unit: now.unit };
  const moved = { goes: true, unit: to };
  const refused = { goes: false, unit: now.unit };
  if (m.has) {
    // It has the unit: it goes on, wherever the unit was moved since.
    if (now.has) return now.unit === from ? moved : stays;
    // It takes it: where the step starts, or together with who has it
    // there; a second time only when nobody else has it.
    if (now.had && now.others) return refused;
    return now.unit === from ? moved : now.unit === to ? stays : refused;
  }
  // It lets go, always. The unit moves on when nobody else has it.
  if (now.unit === to) return stays;
  if (now.unit === FREE && from !== FREE) return stays;
  if (now.others)
    // Nothing to let go: between two stopped stages it moves it as before.
    return !now.has && now.unit === from && to !== FREE ? moved : stays;
  if (now.unit === from) return moved;
  return { goes: true, unit: '?' };
}

interface Rec {
  readonly stage: number;
  readonly link: number;
  /** The unit its open hold is on, or -1. */
  readonly hold: number;
  readonly had: boolean;
  readonly archived: boolean;
}
interface State {
  readonly recs: readonly [Rec, Rec];
  readonly units: readonly [string, string];
}
const START: State = {
  recs: [0, 0].map(() => ({
    stage: 0,
    link: 0,
    hold: -1,
    had: false,
    archived: false,
  })) as unknown as [Rec, Rec],
  units: [FREE, FREE],
};
const has = (rec: Rec, unit = rec.link) =>
  !rec.archived && rec.hold === unit && rec.link === unit;
const keyOf = ({ recs, units }: State) =>
  `${recs.map((r) => `${String(r.stage)}${String(r.link)}${String(r.hold)}${r.had ? 'h' : ''}${r.archived ? 'x' : ''}`).join('|')}|${units.join()}`;
const put = <T>(pair: readonly [T, T], at: number, value: T) =>
  (at === 0 ? [value, pair[1]] : [pair[0], value]) as unknown as readonly [
    T,
    T,
  ];

/** Every state two records of these designs can reach, and what is true there. */
function walk(
  designs: readonly [Design, Design],
  count: Record<string, number>,
) {
  const catalog = compiled(designs);
  const operation = (id: string) =>
    catalog.find((one) => one.operationId === id) as Transition;
  const asked = new Map<
    string,
    ReturnType<typeof moveStepOn> & { has: boolean }
  >();
  const freed = new Map(
    BY_HAND.map(([from, to]) => [
      unitMove(from, to),
      linksThatHold(catalog, operation(unitMove(from, to)).effect).length > 0,
    ]),
  );
  const states = new Map<string, State>([[keyOf(START), START]]);
  /** Who leads here: by a press that counts for "can finish", or a link change. */
  const back = new Map<string, string[]>();
  const say = (s: State, what: string) =>
    `${what}: ${JSON.stringify(s)}\n${JSON.stringify(designs)}`;
  const go = (from: string, s: State, counts = true) => {
    // A unit that stands free is nobody's: an old hold on it is over.
    const recs = s.recs.map((r) =>
      r.hold >= 0 && s.units[r.hold] === FREE ? { ...r, hold: -1 } : r,
    ) as unknown as State['recs'];
    const next = { ...s, recs };
    const key = keyOf(next);
    if (!states.has(key)) states.set(key, next);
    if (counts) {
      const known = back.get(key);
      if (known) known.push(from);
      else back.set(key, [from]);
    }
    count.presses! += 1;
  };
  for (const [key, s] of states) {
    if (states.size > 60_000) return false;
    for (const at of [0, 1] as const) {
      const rec = s.recs[at];
      if (rec.archived) continue;
      const design = designs[at];
      go(
        key,
        { ...s, recs: put(s.recs, at, { ...rec, link: 1 - rec.link }) },
        false,
      );
      if (rec.stage === design.stages - 1)
        go(key, {
          ...s,
          recs: put(s.recs, at, { ...rec, archived: true, hold: -1 }),
        });
      const mine = has(rec);
      const others = has(s.recs[1 - at]!, rec.link);
      const unit = s.units[rec.link]!;
      for (const m of design.moves) {
        if (m.from !== rec.stage) continue;
        const moved = { ...rec, stage: m.to };
        if (!m.unit) {
          go(key, {
            ...s,
            recs: put(s.recs, at, m.cancels ? { ...moved, hold: -1 } : moved),
          });
          continue;
        }
        const ask = [at, m.label, unit, mine, rec.had, others].join();
        let told = asked.get(ask);
        if (!told) {
          const source = operation(`R${String(at)}.${m.label}`);
          const target = operation(unitMove(...m.unit));
          const { does, stopped } = stepOf(
            catalog,
            source,
            `R${String(at)}.unit`,
            target.effect,
          );
          told = {
            has: does === 'keeps',
            ...moveStepOn(
              does,
              stopped,
              {
                definition: target,
                elsewhere: catalog
                  .filter(
                    (one) =>
                      one.operationId.startsWith('Unit.') &&
                      one.operationId.endsWith(`.${m.unit![1]}`) &&
                      one.operationId !== unitMove(...m.unit!),
                  )
                  .map((one) => ({ definition: one, usable: true })),
              } as unknown as Parameters<typeof moveStepOn>[2],
              {
                state: unit,
                has: mine,
                had: rec.had,
                heldBy: others ? [{ entityId: 'R', recordId: 'other' }] : [],
              },
              () => false,
            ),
          };
          asked.set(ask, told);
        }
        const goes = told.outcome !== 'wrongState';
        const unitNow = told.outcome === 'move' ? m.unit[1] : unit;
        const want = ruled(m, { unit, has: mine, had: rec.had, others });
        const at_ = () =>
          say(s, `${m.label} by record ${String(at)}: ${JSON.stringify(told)}`);
        assert.ok(
          !(others && unit !== FREE && goes && unitNow === FREE),
          at_().replace(/^/u, 'a unit was freed while another record has it; '),
        );
        assert.ok(
          goes || !mine,
          `a record that has a unit cannot go on; ${goes || !mine ? '' : at_()}`,
        );
        if (
          goes !== want.goes ||
          (want.unit !== '?' && unitNow !== want.unit) ||
          told.has !== m.has
        )
          assert.fail(`not as ruled (${JSON.stringify(want)}); ${at_()}`);
        // Known to the person before the yes.
        if (goes && m.has && others && !told.heldBy)
          assert.fail(`who else has it is not said; ${at_()}`);
        if (!goes) continue;
        go(key, {
          units: put(s.units, rec.link, unitNow),
          recs: put(s.recs, at, {
            ...moved,
            hold: told.has ? rec.link : -1,
            had: rec.had || told.has,
          }),
        });
      }
    }
    for (const unit of [0, 1] as const)
      for (const [from, to] of BY_HAND) {
        if (s.units[unit] !== from) continue;
        const someone = s.recs.some((r) => has(r, unit));
        const refused = freed.get(unitMove(from, to))! && someone;
        if (from !== FREE && to === FREE && refused !== someone)
          assert.fail(say(s, 'a held unit was freed by hand'));
        if (!refused) go(key, { ...s, units: put(s.units, unit, to) });
      }
  }
  // From every state: each record can finish, each unit can become free.
  for (const [what, done] of [
    [
      'record 0 can never finish',
      (s: State) =>
        s.recs[0].archived || s.recs[0].stage === designs[0].stages - 1,
    ],
    [
      'record 1 can never finish',
      (s: State) =>
        s.recs[1].archived || s.recs[1].stage === designs[1].stages - 1,
    ],
    ['unit 0 can never become free', (s: State) => s.units[0] === FREE],
    ['unit 1 can never become free', (s: State) => s.units[1] === FREE],
  ] as const) {
    const can = new Set<string>();
    for (const [key, s] of states) if (done(s)) can.add(key);
    for (const key of can)
      for (const from of back.get(key) ?? []) can.add(from);
    if (can.size !== states.size)
      for (const [key, s] of states)
        if (!can.has(key)) assert.fail(say(s, what));
  }
  count.states! += states.size;
  return true;
}

test('a unit is freed only when nobody has it, a record that let go has nothing, and from every state every record can finish and every unit can become free', () => {
  const next = numbers(20261223);
  const count = { pairs: 0, tooLarge: 0, states: 0, presses: 0 };
  for (let i = 0; i < 400; i += 1)
    if (walk([drawn(next), drawn(next)], count)) count.pairs += 1;
    else count.tooLarge += 1;
  console.log(`# ${JSON.stringify(count)}`);
  assert.ok(count.pairs > 300, JSON.stringify(count));
});
