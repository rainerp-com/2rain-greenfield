/**
 * HAS-NOW-1: what stops a record from finishing, decided from the release
 * alone: only what a person can still give back. And the page's own words.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  hasWords,
  waitingWords,
  whoHasWords,
} from '../../packages/canonical-model/src/has-now-words.js';
import {
  finishes,
  mustGiveBack,
} from '../../packages/postgres-provider/src/record-finish.js';
import type { Has } from '../../packages/postgres-provider/src/who-has.js';
import {
  compileOpenItems,
  NOTE,
  openItemCustomized,
} from '../helpers/open-item-fixture.js';
import type { RegisteredOperationDefinition } from '../../packages/runtime/src/semantic-operation-gateway.js';

const [HIRE, UNIT, LINK] = ['x:entity.hire', 'x:entity.unit', 'x:relation.u'];
const move = (
  id: string,
  entity: string,
  from: string,
  to: string,
  more: object = {},
) => ({
  operationId: `x:operation.${id}`,
  label: id,
  lifecycle: 'active',
  effect: {
    kind: 'transitionStateEffect',
    entity: { targetId: entity },
    stateFieldId: `${entity}.state`,
    fromStateId: from,
    toStateId: to,
    ...more,
  },
});
const step = (operation: string, keeps?: true, link = LINK) => ({
  linkedSteps: [
    {
      stepId: 's',
      relationId: link,
      operationKind: 'move',
      operationId: `x:operation.${operation}`,
      targetEntityId: UNIT,
      ...(keeps ? { keeps } : {}),
    },
  ],
});
const engineEffect = (targetId: string) => ({
  kind: 'registeredCapabilityEffect',
  capability: { targetId },
});
const role = (operation: string, more: object = {}) => ({
  operationId: `x:operation.role_${operation}`,
  lifecycle: 'active',
  effect: engineEffect('northstar.booking:capability.commitments'),
  booking: {
    ownerEntity: HIRE,
    resourceEntity: UNIT,
    slotId: 'loader',
    operation,
    resourceBlocks: { fieldId: `${UNIT}.state`, values: ['out'] },
  },
  ...more,
});
const clockOut = {
  operationId: 'x:operation.clock_out',
  lifecycle: 'active',
  effect: engineEffect('northstar.time:capability.entries'),
  timeClock: { entityId: HIRE, blockId: 'block', operation: 'clockOut' },
};
const design = (...more: object[]) =>
  [
    move('Hand out', UNIT, 'in', 'out'),
    move('Take back', UNIT, 'out', 'in'),
    move('Start', HIRE, 'open', 'hire', step('Hand out')),
    move('Drop', HIRE, 'hire', 'dropped'),
    ...more,
  ] as unknown as RegisteredOperationDefinition[];
const END = move('End', HIRE, 'hire', 'closed', step('Take back'));
const has = (source: Has['source'], more: Partial<Has> = {}): Has => ({
  source,
  by: source === 'clock' ? 'block' : 'loader',
  holder: { entityId: HIRE, recordId: 'h' },
  held: { entityId: UNIT, recordId: 'u' },
  since: '2026-12-22T15:00:00Z',
  part: false,
  canEnd: true,
  forgotten: false,
  ...(source === 'step' ? { relationId: LINK } : {}),
  ...more,
});
const ask = (
  catalog: readonly RegisteredOperationDefinition[],
  label: string,
  all: readonly Has[],
) => {
  const writer = catalog.find((one) => one.label === label)!;
  const { effect } = writer as unknown as ReturnType<typeof move>;
  const still = mustGiveBack(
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
  );
  return [
    still.bookings.length,
    still.clocks.length,
    (still.steps?.press ?? []).map((one) => one.replace('x:operation.', '')),
  ];
};

test('a move finishes a record where no action leads on, of whatever kind', () => {
  const edge = (toStateId: string) => ({
    entityId: HIRE,
    stateFieldId: `${HIRE}.state`,
    fromStateId: 'open',
    toStateId,
  });
  assert.equal(finishes(design(END), edge('hire')), false);
  assert.equal(finishes(design(END), edge('closed')), true);
  const reopened = design(END, move('Reopen', HIRE, 'closed', 'open'));
  assert.equal(finishes(reopened, edge('closed')), false);
  const retired = {
    ...move('Reopen', HIRE, 'closed', 'open'),
    lifecycle: 'retired',
  };
  assert.equal(finishes(design(END, retired), edge('closed')), true);
});

test('what an engine does next is read from the binding it runs: a bill can be issued and settled', () => {
  const { authored, bindings } = openItemCustomized();
  const compiled = compileOpenItems(authored, bindings);
  assert.ok(compiled.status === 'compiled');
  const catalog = (
    compiled.bundle as unknown as {
      artifacts: { canonicalBytes: Uint8Array }[];
    }
  ).artifacts
    .map(
      ({ canonicalBytes }) =>
        JSON.parse(new TextDecoder().decode(canonicalBytes)) as {
          readonly kind?: string;
          readonly operations?: RegisteredOperationDefinition[];
        },
    )
    .find(({ kind }) => kind === 'operationCatalogPayload')!.operations!;
  const edge = (from: string, to: string) => ({
    entityId: NOTE,
    stateFieldId: 'northstar.app:derived_state_field.machine.custom_fee_note',
    fromStateId: `northstar.app:state.custom_fee_note_${from}`,
    toStateId: `northstar.app:state.custom_fee_note_${to}`,
  });
  assert.equal(
    finishes(catalog, edge('draft', 'open')),
    false,
    'issuing a bill reads as the end of the record',
  );
  assert.equal(finishes(catalog, edge('open', 'partially_settled')), false);
  assert.equal(finishes(catalog, edge('open', 'settled')), false);
  assert.equal(finishes(catalog, edge('open', 'void')), true);
});

test('an engine of which nobody says what it moves leads on: a miss, not a lock-out', () => {
  const edge = {
    entityId: HIRE,
    stateFieldId: `${HIRE}.state`,
    fromStateId: 'hire',
    toStateId: 'closed',
  };
  const engine = (entityId: string, targetId = 'x:capability.new') =>
    ({
      operationId: 'x:operation.engine',
      lifecycle: 'active',
      effect: engineEffect(targetId),
      about: { entityId },
    }) as object;
  assert.equal(finishes(design(END, engine(HIRE)), edge), false);
  assert.equal(finishes(design(END, engine(UNIT)), edge), true);
  // One that is known to move nothing does not lead on.
  const known = engine(HIRE, 'northstar.booking:capability.commitments');
  assert.equal(finishes(design(END, known), edge), true);
});

const SECOND = 'x:relation.second';
const both = [
  has('step', { by: 'x:operation.Start' }),
  has('step', { by: 'x:operation.Add', relationId: SECOND }),
];
const two = (...more: object[]) =>
  design(
    role('hold'),
    move('Add', HIRE, 'hire', 'both', step('Hand out', undefined, SECOND)),
    ...more,
  );

test('an action is named as the way back only where it can be pressed and leads to the end', () => {
  // The review's: two ends, each of which gives back one of two units.
  const ends = two(
    move('End one', HIRE, 'both', 'closed', step('Take back')),
    move(
      'End two',
      HIRE,
      'both',
      'closed',
      step('Take back', undefined, SECOND),
    ),
    move('Leave', HIRE, 'both', 'dropped'),
  );
  for (const label of ['End one', 'End two', 'Leave'])
    assert.deepEqual(
      ask(ends, label, both),
      [0, 0, []],
      'two ends of a record name each other for ever',
    );
  // One after the other: both are named, in their order, and nothing after.
  const queue = two(
    move('Back', HIRE, 'both', 'one', step('Take back', undefined, SECOND)),
    move('Look', HIRE, 'one', 'looked'),
    move('End', HIRE, 'looked', 'done', step('Take back')),
    move('File', HIRE, 'done', 'closed'),
    move('Leave', HIRE, 'both', 'dropped'),
  );
  assert.deepEqual(ask(queue, 'Leave', both), [0, 0, ['Back', 'Look', 'End']]);
  // The first unit is archived: no step can read it, so only the other counts.
  const archived = [{ ...both[0]!, canEnd: false }, both[1]!];
  assert.deepEqual(ask(queue, 'Leave', archived), [0, 0, []]);
  assert.deepEqual(
    ask(design(END, role('hold')), 'Drop', [has('step', { canEnd: false })]),
    [0, 0, []],
    'a record is told to give back a unit no action can read',
  );
});

/** Small designs at random, walked on a plain account of what is out. */
test('from every stage of any design the sentence can be followed to the end of the record', () => {
  let seed = 20261223;
  const random = (below: number) => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return Math.floor((seed / 2147483648) * below);
  };
  const LINKS = [LINK, SECOND, 'x:relation.third'];
  let refusals = 0;
  let long = 0;
  for (let round = 0; round < 1500; round += 1) {
    const stages = 2 + random(4);
    const moves = Array.from({ length: 2 + random(7) }, (_, n) => ({
      label: `M${String(n)}`,
      from: random(stages),
      to: random(stages),
      link: random(LINKS.length + 1),
      takes: random(3) === 0,
      cancels: random(8) === 0,
    })).filter((one) => one.from !== one.to);
    const catalog = [
      move('Hand out', UNIT, 'in', 'out'),
      move('Take back', UNIT, 'out', 'in'),
      role('hold'),
      ...moves.map((one) =>
        move(one.label, HIRE, String(one.from), String(one.to), {
          ...(LINKS[one.link]
            ? step(
                one.takes ? 'Hand out' : 'Take back',
                undefined,
                LINKS[one.link],
              )
            : {}),
          ...(one.cancels ? { cancels: true } : {}),
        }),
      ),
    ] as unknown as RegisteredOperationDefinition[];
    const archived = random(4) === 0 ? LINKS[0] : undefined;
    const end = (stage: number) => !moves.some(({ from }) => from === stage);
    const now = (out: readonly string[]) =>
      out.map((relationId) =>
        has('step', { relationId, canEnd: relationId !== archived }),
      );
    /** What pressing it leaves out, or null where its own step refuses. */
    const after = (one: (typeof moves)[number], out: readonly string[]) => {
      const link = LINKS[one.link];
      if (link === undefined) return out;
      if (link === archived) return null;
      // One it has already it goes on having (`stepOutcome`, `goesOn`).
      if (one.takes) return out.includes(link) ? out : [...out, link];
      return out.filter((known) => known !== link);
    };
    const refused = (one: (typeof moves)[number], out: readonly string[]) =>
      end(one.to) ? (ask(catalog, one.label, now(out))[2] as string[]) : [];
    for (let stage = 0; stage < stages; stage += 1)
      for (let mask = 0; mask < 8; mask += 1) {
        const out = LINKS.filter((_, n) => mask & (1 << n));
        for (const last of moves.filter(
          (one) => one.from === stage && after(one, out) !== null,
        )) {
          const press = refused(last, out);
          if (!press.length) continue;
          refusals += 1;
          if (press.length > 1) long += 1;
          let [at, left] = [stage, out as readonly string[]];
          for (const label of press) {
            const one = moves.find((move) => move.label === label)!;
            const said = `${label} of ${JSON.stringify({ moves, stage, out, archived })}`;
            assert.equal(one.from, at, `cannot be pressed there: ${said}`);
            assert.equal(one.cancels, false, `cancels the record: ${said}`);
            assert.deepEqual(refused(one, left), [], `refused itself: ${said}`);
            const next = after(one, left);
            assert.ok(next, `its step cannot be done: ${said}`);
            [at, left] = [one.to, next];
          }
          assert.ok(left.length < out.length, 'nothing came back');
          // And on from there the record comes to an end that is not refused.
          const seen = new Set<string>();
          const walk: [number, readonly string[]][] = [[at, left]];
          let ended = false;
          for (const [here, still] of walk) {
            if (end(here)) ended = true;
            for (const one of moves.filter(({ from }) => from === here)) {
              const next = after(one, still);
              if (!next || one.cancels || refused(one, still).length) continue;
              const key = JSON.stringify([one.to, [...next].sort()]);
              if (!seen.has(key)) {
                seen.add(key);
                walk.push([one.to, next]);
              }
            }
          }
          assert.ok(
            ended,
            `locked in: ${JSON.stringify({ moves, stage, out })}`,
          );
        }
      }
  }
  assert.ok(refusals > 500, `only ${String(refusals)} refusals were followed`);
  assert.ok(long > 20, `only ${String(long)} of them had an order`);
});

