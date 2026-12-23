/**
 * UNIT-EXCHANGE-1: what a person reads before and after an exchange, over a
 * stand-in view: what comes back and what goes out, why one is not free, the
 * refusals that name the other one, and the time that may be stated.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  actionBookingState,
  bookingRefusal,
  exchangedFor,
  exchangeReview,
  exchangeStageWords,
  exchangeWindow,
  exchangeWords,
  statableMove,
  whenWords,
  type LiveBookings,
} from '../../apps/web/src/booking-task.js';
import type { ExchangeStage } from '../../packages/runtime/src/semantic-operation-gateway.js';

const NS = 'x.app';
const SLOT = `${NS}:slot.visit_tool`;
const [ONE, TWO] = ['1', '2'].map(
  (n) => `00000000-0000-4000-8000-00000000000${n}`,
) as [string, string];
const OTHER = `${NS}:input.other`;
const NOTE = `${NS}:input.note`;
const NOW = Date.parse('2031-07-04T18:00:00Z');

const booking = (operation: string) => ({
  bindingVersion:
    operation === 'hold' ? 'booking.commitment/v1' : 'booking.fulfilment/v1',
  operation,
  kind: 'unit',
  slotId: SLOT,
  ownerEntity: `${NS}:entity.visit`,
  resourceEntity: `${NS}:entity.tool`,
  resourceReadPermission: `${NS}:permission.tool_read`,
});
const action = {
  actionId: `${NS}:action.exchange`,
  conditions: [],
  inputs: [],
  steps: [
    {
      stepId: `${NS}:step.exchange`,
      operation: { targetId: `${NS}:operation.exchange` },
      bindings: [
        {
          path: ['arguments', 'bookingId'],
          value: { source: 'booking', slotId: SLOT, field: 'bookingId' },
        },
        {
          path: ['arguments', 'replacementResourceId'],
          value: { source: 'input', inputId: OTHER },
        },
        {
          path: ['arguments', 'reason'],
          value: { source: 'input', inputId: NOTE },
        },
      ],
    },
  ],
} as never;
const live = (state: 'confirmed' | 'inUse'): LiveBookings => ({
  status: 'ready',
  zone: 'America/Edmonton',
  slots: new Map([
    [
      SLOT,
      {
        bookingId: 'b',
        revision: 3,
        slotId: SLOT,
        groupId: null,
        state,
        agreed: { start: '2031-07-04T17:00:00Z', end: '2031-07-07T17:00:00Z' },
        resourceId: ONE,
        deadline: null,
      },
    ],
  ]),
  titles: new Map([['b', 'U-1']]),
});

test('the other unit is the one the person chose; the state is the live booking’s', () => {
  assert.equal(exchangedFor(action, { [OTHER]: TWO }), TWO);
  assert.equal(exchangedFor(action, { [OTHER]: '' }), null);
  assert.equal(actionBookingState(live('inUse'), action), 'inUse');
  assert.equal(actionBookingState(undefined, action), null);
});

test('a time may be stated for an exchange only while the unit is out', () => {
  const swap = booking('swap');
  assert.equal(statableMove(action, swap, 'inUse')?.operation, 'swap');
  assert.equal(statableMove(action, swap, 'confirmed'), null);
  assert.equal(statableMove(action, swap), null);
  assert.equal(
    whenWords('swap', null, 'America/Edmonton'),
    'Exchanged at the moment this is confirmed.',
  );
});

test('a refusal of an exchange speaks of an exchange', () => {
  const words = {
    unit: 'U-2',
    owner: 'visit',
    role: 'Tool',
    zone: null,
    pinnedDeadline: null,
    verb: 'exchange',
  };
  const of = (code: string, verb = 'exchange') =>
    bookingRefusal(code, 'swap', { ...words, verb }, 0)!;
  assert.match(of('booking.invalidSwap').sentence, /^U-2 is the one this/u);
  assert.ok(of('booking.invalidSwap').returnsToEntry);
  assert.match(
    of('booking.stockNotPermitted').sentence,
    /^Exchanging it for U-2 also moves its stock/u,
  );
  assert.match(
    of('booking.stockReviewRequired').sentence,
    /Use Exchange on the record\.$/u,
  );
  // A hand-over keeps its own words.
  assert.match(
    of('booking.stockReviewRequired', 'return').sentence,
    /^Handing over or returning U-2 .*Use Hand over or Return on the record\.$/u,
  );
});

test('one that is taken, blocked or the same is refused with its reason before anybody confirms; a free one is described', () => {
  const of = (
    free: Parameters<typeof exchangeWords>[0]['free'],
    state: 'confirmed' | 'inUse' = 'inUse',
  ) =>
    exchangeWords({
      free,
      first: 'U-1',
      other: 'U-2',
      out: state === 'inUse',
      until: '2031-07-07T17:00:00Z',
      zone: 'America/Edmonton',
    });
  assert.deepEqual(of({ recordId: TWO, fits: false, blocked: true }), {
    refusal:
      'U-2 is marked unavailable and cannot be booked. Choose another one.',
  });
  assert.deepEqual(
    of({
      recordId: TWO,
      fits: false,
      segments: [
        {
          start: '2031-07-04T18:00:00Z',
          end: '2031-07-05T16:00:00Z',
          remaining: '1',
        },
        {
          start: '2031-07-05T16:00:00Z',
          end: '2031-07-07T17:00:00Z',
          remaining: '0',
        },
      ],
    }),
    {
      refusal:
        'U-2 is not free for the rest of this booking, until 2031-07-07 11:00: it is taken from 2031-07-05 10:00 by another booking. Choose another one.',
    },
  );
  assert.deepEqual(of({ recordId: TWO, ineligible: true }), {
    refusal: 'U-2 is not allowed for this record. Choose another one.',
  });
  const free = of(true);
  assert.ok('lines' in free);
  assert.equal(
    free.lines[0],
    'U-1 comes back and U-2 goes out. The booking goes on until 2031-07-07 11:00.',
  );
  const before = of(true, 'confirmed');
  assert.ok('lines' in before);
  assert.match(before.lines[0]!, /^This booking takes U-2 instead of U-1/u);
  // A person who may not read when it is booked is told so, never "free".
  const unread = of(null);
  assert.ok('lines' in unread);
  assert.match(unread.lines.at(-1)!, /is checked when you confirm\.$/u);
});
test('nothing is described for a Task that exchanges nothing', async () => {
  assert.equal(
    await exchangeReview(
      {} as never,
      { conditions: [], steps: [] } as never,
      live('inUse'),
      'r',
      null,
      {},
      (() => Promise.reject(new Error('read'))) as never,
      () => true,
      NOW,
      () => Promise.resolve(true),
      null,
    ),
    null,
  );
});

test('the other one is asked for from the stated time; past its agreed end the booking says who has it next', () => {
  const booking = (state: 'confirmed' | 'inUse') =>
    live(state).status === 'ready'
      ? (live(state) as Extract<LiveBookings, { status: 'ready' }>).slots.get(
          SLOT,
        )!
      : assert.fail();
  const at = '2031-07-04T17:30:00.000Z';
  const of = (
    state: 'confirmed' | 'inUse',
    now: number,
    stated: string | null,
  ) => {
    const w = exchangeWindow(booking(state), now, stated);
    return [w.from.toISOString(), w.end.toISOString(), w.overdue];
  };
  const [now, end] = ['2031-07-04T18:00:00.000Z', '2031-07-07T17:00:00.000Z'];
  assert.deepEqual(of('inUse', NOW, null), [now, end, false]);
  assert.deepEqual(of('inUse', NOW, at), [at, end, false]);
  assert.deepEqual(of('confirmed', NOW - 86_400_000, null), [
    '2031-07-04T17:00:00.000Z',
    end,
    false,
  ]);
  // Overdue: this very minute, or from the stated time until now.
  const late = Date.parse('2031-07-08T18:00:00Z');
  assert.deepEqual(of('inUse', late, null), [
    '2031-07-08T18:00:00.000Z',
    '2031-07-08T18:01:00.000Z',
    true,
  ]);
  assert.deepEqual(of('inUse', late, '2031-07-08T16:00:00.000Z'), [
    '2031-07-08T16:00:00.000Z',
    '2031-07-08T18:00:00.000Z',
    true,
  ]);
  // More than 400 days left: asked as far as one read goes, and said.
  const years = {
    ...booking('inUse'),
    agreed: { start: now, end: '2034-07-04T18:00:00.000Z' },
  };
  const far = exchangeWindow(years, NOW, null);
  assert.equal(far.end.getTime() - far.from.getTime(), 400 * 86_400_000);
  assert.equal(far.seenUntil, '2032-08-07T18:00:00.000Z');
  assert.equal(exchangeWindow(booking('inUse'), NOW, null).seenUntil, null);
  const long = exchangeWords({
    free: true,
    seenUntil: far.seenUntil,
    first: 'U-1',
    other: 'U-2',
    out: true,
    until: years.agreed.end,
    zone: 'America/Edmonton',
  });
  assert.ok('lines' in long);
  assert.equal(
    long.lines.at(-1),
    'U-2 is free until 2032-08-07 12:00. Whether it is free after that is checked when you confirm.',
  );
  const said = exchangeWords({
    free: true,
    overdue: true,
    later: {
      recordId: TWO,
      fits: false,
      segments: [
        {
          start: '2031-07-09T15:00:00Z',
          end: '2031-07-10T15:00:00Z',
          remaining: '0',
        },
      ],
    },
    first: 'U-1',
    other: 'U-2',
    out: true,
    until: end,
    zone: 'America/Edmonton',
  });
  assert.ok('lines' in said);
  assert.deepEqual(said.lines.slice(0, 2), [
    'U-1 comes back and U-2 goes out. This booking was to end 2031-07-07 11:00 and goes on until U-2 is returned.',
    'U-2 is booked by somebody else from 2031-07-09 09:00. It has to be back before then.',
  ]);
});

test('the one that goes out takes the stage this record put the first at, or is refused before the yes with what to do', () => {
  const at = (local: string) => `${NS}:state.tool_${local}`;
  const stage = {
    entityId: `${NS}:entity.tool`,
    fromStateId: at('available'),
    toStateId: at('out'),
    firstStateId: at('in_repair'),
  };
  const words = (
    more: Partial<ExchangeStage> & Pick<ExchangeStage, 'operationId'>,
  ) => exchangeStageWords({ ...stage, ...more }, 'Saw 1', 'Saw 2', 'Hand out');
  const operationId = `${NS}:operation.tool_hand_out`;
  assert.deepEqual(words({ operationId }), {
    line: 'This record has Saw 2 from then on, and Saw 2 moves from Available to Out (Hand out), where this record had Saw 1. Saw 1 stays In repair until somebody moves it on its own page.',
  });
  assert.deepEqual(words({ operationId, denied: true }), {
    refusal:
      'This record has Saw 1 as Out. Saw 2 would have to be moved to Out too (Hand out), which you may not do. Ask somebody who may.',
  });
  assert.deepEqual(words({ operationId, refusal: 'Permit 7 is Open.' }), {
    refusal:
      'Saw 2 would have to be moved to Out too (Hand out). Permit 7 is Open.',
  });
  assert.deepEqual(words({ operationId: null }), {
    refusal:
      'This record has Saw 1 as Out. No action moves Saw 2 from Available to Out, so Saw 2 cannot take its place. Choose another one, or press Return for Saw 1 and book Saw 2 by itself.',
  });
  assert.deepEqual(words({ operationId: null, notHere: operationId }), {
    refusal:
      'This record has Saw 1 as Out. Hand out moves Saw 2 from Available to Out, but it cannot be pressed inside an exchange: it needs an approval, asks for more, or does a step of its own. Choose another one, or press Return for Saw 1 and book Saw 2 by itself.',
  });
});
