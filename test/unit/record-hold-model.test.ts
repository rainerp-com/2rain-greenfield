/**
 * BOOKING-EDGES-1, review round 3 (C): when a record holds a unit, against a
 * plain model of the ruling. Small designs are made from the meaning of each
 * move (takes, goes on, gives back, passes on, takes again, no step), which
 * only the model knows; the product reads the compiled moves and nothing
 * else. Every order of up to six presses is walked, by two records that share
 * two units, with the units swapped and moved by hand in between.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { recordHoldProblem } from '../../packages/canonical-model/src/record-hold.js';
import {
  holderTypes,
  holdersOfMove,
} from '../../packages/postgres-provider/src/record-holds.js';
import { moveStepOn } from '../../packages/postgres-provider/src/linked-step-runner.js';

type Meaning =
  'takes' | 'goesOn' | 'gives' | 'passes' | 'takesAgain' | 'plain' | 'cancels';
/** A move of a record; with `unit`, its step moves the unit so. */
interface Press {
  readonly label: string;
  readonly from: string;
  readonly to: string;
  readonly means: Meaning;
  readonly unit?: readonly [from: string, to: string];
}
const press = (
  label: string,
  from: string,
  to: string,
  means: Meaning,
  unit?: readonly [string, string],
): Press => ({ label, from, to, means, ...(unit && { unit }) });

// ---- The model: knows meanings, never looks at the product. ----
const DONE = new Set(['Closed', 'Filed', 'Cancelled']);
const after = (held: boolean, means: Meaning) =>
  means === 'plain'
    ? held
    : means === 'takes' || means === 'goesOn' || means === 'takesAgain';
/** Whether a record in some stage may both have the unit and not have it,
 * while a later move of it still depends on which. */
function unclearInModel(design: readonly Press[]) {
  const seen = new Map<string, readonly [string, boolean]>();
  const add = (stage: string, held: boolean) =>
    seen.set(`${stage} ${String(held)}`, [stage, held]);
  add('Open', false);
  for (const [stage, held] of seen.values())
    for (const m of design)
      if (m.from === stage) add(m.to, after(held, m.means));
  const matters = new Set(design.filter((m) => m.unit).map((m) => m.from));
  for (let more = true; more;) {
    more = false;
    for (const m of design)
      if (m.means === 'plain' && matters.has(m.to) && !matters.has(m.from)) {
        matters.add(m.from);
        more = true;
      }
  }
  return [...matters].some(
    (stage) => seen.has(`${stage} true`) && seen.has(`${stage} false`),
  );
}

/** Whether a record in this stage may have had a unit and let it go: it takes
 * one again then, never together with another record. */
function hadIt(design: readonly Press[], stage: string) {
  const stages = new Set(
    design
      .filter((m) => m.means === 'gives' || m.means === 'passes')
      .map((m) => m.to),
  );
  for (const one of stages)
    for (const m of design)
      if (m.from === one && m.means === 'plain') stages.add(m.to);
  return stages.has(stage);
}