test('a forgotten clock, and a unit that never comes back, stop nothing', () => {
  const all = design(role('hold'), role('return'), clockOut);
  assert.deepEqual(ask(all, 'Drop', [has('clock')]), [0, 1, []]);
  assert.deepEqual(
    ask(all, 'Drop', [has('clock', { forgotten: true })]),
    [0, 0, []],
    'a clock its person forgot locks the record',
  );
  // Out, from where "Take back" leads on; then a stage nothing leaves.
  const stands = (stage: string) => [has('booking', { stands: stage })];
  assert.deepEqual(ask(all, 'Drop', stands('out')), [1, 0, []]);
  const lost = {
    ...role('hold'),
    booking: {
      ...role('hold').booking,
      resourceBlocks: { fieldId: `${UNIT}.state`, values: ['out', 'lost'] },
    },
  };
  assert.deepEqual(ask(design(lost, role('return')), 'Drop', stands('lost')), [
    0,
    0,
    [],
  ]);
  // A last stage that does not stop bookings says nothing of the kind.
  assert.deepEqual(ask(all, 'Drop', stands('lost')), [1, 0, []]);
});

test('what a step took stops only a move beside one that gives it back', () => {
  const held = [has('step')];
  assert.deepEqual(ask(design(END, role('hold')), 'Drop', held), [
    0,
    0,
    ['End'],
  ]);
  // Its own step gives it back, or the owner said it keeps it.
  assert.deepEqual(ask(design(END, role('hold')), 'End', held), [0, 0, []]);
  // Nothing gives it back from here: the record is not locked in.
  assert.deepEqual(ask(design(role('hold')), 'Drop', held), [0, 0, []]);
  // The way back leads nowhere the record can end: neither is it then.
  const circle = [
    move('Pass', HIRE, 'hire', 'round', step('Take back')),
    move('Again', HIRE, 'round', 'round2'),
    move('And again', HIRE, 'round2', 'round'),
  ];
  assert.deepEqual(ask(design(role('hold'), ...circle), 'Drop', held), [
    0,
    0,
    [],
  ]);
  // Nobody is told to cancel a record in order to close it, nor sent to a
  // stage from which cancelling is the only end.
  const back = { ...step('Take back'), cancels: true };
  assert.deepEqual(
    ask(
      design(role('hold'), move('Call off', HIRE, 'hire', 'off', back)),
      'Drop',
      held,
    ),
    [0, 0, []],
    'a person who wants to close a record is told to cancel it',
  );
  const round = [
    move('Pass', HIRE, 'hire', 'round', step('Take back')),
    move('Call off', HIRE, 'round', 'off', { cancels: true }),
  ];
  assert.deepEqual(ask(design(role('hold'), ...round), 'Drop', held), [
    0,
    0,
    [],
  ]);
  // A cancelled record lets go of it; another record's hold is not asked.
  const cancel = move('Call off', HIRE, 'hire', 'off', { cancels: true });
  assert.deepEqual(ask(design(END, role('hold'), cancel), 'Call off', held), [
    0,
    0,
    [],
  ]);
  const line = [
    has('step', { holder: { entityId: 'x:entity.line', recordId: 'l' } }),
  ];
  assert.deepEqual(ask(design(END, role('hold')), 'Drop', line), [0, 0, []]);
});

