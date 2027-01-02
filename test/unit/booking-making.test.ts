/**
 * PICK-1: how a booking is made, as choices: the list of them, what each of them
 * fills in, and the setting a company writes them with. On made-up types.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { checkAct } from '../../packages/canonical-model/src/act-behavior.js';
import {
  askedWhenBooked,
  completeMaking,
  MAKE_BOOKING,
  makingBoxes,
  type MadeBooking,
} from '../../packages/canonical-model/src/booking-making.js';
import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import { BUSINESS_ZONE } from '../../packages/canonical-model/src/config-blocks-booking.js';
import {
  checkConfig,
  together,
} from '../../packages/canonical-model/src/config-check.js';
import {
  bookingDeclarationProblem,
  hasBookingMakes,
} from '../../packages/canonical-model/src/booking.js';
import { asMade } from '../../packages/postgres-provider/src/booking-capability-executor.js';
import { BOOKING_REFUSALS } from '../../packages/runtime/src/refusal-sentences.js';
import {
  popupCommand,
  popupOptionId,
} from '../../packages/customization/src/popup-revision.js';
import {
  applyCustomizationPatches,
  customizationTargets,
  draftSlotMaking,
  draftSlotPeriod,
  slotMakingMember,
  slotMakingTargets,
  slotPeriodTargets,
} from '../../packages/customization/src/index.js';
import { changeMemberTitle } from '../../packages/customization/src/change-member.js';
import {
  bookingDesign,
  books,
  datedWatch,
  lampWatch,
  slotOf,
} from '../helpers/config-booking.js';
import {
  bookedSet,
  QUAX,
  setAct,
  SET,
} from '../helpers/place-plan-bookings.js';
import { MADE_UP, placed, placeTypes } from '../helpers/place-plan-fixture.js';
import { hireBase, type Row } from '../helpers/company-rule-fixture.js';
import { id, lines, operation, type } from '../helpers/config-made-up.js';
import {
  byKind,
  choose,
  LENGTH,
  WAYS,
  type Way,
} from '../helpers/booking-making-designs.js';

const AT = { start: '2031-03-04T09:00', end: '2031-03-04T12:00' };
const all = [false, true].flatMap((one) =>
  ['unit', 'class'].flatMap((kind) =>
    kind === 'unit' && one
      ? []
      : WAYS.slice(0, 4).map((way): MadeBooking => ({
          kind,
          fulfilmentMode: 'scheduled',
          ...((Object.keys(way).length || one) && {
            makes: { ...way, ...(one && { amount: 'one' as const }) },
          }),
        })),
  ),
);

test('a kit cannot carry a chosen length in any member', async () => {
  const key = 'example.booking:operation.hold';
  const booking = {
    bindingVersion: 'booking.kit/v1' as const,
    operation: 'hold' as const,
    declarationRevision: key,
    slotRevision: key,
    slotId: key,
    resourceEntity: key,
    ownerEntity: key,
    ownerReadPermission: key,
    resourceReadPermission: key,
    kind: 'unit' as const,
    fulfilmentMode: 'scheduled' as const,
    maxBackdateDays: 0,
    holdSeconds: 60,
    unit: 'each',
    scale: 0,
    memberOperations: [key],
  };
  const valid = { members: [{ interval: { kind: 'time', ...AT } }] };
  assert.equal(await asMade(booking, valid), valid);
  for (const length of [{ count: 2, unit: 'hours' }, null]) {
    await assert.rejects(
      asMade(booking, {
        members: [
          ...valid.members,
          { interval: { kind: 'time', start: AT.start, length } },
        ],
      }),
      /booking\.notAskedHere/u,
      'PICK-1 gateway member length passed',
    );
  }
});

test('the list of choices answers itself: nothing is asked twice or left open', () => {
  const { faults, combinations } = checkAct(MAKE_BOOKING);
  assert.deepEqual(faults, []);
  assert.equal(combinations, 64);
});

test('a role that chose nothing gives the engine the very values it was given', async () => {
  for (const kind of ['unit', 'class'])
    for (const given of [
      { resourceId: 'x', quantity: '1', interval: { kind: 'time', ...AT } },
      {},
      { resourceId: 'x', interval: null },
    ])
      assert.equal(await completeMaking({ kind }, given), given);
  await assert.rejects(
    completeMaking(
      { kind: 'unit' },
      { resourceId: 'x', interval: { kind: 'now', length: LENGTH } },
    ),
    { code: 'booking.notAskedHere' },
  );
});

test('every way is made from the boxes it shows alone, and is refused without one of them', async () => {
  for (const booking of all) {
    if (!booking.makes) continue;
    const boxes = makingBoxes(booking);
    const { begins, length, amount } = booking.makes;
    assert.deepEqual(boxes, {
      start: !begins,
      end: !length,
      quantity: booking.kind === 'class' && !amount,
    });
    const shown = {
      resourceId: 'x',
      ...(boxes.quantity && booking.kind === 'class' && { quantity: '2' }),
      ...((boxes.start || boxes.end) && {
        interval: {
          ...(boxes.start && { start: AT.start }),
          ...(boxes.end && { end: AT.end }),
        },
      }),
    };
    const said = JSON.stringify(booking);
    const done = await completeMaking(booking, shown);
    assert.deepEqual(
      done,
      {
        resourceId: 'x',
        quantity: 'quantity' in shown ? '2' : '1',
        interval: {
          ...(boxes.start
            ? { kind: 'time', start: AT.start }
            : { kind: 'now' }),
          ...(boxes.end ? { end: AT.end } : { length: LENGTH }),
        },
      },
      said,
    );
    // Said again just so, as a page that was read before does: the same.
    assert.deepEqual(await completeMaking(booking, done), done, said);
    const without = (key: string, part?: string) => {
      const less = structuredClone(shown) as Record<string, unknown>;
      if (part) delete (less[key] as Record<string, unknown>)[part];
      else delete less[key];
      return completeMaking(booking, less as never);
    };
    await assert.rejects(without('resourceId'), {
      code: 'booking.endpointUnavailable',
    });
    if ('quantity' in shown)
      await assert.rejects(without('quantity'), {
        code: 'booking.invalidQuantity',
      });
    for (const part of ['start', 'end'] as const) {
      if (boxes[part])
        await assert.rejects(without('interval', part), {
          code: 'booking.invalidCalendar',
        });
      // Given all the same where nobody is asked for it.
      else
        await assert.rejects(
          completeMaking(booking, {
            ...shown,
            interval: { ...shown.interval, [part]: AT[part] },
          }),
          { code: 'booking.notAskedHere' },
          `${said} ${part}`,
        );
    }
    if (!boxes.quantity)
      await assert.rejects(
        completeMaking(booking, { ...shown, quantity: '2' }),
        { code: 'booking.notAskedHere' },
      );
    // The assistant is told of the same boxes, and of no other.
    const told = askedWhenBooked({ ...booking, operation: 'hold' })!;
    for (const [part, asked] of Object.entries(boxes))
      assert.equal(
        told.includes(`"${part}"`),
        asked && part in { ...boxes },
        told,
      );
  }
  assert.equal(askedWhenBooked({ kind: 'unit', operation: 'hold' }), null);
});

test('hours in another shape are refused, never passed over', async () => {
  const day = '2031-03-04';
  for (const booking of all) {
    const { makes } = booking;
    if (!makes?.begins && !makes?.length) continue;
    const boxes = makingBoxes(booking);
    const right = {
      ...(boxes.start && { start: AT.start }),
      ...(boxes.end && { end: AT.end }),
    };
    for (const interval of [
      ...[day, [1], null, 7, true],
      { ...right, from: AT.start },
      { ...right, startDate: day },
      { ...right, hours: 8 },
      ...(makes.begins
        ? [
            { ...right, startOffsetSeconds: -25_200 },
            { ...right, kind: 'date' },
            { ...right, kind: 'time' },
          ]
        : []),
      ...(makes.length ? [{ ...right, endOffsetSeconds: -25_200 }] : []),
    ])
      await assert.rejects(
        completeMaking(booking, {
          resourceId: 'x',
          ...(boxes.quantity && { quantity: '2' }),
          interval,
        }),
        { code: 'booking.notAskedHere' },
        JSON.stringify([booking, interval]),
      );
  }
});

test('where the start is asked, it is one day with its hour, or right away', async () => {
  const day = '2031-03-04';
  const DAYS = { count: 3, unit: 'days' } as const;
  const made = (booking: MadeBooking, interval: unknown) =>
    completeMaking(booking, {
      resourceId: 'x',
      ...(makingBoxes(booking).quantity && { quantity: '2' }),
      interval,
    } as never);
  for (const kind of ['unit', 'class']) {
    const of = (makes: MadeBooking['makes']): MadeBooking => ({ kind, makes });
    const hours = of({ length: LENGTH });
    const days = of({ length: DAYS });
    // A day alone has no hour from which so many hours run.
    for (const start of [day, AT.start])
      await assert.rejects(made(hours, { kind: 'date', start }), {
        code: 'booking.oneStartHere',
      });
    // So many days run from a day, as before.
    assert.deepEqual(
      (await made(days, { kind: 'date', start: day })).interval,
      {
        kind: 'date',
        start: day,
        length: DAYS,
      },
    );
    for (const booking of [hours, days]) {
      for (const beside of [
        { start: AT.start },
        { startOffsetSeconds: -25_200 },
      ])
        await assert.rejects(made(booking, { kind: 'now', ...beside }), {
          code: 'booking.oneStartHere',
        });
      assert.deepEqual((await made(booking, { kind: 'now' })).interval, {
        kind: 'now',
        length: booking.makes!.length,
      });
    }
    // Where the end is asked, a day is taken as it was.
    if (kind === 'class') {
      const whole = { kind: 'date', start: day, end: '2031-03-06' };
      assert.deepEqual(
        (await made(of({ amount: 'one' }), whole)).interval,
        whole,
      );
    }
    // Where nobody is asked for it, that is what is said, as before.
    await assert.rejects(made(of({ begins: 'now' }), { kind: 'now', ...AT }), {
      code: 'booking.notAskedHere',
    });
  }
  const said = BOOKING_REFUSALS['booking.oneStartHere']!.sentence({
    role: 'lamp',
  } as never);
  assert.match(said, /a day with its hour, or right away, and not both/u);
  assert.doesNotMatch(said, /not asked|Leave it out/u);
});

test('a wire start never impersonates the right-away value', async () => {
  for (const kind of ['unit', 'class']) {
    const quantity = kind === 'class' ? { quantity: '2' } : {};
    const made = (booking: MadeBooking, interval: unknown) =>
      completeMaking(booking, { resourceId: 'x', ...quantity, interval });
    for (const length of [LENGTH, { count: 3, unit: 'days' } as const]) {
      const asked = { kind, makes: { length } };
      for (const interval of [
        { kind: 'time', start: 'now' },
        { start: 'now' },
        { kind: 'time', start: 'now', startOffsetSeconds: -18_000 },
        { kind: 'bogus', start: 'now' },
        { kind: 'date', start: 'now' },
      ]) {
        await assert.rejects(made(asked, interval), {
          code: 'booking.oneStartHere',
        });
      }
      // A valid explicit choice of right away is not a string in the start box.
      const right = await made(asked, { kind: 'now' });
      assert.deepEqual(right.interval, { kind: 'now', length });
      assert.deepEqual(await made(asked, right.interval), right);
      const immediate = { kind, makes: { begins: 'now' as const, length } };
      await assert.rejects(made(immediate, { start: 'now' }), {
        code: 'booking.notAskedHere',
      });
      assert.deepEqual((await made(immediate, {})).interval, {
        kind: 'now',
        length,
      });
    }
  }
});

test('a wire end never impersonates the chosen length', async () => {
  for (const kind of ['unit', 'class']) {
    const quantity = kind === 'class' ? { quantity: '2' } : {};
    const made = (booking: MadeBooking, interval: unknown) =>
      completeMaking(booking, { resourceId: 'x', ...quantity, interval });
    for (const length of [LENGTH, { count: 3, unit: 'days' } as const]) {
      const asked = { kind, makes: { length } };
      for (const interval of [
        { kind: 'time', start: AT.start, end: 'length' },
        { kind: 'now', end: 'length' },
        { kind: 'time', start: AT.start, end: 'length', length },
      ]) {
        await assert.rejects(made(asked, interval), {
          code: 'booking.notAskedHere',
        });
      }
      const right = await made(asked, { kind: 'time', start: AT.start });
      assert.deepEqual(right.interval, {
        kind: 'time',
        start: AT.start,
        length,
      });
      assert.deepEqual(await made(asked, right.interval), right);
    }
    // Even when an end is actually asked for, it must not become a length.
    await assert.rejects(
      made({ kind, makes: { begins: 'now' } }, { end: 'length' }),
      { code: 'booking.invalidCalendar' },
    );
  }
});

const START = [
  type('Make'),
  type('Lamp'),
  type('Watch'),
  lines('watch', 'Calls', [{ label: 'Street', type: 'text', required: true }]),
  books('watch_lines', 'lamp'),
];
const actionsOf = (design: Row) =>
  (design.surfaces as Row[]).flatMap(
    (s) =>
      ((s.composition as Row | undefined)?.actions as Row[] | undefined) ?? [],
  );
const button = (design: Row, local = 'watch_lines_lamp_hold') =>
  actionsOf(design).find((a) => a.actionId === id(`action.custom_${local}`))!;
const held = (design: Row, local = 'watch_lines_lamp_hold') =>
  (design.operations as Row[]).find(
    (op) => op.operationId === operation(local),
  )!;
const steps = (one: Row) =>
  (one.steps as Row[]).map((s) => String((s.operation as Row).targetId));

test('a company chooses a way, changes it and takes it off; then the design is as it was', () => {
  const before = bookingDesign([...START, byKind('watch_lines')]);
  for (const one of [false, true])
    for (const way of WAYS) {
      const chosen: Way = { ...way, ...(one && { amount: 'one' as const }) };
      if (!Object.keys(chosen).length) continue;
      const after = bookingDesign([
        ...START,
        byKind('watch_lines'),
        choose('watch_lines', {
          begins: 'now',
          length: { count: 9, unit: 'days' },
        }),
        ...(JSON.stringify(chosen) === '{}'
          ? []
          : [choose('watch_lines', chosen)]),
      ]);
      const { firm, amount, ...makes } = chosen;
      const named = Object.keys(makes).length ? makes : undefined;
      const some =
        named || amount ? { ...makes, ...(amount && { amount }) } : undefined;
      assert.deepEqual((held(after).booking as Row).makes, named);
      assert.deepEqual(
        (held(after, 'watch_lines_lamp_kind_hold').booking as Row).makes,
        some,
      );
      for (const local of ['watch_lines_lamp', 'watch_lines_lamp_kind'])
        assert.deepEqual(
          steps(button(after, `${local}_hold`)),
          [
            operation(`${local}_hold`),
            ...(firm ? [operation(`${local}_confirm`)] : []),
          ],
          JSON.stringify(chosen),
        );
      assert.equal(button(after).label, `${firm ? 'Book' : 'Hold'} Lamp`);
      assert.equal(
        bookingDeclarationProblem(
          normalizeApplicationPackage(after) as never,
        ) ?? null,
        null,
        JSON.stringify(chosen),
      );
      const target = slotMakingTargets(after)[0]!;
      assert.deepEqual(target.making, chosen);
      const off = bookingDesign([
        ...START,
        byKind('watch_lines'),
        choose('watch_lines', chosen),
        choose('watch_lines', null),
      ]);
      assert.deepEqual(off, before, JSON.stringify(chosen));
    }
});

test('the asking by kind follows the role, whichever of the two is chosen first', () => {
  const chosen = {
    begins: 'now',
    length: LENGTH,
    firm: 'atOnce',
  } as const;
  assert.deepEqual(
    bookingDesign([
      ...START,
      choose('watch_lines', chosen),
      byKind('watch_lines'),
    ]).operations,
    bookingDesign([
      ...START,
      byKind('watch_lines'),
      choose('watch_lines', chosen),
    ]).operations,
  );
  const late = bookingDesign([
    ...START,
    choose('watch_lines', chosen),
    byKind('watch_lines'),
  ]);
  assert.equal(
    button(late, 'watch_lines_lamp_kind_hold').label,
    'Book Lamp by kind',
  );
  assert.equal(steps(button(late, 'watch_lines_lamp_kind_hold')).length, 2);
});

test('what cannot be chosen is refused in words', () => {
  const plain = bookingDesign(START);
  const draft = (design: Row, way: Way | null, owner = 'watch_lines') => {
    const slotId = slotOf(owner, 'lamp');
    return draftSlotMaking(
      slotMakingTargets(design),
      way
        ? { action: 'chooseMaking', slotId, ...way }
        : { action: 'askMaking', slotId },
    );
  };
  assert.throws(() => draft(plain, null), /asks for everything today/u);
  assert.throws(() => draft(plain, {}), /Choose at least one part/u);
  assert.throws(
    () => draft(plain, { amount: 'one' }),
    /books one thing by its name, which is always one/u,
  );
  const alone = bookingDesign([
    ...START.slice(0, 3),
    books('watch', 'lamp'),
    byKind('watch'),
  ]);
  assert.throws(
    () => draft(alone, { amount: 'one' }, 'watch'),
    /A Watch is no line of another record/u,
  );
  const firm = bookingDesign([
    ...START,
    choose('watch_lines', { firm: 'atOnce' }),
  ]);
  assert.throws(
    () => draft(firm, { firm: 'atOnce' }),
    /booked in exactly this way already/u,
  );
  // Both take the hours: one of them has to go first, whichever it is.
  const dated = bookingDesign(datedWatch());
  const period = (design: Row) => {
    const t = slotPeriodTargets(design)[0]!;
    return draftSlotPeriod(slotPeriodTargets(design), {
      action: 'takePeriod',
      slotId: t.slotId,
      start: t.dates[0]!.id,
      end: t.dates[1]!.id,
    });
  };
  const taken = bookingDesign([...datedWatch(), period]);
  assert.throws(
    () => draft(taken, { begins: 'now' }, 'watch'),
    /takes its hours from two dates of the record/u,
  );
  // Firm at once says nothing of the hours, so it goes with them.
  const both = bookingDesign([
    ...datedWatch(),
    period,
    choose('watch', { firm: 'atOnce' }),
  ]);
  assert.equal(slotPeriodTargets(both)[0]!.taken !== undefined, true);
  const filled = bookingDesign([
    ...datedWatch(),
    choose('watch', { length: LENGTH }),
  ]);
  assert.throws(() => period(filled), /fills in by itself/u);
  // The same where somebody writes the member by hand.
  const byHand = applyCustomizationPatches(dated, [
    slotMakingMember(slotOf('watch', 'lamp'), { begins: 'now' }),
  ] as never);
  assert.notEqual(byHand.status, 'applied');
  assert.match(
    changeMemberTitle(slotMakingMember('a:slot.b', { begins: 'now' })),
    /Changes what is asked/u,
  );
});

test('with a set of roles: refused in words, whichever comes first, and not for one that is over', () => {
  const draft = (way: Way) => (design: Row) =>
    draftSlotMaking(slotMakingTargets(design), {
      action: 'chooseMaking',
      slotId: QUAX,
      ...way,
    });
  const roles = [...placeTypes(MADE_UP), ...bookedSet.slice(0, -1)];
  const declare = bookedSet.at(-1) as (design: Row) => unknown;
  const retire = setAct({ action: 'retire', setId: SET.setId });
  const together_ = placed(hireBase(), [...roles, declare]);
  assert.throws(
    () => draft({ begins: 'now' })(together_),
    /booked together with other roles/u,
  );
  const filled = placed(hireBase(), [...roles, draft({ begins: 'now' })]);
  const both = applyCustomizationPatches(filled, [declare(filled)] as never);
  assert.equal(both.status, 'refused');
  assert.match(
    (both as { message: string }).message,
    /“Quax” fills in by itself when it begins or ends: let that be asked again first/u,
  );
  const over = placed(hireBase(), [
    ...roles,
    declare,
    retire,
    draft({ begins: 'now' }),
  ]);
  assert.equal(
    bookingDeclarationProblem(normalizeApplicationPackage(over) as never) ??
      null,
    null,
  );
});

test('a button of the company’s own holds to the Hold it was made from', () => {
  const own = (design: Row) => {
    const option = (
      customizationTargets(normalizeApplicationPackage(design) as never)
        .popupActions ?? []
    ).find(
      ({ target }) =>
        target.kind === 'operation' &&
        target.operationId === operation('watch_lamp_hold'),
    )!;
    return popupCommand([option], {
      option: popupOptionId(option),
      label: 'Lend it',
      inputs: ['when', 'resource'].map((input) => ({
        binding: id(`input.custom_watch_lamp_hold_${input}`),
        source: 'entry' as const,
      })),
    } as never);
  };
  const made = bookingDesign([...lampWatch(), own as never]);
  const said = /The button “Lend it” books “Lamp” as it is asked for today/u;
  for (const way of [{ begins: 'now' }, { firm: 'atOnce' }] as const)
    assert.throws(() => choose('watch', way)(made), said);
  const after = bookingDesign([
    ...lampWatch(),
    choose('watch', { length: LENGTH }),
    own as never,
  ]);
  assert.throws(() => choose('watch', null)(after), said);
  assert.throws(() => choose('watch', { begins: 'now' })(after), said);
});

test('an older runtime is told of every way, of firm at once as well', () => {
  const needs = (...more: readonly unknown[]) =>
    hasBookingMakes(bookingDesign([...START, ...(more as never[])]));
  assert.equal(needs(), false);
  for (const way of WAYS.slice(1))
    assert.equal(needs(choose('watch_lines', way)), true, JSON.stringify(way));
});

test('the check of a set-up states each way, and finds no more in it than before', () => {
  const given = { companies: [{ name: 'north', setUp: [BUSINESS_ZONE.id] }] };
  const found = (design: Row) => checkConfig(design, given).findings;
  const before = found(bookingDesign(lampWatch()));
  const hold = operation('watch_lamp_hold');
  for (const way of WAYS.slice(1)) {
    const design = bookingDesign([...lampWatch(), choose('watch', way)]);
    assert.deepEqual(found(design), before, JSON.stringify(way));
    const { shows, needs } = together(design).acts.get(hold)!;
    const asked = shows.map(({ value }) => value);
    assert.equal(
      asked.includes(`${hold} interval`),
      !(way.begins && way.length),
    );
    const refusals = needs.map(({ refusal }) => refusal);
    assert.equal(refusals.includes('booking.startInPast'), !way.begins);
    assert.equal(refusals.includes('booking.elapsedInterval'), !way.length);
  }
});
