// postgres-suite: postgres-388 (estimate 262 s)
/**
 * CI-SPEED-1: part 2 of 4 of resource-allocation.test.ts, split by top-level
 * test with no test changed; the shared world is ../helpers/resource-allocation-suite.ts.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import pg from 'pg';
import { COMPANY } from '../agent/agent-world.js';
import {
  parsePinnedOperationCatalog,
  type RegisteredOperationDefinition,
} from '../../packages/runtime/src/semantic-operation-gateway.js';
import {
  CANCELLED,
  OPEN,
  STATE_FIELD,
  WRITERS,
  commandIn,
  confirmedOrder,
  day,
  entity,
  fresh,
  holdOn,
  id,
  interval,
  live,
  ownerTable,
  refusedRelease,
  settle,
  viewOf,
  waiters,
} from '../helpers/resource-allocation-suite.js';

test('every writer of the work order state, and archive, is refused while the technician is live; once given back each goes through', async () => {
  const w = await fresh('allocation-writers');
  const admin = new pg.Pool({ connectionString: w.databaseUrl });
  try {
    const { order, booking } = await confirmedOrder(w);
    const view = await viewOf(w);
    const cancel = parsePinnedOperationCatalog(
      view.projections.operation.payload,
    ).find(
      (o) => o.operationId === id('operation.custom_work_order_action_cancel'),
    )!;
    assert.equal(cancel.effect.kind, 'transitionStateEffect');
    const move = {
      entityId: entity('work_order'),
      stateFieldId: STATE_FIELD,
      fromStateId: OPEN,
      toStateId: CANCELLED,
      recordId: order.recordId,
      legalEntityId: COMPANY,
    };
    const writers: [string, RegisteredOperationDefinition][] = [
      ['a person moving it (module-runtime-interpreter.ts)', cancel],
      ...WRITERS.map(
        (name, i) =>
          [
            name,
            {
              ...cancel,
              operationId: id(`operation.release_probe_${i}`),
              effect: {
                kind: 'registeredCapabilityEffect',
                capability: { targetId: `northstar.probe:capability.${i}` },
                moves: [move],
              },
            } as unknown as RegisteredOperationDefinition,
          ] as [string, RegisteredOperationDefinition],
      ),
    ];
    const { rows } = await admin.query<{ t: string; e: string }>(
      `SELECT tenant_id::text AS t, environment_id::text AS e FROM platform.booking_owner_cursors WHERE record_id=$1`,
      [order.recordId],
    );
    // Loaded after the runtime (its module and the interpreter import each other).
    const { assertRecordStateMove } =
      await import('../../packages/postgres-provider/src/record-state-move.js');
    const asWriter = async (writer: RegisteredOperationDefinition) => {
      const client = await admin.connect();
      try {
        await client.query('BEGIN ISOLATION LEVEL READ COMMITTED');
        await client.query(
          `SELECT set_config('north_star.tenant_id',$1,true), set_config('north_star.environment_id',$2,true)`,
          [rows[0]!.t, rows[0]!.e],
        );
        await assertRecordStateMove(client, view, writer, move);
      } finally {
        await client.query('ROLLBACK');
        client.release();
      }
    };
    for (const [name, writer] of writers)
      await assert.rejects(
        asWriter(writer),
        refusedRelease,
        `${name} moved a work order out of Open while its technician was live`,
      );
    // Archive, through the runtime: refused by the archive writer's own check
    // (require_record_archivable, 0088: any live booking), nothing changed.
    const archive = await settle(
      w.invoke('custom_work_order_archive', {
        recordId: order.recordId,
        expectedRevision: (await w.read('custom_work_order', order.recordId))
          .revision,
      }),
    );
    // HIRE-RIGHT-1 (claim 6): in words, with the way out.
    const refused = (archive.ok ? {} : archive.error) as {
      code?: string;
      message?: string;
    };
    assert.deepEqual(
      [refused.code, refused.message],
      [
        'MODULE_ARCHIVE_BOOKED',
        'This record still has a booking. Cancel the booking first, then archive the record. Nothing was changed.',
      ],
      'a work order was archived while keeping its technician',
    );
    assert.equal(await live(admin, order.recordId), 1);
    assert.equal(
      (await w.read('custom_work_order', order.recordId)).values[STATE_FIELD],
      OPEN,
    );
    // Given back: every writer's check passes, and archive goes through.
    assert.equal(
      (
        await commandIn(
          w,
          'work_order',
          'technician',
          'cancel',
          order.recordId,
          booking,
        )
      ).outcome,
      'succeeded',
    );
    for (const [, writer] of writers) await asWriter(writer);
    const archived = await w.invoke('custom_work_order_archive', {
      recordId: order.recordId,
      expectedRevision: (await w.read('custom_work_order', order.recordId))
        .revision,
    });
    assert.equal(archived.outcome, 'succeeded', JSON.stringify(archived));
  } finally {
    await admin.end();
    await w.close();
  }
});

test('a Hold and a Cancel racing on the same work order: in either order the work order never ends Cancelled with a live technician', async () => {
  const w = await fresh('allocation-race');
  const admin = new pg.Pool({ connectionString: w.databaseUrl });
  try {
    const tech = await w.create('custom_technician', {
      name: 'Sam',
      skill: 'Electrical',
    });
    for (const first of ['hold', 'cancel'] as const) {
      const order = await w.create('custom_work_order', {
        name: `Race ${first}`,
        skill: 'Electrical',
      });
      const table = await ownerTable(admin, order.recordId);
      const revision = (await w.read('custom_work_order', order.recordId))
        .revision;
      const hold = () =>
        w.invoke('custom_work_order_technician_hold', {
          recordId: order.recordId,
          expectedRevision: revision,
          arguments: {
            resourceId: tech.recordId,
            quantity: '1',
            interval: interval(
              first === 'hold' ? '09:00' : '13:00',
              first === 'hold' ? '10:00' : '14:00',
            ),
          },
        });
      const cancel = () =>
        w.invoke('custom_work_order_action_cancel', {
          recordId: order.recordId,
          expectedRevision: revision,
        });
      // A third session holds the work order's row; both requests queue behind
      // it in a known order, and run as soon as it lets go.
      const gate = await admin.connect();
      try {
        await gate.query('BEGIN');
        await gate.query(
          `SELECT 1 FROM north_star_module.${JSON.stringify(table)} WHERE record_id=$1 FOR UPDATE`,
          [order.recordId],
        );
        const a = settle(first === 'hold' ? hold() : cancel());
        await waiters(admin, w.databaseName, 1);
        const b = settle(first === 'hold' ? cancel() : hold());
        await waiters(admin, w.databaseName, 2);
        await gate.query('COMMIT');
        const [x, y] = await Promise.all([a, b]);
        const [held, moved] = first === 'hold' ? [x, y] : [y, x];
        const ok = (r: Awaited<ReturnType<typeof settle>>) =>
          r.ok && (r.value as { outcome?: string }).outcome === 'succeeded';
        const state = (await w.read('custom_work_order', order.recordId))
          .values[STATE_FIELD];
        const n = await live(admin, order.recordId);
        assert.ok(
          !(state === CANCELLED && n > 0),
          `${first} first: the work order is Cancelled with ${n} live technician booking(s)`,
        );
        // Whoever took the row first wins; the other is refused.
        if (first === 'hold') {
          assert.ok(
            ok(held),
            `hold first: ${JSON.stringify(held).slice(0, 400)}`,
          );
          assert.ok(!ok(moved), 'hold first: the cancel went through');
          // Refused by the release check itself (the Hold leaves the work
          // order's revision alone), not by a stale revision.
          assert.equal(
            moved.ok
              ? null
              : (moved.error as { details?: { reason?: string } }).details
                  ?.reason,
            'bookingReleaseRequired',
          );
          assert.deepEqual([state, n], [OPEN, 1]);
        } else {
          assert.ok(
            ok(moved),
            `cancel first: ${JSON.stringify(moved).slice(0, 400)}`,
          );
          assert.ok(!ok(held), 'cancel first: the hold went through');
          assert.deepEqual([state, n], [CANCELLED, 0]);
        }
      } finally {
        await gate.query('ROLLBACK').catch(() => undefined);
        gate.release();
      }
    }
  } finally {
    await admin.end();
    await w.close();
  }
});

test('a Cancel running under REPEATABLE READ while a Hold commits ahead of it is refused, never answered from a stale snapshot', async (t) => {
  // Only the Cancel's transaction opens at REPEATABLE READ (the runtime opens
  // plain BEGIN, READ COMMITTED by default); its snapshot predates the Hold.
  const query = pg.Client.prototype.query;
  let repeatable = false;
  t.mock.method(
    pg.Client.prototype,
    'query',
    function (this: pg.Client, ...args: unknown[]) {
      if (repeatable && args[0] === 'BEGIN')
        args[0] = 'BEGIN ISOLATION LEVEL REPEATABLE READ';
      return Reflect.apply(query, this, args);
    },
  );
  const w = await fresh('allocation-isolation');
  const admin = new pg.Pool({ connectionString: w.databaseUrl });
  try {
    const tech = await w.create('custom_technician', {
      name: 'Sam',
      skill: 'Electrical',
    });
    const order = await w.create('custom_work_order', {
      name: 'Stale',
      skill: 'Electrical',
    });
    const table = await ownerTable(admin, order.recordId);
    const revision = (await w.read('custom_work_order', order.recordId))
      .revision;
    const gate = await admin.connect();
    try {
      await gate.query('BEGIN');
      await gate.query(
        `SELECT 1 FROM north_star_module.${JSON.stringify(table)} WHERE record_id=$1 FOR UPDATE`,
        [order.recordId],
      );
      const held = settle(
        w.invoke('custom_work_order_technician_hold', {
          recordId: order.recordId,
          expectedRevision: revision,
          arguments: {
            resourceId: tech.recordId,
            quantity: '1',
            interval: interval('09:00', '10:00'),
          },
        }),
      );
      await waiters(admin, w.databaseName, 1);
      repeatable = true;
      const moved = settle(
        w.invoke('custom_work_order_action_cancel', {
          recordId: order.recordId,
          expectedRevision: revision,
        }),
      );
      await waiters(admin, w.databaseName, 2);
      repeatable = false;
      await gate.query('COMMIT');
      const [h, m] = await Promise.all([held, moved]);
      assert.ok(
        h.ok && (h.value as { outcome?: string }).outcome === 'succeeded',
        JSON.stringify(h).slice(0, 400),
      );
      const state = (await w.read('custom_work_order', order.recordId)).values[
        STATE_FIELD
      ];
      const n = await live(admin, order.recordId);
      assert.ok(
        !(state === CANCELLED && n > 0),
        `a stale snapshot let the work order be cancelled with ${n} live technician booking(s)`,
      );
      assert.deepEqual([state, n], [OPEN, 1]);
      // booking.releaseNeedsReadCommitted (a database refusal, P0001).
      assert.equal(
        m.ok
          ? null
          : (m.error as { providerMetadata?: { sqlstate?: string } })
              .providerMetadata?.sqlstate,
        'P0001',
      );
    } finally {
      repeatable = false;
      await gate.query('ROLLBACK').catch(() => undefined);
      gate.release();
    }
  } finally {
    await admin.end();
    await w.close();
  }
});

test('a technician is allocated only inside working hours on working days, and never on a day off', async () => {
  const w = await fresh('allocation-calendar');
  try {
    const sam = await w.create('custom_technician', {
      name: 'Sam',
      skill: 'Electrical',
    });
    const kim = await w.create('custom_technician', {
      name: 'Kim',
      skill: 'Electrical',
    });
    const order = () =>
      w.create('custom_work_order', { name: 'Job', skill: 'Electrical' });
    const hold = 'custom_work_order_technician_hold';
    const on = 'work_order' as const;
    // 07:00 is before working hours; Saturday is not a working day.
    await assert.rejects(
      holdOn(
        w,
        on,
        hold,
        (await order()).recordId,
        sam.recordId,
        day,
        '07:00',
        '09:00',
      ),
      { message: 'booking.outsideWorkingCalendar' },
      'a technician was allocated outside the working calendar',
    );
    await assert.rejects(
      holdOn(
        w,
        on,
        hold,
        (await order()).recordId,
        sam.recordId,
        '2031-05-10',
        '09:00',
        '10:00',
      ),
      { message: 'booking.outsideWorkingCalendar' },
      'a technician was allocated on a day that is not a working day',
    );
    // A day off, kept as an owner-built record linking the technician.
    await w.create(
      'custom_time_off',
      { name: 'Leave', from: day, to: day },
      { technician: sam.recordId },
    );
    await assert.rejects(
      holdOn(
        w,
        on,
        hold,
        (await order()).recordId,
        sam.recordId,
        day,
        '09:00',
        '10:00',
      ),
      { message: 'booking.resourceTimeOff' },
      'a technician was allocated on a day off',
    );
    // Inside the calendar, on another technician (no day off), it is held.
    const held = await holdOn(
      w,
      on,
      hold,
      (await order()).recordId,
      kim.recordId,
      day,
      '08:00',
      '17:00',
    );
    assert.equal(held.state, 'hold');
    // The next working day, Sam works again.
    const next = await holdOn(
      w,
      on,
      hold,
      (await order()).recordId,
      sam.recordId,
      '2031-05-07',
      '09:00',
      '10:00',
    );
    assert.equal(next.state, 'hold');
  } finally {
    await w.close();
  }
});