test('a booking or a clock stops it only while it can be given back', () => {
  const all = [has('booking'), has('booking', { part: true }), has('clock')];
  assert.deepEqual(
    ask(design(role('hold'), role('return'), clockOut), 'Drop', all),
    [1, 1, []],
  );
  assert.deepEqual(
    ask(design(role('hold')), 'Drop', all),
    [0, 0, []],
    'a role without a Return, or a clock without a Clock out, locks it for good',
  );
  assert.deepEqual(
    ask(design(role('return', { lifecycle: 'retired' }), clockOut), 'Drop', [
      has('booking'),
      has('clock', { canEnd: false }),
    ]),
    [0, 0, []],
  );
});

test('an action whose own step gives the booked unit back is not refused for that unit', () => {
  const catalog = design(END, role('hold'), role('return'));
  const both = [has('booking'), has('step')];
  assert.deepEqual(
    ask(catalog, 'End', both),
    [0, 0, []],
    'the hire may not give back its unit by its own End',
  );
  // Beside it, an action that gives nothing back is refused for both.
  assert.deepEqual(ask(catalog, 'Drop', both), [1, 0, ['End']]);
  // Another unit it booked is still out.
  const other = has('booking', { held: { entityId: UNIT, recordId: 'u2' } });
  assert.deepEqual(ask(catalog, 'End', [other, has('step')]), [1, 0, []]);
  // A step the owner said keeps the unit gives nothing back.
  const keeps = design(
    move('Park', UNIT, 'out', 'out', {}),
    move('Stop', HIRE, 'hire', 'closed', step('Park', true)),
    role('hold'),
    role('return'),
  );
  assert.deepEqual(ask(keeps, 'Stop', both), [1, 0, []]);
});