// ---- Designs, by meaning. ----
const ENTRIES: readonly (readonly Press[])[] = [
  [press('Start', 'Open', 'Busy', 'takes', ['Free', 'Out'])],
  [
    press('Prepare', 'Open', 'Prepared', 'takes', ['Free', 'Prep']),
    press('Start', 'Prepared', 'Busy', 'goesOn', ['Prep', 'Out']),
  ],
];
const RETURNS: readonly (readonly Press[])[] = [
  [press('Return', 'Busy', 'Closed', 'gives', ['Out', 'Free'])],
  [press('End', 'Busy', 'Closed', 'passes', ['Out', 'Check'])],
  [
    press('Return', 'Busy', 'Closed', 'gives', ['Out', 'Free']),
    press('End', 'Busy', 'Closed', 'passes', ['Out', 'Check']),
  ],
  [
    press('Wait', 'Busy', 'Waiting', 'plain'),
    press('End', 'Waiting', 'Closed', 'passes', ['Out', 'Check']),
  ],
  [
    press('End', 'Busy', 'Back', 'passes', ['Out', 'Check']),
    press('Bill', 'Back', 'Closed', 'plain'),
  ],
];
const EXTRAS: readonly Press[] = [
  press('Undo return', 'Closed', 'Busy', 'takesAgain', ['Check', 'Out']),
  press('Undo clean', 'Closed', 'Busy', 'takesAgain', ['Free', 'Out']),
  press('Undo back', 'Back', 'Busy', 'takesAgain', ['Check', 'Out']),
  press('Undo start', 'Busy', 'Open', 'gives', ['Out', 'Free']),
  press('To workshop', 'Busy', 'Workshop', 'passes', ['Out', 'Repair']),
  press('From workshop', 'Workshop', 'Busy', 'takesAgain', ['Repair', 'Out']),
  press('Reopen', 'Closed', 'Busy', 'plain'),
  press('Close', 'Open', 'Closed', 'plain'),
  press('Write off', 'Busy', 'Closed', 'plain'),
  press('Cancel', 'Busy', 'Cancelled', 'cancels'),
  press('File', 'Closed', 'Filed', 'plain'),
];
const JOBS: readonly (readonly Press[])[] = [
  [
    press('Take', 'Open', 'Working', 'takes', ['Free', 'Repair']),
    press('Give', 'Working', 'Closed', 'gives', ['Repair', 'Free']),
    press('Close', 'Open', 'Closed', 'plain'),
  ],
  // Takes a unit in that is out; its check can fail again (review, run 2).
  [
    press('Take', 'Open', 'Working', 'takes', ['Free', 'Repair']),
    press('Take from hire', 'Open', 'Working', 'takes', ['Out', 'Repair']),
    press('Give', 'Working', 'Closed', 'passes', ['Repair', 'Check']),
    press('Failed', 'Closed', 'Working', 'takesAgain', ['Check', 'Repair']),
    press('Close', 'Open', 'Closed', 'plain'),
  ],
];
const stagesOf = (design: readonly Press[]) =>
  new Set(design.flatMap((m) => [m.from, m.to]));
/** Every entry and return with up to three more moves, that hangs together. */
function rentals(): readonly (readonly Press[])[] {
  const found: Press[][] = [];
  for (const entry of ENTRIES)
    for (const back of RETURNS) {
      const base = [...entry, ...back];
      // Any none, one, two or three of the further moves.
      const some = EXTRAS.reduce<Press[][]>(
        (sets, extra) => [
          ...sets,
          ...sets.filter((one) => one.length < 3).map((one) => [...one, extra]),
        ],
        [[]],
      );
      for (const extras of some) {
        const design = [...base, ...extras];
        const stages = stagesOf(design);
        const reached = [...stages].every(
          (s) => s === 'Open' || design.some((m) => m.to === s),
        );
        if (reached && stages.size <= 5) found.push(design);
      }
    }
  return found;
}

