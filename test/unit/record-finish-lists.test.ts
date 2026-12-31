/**
 * HAS-NOW-1 beside STEPS-1 and GREEN-TAG-1 (BATCH-263): what stops a record
 * from finishing where one action does a list of steps, or hands on what its
 * record has without a step.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  clocksToStop,
  mustGiveBack,
  ownClockOuts,
} from '../../packages/postgres-provider/src/record-finish.js';
import { clockedOn } from '../../packages/canonical-model/src/has-now-words.js';
import {
  stepDoes,
  stepOutcome,
} from '../../packages/canonical-model/src/record-hold.js';
import type { Has } from '../../packages/postgres-provider/src/who-has.js';
import type { RegisteredOperationDefinition } from '../../packages/runtime/src/semantic-operation-gateway.js';

const [HIRE, UNIT, JOB] = ['x:entity.hire', 'x:entity.unit', 'x:entity.job'];
const [LINK, SECOND, TRAILER, FOR] = [
  'x:relation.u',
  'x:relation.second',
  'x:relation.trailer',
  'x:relation.job',
];
type Catalog = readonly RegisteredOperationDefinition[];
interface Step {
  readonly does: string;
  readonly link?: string;
  readonly passes?: boolean;
  readonly keeps?: boolean;
  readonly acts?: boolean;
}
const listed = (steps: readonly Step[]) =>
  steps.length
    ? {
        linkedSteps: steps.map((one, n) => ({
          stepId: `s${String(n)}`,
          operationId: `x:operation.${one.does}`,
          targetEntityId: one.link === FOR ? JOB : one.link ? UNIT : HIRE,
          ...(one.link && { relationId: one.link }),
          operationKind: one.acts ? 'action' : 'move',
          ...(one.passes && { whenRefused: 'goOn' }),
          ...(one.keeps && { keeps: true }),
        })),
      }
    : {};
const move = (
  label: string,
  entity: string,
  from: string,
  to: string,
  steps: readonly Step[] = [],
  more: object = {},
  effect: object = {},
) => ({
  operationId: `x:operation.${label}`,
  label,
  lifecycle: 'active',
  readBackQueryId: 'x:query.get',
  effect: {
    kind: 'transitionStateEffect',
    entity: { targetId: entity },
    stateFieldId: `${entity}.state`,
    fromStateId: from,
    toStateId: to,
    ...listed(steps),
    ...effect,
  },
  ...more,
});
const engine = (id: string, capability: string, more: object) => ({
  operationId: `x:operation.${id}`,
  label: id,
  lifecycle: 'active',
  effect: {
    kind: 'registeredCapabilityEffect',
    capability: { targetId: capability },
  },
  ...more,
});
const booked = engine('hold', 'northstar.booking:capability.commitments', {
  booking: {
    ownerEntity: HIRE,
    resourceEntity: UNIT,
    slotId: 'loader',
    operation: 'hold',
    resourceBlocks: { fieldId: `${UNIT}.state`, values: ['out', 'park'] },
  },
});
const clockOut = engine('Clock out', 'northstar.time:capability.entries', {
  timeClock: { entityId: HIRE, blockId: 'block', operation: 'clockOut' },
});
const UNITS = {
  'Hand out': ['in', 'out'],
  'Take back': ['out', 'in'],
  Look: ['in', 'seen'],
  Park: ['out', 'park'],
} as const;
const design = (...own: object[]): Catalog =>
  [
    ...Object.entries(UNITS).map(([label, [from, to]]) =>
      move(label, UNIT, from, to),
    ),
    move('Finish job', JOB, 'plan', 'done'),
    booked,
    clockOut,
    ...own,
  ] as unknown as Catalog;
const has = (more: Partial<Has> = {}): Has => ({
  source: 'step',
  by: 'x:operation.Start',
  relationId: LINK,
  holder: { entityId: HIRE, recordId: 'h' },
  held: { entityId: UNIT, recordId: 'u' },
  since: '2026-12-22T15:00:00Z',
  part: false,
  canEnd: true,
  forgotten: false,
  stands: 'out',
  ...more,
});
const clock = (more: Partial<Has> = {}): Has => {
  const { holder, held, since, part, canEnd, forgotten } = has();
  const base = { holder, held, since, part, canEnd, forgotten };
  return { ...base, source: 'clock', by: 'block', ...more };
};
const ask = (
  catalog: Catalog,
  label: string,
  all: readonly Has[],
  others: Readonly<Record<string, string>> = {},
) => {
  const writer = catalog.find((one) => one.label === label)!;
  const { effect } = writer as unknown as ReturnType<typeof move>;
  return mustGiveBack(
    catalog,
    {
      entityId: effect.entity.targetId,
      stateFieldId: effect.stateFieldId,
      fromStateId: effect.fromStateId,
      toStateId: effect.toStateId,
      recordId: 'h',
    },
    writer,
    all,
    others,
  );
};
const press = (...of: Parameters<typeof ask>): readonly string[] =>
  (ask(...of).steps?.press ?? []).map((one) => one.replace('x:operation.', ''));

const back: Step = { does: 'Take back', link: LINK };
const done: Step = { does: 'Finish job', link: FOR };
const hire = (...returns: Step[]) =>
  design(
    move('Return', HIRE, 'hire', 'closed', returns),
    move('Write off', HIRE, 'hire', 'off'),
  );

test('a Return that also moves the job is decided by where the job stands now', () => {
  for (const list of [
    [back, done],
    [done, back],
  ]) {
    for (const stage of ['plan', 'done'])
      assert.deepEqual(
        press(hire(...list), 'Write off', [has()], { [FOR]: stage }),
        ['Return'],
        'the hire ends in silence, though Return can be pressed now',
      );
    // Called off meanwhile, or no job named: Return cannot be pressed.
    assert.deepEqual(
      press(hire(...list), 'Write off', [has()], { [FOR]: 'off' }),
      [],
    );
    assert.deepEqual(press(hire(...list), 'Write off', [has()]), []);
  }
});

test('a trailer the hire never took does not hide its Return, an empty link does', () => {
  const both = hire(back, { does: 'Take back', link: TRAILER });
  assert.deepEqual(press(both, 'Write off', [has()], { [TRAILER]: 'in' }), [
    'Return',
  ]);
  assert.deepEqual(press(both, 'Write off', [has()]), []);
});

test('a step that may stay undone never makes an action uncertain', () => {
  const optional = hire(back, { ...done, passes: true });
  assert.deepEqual(
    press(optional, 'Write off', [has()], { [FOR]: 'off' }),
    ['Return'],
    'a step that never stops its action hides the way back',
  );
  // An empty link stops the action all the same.
  assert.deepEqual(press(optional, 'Write off', [has()]), []);
  // A slip or a bill beside it may refuse: nothing is promised then.
  const slip = hire(back, { does: 'Make slip', acts: true });
  assert.deepEqual(press(slip, 'Write off', [has()]), []);
});

test('a unit that came back and stands elsewhere by hand does not hide its way back', () => {
  const checked = design(
    move('Return', HIRE, 'hire', 'back', [back]),
    move('Close', HIRE, 'back', 'closed', [{ does: 'Look', link: LINK }]),
    move('Again', HIRE, 'hire', 'home', [{ does: 'Park', link: LINK }]),
    move('File', HIRE, 'home', 'filed'),
    move('Write off', HIRE, 'hire', 'off'),
  );
  assert.deepEqual(press(checked, 'Write off', [has()]), ['Return']);
});

test('the clock the pressing person stops with the same list stops nothing, everybody else’s does', () => {
  const out: Step = { does: 'Clock out', acts: true };
  const catalog = design(
    move('Close', HIRE, 'hire', 'closed', [out]),
    move('Drop', HIRE, 'hire', 'off'),
  );
  const stops = (label: string, ...all: Has[]) =>
    ask(catalog, label, all).clocks.length;
  assert.equal(
    stops('Close', clock({ mine: true })),
    0,
    'Close is refused for the very clock it is about to stop',
  );
  assert.equal(stops('Close', clock({ mine: true }), clock()), 1);
  assert.equal(stops('Drop', clock({ mine: true })), 1);
  // Of another block, or on another record (a line), the list stops nothing.
  assert.equal(stops('Close', clock({ mine: true, by: 'other' })), 0);
  const line = { entityId: HIRE, recordId: 'line' };
  assert.equal(stops('Close', clock({ mine: true, holder: line })), 1);
  // An action that waits for the clocks by the owner's own rule asks them
  // there, once, in words that keep the number from who may not know it.
  const conditions = [{ kind: 'clocksStopped', otherwise: 'refuse' }];
  const ruled = design(
    move('End', HIRE, 'hire', 'closed', [], {}, { conditions }),
  );
  assert.equal(ask(ruled, 'End', [clock()]).clocks.length, 0);
  // OUTSIDE-1-A1: one asked only of some leaves the clocks of the others here.
  const some = [{ ...conditions[0], askedWhen: {} }];
  assert.equal(
    ask(
      design(move('End', HIRE, 'hire', 'closed', [], {}, { conditions: some })),
      'End',
      [clock()],
    ).clocks.length,
    1,
    'OUTSIDE-1-A1 clock',
  );
  // The wait for the clocks asks the same.
  const own = ownClockOuts(
    catalog,
    catalog.find((one) => one.label === 'Close')!,
  );
  assert.deepEqual([...own], ['block']);
  const all = [clock({ mine: true }), clock({ forgotten: true }), clock()];
  assert.equal(clocksToStop(all, 'h', own).length, 1);
  assert.equal(clocksToStop(all, 'h', new Set()).length, 2);
});

test('a clock on a line is said with its line', () => {
  const on = (...lines: (string | null)[]) =>
    clockedOn(
      'this record',
      lines.map((line) => ({ line })),
    );
  assert.equal(on(null), 'this record');
  assert.equal(on('3'), 'line 3 of this record');
  assert.equal(on('10', '2', '2'), 'lines 2 and 10 of this record');
  assert.equal(
    on('3', null, '1', '2'),
    'this record and on lines 1, 2 and 3 of it',
  );
  assert.equal(on(''), 'a line of this record');
});

/** A type a step opens about a unit, with its link copied from the opener. */
const CHECK = 'x:entity.check';
const ABOUT = 'x:relation.about';
const opens = {
  entityId: CHECK,
  header: [{ from: LINK, to: ABOUT }],
  links: [],
};
const checks = (more: object = {}, ...own: object[]) =>
  design(
    move('Give in', HIRE, 'hire', 'closed', [], { opens }),
    { ...engine('create', 'x', {}), readBackQueryId: 'x:query.check' },
    {
      operationId: 'x:operation.make',
      lifecycle: 'active',
      readBackQueryId: 'x:query.check',
      effect: { kind: 'createRecordEffect', entity: { targetId: CHECK } },
    },
    move('Start', HIRE, 'open', 'hire', [{ does: 'Hand out', link: LINK }]),
    move('Return', HIRE, 'hire', 'closed', [back]),
    move('Pass', CHECK, 'open', 'passed', [{ does: 'Take back', link: ABOUT }]),
    move('Fail', CHECK, 'open', 'failed', [], more),
    ...own,
  );

