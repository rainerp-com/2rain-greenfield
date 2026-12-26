// postgres-suite: postgres-543 (estimate 248 s)
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import test, { before, after } from 'node:test';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import { requireCommit } from '../helpers/archived-commit.js';
import { withoutCapabilityMoves } from '../helpers/without-capability-moves.js';
import { singleTransitionApplication } from '../helpers/application-before-stock-count-workflow.js';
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
import {
  businesses,
  dispatchDefinition,
  dispatchRelease,
  id,
} from '../helpers/dispatch-definition.js';
import { withBookingApplication } from '../helpers/booking-release.js';
import {
  SemanticQueryGateway,
  SEMANTIC_QUERY_REQUEST_VERSION,
} from '../../packages/runtime/src/semantic-query-gateway.js';
import { BOOKING_WINDOW_QUERY_READER } from '../../packages/canonical-model/src/booking.js';
import { BOOKING_TIMELINE_READER } from '../../packages/canonical-model/src/resource-timeline.js';
import type { TimelinePageInput } from '../../packages/canonical-model/src/resource-window.js';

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

async function createCompany(
  world: ReturnType<typeof worldOver>,
  companyId: string,
  code: string,
) {
  const company = await world.invoke('legal_entity_create', {
    recordId: companyId,
    relations: {},
    values: {
      [id('field', 'legal_entity_code')]: code,
      [id('field', 'legal_entity_name')]: code,
      [id('field', 'legal_entity_status')]: id(
        'option',
        'legal_entity_status_active',
      ),
      [id('field', 'legal_entity_is_default')]: false,
    },
  });
  assert.equal(company.outcome, 'succeeded', JSON.stringify(company));
}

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
      await createCompany(world, companyB, 'SOUTH');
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
            start: '2030-11-03T19:00',
            end: '2030-11-03T20:00',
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
  // Keep the predecessor witness on a recorded base below the archived
  // reader so an unrelated operation floor cannot mask which dispatch reader
  // refuses the release. X30 merge: the reviewed X17 base (7e710c645) still
  // declares the retired legacy purchase-order approval types, which today's
  // compiler refuses; X30's last commit before it took main past b3b23c0cc
  // retires them, and its own declared approval readers are stripped.
  // Its recorded compiled bytes carry X30's pre-merge rung numbers, so the
  // base is compiled here, directly after the retained bootstrap.
  const dispatchBase = '811eae34899da46a9e39ed32356fd673abde336a';
  requireCommit(dispatchBase);
  const base = withoutCapabilityMoves(
    JSON.parse(
      execFileSync(
        'git',
        ['show', `${dispatchBase}:apps/web/release/app.authored.json`],
        { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 },
      ),
    ) as Record<string, unknown>,
  );
  const { authored } = dispatchDefinition(businesses[0]!, base);
  const release = dispatchRelease(
    authored,
    singleTransitionApplication(base).release,
  );
  await withBookingApplication(release, async ({ app, databaseUrl }) => {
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
          new RegExp(
            `(?:surface-manifest requires version ${String(BOOKING_TIMELINE_READER)}|query-catalog requires version ${String(BOOKING_WINDOW_QUERY_READER)}) and this runtime supports `,
            'u',
          ),
        );
      },
    );
  });
});

async function directTimeline(
  f: DispatchFixture,
  overrides: Partial<TimelinePageInput> = {},
  surface = f.definition.desk,
) {
  return f.app.runtime.entry.run({ headers: manager }, async (view) => {
    const { body, revisionId } = surface.calendarResourceRows;
    const result = await f.app.runtime.queryGateway.invoke(view, {
      schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
      queryId: body.listQuery.queryId,
      arguments: {
        [id('parameter', f.definition.job + '_list_legal_entity_scope')]:
          COMPANY,
        timelinePage: {
          company: COMPANY,
          date: '2030-11-03',
          days: 1,
          filters: {},
          surfaceId: surface.surfaceId,
          revisionId,
          ...overrides,
        },
      },
    });
    assert.ok(result.timelinePage, JSON.stringify(result));
    return result.timelinePage;
  });
}