// ---- The same designs as the product reads them. ----
const BY_HAND = [
  ['Free', 'Out'],
  ['Out', 'Check'],
  ['Out', 'Free'],
  ['Check', 'Free'],
  ['Repair', 'Free'],
  ['Repair', 'Check'],
  ['Prep', 'Free'],
] as const;
const FIELD = 't.x:derived_state_field.machine.';
const unitMove = (from: string, to: string) => `Unit.${from}.${to}`;
function world(types: Readonly<Record<string, readonly Press[]>>) {
  const pairs = new Map<string, readonly [string, string]>();
  for (const [from, to] of [
    ...BY_HAND,
    ...Object.values(types).flatMap((d) =>
      d.flatMap((m) => (m.unit ? [m.unit] : [])),
    ),
  ])
    pairs.set(unitMove(from, to), [from, to]);
  const steps = (type: string, m: Press) =>
    m.unit
      ? [
          {
            stepId: `${type}.${m.label}`,
            operationKind: 'move',
            operationId: unitMove(...m.unit),
            relationId: `${type}.unit`,
            targetEntityId: 'Unit',
          },
        ]
      : [];
  const operation = (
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
      stateFieldId: `${FIELD}${entity}`,
      fromStateId: from,
      toStateId: to,
      transition: { targetId: operationId },
      ...extra,
    },
  });
  const booking = {
    operationId: 'book',
    lifecycle: 'active',
    booking: {
      resourceEntity: 'Unit',
      resourceBlocks: {
        fieldId: `${FIELD}Unit`,
        values: ['Prep', 'Out', 'Check', 'Repair'],
      },
    },
    effect: { kind: 'registeredCapabilityEffect' },
  };
  const own = Object.entries(types).flatMap(([type, design]) =>
    design.map((m) => ({ type, m })),
  );
  const moves = [
    ...own.map(({ type, m }) =>
      operation(`${type}.${m.label}`, type, m.from, m.to, {
        ...(m.unit ? { linkedSteps: steps(type, m) } : {}),
        ...(m.means === 'cancels' ? { cancels: true } : {}),
      }),
    ),
    ...[...pairs].map(([id, [from, to]]) => operation(id, 'Unit', from, to)),
  ];
  const machine = (
    entity: string,
    initial: string,
    rows: readonly { id: string; from: string; to: string; extra?: object }[],
  ) => ({
    machineId: `t.x:machine.${entity}`,
    entity: { targetId: entity },
    initialState: { targetId: initial },
    states: [...new Set(rows.flatMap((r) => [r.from, r.to]))].map((s) => ({
      stateId: s,
      label: s,
    })),
    transitions: rows.map(({ id, from, to, extra }) => ({
      transitionId: id,
      label: id.split('.')[1],
      fromState: { targetId: from },
      toState: { targetId: to },
      ...extra,
    })),
  });
  return {
    catalog: [...moves, booking] as unknown as Parameters<
      typeof holderTypes
    >[0],
    revision: {
      entities: [...Object.keys(types), 'Unit'].map((entityId) => ({
        entityId,
        label: entityId,
      })),
      relations: Object.keys(types).map((type) => ({
        relationId: `${type}.unit`,
        sourceEntity: { targetId: type },
        targetEntity: { targetId: 'Unit' },
      })),
      operations: [...moves, booking],
      stateMachines: [
        ...Object.entries(types).map(([type, design]) =>
          machine(
            type,
            'Open',
            design.map((m) => ({
              id: `${type}.${m.label}`,
              from: m.from,
              to: m.to,
              extra: {
                ...(m.unit ? { linkedSteps: steps(type, m) } : {}),
                ...(m.means === 'cancels' ? { meaning: 'cancels' } : {}),
              },
            })),
          ),
        ),
        machine(
          'Unit',
          'Free',
          [...pairs].map(([id, [from, to]]) => ({ id, from, to })),
        ),
      ],
    },
  };
}

