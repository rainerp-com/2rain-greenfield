// postgres-suite: postgres-27 (estimate 95 s)
import assert from 'node:assert/strict';
import test, { before, after } from 'node:test';
import { worldOver } from '../agent/agent-world.js';
import {
  withArchivedCustomizationRuntime,
  archivedRuntimeRead,
  assertArchivedTenantEnvelope,
} from '../helpers/archived-customization-runtime.js';
import { randomUUID } from 'node:crypto';
import {
  withDispatchDay,
  manager,
  type DispatchFixture,
} from '../helpers/dispatch-journey.js';
import { businesses, id } from '../helpers/dispatch-definition.js';

// The history below lives in one disposable database. Each case restores any
// live state another case reads, and the paging fixture uses its own day.
const ready = Promise.withResolvers<DispatchFixture>();
const close = Promise.withResolvers<void>();
let fixtureLifetime: Promise<void>;
before(async () => {
  fixtureLifetime = withDispatchDay(businesses[0]!, async (f) => {
    ready.resolve(f);
    await close.promise;
  });
  await Promise.race([ready.promise, fixtureLifetime]);
});
after(async () => {
  close.resolve();
  await fixtureLifetime;
});
async function useDiary(run: (f: DispatchFixture) => Promise<void>) {
  await run(await ready.promise);
}
test('a readable job with only booking detail denied yields one anonymous busy interval', async () => {
  await useDiary(async ({ window, definition, admin, owner, bookings }) => {
    assert.ok(
      (await window()).segments.some(
        (s) => s.kind === 'booking' && s.ownerId === owner.recordId,
      ),
    );
    const hidden = await admin.query(
      'UPDATE platform.current_policy_permission_grants SET revoked_at=now() WHERE permission_id=$1 AND revoked_at IS NULL RETURNING role_id',
      [id('permission', definition.job + '_booking_detail')],
    );
    assert.ok(hidden.rowCount);
    const result = await window();
    assert.equal(result.segments.length, 1);
    assert.equal(
      result.segments[0]?.kind,
      'busy',
      'an otherwise readable job leaked denied booking detail',
    );
    assert.ok(
      !JSON.stringify(result).includes(owner.recordId) &&
        !JSON.stringify(result).includes(bookings[0]!),
    );
    await admin.query(
      'UPDATE platform.current_policy_permission_grants SET revoked_at=NULL WHERE permission_id=$1 AND role_id=ANY($2::uuid[])',
      [
        id('permission', definition.job + '_booking_detail'),
        hidden.rows.map((r) => r.role_id),
      ],
    );
  });
});
test('a job read revoked independently of booking detail yields anonymous occupancy', async () => {
  await useDiary(async ({ window, definition, admin }) => {
    const permission = id('permission', definition.job + '_read');
    const result = await admin.query<{ role_id: string }>(
      'UPDATE platform.current_policy_permission_grants SET revoked_at=now() WHERE permission_id=$1 AND revoked_at IS NULL RETURNING role_id',
      [permission],
    );
    assert.ok(result.rowCount);
    try {
      assert.equal(
        (await window()).segments[0]?.kind,
        'busy',
        'booking detail bypassed the separate job read grant',
      );
    } finally {
      await admin.query(
        'UPDATE platform.current_policy_permission_grants SET revoked_at=NULL WHERE permission_id=$1 AND role_id=ANY($2::uuid[])',
        [permission, result.rows.map((r) => r.role_id)],
      );
    }
  });
});
test('the diary includes unselected slots and keeps the half-open end', async () => {
  await useDiary(async ({ window, definition }) => {
    const result = await window({ slots: [definition.sources[1]!.slotId] });
    assert.equal(
      result.segments[0]?.kind,
      'busy',
      'unselected slots erased occupied time',
    );
    const tomorrow = await window({ date: '2030-11-04' });
    assert.deepEqual(tomorrow.segments, []);
  });
});