test('equal resource IDs in two companies have independent diaries and block status', async () => {
  await useDiary(
    async ({ admin, app, databaseUrl, definition, bookings, ids, window }) => {
      const world = worldOver(
        app.runtime,
        'booking-serving',
        databaseUrl,
        'booking-serving',
      );
      const south = randomUUID(),
        key = randomUUID(),
        i = businesses[0]!.poolSlot!,
        type = definition.types[2]!;
      assert.ok(definition.poolBooking);
      await createCompany(world, south, 'DIARY-S');
      const created = await world.invoke(type + '_create', {
        recordId: ids[i]!,
        legalEntityId: south,
        relations: {},
        values: {
          [id('field', type + '_name')]: 'South technician',
          [id('field', type + '_condition')]: id(
            'option',
            type + '_condition_ready',
          ),
        },
      });
      assert.equal(created.outcome, 'succeeded', JSON.stringify(created));
      const foreignJob = randomUUID(),
        foreignOwner = randomUUID();
      const job = await world.invoke(definition.job + '_create', {
        recordId: foreignJob,
        legalEntityId: south,
        relations: { [id('relation', definition.job + '_station')]: ids[0]! },
        values: {
          [id('field', definition.job + '_name')]: 'South appointment',
        },
      });
      assert.equal(job.outcome, 'succeeded', JSON.stringify(job));
      await admin.query(
        `INSERT INTO platform.booking_owner_cursors(tenant_id,environment_id,owner_key,entity_id,company_id,record_id)
        SELECT tenant_id,environment_id,$2,entity_id,$3,$4 FROM platform.booking_owner_cursors
        WHERE owner_key=(SELECT owner_key FROM platform.booking_commitments WHERE booking_id=$1)`,
        [bookings[i], foreignOwner, south, foreignJob],
      );
      await admin.query(
        `INSERT INTO platform.booking_resources(tenant_id,environment_id,resource_key,entity_id,company_id,record_id,kind,unit,quantity_scale)
      SELECT tenant_id,environment_id,$2,entity_id,$3,record_id,'pool',unit,quantity_scale FROM platform.booking_resources
      WHERE resource_key=(SELECT resource_key FROM platform.booking_commitments WHERE booking_id=$1)`,
        [bookings[i], key, south],
      );
      await admin.query(
        `INSERT INTO platform.booking_commitments SELECT copy.* FROM platform.booking_commitments b
      CROSS JOIN LATERAL jsonb_populate_record(NULL::platform.booking_commitments,to_jsonb(b)||jsonb_build_object(
        'booking_id',gen_random_uuid(),'resource_key',$2::uuid,'assigned_unit_key',NULL,'owner_key',$3::uuid,
        'kind','pool','quantity',2,'binding',$4::jsonb,
        'agreed_interval',tstzrange('2030-11-03 14:00Z','2030-11-03 16:00Z'),'occupied_interval',tstzrange('2030-11-03 14:00Z','2030-11-03 16:00Z'))) copy
      WHERE b.booking_id=$1`,
        [bookings[i], key, foreignOwner, definition.poolBooking],
      );
      const spec = await storedEntity(
        admin,
        definition.sources[i]!.resourceEntityId,
      );
      const condition = spec.columns.find(
        (c) => c.canonicalFieldId === id('field', type + '_condition'),
      )!;
      const setSouthCondition = (value: string) =>
        admin.query(
          'UPDATE north_star_module.' +
            quoted(spec.physicalTableName) +
            ' SET ' +
            quoted(condition.physicalName) +
            '=$3 WHERE record_id=$1 AND legal_entity_id=$2',
          [ids[i], south, id('option', type + '_condition_' + value)],
        );
      await setSouthCondition('offline');
      try {
        const north = await window({}, i);
        assert.deepEqual(
          north.segments.map((s) =>
            s.kind === 'booking' ? s.bookingId : s.kind,
          ),
          [bookings[i]],
          'a foreign resource diary changed local busy hours',
        );
        assert.equal(
          north.resources[0]?.capacity,
          'unchecked',
          'a same-ID resource supplied the other company’s block status',
        );
        const selected = await window(
          { company: south, slots: [definition.sources[i]!.slotId] },
          i,
        );
        assert.deepEqual(
          selected.segments.map((s) =>
            s.kind === 'booking' ? [s.recordId, s.ownerId, s.quantity] : s.kind,
          ),
          [[ids[i], foreignJob, '2']],
          'the selected slot lost its pooled resource booking',
        );
        const other = await window(
          { company: south, slots: [definition.sources[0]!.slotId] },
          i,
        );
        assert.equal(
          other.resources[0]?.capacity,
          'blocked',
          'a same-ID resource supplied the other company’s block status',
        );
        assert.deepEqual(
          other.segments.map((s) => [
            s.kind,
            Date.parse(s.start),
            Date.parse(s.end),
          ]),
          [
            [
              'busy',
              Date.parse('2030-11-03T14:00Z'),
              Date.parse('2030-11-03T16:00Z'),
            ],
          ],
        );
      } finally {
        await setSouthCondition('ready');
      }
    },
  );
});