type Effect = Parameters<typeof holderTypes>[1];
interface Walked {
  states: number;
  presses: number;
}
/** Walks every order of up to `depth` presses by two records. */
async function walk(
  types: Readonly<Record<string, readonly Press[]>>,
  who: readonly [string, string],
  depth: number,
  count: Walked,
) {
  const { catalog } = world(types);
  const definition = (id: string) =>
    catalog.find((one) => one.operationId === id)!;
  const effectOf = (id: string) => definition(id).effect as Effect;
  const holdsIn = new Map<string, readonly string[]>();
  for (const one of holderTypes(catalog, effectOf(unitMove('Check', 'Free'))))
    holdsIn.set(one.entityId, one.states);
  const asks = new Map(
    catalog
      .filter((one) => one.operationId.startsWith('Unit.'))
      .map((one) => [
        one.operationId,
        holdersOfMove(catalog, one.effect).length > 0,
      ]),
  );
  /** `held` is the model's; the product sees stage, link and unit only. */
  interface Rec {
    readonly stage: string;
    readonly unit: number;
    readonly held: boolean;
    /** Linked to another unit since it took one. */
    readonly swapped: boolean;
  }
  interface State {
    readonly recs: readonly [Rec, Rec];
    readonly units: readonly [string, string];
    readonly path: string;
  }
  const start: Rec = { stage: 'Open', unit: 0, held: false, swapped: false };
  let level: State[] = [
    { recs: [start, start], units: ['Free', 'Free'], path: '' },
  ];
  const seen = new Set<string>();
  const answers = new Map<string, Awaited<ReturnType<typeof moveStepOn>>>();
  const design = JSON.stringify(types);
  const holds = (s: State, at: number) =>
    holdsIn.get(who[at]!)?.includes(s.recs[at]!.stage) === true;
  const check = (s: State) => {
    const at = `${s.path}\n${JSON.stringify(s)}\n${design}`;
    for (const i of [0, 1]) {
      const rec = s.recs[i]!;
      assert.equal(
        holds(s, i),
        rec.held,
        `record ${String(i)} ${rec.held ? 'does not hold its unit' : 'holds a unit it let go of'}: ${at}`,
      );
      assert.ok(
        !(rec.held && DONE.has(rec.stage)),
        `a finished record holds: ${at}`,
      );
      assert.ok(
        !(rec.held && !rec.swapped && s.units[rec.unit] === 'Free'),
        `a unit is free while a record holds it: ${at}`,
      );
    }
  };
  for (let round = 0; round <= depth; round += 1) {
    const next: State[] = [];
    const push = (s: State) => {
      const { path, ...rest } = s;
      const key = JSON.stringify(rest);
      if (seen.has(key)) return;
      seen.add(key);
      count.states += 1;
      check({ ...rest, path });
      next.push(s);
    };
    if (round === 0) push(level[0]!);
    else
      for (const s of level) {
        const unitsWith = (unit: number, state: string) =>
          s.units.map((one, i) => (i === unit ? state : one)) as unknown as [
            string,
            string,
          ];
        const recsWith = (at: number, rec: Rec) =>
          s.recs.map((one, i) => (i === at ? rec : one)) as unknown as [
            Rec,
            Rec,
          ];
        for (const at of [0, 1]) {
          const rec = s.recs[at]!;
          push({
            recs: recsWith(at, {
              ...rec,
              unit: 1 - rec.unit,
              swapped: rec.held,
            }),
            units: s.units,
            path: `${s.path} | ${String(at)} swaps`,
          });
          for (const m of types[who[at]!]!) {
            if (m.from !== rec.stage) continue;
            count.presses += 1;
            const path = `${s.path} | ${String(at)} ${m.label}`;
            const held = after(rec.held, m.means) && !DONE.has(m.to);
            const moved = { ...rec, stage: m.to, held };
            if (!m.unit) {
              push({
                recs: recsWith(at, { ...moved, swapped: held && rec.swapped }),
                units: s.units,
                path,
              });
              continue;
            }
            const unit = s.units[rec.unit]!;
            const other = 1 - at;
            const heldByOther =
              holds(s, other) && s.recs[other]!.unit === rec.unit;
            // The same question has the same answer: asked once.
            const asked = [at, m.label, unit, heldByOther].join();
            const result =
              answers.get(asked) ??
              (await moveStepOn(
                catalog,
                { operationId: `${who[at]!}.${m.label}` },
                `${who[at]!}.unit`,
                {
                  definition: definition(unitMove(...m.unit)),
                  elsewhere: catalog
                    .filter(
                      (one) =>
                        one.operationId.startsWith('Unit.') &&
                        one.operationId.endsWith(`.${m.unit![1]}`) &&
                        one.operationId !== unitMove(...m.unit!),
                    )
                    .map((one) => ({ definition: one, usable: true })),
                } as unknown as Parameters<typeof moveStepOn>[3],
                unit,
                () =>
                  Promise.resolve(
                    heldByOther
                      ? [{ entityId: who[other]!, recordId: String(other) }]
                      : [],
                  ),
                () => false,
              ));
            answers.set(asked, result);
            const why = `${JSON.stringify(result)} ${path}\n${JSON.stringify(s)}\n${design}`;
            const goes = result.outcome !== 'wrongState';
            const [from, to] = m.unit;
            if (m.means === 'gives' || m.means === 'passes')
              assert.ok(goes, `a record could not let go: ${why}`);
            else {
              // It takes: the unit is where the step starts, or there already.
              assert.equal(
                goes,
                (unit === from || unit === to) &&
                  !(hadIt(types[who[at]!]!, m.from) && heldByOther),
                `${goes ? 'a unit was taken from where it is not' : 'a unit could not be taken'}: ${why}`,
              );
              if (goes)
                assert.ok(
                  result.outcome === 'move' ||
                    result.outcome === 'alreadyMoved',
                  `a record took a unit that did not move: ${why}`,
                );
            }
            if (!goes) continue;
            const unitNow = result.outcome === 'move' ? to : unit;
            if (heldByOther && unitNow === 'Free')
              assert.equal(unit, 'Free', `freed under another record: ${why}`);
            push({
              recs: recsWith(at, { ...moved, swapped: false }),
              units: unitsWith(rec.unit, unitNow),
              path,
            });
          }
        }
        // By hand, as the state writer lets it: nobody may hold it then.
        for (const [from, to] of BY_HAND)
          for (const unit of [0, 1]) {
            if (s.units[unit] !== from) continue;
            const id = unitMove(from, to);
            const stopped =
              asks.get(id) === true &&
              [0, 1].some((i) => holds(s, i) && s.recs[i]!.unit === unit);
            const heldInModel = s.recs.some((r) => r.held && r.unit === unit);
            const path = `${s.path} | unit ${String(unit)} ${from} > ${to}`;
            if (from !== 'Free' && to === 'Free')
              assert.equal(
                stopped,
                heldInModel,
                `${stopped ? 'nobody holds the unit and it is stuck' : 'a held unit was freed by hand'}: ${path}\n${design}`,
              );
            if (!stopped)
              push({ recs: s.recs, units: unitsWith(unit, to), path });
          }
      }
    level = next;
  }
}

