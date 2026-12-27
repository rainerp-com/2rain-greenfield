// postgres-suite: postgres-785 (estimate 260 s)
/**
 * BATCH-279: STAGE-BILLS-1 with RENT-STOPS-1 and LINK-SET-LATER-S3. The charge
 * stops when the pump is collected, two days after it went out: 180.00. It is
 * home two days later, and only then is the 60.00 of return freight billed. And
 * a line that waits for a job waits for the one that was linked last. Hires and
 * jobs are a test case only (rule 17).
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import test, { after } from 'node:test';

import {
  draftSlotMoments,
  slotMomentsTargets,
} from '../../packages/customization/src/booking-slot-moments.js';
import {
  draftSlotStop,
  slotStopTargets,
} from '../../packages/customization/src/booking-slot-stop.js';
import { mayChange } from '../helpers/link-later-change.js';
import { linkLaterPages } from '../helpers/link-later-world.js';
import { LOST_SLOT } from '../helpers/lost-unit-design.js';
import { at, lostWorld, type LostWorld } from '../helpers/lost-unit-world.js';
import {
  amounts,
  billExtras,
  CLOSE,
  known,
  press,
  saidOf,
  withExtras,
} from '../helpers/stage-bills-hire-days.js';
import { HIRE, HIRE_STEPS } from '../helpers/stage-bills-hire.js';
import { TYPES, type Step } from '../helpers/three-in-one-setup.js';

const STEPS: readonly Step[] = [
  ...HIRE_STEPS,
  {
    name: 'The charge can stop before the return',
    draft: (authored) =>
      draftSlotStop(slotStopTargets(authored), {
        action: 'allowChargeStop',
        slotId: LOST_SLOT,
      }),
  },
  {
    name: 'It is collected before it is back',
    draft: (authored) =>
      draftSlotMoments(slotMomentsTargets(authored), {
        action: 'allowCollection',
        slotId: LOST_SLOT,
      }),
  },
  {
    name: 'The cleaning job may be linked later',
    draft: () => mayChange(HIRE, ['cleaning_job']) as never,
  },
];
let opened: Promise<LostWorld> | undefined;
const world = () =>
  (opened ??= lostWorld('batch-279-freight', {
    steps: STEPS,
    bare: true,
    daily: true,
    day: '90.00',
  }));
after(async () => {
  await (await opened)?.admin.end();
});

test('BATCH-279: freight waits for the return, not for the end of the rent', async () => {
  const w = await world();
  const before = await known(w);
  const unit = await w.unit('Pump', null);
  const hire = await w.out(
    'Collected',
    unit,
    5,
    5,
    'CAD',
    undefined,
    '09:00',
    {},
    withExtras(w, [['Freight back', '60', 'freight_back']]),
  );
  const booked = await w.booking(hire);
  await w.press(hire, 'collected', {
    bookingId: booked.id,
    bookingRevision: booked.revision,
    pauseReason: 'collected',
    reason: 'Told by phone',
    effectiveAt: await w.instant(at(-3)),
  });
  // On its way back: the rent has ended, the freight still waits.
  assert.match(
    await saidOf(billExtras(w, hire)),
    /Freight back on Collected \(CAD 60\.00\) waits: it is billed once nothing booked here is planned or out any more\./u,
  );
  assert.deepEqual(await amounts(w, before), []);
  await w.moveUnit(hire, 'return', await w.instant(at(-1, '08:00')));
  await press(w, CLOSE, hire);
  assert.deepEqual(await amounts(w, before), [['180.00', '60.00']]);
});

test('BATCH-279: an agreed total covers a rent that stopped', async () => {
  const w = await world();
  const before = await known(w);
  const hire = await w.out(
    'Agreed',
    await w.unit('Pump agreed', null),
    5,
    5,
    'CAD',
    undefined,
    '09:00',
    {},
    withExtras(w, [
      ['The whole hire', '200', 'agreed_total'],
      ['Freight on top', '60', 'freight_on_top'],
    ]),
  );
  const booked = await w.booking(hire);
  await w.press(hire, 'collected', {
    bookingId: booked.id,
    bookingRevision: booked.revision,
    pauseReason: 'collected',
    reason: 'Told by phone',
    effectiveAt: await w.instant(at(-3)),
  });
  await billExtras(w, hire);
  assert.deepEqual(await amounts(w, before), [['200.00']]);
  await w.moveUnit(hire, 'return', await w.instant(at(-1, '08:00')));
  await press(w, CLOSE, hire);
  assert.deepEqual(await amounts(w, before), [['200.00', '60.00']]);
});

test('BATCH-279: a line waits for the job that was linked last', async () => {
  const w = await world();
  const before = await known(w);
  const pages = linkLaterPages({
    run: (actor, body) =>
      w.world.runtime.entry.run(
        { headers: { cookie: `northstar-demo-actor=${actor}` } },
        body,
      ),
    gateway: w.world.runtime.linkChanges,
  });
  const link = async (hire: string, job: string) => {
    const answer = await pages.change(
      pages.ask(HIRE, 'cleaning_job', hire, job),
    );
    assert.equal(answer.kind, 'changed', JSON.stringify(answer));
  };
  const job = async (name: string) =>
    (
      await w.world.create(
        TYPES.job,
        { name, currency: 'CAD' },
        { customer: w.make.customer, location: w.make.kept },
      )
    ).recordId;
  const step = async (id: string, action: string) =>
    w.world.invoke(`${TYPES.job}_action_${action}`, {
      recordId: id,
      expectedRevision: await w.revision(TYPES.job, id),
    });
  const [first, second] = [await job('First'), await job('Second')];
  // An order is changed only until it is agreed.
  const hire = await w.agreedRental(
    {
      ...w.make,
      rental: async (label, from, to) => {
        const { recordId } = await w.make.rental(label, from, to, {
          customer: w.make.customer,
        });
        await withExtras(w, [['Cleaning', '80', 'after_the_job']])(recordId);
        await link(recordId, first);
        await link(recordId, second);
        return w.world.read(HIRE, recordId);
      },
    },
    'Cleaned',
    at(-3),
    at(2),
  );
  await step(first, 'open');
  await step(first, 'close');
  // The first job is done, but the line waits for the second one now.
  assert.match(await saidOf(billExtras(w, hire)), /waits for is “Closed”/u);
  assert.deepEqual(await amounts(w, before), []);
  await step(second, 'open');
  await step(second, 'close');
  await billExtras(w, hire);
  assert.deepEqual(await amounts(w, before), [['80.00']]);
});