test('returned and completed assignments retain their actual occupied hours', async () => {
  await useDiary(async ({ admin, window, bookings, definition }) => {
    for (const state of ['returned', 'completed']) {
      await admin.query(
        `UPDATE platform.booking_commitments SET state=$2,
        occupied_interval=tstzrange(lower(agreed_interval),upper(agreed_interval)-interval '20 minutes'),
        fulfilment_mode=CASE WHEN $2='returned' THEN 'tracked' ELSE 'scheduled' END WHERE booking_id=$1`,
        [bookings[1], state],
      );
      const [visible] = (await window({}, 1)).segments;
      assert.ok(visible?.kind === 'booking');
      assert.equal(
        visible.occupiedStart,
        visible.start,
        'the finished booking lost its actual occupied hours',
      );
      assert.equal(
        Date.parse(visible.occupiedEnd!),
        Date.parse(visible.end) - 20 * 60000,
      );
      const [hidden] = (
        await window({ slots: [definition.sources[0]!.slotId] }, 1)
      ).segments;
      assert.deepEqual(hidden, {
        kind: 'busy',
        recordId: visible.recordId,
        start: visible.start,
        end: visible.occupiedEnd,
      });
    }
    await admin.query(
      "UPDATE platform.booking_commitments SET state='confirmed',fulfilment_mode='scheduled',occupied_interval=agreed_interval WHERE booking_id=$1",
      [bookings[1]],
    );
  });
});

test('a direct dispatch read sees both sides of an atomic assignment change', async (t) => {
  await useDiary(async (f) => {
    const pair = [f.bookings[2], f.bookings[3]];
    const update = (state: string) =>
      f.admin.query(
        'UPDATE platform.booking_commitments SET state=$1 WHERE booking_id=ANY($2::uuid[])',
        [state, pair],
      );
    await update('cancelled');
    const original = SemanticQueryGateway.prototype.invoke;
    let confirmed = false;
    t.mock.method(
      SemanticQueryGateway.prototype,
      'invoke',
      async function (
        this: SemanticQueryGateway,
        ...args: Parameters<typeof original>
      ) {
        const part = await original.apply(this, args);
        if (part.resourceWindow && !confirmed) {
          confirmed = true;
          await update('confirmed');
        }
        return part;
      },
    );
    const members = (page: Awaited<ReturnType<typeof directTimeline>>) =>
      page.rows
        .flatMap((r) => r.entries)
        .filter((s) => s.kind === 'booking' && pair.includes(s.bookingId))
        .length;
    try {
      assert.equal(
        members(await directTimeline(f)),
        0,
        'dispatch split one atomic confirmation between resource types',
      );
      assert.equal(confirmed, true);
      assert.equal(members(await directTimeline(f)), 2);
    } finally {
      await update('confirmed');
    }
  });
});

// Clone only writable columns. Folded search columns are generated by PostgreSQL.
async function copyRecords(
  f: DispatchFixture,
  entity: string,
  template: string,
  changes: Record<string, unknown>[],
) {
  const spec = await storedEntity(f.admin, entity);
  const table = 'north_star_module.' + quoted(spec.physicalTableName);
  const cols = await f.admin.query<{ attname: string }>(
    "SELECT attname FROM pg_attribute WHERE attrelid=$1::regclass AND attnum>0 AND NOT attisdropped AND attgenerated='' ORDER BY attnum",
    [table],
  );
  const names = cols.rows.map((c) => quoted(c.attname));
  await f.admin.query(
    `INSERT INTO ${table} (${names.join(',')})
    SELECT ${names.map((n) => 'copy.' + n).join(',')} FROM ${table} seed CROSS JOIN jsonb_array_elements($2::jsonb) changes
    CROSS JOIN LATERAL jsonb_populate_record(seed,changes) copy WHERE seed.record_id=$1`,
    [template, JSON.stringify(changes)],
  );
}

