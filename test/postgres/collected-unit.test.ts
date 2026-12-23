// postgres-suite: postgres-291 (estimate 230 s)
/**
 * DELIVER-UNIT-1: a Return that opens a check, done by an action of another
 * record. However the unit came back -- by the booking's own button, by the
 * action, by both at once, twice, after an exchange, two in one press -- each
 * return opened one check, counted in the database, about the right unit.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test, { after } from 'node:test';

import type { ImmutableJsonValue } from '../../packages/runtime/src/request-runtime-view.js';
import {
  SEMANTIC_OPERATION_REQUEST_VERSION,
  type LinkedStepPreview,
} from '../../packages/runtime/src/semantic-operation-gateway.js';
import { COMPANY, NS } from '../agent/agent-world.js';
import { op } from '../helpers/booking-edges-world.js';
import { manager } from '../helpers/booking-slot-ui-world.js';
import {
  COLLECTION,
  collectedUnitRelease,
  doneOf,
  EXCHANGE_UNIT,
  SWEEP,
} from '../helpers/collected-unit-fixture.js';
import { linkOf } from '../helpers/returned-unit-exchange.js';
import { stockedRental } from '../helpers/returned-unit-stocked.js';
import { returnedUnitWorld } from '../helpers/returned-unit-world.js';

let opened: ReturnType<typeof returnedUnitWorld> | undefined;
const shared = () =>
  (opened ??= returnedUnitWorld('collected-unit', collectedUnitRelease()));
after(async () => {
  await (await opened)?.world.close().catch(() => undefined);
});
const out = async (code: string) => stockedRental(await shared(), code);
type Out = Awaited<ReturnType<typeof out>>;

interface Prepared {
  readonly review: LinkedStepPreview;
  readonly input?: Record<string, ImmutableJsonValue>;
  readonly grant?: string;
}
/** A record whose Done returns the unit of each rental it links to. */
async function job(type: string, links: Readonly<Record<string, string>>) {
  const { world } = await shared();
  const { recordId } = await world.create(type, { name: type }, links);
  return {
    recordId,
    review: (): Promise<Prepared> =>
      world.runtime.entry.run(manager, (view) =>
        world.runtime.operationGateway.prepareMoveReview(
          view,
          world.runtime.operationMediation.issueInvocation(view, 'UI'),
          doneOf(type),
          recordId,
          COMPANY,
        ),
      ),
    confirm: (prepared: Prepared, idempotencyKey: string = randomUUID()) =>
      world.runtime.entry.run(manager, (view) =>
        world.runtime.operationGateway.invoke(
          view,
          {
            schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
            operationId: doneOf(type),
            input: prepared.input ?? null,
            idempotencyKey,
            confirmationGrant: prepared.grant ?? null,
          },
          world.runtime.operationMediation.issueInvocation(view, 'UI'),
        ),
      ),
  };
}
const one = async (hire: Out) => {
  assert.equal((await hire.w.named(hire.w.CHECK, hire.name)).length, 1);
  assert.deepEqual(await hire.stock(), { [hire.make.place]: 1 });
  assert.equal(await hire.w.state(hire.w.TYPES.unit, hire.unit), 'in_repair');
};

test('the action alone: the unit is back in stock, and one check is open about it with its two questions', async () => {
  const hire = await out('C1');
  const collection = await job(COLLECTION, { rental: hire.rental });
  await hire.later(async () => {
    const prepared = await collection.review();
    const [line] = prepared.review.lines;
    assert.equal(line!.outcome, 'return');
    assert.equal(line!.opening!.entityId, `${NS}:entity.${hire.w.CHECK}`);
    const key = randomUUID();
    const done = await collection.confirm(prepared, key);
    const [check] = await hire.w.named(hire.w.CHECK, hire.name);
    assert.equal(done.opened?.recordId, check!.recordId);
    assert.equal(
      (await hire.w.linesOf(hire.w.LINES, check!.recordId)).length,
      2,
    );
    // The same press again names the same check and opens no other.
    const again = await collection.confirm(prepared, key);
    assert.equal(again.opened?.recordId, check!.recordId);
  });
  await one(hire);
});

test('the button first, then the action: the action records that it is back and opens nothing', async () => {
  const hire = await out('C2');
  const collection = await job(COLLECTION, { rental: hire.rental });
  await hire.later(async () => {
    await hire.w.press(hire.rental, 'return', hire.booking);
    const prepared = await collection.review();
    assert.equal(prepared.review.lines[0]!.outcome, 'alreadyReturned');
    const done = await collection.confirm(prepared);
    assert.equal(done.opened, undefined);
  });
  await one(hire);
});

