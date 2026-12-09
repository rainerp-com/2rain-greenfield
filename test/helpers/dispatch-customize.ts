import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import { withBookingApplication } from './booking-release.js';
import { seedBusinessCalendar } from './business-calendar-seed.js';
import { dispatchRelease } from './dispatch-definition.js';
import { DELIVERY, NS, rowsFixture } from './resource-rows-fixture.js';
import { applyCustomizationPatches } from '../../packages/customization/src/index.js';
import { SEMANTIC_QUERY_REQUEST_VERSION } from '../../packages/runtime/src/semantic-query-gateway.js';

/**
 * X17-S4a: a dispatch day served from a release built only by Customize
 * members (types, resources, roles and the resource-row calendar). D-31 holds
 * and confirms truck T-12 and technician Bea, 08:00-11:00.
 */
export const customizeDay = '2030-11-04';
const manager = { cookie: 'northstar-demo-actor=manager' };
type Fixture = Parameters<Parameters<typeof withBookingApplication>[1]>[0] & {
  admin: pg.Pool;
  calendar: ReturnType<typeof rowsFixture>['calendar'];
  owner: string;
  units: Record<string, string>;
  url: URL;
  window: (
    index: number,
    ids: readonly string[],
  ) => Promise<{
    segments: readonly { kind: string; ownerId?: string }[];
  }>;
};

export async function withCustomizeDispatch(
  run: (f: Fixture) => Promise<void>,
  options: { calendar?: boolean } = {},
) {
  const f = rowsFixture();
  const applied = applyCustomizationPatches(f.base, [
    ...f.chain,
    ...(options.calendar === false ? [] : [f.calendar]),
  ]);
  assert.equal(applied.status, 'applied');
  const authored = (applied as { authored: Record<string, unknown> }).authored;
  authored.package = f.base.package;
  await withBookingApplication(
    dispatchRelease(authored),
    async ({ app, databaseUrl }) => {
      const admin = new pg.Pool({ connectionString: databaseUrl });
      try {
        const { tenantId, environmentId } = app.runtime.identity;
        await seedBusinessCalendar(admin, {
          tenantId,
          timeZone: 'UTC',
          boundary: '00:00',
        });
        const calendarId = randomUUID();
        await admin.query(
          'INSERT INTO platform.business_calendars(calendar_id,tenant_id,environment_id,company_id) VALUES ($1,$2,$3,$4)',
          [calendarId, tenantId, environmentId, COMPANY],
        );
        await admin.query(
          "INSERT INTO platform.business_calendar_versions(tenant_id,calendar_id,version,effective_from,time_zone,business_day_boundary) VALUES ($1,$2,1,'2020-01-01','UTC','00:00')",
          [tenantId, calendarId],
        );
        const world = worldOver(
          app.runtime,
          'booking-serving',
          databaseUrl,
          'booking-serving',
        );
        const units: Record<string, string> = {};
        for (const [type, name] of [
          ['custom_truck', 'T-12'],
          ['custom_truck', 'T-14'],
          ['custom_technician', 'Bea'],
          ['custom_technician', 'Ivo'],
        ] as const) {
          const recordId = randomUUID();
          const created = await world.invoke(type + '_create', {
            recordId,
            values: { [`${NS}:field.${type}_name`]: name },
            relations: {},
          });
          assert.equal(created.outcome, 'succeeded', JSON.stringify(created));
          units[name] = recordId;
        }
        let owner = '';
        for (const name of ['D-31', 'D-32', 'D-33', 'D-34']) {
          const created = await world.create('custom_delivery_work_order', {
            name,
          });
          if (name === 'D-31') owner = created.recordId;
        }
        for (const [role, unit] of [
          ['truck', 'T-12'],
          ['technician', 'Bea'],
        ] as const) {
          const read = await world.read('custom_delivery_work_order', owner);
          const base = 'custom_delivery_work_order_' + role;
          const held = await world.invoke(base + '_hold', {
            recordId: owner,
            expectedRevision: read.revision,
            arguments: {
              resourceId: units[unit]!,
              quantity: '1',
              interval: {
                kind: 'time',
                start: customizeDay + 'T08:00',
                end: customizeDay + 'T11:00',
              },
            },
          });
          const booking = held.capabilityResult as {
            bookingId: string;
            revision: number;
            state: string;
          };
          assert.equal(booking?.state, 'hold', JSON.stringify(held));
          const confirmed = await world.invoke(base + '_confirm', {
            recordId: owner,
            expectedRevision: read.revision,
            arguments: {
              bookingId: booking.bookingId,
              bookingRevision: booking.revision,
            },
          });
          assert.equal(
            (confirmed.capabilityResult as { state: string })?.state,
            'confirmed',
            JSON.stringify(confirmed),
          );
        }
        const url = new URL('/', app.baseUrl);
        url.searchParams.set(
          'surface',
          options.calendar === false
            ? f.calendar.body.listSurfaceId
            : f.calendar.surfaceId,
        );
        url.searchParams.set('collectionCompany', COMPANY);
        url.searchParams.set(
          `${NS}:parameter.custom_delivery_work_order_list_legal_entity_scope`,
          COMPANY,
        );
        url.searchParams.set('date', customizeDay);
        const window: Fixture['window'] = (index, ids) =>
          app.runtime.entry.run({ headers: manager }, async (view) => {
            const source = f.calendar.body.sources[index]!;
            const res = await app.runtime.queryGateway.invoke(view, {
              schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
              queryId:
                source.kind === 'bookingSlot' ? source.windowQueryId : '',
              arguments: {
                resourceWindow: {
                  company: COMPANY,
                  date: customizeDay,
                  ids,
                  slots: [source.kind === 'bookingSlot' ? source.slotId : ''],
                  ownerFields: [f.calendar.body.title.fieldId],
                  resourceLabel: source.resourceTitle.fieldId,
                  filters: {},
                },
              },
            });
            assert.ok(res.resourceWindow, JSON.stringify(res));
            return res.resourceWindow;
          });
        await run({
          app,
          databaseUrl,
          admin,
          calendar: f.calendar,
          owner,
          units,
          url,
          window,
        });
      } finally {
        await admin.end();
      }
    },
  );
}
export { DELIVERY };