test('a type boundary restarts after a new resource joins the preceding page', async () => {
  await useDiary(async (f) => {
    const truck = f.definition.sources[2]!,
      newTruck = randomUUID();
    await copyRecords(
      f,
      truck.resourceEntityId,
      f.ids[2]!,
      Array.from({ length: 19 }, () => ({ record_id: randomUUID() })),
    );
    const first = await directTimeline(f);
    assert.equal(first.rows.length, 20);
    assert.ok(first.rows.every((r) => r.entityId === truck.resourceEntityId));
    assert.ok(first.cursor);
    const stable = await directTimeline(f, { cursor: first.cursor });
    assert.equal(stable.restart, false);
    assert.ok(
      stable.rows.length &&
        stable.rows.every((r) => r.entityId !== truck.resourceEntityId),
    );
    await copyRecords(f, truck.resourceEntityId, f.ids[2]!, [
      { record_id: newTruck },
    ]);
    const world = worldOver(
      f.app.runtime,
      'booking-serving',
      f.databaseUrl,
      'booking-serving',
    );
    const job = await world.create(
      f.definition.job,
      { name: 'New truck job' },
      { station: f.ids[0]! },
    );
    const held = await world.invoke(f.definition.job + '_hold_2', {
      recordId: job.recordId,
      expectedRevision: job.revision,
      arguments: {
        resourceId: newTruck,
        quantity: '1',
        interval: {
          kind: 'time',
          start: '2030-11-03T14:00',
          end: '2030-11-03T15:00',
        },
      },
    });
    assert.equal(held.outcome, 'succeeded', JSON.stringify(held));
    const changed = await directTimeline(f, { cursor: first.cursor });
    assert.equal(
      changed.restart,
      true,
      'the continuation skipped a new resource in the preceding type',
    );
    assert.deepEqual(changed.rows, []);
    const restarted = await directTimeline(f, {
      resource: { entityId: truck.resourceEntityId, recordId: newTruck },
    });
    assert.ok(
      restarted.rows[0]?.entries.some(
        (e) => e.kind === 'booking' && e.ownerId === job.recordId,
      ),
    );
  });
});

test('a station shows today’s job after 512 older jobs', async () => {
  await useDiary(async (f) => {
    const { ordinary } = f.definition,
      { body } = ordinary.calendarResourceRows;
    const source = body.sources[0];
    assert.ok(source?.kind === 'relatedInterval');
    const spec = await storedEntity(f.admin, body.entityId);
    const column = (id: string) =>
      spec.columns.find((c) => c.canonicalFieldId === id)!.physicalName;
    const history = Array.from({ length: 512 }, (_, i) => ({
      record_id: '00000000-0000-4000-8000-' + String(i).padStart(12, '0'),
      [column(source.interval.start.fieldId)]: '2029-01-01',
      [column(source.interval.end.fieldId)]: '2029-01-01',
    }));
    await copyRecords(f, body.entityId, f.owner.recordId, history);
    const page = await directTimeline(
      f,
      { resource: { entityId: source.resourceEntityId, recordId: f.ids[0]! } },
      ordinary,
    );
    assert.deepEqual(
      page.rows[0]?.entries.map((e) => e.kind === 'interval' && e.ownerId),
      [f.owner.recordId],
      'older job IDs hid the in-window job',
    );
    assert.equal(page.partial, false);
  });
});

test('dispatch shows both endpoints down to their significant fractional seconds', async () => {
  await useDiary(async (f) => {
    await f.admin.query(
      `UPDATE platform.booking_commitments SET agreed_interval=tstzrange('2030-11-03 14:00:10.123401Z','2030-11-03 14:00:50.000009Z'),
      occupied_interval=tstzrange('2030-11-03 14:00:10.123401Z','2030-11-03 14:00:50.000009Z') WHERE booking_id=$1`,
      [f.bookings[4]],
    );
    const url = new URL(f.url);
    url.searchParams.set('date', '2030-11-03');
    url.searchParams.set(
      'resourceType',
      f.definition.sources[4]!.resourceEntityId,
    );
    url.searchParams.set('resourceId', f.ids[4]!);
    const html = await (await fetch(url, { headers: manager })).text();
    assert.match(
      html,
      /09:00:10\.123401 GMT-5[^<]*09:00:50\.000009 GMT-5/u,
      'sub-minute endpoints collapsed on the dispatch row',
    );
  });
});