test('the button and the action at one moment: one return, one check', async () => {
  for (const code of ['C3', 'C4', 'C5']) {
    const hire = await out(code);
    const collection = await job(COLLECTION, { rental: hire.rental });
    await hire.later(async () => {
      const prepared = await collection.review();
      const settled = await Promise.allSettled([
        collection.confirm(prepared),
        hire.w.press(hire.rental, 'return', hire.booking),
      ]);
      assert.equal(
        settled.filter(({ status }) => status === 'fulfilled').length,
        1,
        'the unit came back once',
      );
    });
    await one(hire);
  }
});

test('two returns in one press open two checks, each about its own unit', async () => {
  const [a, b] = [await out('C6'), await out('C7')];
  const sweep = await job(SWEEP, { first: a.rental, second: b.rental });
  await a.later(async () => {
    const prepared = await sweep.review();
    assert.equal(prepared.review.lines.length, 2);
    const key = randomUUID();
    await sweep.confirm(prepared, key);
    await sweep.confirm(prepared, key);
  });
  await one(a);
  await one(b);
  assert.notEqual(
    (await a.w.named(a.w.CHECK, a.name))[0]!.recordId,
    (await b.w.named(b.w.CHECK, b.name))[0]!.recordId,
  );
});

test('after an exchange the check is about the unit that came back, not the one signed for', async () => {
  const hire = await stockedRental(await shared(), 'C9', 10, 2);
  const { w, make, later } = hire;
  const { world } = w;
  const other = (await make.unit('Loader C9 spare', {})).recordId;
  const collection = await job(COLLECTION, { rental: hire.rental });
  await later(async () => {
    const moved = await world.runtime.entry.run(manager, (view) =>
      world.runtime.operationGateway.previewUnitStock(
        view,
        op(EXCHANGE_UNIT),
        hire.rental,
        hire.booking.bookingId,
        COMPANY,
        other,
      ),
    );
    await world.invoke(EXCHANGE_UNIT, {
      recordId: hire.rental,
      expectedRevision: (await world.read(w.TYPES.rental, hire.rental))
        .revision,
      arguments: {
        bookingId: hire.booking.bookingId,
        bookingRevision: hire.booking.revision,
        replacementResourceId: other,
        reason: null,
        ...moved!.arguments,
      },
    });
    const prepared = await collection.review();
    assert.equal(
      prepared.review.lines[0]!.resourceRecordId,
      other,
      'the review names the unit signed for',
    );
    await collection.confirm(prepared);
  });
  const checks = await w.named(w.CHECK, hire.name);
  assert.equal(checks.length, 1);
  assert.equal(
    await linkOf(w, w.CHECK, checks[0]!.recordId, 'fleet_unit'),
    other,
  );
  assert.deepEqual(await hire.stock(), { [make.place]: 2 });
});

test('a check for the unit is open already: the action opens what the button opens, no more', async () => {
  const [button, action] = [await out('C10'), await out('C11')];
  const { w } = button;
  const about = async ({ unit }: Out) => {
    const rows = await w.world.list(`${NS}:query.${w.CHECK}_list`);
    const links = await Promise.all(
      rows.map(({ recordId }) => linkOf(w, w.CHECK, recordId, 'fleet_unit')),
    );
    return links.filter((link) => link === unit).length;
  };
  for (const { unit, name, rental, make } of [button, action])
    await w.world.create(
      w.CHECK,
      { name: `By hand ${name}`, currency: 'CAD' },
      {
        fleet_unit: unit,
        rental_order: rental,
        customer: make.customer,
        location: make.place,
      },
    );
  const collection = await job(COLLECTION, { rental: action.rental });
  await button.later(async () => {
    await w.press(button.rental, 'return', button.booking);
    const prepared = await collection.review();
    const key = randomUUID();
    await collection.confirm(prepared, key);
    await collection.confirm(prepared, key);
  });
  assert.equal(await about(button), 2);
  assert.equal(await about(action), 2);
  await one(button);
  await one(action);
});

test('who may not add the check reads it before the yes; taken away after it, the unit stays out', async () => {
  const hire = await out('C8');
  const { w, stock, away, later } = hire;
  const collection = await job(COLLECTION, { rental: hire.rental });
  await later(async () => {
    const prepared = await collection.review();
    for (const permission of [`${w.CHECK}_create`, `${w.CHECK}_lines_create`]) {
      const told = await w.without(permission, () => collection.review());
      assert.equal(told.grant, undefined, permission);
      assert.equal(told.review.lines[0]!.opening!.denied, true);
      const refused = await w.without(permission, () =>
        collection.confirm(prepared).then(
          () => 'recorded',
          (error: unknown) => (error as Error).message,
        ),
      );
      assert.match(refused, /^Done was not recorded, because /u);
      assert.deepEqual(await stock(), away, 'the unit came back alone');
      assert.equal((await w.named(w.CHECK, hire.name)).length, 0);
    }
    await collection.confirm(prepared);
  });
  await one(hire);
});