test('a unit is free exactly when no record holds it, and no finished record holds one: every small design, every order of six presses', async () => {
  const loud: string[] = [];
  const count = { designs: 0, refused: 0, states: 0, presses: 0 };
  for (const design of rentals()) {
    const said = recordHoldProblem(world({ Rental: design }).revision);
    if (said && !unclearInModel(design)) {
      loud.push(design.map((m) => m.label).join(', '));
      count.refused += 1;
      continue;
    }
    assert.equal(
      said !== null,
      unclearInModel(design),
      `${said ? `refused: ${said.rule}` : 'accepted, though nobody could tell when it holds'}\n${JSON.stringify(design)}`,
    );
    if (said) {
      count.refused += 1;
      continue;
    }
    count.designs += 1;
    await walk({ Rental: design }, ['Rental', 'Rental'], 6, count);
    for (const job of JOBS)
      await walk({ Rental: design, Job: job }, ['Rental', 'Job'], 6, count);
  }
  // Refused in words although the model could tell: two undos at once, from
  // which the compiled moves do not show where a record begins.
  assert.ok(
    loud.length <= 5 &&
      loud.every((one) => /Undo clean, Undo start/u.test(one)),
    loud.join('; '),
  );
  console.log(`# ${JSON.stringify(count)}`);
  assert.ok(count.designs > 600 && count.refused > 400, JSON.stringify(count));
});