test('equal resource UUIDs retain their typed booking identities before job filters', async () => {
  await useDiary(async ({ window, ids, bookings, definition }) => {
    for (const index of [0, 2, 3]) {
      assert.equal(ids[index], ids[0]);
      const result = await window({}, index);
      assert.deepEqual(
        result.segments.map((s) =>
          s.kind === 'booking' ? s.bookingId : s.kind,
        ),
        [bookings[index]],
        'the diary mixed records with the same UUID from another resource type',
      );
    }
    const filtered = await window({
      filters: {
        [definition.desk.calendarResourceRows.body.title.fieldId]: 'Other job',
      },
    });
    assert.equal(
      filtered.segments[0]?.kind,
      'busy',
      'a job display filter erased occupied time',
    );
  });
});

test('another company owns the readable job on the shared diary', async () => {
  await useDiary(
    async ({ app, databaseUrl, definition, window, ids, owner }) => {
      const world = worldOver(
        app.runtime,
        'booking-serving',
        databaseUrl,
        'booking-serving',
      );
      const companyB = randomUUID(),
        foreign = randomUUID(),
        index = 2,
        job = definition.job;
      const company = await world.invoke('legal_entity_create', {
        recordId: companyB,
        relations: {},
        values: {
          [id('field', 'legal_entity_code')]: 'SOUTH',
          [id('field', 'legal_entity_name')]: 'South',
          [id('field', 'legal_entity_status')]: id(
            'option',
            'legal_entity_status_active',
          ),
          [id('field', 'legal_entity_is_default')]: false,
        },
      });
      assert.equal(company.outcome, 'succeeded', JSON.stringify(company));
      const created = await world.invoke(job + '_create', {
        recordId: foreign,
        legalEntityId: companyB,
        values: { [id('field', job + '_name')]: 'Private B repair' },
        relations: { [id('relation', job + '_station')]: ids[0]! },
      });
      assert.ok(created.readBack, JSON.stringify(created));
      const hold = await world.invoke(job + '_hold_' + index, {
        recordId: foreign,
        expectedRevision: created.readBack.revision,
        arguments: {
          resourceId: ids[index]!,
          quantity: '1',
          interval: {
            kind: 'time',
            start: '2030-11-03T07:00',
            end: '2030-11-03T08:00',
          },
        },
      });
      const held = hold.capabilityResult as {
        bookingId: string;
        revision: number;
      };
      assert.ok(held?.bookingId, JSON.stringify(hold));
      const confirm = await world.invoke(job + '_confirm_' + index, {
        recordId: foreign,
        expectedRevision: created.readBack.revision,
        arguments: {
          bookingId: held.bookingId,
          bookingRevision: held.revision,
        },
      });
      assert.equal(confirm.outcome, 'succeeded', JSON.stringify(confirm));
      const result = await window({}, index);
      assert.equal(result.segments.length, 2);
      assert.ok(
        result.segments.some(
          (s) => s.kind === 'booking' && s.ownerId === owner.recordId,
        ),
      );
      assert.equal(
        result.segments[1]?.kind,
        'busy',
        'a foreign company job was disclosed on the shared diary',
      );
      for (const secret of [
        foreign,
        companyB,
        held.bookingId,
        'Private B repair',
      ])
        assert.ok(!JSON.stringify(result).includes(secret));
    },
  );
});

test('anonymous intervals coalesce before a 101-segment continuation', async () => {
  await useDiary(async ({ admin, bookings, window }) => {
    // Persist completed history interleaved with adjacent, independently occupied slots.
    // One hundred permitted historical segments precede two touching anonymous uses.
    await admin.query(
      `INSERT INTO platform.booking_commitments
      SELECT copy.* FROM platform.booking_commitments b CROSS JOIN generate_series(0,101) i
      CROSS JOIN LATERAL (SELECT tstzrange('2030-11-08 08:00Z'::timestamptz+i*interval '1 minute',
        '2030-11-08 08:01Z'::timestamptz+i*interval '1 minute','[)') AS span) w
      CROSS JOIN LATERAL jsonb_populate_record(NULL::platform.booking_commitments,to_jsonb(b)||jsonb_build_object(
        'booking_id',gen_random_uuid(),'state',CASE WHEN i<100 THEN 'completed' ELSE 'confirmed' END,
        'slot_id',CASE WHEN i<100 THEN b.slot_id ELSE 'historical-slot-'||i END,
        'agreed_interval',span,'occupied_interval',span)) copy WHERE b.booking_id=$1`,
      [bookings[0]],
    );
    const first = await window({ date: '2030-11-08' });
    assert.equal(first.segments.length, 100);
    assert.ok(first.cursor);
    const continued = await window({
      date: '2030-11-08',
      cursor: first.cursor,
    });
    assert.equal(continued.restart, false);
    assert.equal(continued.cursor, null);
    assert.equal(
      continued.segments.length,
      1,
      'a page boundary revealed two touching hidden commitments',
    );
    const busy = continued.segments[0]!;
    assert.equal(busy.kind, 'busy');
    assert.equal(Date.parse(busy.end) - Date.parse(busy.start), 120000);
    const changed = await window({
      date: '2030-11-08',
      cursor: first.cursor,
      filters: { unknown: 'x' },
    }).catch(() => null);
    assert.ok(!changed || changed.restart);
  });
});