test('the page names a holder only where it was given one', () => {
  const line = {
    other: { entityId: HIRE, recordId: 'h', name: 'Hire 7' },
    clock: false,
    forgotten: false,
    since: '2026-12-22 08:00',
    until: '2026-12-25 17:00',
  };
  const said = ({ name, rest }: { name: string; rest: string }) => name + rest;
  assert.equal(
    said(whoHasWords(line)),
    'Hire 7 has it since 2026-12-22 08:00, until it is given back (agreed until 2026-12-25 17:00).',
  );
  assert.equal(
    said(whoHasWords({ ...line, other: null, since: null, until: null })),
    'A record that is not shown to you has it.',
  );
  assert.equal(
    said(hasWords({ ...line, clock: true, until: null })),
    'Hire 7 is clocked in since 2026-12-22 08:00.',
  );
  assert.equal(
    said(hasWords({ ...line, clock: true, until: null, forgotten: true })),
    'Hire 7 is clocked in since 2026-12-22 08:00. The clock was left running: the hours of this entry need correcting.',
  );
  assert.equal(
    said(
      hasWords({ ...line, other: null, clock: true, since: null, until: null }),
    ),
    'A person who is not shown to you is clocked in.',
  );
  assert.equal(waitingWords(0), null);
  assert.equal(waitingWords(1), 'One other record has booked it and waits.');
  assert.equal(waitingWords(3), '3 other records have booked it and wait.');
});