test('a check a step opened ends without a step, because it lets go of its unit by itself', () => {
  const held = [has({ source: 'opened', relationId: ABOUT })];
  assert.deepEqual(
    press(checks(), 'Fail', held),
    [],
    'Fail is refused and told to press Pass',
  );
  assert.deepEqual(press(checks(), 'Pass', held), []);
});

test('an end that opens a record about its unit hands the unit on to it', () => {
  assert.deepEqual(
    press(checks(), 'Give in', [has()]),
    [],
    'the hire is told to give back what the record it opens takes over',
  );
});

/**
 * Small designs at random whose actions do up to three steps, walked on a
 * plain account of where every unit and the job stand. Both directions:
 * every sentence can be followed and no record is locked in; and where one
 * action gives everything back, no other end is silent.
 */
test('with lists of steps every sentence can be followed, and no end is silent beside a way back', () => {
  let seed = 20261225;
  const random = (below: number) => {
    seed = (seed * 48271) % 2147483647;
    return Math.floor((seed / 2147483647) * below);
  };
  const blocked = new Set(['out', 'park']);
  type At = Readonly<
    Record<string, { readonly stage: string | null; readonly has: boolean }>
  >;
  let refusals = 0;
  let asked = 0;
  for (let round = 0; round < 1200; round += 1) {
    const stages = 2 + random(3);
    const moves = Array.from({ length: 2 + random(6) }, (_, n) => {
      const steps = [LINK, SECOND, TRAILER, FOR]
        .filter(() => random(5) < 2)
        .slice(0, 3)
        .map((link): Step => {
          const kind = random(8);
          const does =
            link === FOR
              ? 'Finish job'
              : kind < 5
                ? 'Take back'
                : kind < 6
                  ? 'Hand out'
                  : kind < 7
                    ? 'Look'
                    : 'Park';
          return {
            does,
            link,
            passes: random(4) === 0,
            keeps: does === 'Park',
          };
        });
      return {
        label: `M${String(n)}`,
        from: random(stages),
        to: random(stages),
        steps,
        cancels: random(9) === 0,
      };
    }).filter((one) => one.from !== one.to);
    type Action = (typeof moves)[number];
    const catalog = design(
      ...moves.map((one) =>
        move(
          one.label,
          HIRE,
          String(one.from),
          String(one.to),
          one.steps,
          {},
          one.cancels ? { cancels: true } : {},
        ),
      ),
    );
    const end = (stage: number) => !moves.some(({ from }) => from === stage);
    const out = (at: At) => Object.keys(at).filter((link) => at[link]!.has);
    /** What pressing it leaves, or null where a step of it refuses. */
    const after = (one: Action, start: At): At | null => {
      let at = start;
      for (const step of one.steps) {
        const { stage, has: had } = at[step.link!]!;
        if (stage === null) return null;
        const [from, to] =
          step.link === FOR
            ? (['plan', 'done'] as const)
            : UNITS[step.does as keyof typeof UNITS];
        const stopped = step.link === FOR ? new Set<string>() : blocked;
        const does = stepDoes(
          { from, to, keeps: step.keeps },
          one.cancels,
          stopped,
        );
        const outcome = stepOutcome(does, { from, to }, stopped, {
          state: stage,
          has: had,
          had,
          others: !had && blocked.has(stage),
        });
        if (outcome === 'held') return null;
        if (outcome === 'wrongState') {
          if (step.passes) continue;
          return null;
        }
        at = {
          ...at,
          [step.link!]: {
            stage: outcome === 'move' ? to : stage,
            has: does === 'keeps' ? true : does === 'lets' ? false : had,
          },
        };
      }
      return at;
    };
    const refused = (one: Action, at: At) =>
      end(one.to)
        ? press(
            catalog,
            one.label,
            out(at).map((relationId) =>
              has({ relationId, stands: at[relationId]!.stage! }),
            ),
            Object.fromEntries(
              Object.entries(at).flatMap(([link, { stage }]) =>
                stage === null ? [] : [[link, stage]],
              ),
            ),
          )
        : [];
    /** `strict`: by its own actions alone, and nothing is taken again. Else
     * what nobody has may be brought by hand to where a step begins. */
    const ends = (stage: number, from: At, strict: boolean) => {
      const walk: [number, At][] = [[stage, from]];
      const seen = new Set<string>();
      for (const [here, at] of walk) {
        if (end(here)) return true;
        for (const one of moves.filter(({ from }) => from === here)) {
          const helped: At = strict
            ? at
            : Object.fromEntries(
                Object.entries(at).map(([link, now]) => {
                  const step = one.steps.find((of) => of.link === link);
                  return !step || now.has
                    ? [link, now]
                    : [
                        link,
                        {
                          has: false,
                          stage:
                            link === FOR
                              ? 'plan'
                              : UNITS[step.does as keyof typeof UNITS][0],
                        },
                      ];
                }),
              );
          const next = after(one, helped);
          if (!next || one.cancels || refused(one, at).length) continue;
          if (strict && out(next).length) continue;
          const key = JSON.stringify([one.to, next]);
          if (!seen.has(key)) {
            seen.add(key);
            walk.push([one.to, next]);
          }
        }
      }
      return false;
    };
    const text = JSON.stringify(moves);
    for (let stage = 0; stage < stages; stage += 1)
      for (const [first, second, third, job] of [
        ['out', 'in', 'in', 'plan'],
        ['out', 'out', 'in', 'plan'],
        ['out', 'in', null, 'done'],
        ['park', 'out', 'in', null],
        ['in', 'out', 'out', 'off'],
        ['out', 'out', null, 'plan'],
      ] as const) {
        const at: At = {
          [LINK]: { stage: first, has: blocked.has(first) },
          [SECOND]: { stage: second, has: blocked.has(second) },
          [TRAILER]: { stage: third, has: false },
          [FOR]: { stage: job, has: false },
        };
        const here = moves.filter(
          (one) => one.from === stage && after(one, at),
        );
        for (const last of here.filter(({ to }) => end(to))) {
          const said = () =>
            `${last.label} at ${String(stage)}, ${JSON.stringify(at)}: ${text}`;
          const way = refused(last, at);
          if (way.length) {
            refusals += 1;
            let [now, left] = [stage, at];
            for (const label of way) {
              const one = moves.find((of) => of.label === label)!;
              const next = after(one, left);
              assert.equal(one.from, now, `not there: ${said()}`);
              assert.equal(one.cancels, false, `cancels: ${said()}`);
              assert.deepEqual(refused(one, left), [], `refused: ${said()}`);
              assert.ok(next, `its step cannot be done: ${said()}`);
              [now, left] = [one.to, next];
            }
            assert.ok(out(left).length < out(at).length, said());
            assert.ok(ends(now, left, false), `locked in: ${said()}`);
          } else if (
            !last.cancels &&
            out(at).some((link) => after(last, at)![link]!.has)
          ) {
            asked += 1;
            const silent = here.find((one) => {
              const next = after(one, at)!;
              return (
                !one.cancels && !out(next).length && ends(one.to, next, true)
              );
            });
            assert.equal(silent?.label, undefined, `in silence: ${said()}`);
          }
        }
      }
  }
  assert.ok(refusals > 300, `only ${String(refusals)} refusals were followed`);
  assert.ok(asked > 300, `only ${String(asked)} silent ends were looked at`);
});