test('hold deadline equality releases occupancy and overdue possession reaches tomorrow', async () => {
  await useDiary(async ({ admin, bookings, window, definition }) => {
    await admin.query(
      `UPDATE platform.booking_resources SET decision_floor='2030-11-03 06:30Z'
      WHERE resource_key=(SELECT resource_key FROM platform.booking_commitments WHERE booking_id=$1)`,
      [bookings[0]],
    );
    await admin.query(
      "UPDATE platform.booking_commitments SET state='hold',deadline='2030-11-03 06:30Z' WHERE booking_id=$1",
      [bookings[0]],
    );
    assert.equal(
      (await window()).segments.length,
      0,
      'a hold at its deadline still occupied the diary',
    );
    await admin.query(
      "UPDATE platform.booking_commitments SET state='inUse',fulfilment_mode='tracked',out_quantity=quantity WHERE booking_id=$1",
      [bookings[0]],
    );
    const next = await window({
      date: '2030-11-04',
      slots: [definition.sources[1]!.slotId],
    });
    assert.equal(
      (await window({}, 2)).readInstant,
      next.readInstant,
      'typed diaries disagreed about the page read instant',
    );
    assert.equal(
      next.segments[0]?.kind,
      'busy',
      'overdue possession disappeared on the following day',
    );
    assert.equal(Date.parse(next.segments[0]!.end), Date.parse(next.end));
    await admin.query(
      "UPDATE platform.booking_commitments SET state='confirmed',fulfilment_mode='scheduled',out_quantity=NULL WHERE booking_id=$1",
      [bookings[0]],
    );
    await admin.query(
      "UPDATE platform.booking_resources SET decision_floor='-infinity' WHERE resource_key=(SELECT resource_key FROM platform.booking_commitments WHERE booking_id=$1)",
      [bookings[0]],
    );
  });
});

test('the company spring day contains the overnight job and skips the nonexistent local hour', async () => {
  await useDiary(async ({ admin, bookings, window, url }) => {
    await admin.query(
      `UPDATE platform.booking_commitments SET agreed_interval=tstzrange('2030-03-10 04:30Z','2030-03-10 07:30Z'),
      occupied_interval=tstzrange('2030-03-10 04:30Z','2030-03-10 07:30Z') WHERE booking_id=$1`,
      [bookings[0]],
    );
    const result = await window({ date: '2030-03-10' });
    assert.equal(
      Date.parse(result.end) - Date.parse(result.start),
      23 * 3600000,
      'spring day ignored the working company time zone',
    );
    assert.equal(result.segments.length, 1);
    url.searchParams.set('date', '2030-03-10');
    const html = await (await fetch(url, { headers: manager })).text();
    assert.match(html, /23:30 GMT-5/u);
    assert.match(html, /03:30 GMT-4/u);
  });
});

