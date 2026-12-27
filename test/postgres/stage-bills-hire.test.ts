// postgres-suite: postgres-786 (estimate 300 s)
/**
 * STAGE-BILLS-1 on PostgreSQL, a hire: return freight of 60.00 stays out of the
 * first bill, is named there as waiting, and comes by itself onto the last one,
 * on one bill with the rent of 270.00. A second trade for the same parts.
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test, { after } from 'node:test';

import type { DocumentGenerationDeclaration } from '../../packages/canonical-model/src/document-generation-schema.js';
import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { TYPES } from '../helpers/three-in-one-setup.js';
import { at, lostWorld, type LostWorld } from '../helpers/lost-unit-world.js';
import {
  amounts,
  billExtras,
  CLOSE,
  hired,
  known,
  press,
  saidOf,
  unbooked,
  UNDO,
} from '../helpers/stage-bills-hire-days.js';
import { HIRE_STEPS } from '../helpers/stage-bills-hire.js';

let opened: Promise<LostWorld> | undefined;
const world = () =>
  (opened ??= lostWorld('stage-bills-hire', {
    steps: HIRE_STEPS,
    bare: true,
    daily: true,
    day: '90.00',
  }));
after(async () => {
  await (await opened)?.admin.end();
});

test('60.00 of freight waits, and comes with the 270.00 of rent', async () => {
  const w = await world();
  const before = await known(w);
  const { hire, back } = await hired(
    w,
    'Freight',
    ['Delivery', '45'],
    ['Freight back', '60', 'freight_back'],
  );
  assert.match(
    await saidOf(billExtras(w, hire)),
    /Freight back on Freight \(CAD 60\.00\) waits: it is billed once nothing booked here is planned or out any more\./u,
  );
  assert.deepEqual(await amounts(w, before), [['45.00']]);
  const [first] = await w.bills(before);
  await w.date(first!.id);
  await w.post(TYPES.invoice, first!.id);
  const now = await known(w);
  await back();
  await press(w, CLOSE, hire);
  assert.deepEqual(await amounts(w, now), [['270.00', '60.00']]);
  // Undone: that draft is gone, the 45.00 stands.
  await press(w, UNDO, hire);
  assert.deepEqual(await amounts(w, now), []);
  assert.deepEqual(await amounts(w, before), [['45.00']]);
  await press(w, CLOSE, hire);
  assert.deepEqual(await amounts(w, now), [['270.00', '60.00']]);
});

test('rent that was drafted before stands on the same bill', async () => {
  const w = await world();
  const before = await known(w);
  const { hire, back } = await hired(w, 'Rent first', [
    'Freight back',
    '60',
    'freight_back',
  ]);
  await back();
  await w.generate(hire);
  assert.deepEqual(await amounts(w, before), [['270.00']]);
  await press(w, CLOSE, hire);
  assert.deepEqual(await amounts(w, before), [['270.00', '60.00']]);
});

test('an agreed total covers the rent as well, by every door', async () => {
  const w = await world();
  const before = await known(w);
  const { hire, back } = await hired(
    w,
    'Agreed',
    ['The whole hire', '200', 'agreed_total'],
    ['Freight on top', '60', 'freight_on_top'],
    ['Delivery', '45'],
  );
  assert.match(
    await saidOf(billExtras(w, hire)),
    /Freight on top on Agreed \(CAD 60\.00\) waits/u,
  );
  assert.deepEqual(await amounts(w, before), [['200.00']]);
  await back();
  assert.match(
    await saidOf(w.generate(hire)),
    /has an agreed total, which stands for its work, so nothing else is billed\./u,
  );
  await press(w, CLOSE, hire);
  assert.deepEqual(await amounts(w, before), [['200.00', '60.00']]);
});

test('nothing was ever booked: billed with the rest, and said', async () => {
  const w = await world();
  const before = await known(w);
  const hire = await unbooked(w, 'No pump', [
    'Freight back',
    '60',
    'freight_back',
  ]);
  assert.match(
    await press(w, CLOSE, hire),
    /Nothing was ever booked, so it is billed with the rest\./u,
  );
  assert.deepEqual(await amounts(w, before), [['60.00']]);
});

test('a line waits for a linked job, and the page says there is none', async () => {
  const w = await world();
  const before = await known(w);
  const hire = await unbooked(
    w,
    'Cleaned',
    ['Cleaning', '80', 'after_the_job'],
    ['Delivery', '45'],
  );
  assert.match(
    await saidOf(billExtras(w, hire)),
    /Cleaning on Cleaned \(CAD 80\.00\) waits: .*there is none now/u,
  );
  assert.deepEqual(await amounts(w, before), [['45.00']]);
});

/** "Ready to bill" of the extras, as the page reads it: by order, the amount
 * and what of it waits. */
const ready = async (w: LostWorld) => {
  const { runtime } = w.world;
  const read = await runtime.entry.run(
    { headers: { cookie: 'northstar-demo-actor=manager' } },
    (view) =>
      runtime.unbilledLines.ready(
        view,
        w.company,
        (
          view.projections.surface.payload as unknown as {
            documentGenerations: DocumentGenerationDeclaration[];
          }
        ).documentGenerations.find(({ label }) => label === 'Bill extras')!,
        null,
      ),
  );
  assert.equal(read.status, 'read');
  return new Map(
    (read.status === 'read' ? read.rows : []).map(
      ({ record, amount, waits }) => [record.recordId, { amount, waits }],
    ),
  );
};

test('cancelled before it went out: the freight waits no longer', async () => {
  const w = await world();
  const before = await known(w);
  const unit = await w.unit('Pump cancelled', null);
  const hire = await unbooked(w, 'Called off', [
    'Freight back',
    '60',
    'freight_back',
  ]);
  await w.book(hire, unit, at(3), at(5));
  // Still planned: it is on the list in every live stage, with the reason.
  const listed = (await ready(w)).get(hire);
  assert.equal(listed?.amount, 'CAD 60.00');
  assert.match(String(listed?.waits), /is planned or out any more/u);
  assert.match(await saidOf(billExtras(w, hire)), /waits: it is billed once/u);
  const booking = await w.booking(hire);
  await w.press(hire, 'cancel', {
    bookingId: booking.id,
    bookingRevision: booking.revision,
    reason: 'Called off',
  });
  await press(w, CLOSE, hire);
  assert.deepEqual(await amounts(w, before), [['60.00']]);
  assert.equal((await ready(w)).get(hire), undefined);
});

test('only a person on the page prepares the bill', async () => {
  const w = await world();
  const before = await known(w);
  const hire = await unbooked(w, 'By itself', ['Delivery', '45']);
  const reviewed = await w.review(CLOSE, hire);
  assert.ok(reviewed.grant);
  const { runtime } = w.world;
  for (const channel of ['API', 'AGENT', 'WORKFLOW'] as const)
    await assert.rejects(
      runtime.entry.run(
        { headers: { cookie: 'northstar-demo-actor=manager' } },
        async (view) =>
          runtime.operationGateway.invoke(
            view,
            {
              schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
              operationId: CLOSE,
              input: reviewed.input ?? null,
              idempotencyKey: randomUUID(),
              confirmationGrant: reviewed.grant ?? null,
            },
            runtime.operationMediation.issueInvocation(view, channel as never),
          ),
      ),
    );
  assert.deepEqual(await amounts(w, before), []);
});
