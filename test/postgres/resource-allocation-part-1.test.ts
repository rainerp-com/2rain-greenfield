// postgres-suite: postgres-138 (estimate 305 s)
/**
 * CI-SPEED-1: part 1 of 4 of resource-allocation.test.ts, split by top-level
 * test with no test changed; the shared world is ../helpers/resource-allocation-suite.ts.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import pg from 'pg';
import { COMPANY, NS } from '../agent/agent-world.js';
import {
  PAIRS,
  commandIn,
  entity,
  field,
  fresh,
  holdIn,
  id,
  live,
  move,
} from '../helpers/resource-allocation-suite.js';

test('one block allocates an asset, a technician and a vehicle; a second confirmed allocation of a capacity-1 resource is refused', async () => {
  const w = await fresh('allocation-overlap');
  const admin = new pg.Pool({ connectionString: w.databaseUrl });
  try {
    // One engine and one set of rows: every pair lands in the same tables.
    const rows = new Set<string>();
    for (const pair of PAIRS) {
      const resource = await w.create(`custom_${pair.resource}`, {
        name: `${pair.resource} 1`,
        ...(pair.resource === 'technician' ? { skill: 'Electrical' } : {}),
      });
      const values = (name: string) => ({
        name,
        ...(pair.owner === 'work_order' ? { skill: 'Electrical' } : {}),
      });
      const first = await w.create(`custom_${pair.owner}`, values('First'));
      const second = await w.create(`custom_${pair.owner}`, values('Second'));
      const a = await holdIn(
        w,
        pair.owner,
        pair.role,
        first.recordId,
        resource.recordId,
        '09:00',
        '12:00',
      );
      assert.equal(a.state, 'hold', pair.owner);
      const confirmed = await commandIn(
        w,
        pair.owner,
        pair.role,
        'confirm',
        first.recordId,
        a,
      );
      assert.equal(confirmed.outcome, 'succeeded', pair.owner);
      // The overlapping second allocation of the same capacity-1 resource.
      await assert.rejects(
        holdIn(
          w,
          pair.owner,
          pair.role,
          second.recordId,
          resource.recordId,
          '11:00',
          '13:00',
        ),
        { message: 'booking.noLongerAvailable' },
        `${pair.owner}: an overlapping allocation of a capacity-1 ${pair.resource} was accepted`,
      );
      // Back to back is not an overlap.
      const next = await holdIn(
        w,
        pair.owner,
        pair.role,
        second.recordId,
        resource.recordId,
        '12:00',
        '13:00',
      );
      assert.equal(next.state, 'hold', pair.owner);
      const found = await admin.query<{ entity_id: string }>(
        `SELECT DISTINCT d.entity_id FROM platform.booking_commitments c
           JOIN platform.booking_resources d USING (tenant_id,environment_id,resource_key)
          WHERE d.record_id=$1`,
        [resource.recordId],
      );
      assert.deepEqual(
        found.rows.map((r) => r.entity_id),
        [entity(pair.resource)],
      );
      rows.add(entity(pair.resource));
    }
    assert.equal(rows.size, 3);
  } finally {
    await admin.end();
    await w.close();
  }
});

test("a technician is matched by skill, and another company's technician is never allocated", async () => {
  const w = await fresh('allocation-company');
  try {
    const plumber = await w.create('custom_technician', {
      name: 'Plumber',
      skill: 'Plumbing',
    });
    const order = await w.create('custom_work_order', {
      name: 'Rewire',
      skill: 'Electrical',
    });
    await assert.rejects(
      holdIn(
        w,
        'work_order',
        'technician',
        order.recordId,
        plumber.recordId,
        '09:00',
        '10:00',
      ),
      { message: 'booking.resourceIneligible' },
    );
    const otherCompany = randomUUID();
    const company = await w.invoke('legal_entity_create', {
      recordId: otherCompany,
      values: {
        [`${NS}:field.legal_entity_code`]: 'RA-B',
        [`${NS}:field.legal_entity_name`]: 'Second company',
        [`${NS}:field.legal_entity_is_default`]: false,
        [`${NS}:field.legal_entity_status`]: `${NS}:option.legal_entity_status_active`,
      },
    });
    assert.equal(company.outcome, 'succeeded', JSON.stringify(company));
    const foreignId = randomUUID();
    const foreign = await w.invoke('custom_technician_create', {
      recordId: foreignId,
      legalEntityId: otherCompany,
      values: {
        [field('technician', 'name')]: 'Electrician B',
        [field('technician', 'skill')]: 'Electrical',
      },
      relations: {},
    });
    assert.equal(foreign.outcome, 'succeeded', JSON.stringify(foreign));
    assert.notEqual(otherCompany, COMPANY);
    await assert.rejects(
      holdIn(
        w,
        'work_order',
        'technician',
        order.recordId,
        foreignId,
        '09:00',
        '10:00',
      ),
      { message: 'booking.endpointUnavailable' },
      "another company's technician was allocated",
    );
  } finally {
    await w.close();
  }
});

test('a work order cannot be cancelled while it holds a technician; once given back it cancels', async () => {
  const w = await fresh('allocation-release');
  const admin = new pg.Pool({ connectionString: w.databaseUrl });
  try {
    const tech = await w.create('custom_technician', {
      name: 'Sam',
      skill: 'Electrical',
    });
    const order = await w.create('custom_work_order', {
      name: 'Rewire',
      skill: 'Electrical',
    });
    const held = await holdIn(
      w,
      'work_order',
      'technician',
      order.recordId,
      tech.recordId,
      '09:00',
      '12:00',
    );
    const confirmed = await commandIn(
      w,
      'work_order',
      'technician',
      'confirm',
      order.recordId,
      held,
    );
    assert.equal(confirmed.outcome, 'succeeded');
    await assert.rejects(
      move(w, order.recordId, 'cancel'),
      (error: unknown) =>
        /Cancel or return the booking/u.test(String(error)) ||
        /MODULE_OPERATION_PRECONDITION_REFUSED/u.test(
          JSON.stringify(error, Object.getOwnPropertyNames(error as object)),
        ),
      'a work order was cancelled while keeping its technician',
    );
    // Nothing moved: still Open, still one live allocation.
    const state = id('derived_state_field.machine.custom_work_order');
    assert.equal(
      (await w.read('custom_work_order', order.recordId)).values[state],
      id('state.custom_work_order_open'),
    );
    assert.equal(await live(admin, order.recordId), 1);
    const cancelled = await commandIn(
      w,
      'work_order',
      'technician',
      'cancel',
      order.recordId,
      { bookingId: held.bookingId, revision: 2 },
    );
    assert.equal(cancelled.outcome, 'succeeded');
    assert.equal(
      (await move(w, order.recordId, 'cancel')).outcome,
      'succeeded',
    );
    assert.equal(
      (await w.read('custom_work_order', order.recordId)).values[state],
      id('state.custom_work_order_cancelled'),
    );
    assert.equal(await live(admin, order.recordId), 0);
    // Outside Open the technician cannot be held again (the state limit).
    await assert.rejects(
      holdIn(
        w,
        'work_order',
        'technician',
        order.recordId,
        tech.recordId,
        '13:00',
        '14:00',
      ),
      { message: 'booking.ownerStateNotAllowed' },
    );
  } finally {
    await admin.end();
    await w.close();
  }
});