const quoted = (value: string) => '"' + value.replaceAll('"', '""') + '"';
async function storedEntity(admin: DispatchFixture['admin'], entity: string) {
  const { rows } = await admin.query<{
    spec: {
      physicalTableName: string;
      columns: { canonicalFieldId: string; physicalName: string }[];
    };
  }>(
    `
    SELECT spec FROM platform.active_release_pointers p CROSS JOIN LATERAL
      jsonb_array_elements(north_star_internal.booking_projection(tenant_id,environment_id,release_id,'storageTargetPayload')->'entities') spec
    WHERE spec->>'entityId'=$1`,
    [entity],
  );
  assert.ok(rows[0]);
  return rows[0].spec;
}
test('an empty resource row observes the declared resource block and an unassigned class promise', async () => {
  await useDiary(
    async ({ app, databaseUrl, admin, definition, window, ids, bookings }) => {
      const source = definition.sources[0]!,
        spec = await storedEntity(admin, source.resourceEntityId);
      const condition = spec.columns.find(
        (c) =>
          c.canonicalFieldId ===
          id('field', definition.types[0] + '_condition'),
      )!;
      const update =
        'UPDATE north_star_module.' +
        quoted(spec.physicalTableName) +
        ' SET ' +
        quoted(condition.physicalName) +
        '=$2 WHERE record_id=$1';
      await admin.query(update, [
        ids[0],
        id('option', definition.types[0] + '_condition_offline'),
      ]);
      const blocked = await window({ date: '2030-11-04' });
      assert.deepEqual(blocked.segments, []);
      assert.equal(
        blocked.resources[0]?.capacity,
        'blocked',
        'an empty blocked unit lost its unavailable status',
      );
      await admin.query(update, [
        ids[0],
        id('option', definition.types[0] + '_condition_ready'),
      ]);
      const classKey = randomUUID(),
        classRecord = randomUUID(),
        type = definition.types[0]!;
      const world = worldOver(
        app.runtime,
        'booking-serving',
        databaseUrl,
        'booking-serving',
      );
      const created = await world.invoke(type + '_create', {
        recordId: classRecord,
        relations: {},
        values: {
          [id('field', type + '_name')]: 'Unassigned promise class',
          [id('field', type + '_condition')]: id(
            'option',
            type + '_condition_ready',
          ),
        },
      });
      assert.equal(created.outcome, 'succeeded', JSON.stringify(created));
      await admin.query(
        `INSERT INTO platform.booking_resources(tenant_id,environment_id,resource_key,entity_id,company_id,record_id,kind,unit,quantity_scale,class_member_entity)
      SELECT tenant_id,environment_id,$2,entity_id,company_id,$3::uuid,'class',unit,0,entity_id FROM platform.booking_resources
      WHERE resource_key=(SELECT resource_key FROM platform.booking_commitments WHERE booking_id=$1)`,
        [bookings[0], classKey, classRecord],
      );
      await admin.query(
        `INSERT INTO platform.booking_class_member_rows(tenant_id,environment_id,unit_key,class_key,added_revision)
      SELECT tenant_id,environment_id,resource_key,$2,1 FROM platform.booking_commitments WHERE booking_id=$1`,
        [bookings[0], classKey],
      );
      await admin.query(
        `INSERT INTO platform.booking_commitments SELECT copy.* FROM platform.booking_commitments b CROSS JOIN LATERAL
      jsonb_populate_record(NULL::platform.booking_commitments,to_jsonb(b)||jsonb_build_object('booking_id',gen_random_uuid(),'kind','class',
      'resource_key',$2::uuid,'requested_resource_key',$2::uuid,'assigned_unit_key',NULL,'slot_id','class-promise','short_places',0,
      'agreed_interval',tstzrange('2030-11-04 12:00Z','2030-11-04 13:00Z'),'occupied_interval',tstzrange('2030-11-04 12:00Z','2030-11-04 13:00Z'))) copy
      WHERE b.booking_id=$1`,
        [bookings[0], classKey],
      );
      const promised = await window({ date: '2030-11-04' });
      assert.deepEqual(promised.segments, []);
      assert.equal(
        promised.resources[0]?.capacity,
        'unavailable',
        'an empty unit ignored unassigned class demand',
      );
    },
  );
});

test('the preceding binary preserves the ordinary envelope and refuses the opt-in dispatch release', async () => {
  await useDiary(async ({ app, databaseUrl }) => {
    await withArchivedCustomizationRuntime(
      'aee8e3f216b12cf2fe289d0fc78549f6dec518f8',
      async (run) => {
        await assertArchivedTenantEnvelope(run);
        const refused = await archivedRuntimeRead(run, {
          databaseUrl,
          identity: app.runtime.identity,
        });
        assert.equal(refused.code, 'UNSUPPORTED_RUNTIME_CAPABILITY');
        assert.match(
          refused.message ?? '',
          /(surface-manifest requires version 77|query-catalog requires version 13)/u,
        );
      },
    );
  });
});
