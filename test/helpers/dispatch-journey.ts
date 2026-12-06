import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import {
  businesses,
  dispatchDefinition,
  exactSetDefinition,
  myJobsDefinition,
  dispatchRelease,
  id,
} from './dispatch-definition.js';
import { withBookingApplication } from './booking-release.js';
import { seedBusinessCalendar } from './business-calendar-seed.js';
import { SEMANTIC_QUERY_REQUEST_VERSION } from '../../packages/runtime/src/semantic-query-gateway.js';
import type { WindowRequest } from '../../packages/canonical-model/src/resource-window.js';
import type { SemanticRecordDto } from '../../packages/runtime/src/semantic-query-gateway.js';
export const day = '2030-11-03';
export const assignmentHours = [
  ['05:30', '06:30'],
  ['08:15', '09:45'],
  ['10:10', '12:20'],
  ['13:25', '14:55'],
  ['16:40', '18:05'],
] as const;
export const manager = { cookie: 'northstar-demo-actor=manager' };
type App = Parameters<Parameters<typeof withBookingApplication>[1]>[0]['app'];
type Definition = ReturnType<typeof dispatchDefinition>;
export interface DispatchFixture {
  app: App;
  databaseUrl: string;
  definition: Definition;
  admin: pg.Pool;
  owner: SemanticRecordDto;
  calendar: string;
  subject: string;
  ids: string[];
  bookings: string[];
  url: URL;
  window: (
    overrides?: Partial<WindowRequest>,
    index?: number,
  ) => Promise<
    NonNullable<
      Awaited<
        ReturnType<App['runtime']['queryGateway']['invoke']>
      >['resourceWindow']
    >
  >;
}
export async function withDispatchDay(
  business: (typeof businesses)[number],
  run: (f: DispatchFixture) => Promise<void>,
  assignment: 'individual' | 'exactSet' | 'repair' = 'individual',
  /** X17 slice 2: the person type is the link target and the manager is
   * linked to the first person position's resource (My jobs). */
  myJobs = false,
) {
  const definition =
      assignment !== 'individual'
        ? exactSetDefinition(business)
        : myJobs
          ? myJobsDefinition(business)
          : dispatchDefinition(business),
    { job, types, desk, sources } = definition;
  if (assignment === 'repair') {
    const permissions = definition.authored.permissions as Record<
      string,
      unknown
    >[];
    const stewardPermission = id('permission', job + '_rental_steward');
    permissions.push({
      ...permissions.find(
        (p) => p.permissionId === id('permission', job + '_update'),
      )!,
      permissionId: stewardPermission,
      action: 'transition',
    });
    const ops = definition.authored.operations as Record<string, unknown>[];
    for (const verb of ['hold', 'confirm', 'start']) {
      const template = ops.find(
        (op) =>
          op.operationId ===
          id(
            'operation',
            job + '_' + (verb === 'hold' ? 'hold' : 'confirm') + '_0',
          ),
      )!;
      ops.push({
        ...template,
        operationId: id('operation', job + '_rental_' + verb),
        booking: {
          ...(template.booking as Record<string, unknown>),
          slotId: id('slot', job + '_rental'),
          slotRevision: id('revision', job + '_rental'),
          fulfilmentMode: 'tracked',
          ...(verb === 'start' && {
            bindingVersion: 'booking.fulfilment/v1',
            stewardPermission,
            maxCorrectionAgeDays: 1,
          }),
          operation: verb,
        },
      });
    }
  }
  return withBookingApplication(
    dispatchRelease(definition.authored),
    async ({ app, databaseUrl }) => {
      const admin = new pg.Pool({ connectionString: databaseUrl });
      try {
        const { tenantId, environmentId } = app.runtime.identity;
        await seedBusinessCalendar(admin, {
          tenantId,
          timeZone: 'UTC',
          boundary: '00:00',
        });
        const calendar = randomUUID();
        await admin.query(
          'INSERT INTO platform.business_calendars(calendar_id,tenant_id,environment_id,company_id) VALUES ($1,$2,$3,$4)',
          [calendar, tenantId, environmentId, COMPANY],
        );
        await admin.query(
          "INSERT INTO platform.business_calendar_versions(tenant_id,calendar_id,version,effective_from,time_zone,business_day_boundary) VALUES ($1,$2,1,'2020-01-01','America/New_York','00:00')",
          [tenantId, calendar],
        );
        const world = worldOver(
          app.runtime,
          'booking-serving',
          databaseUrl,
          'booking-serving',
        );
        const ids: string[] = [],
          bookings: string[] = [],
          used = new Set<string>(),
          sharedId = randomUUID();
        for (const [i, index] of business.positions.entries()) {
          const type = types[index]!,
            recordId = used.has(type) ? randomUUID() : sharedId;
          used.add(type);
          const value = await world.invoke(type + '_create', {
            recordId,
            ...(index === 2 && !myJobs && { legalEntityId: COMPANY }),
            values: {
              [id('field', type + '_name')]:
                assignment !== 'individual' && business === businesses[0]
                  ? ['U-7', 'U-9', 'T-12', 'Bea', 'Ivo'][i]!
                  : business.resources[index] + ' ' + (i + 1),
              [id('field', type + '_condition')]: id(
                'option',
                type + '_condition_ready',
              ),
            },
            relations: {},
          });
          assert.equal(value.outcome, 'succeeded', JSON.stringify(value));
          ids.push(recordId);
        }
        let subject = ids[0]!;
        if (assignment === 'repair') {
          subject = randomUUID();
          const type = types[0]!;
          const pump = await world.invoke(type + '_create', {
            recordId: subject,
            values: {
              [id('field', type + '_name')]: 'Rented pump',
              [id('field', type + '_condition')]: id(
                'option',
                type + '_condition_ready',
              ),
            },
            relations: {},
          });
          assert.equal(pump.outcome, 'succeeded', JSON.stringify(pump));
        }
        const owner = await world.create(
          job,
          { name: 'R-204', start_day: day, end_day: day },
          { station: subject },
        );
        for (const [i, resourceId] of (assignment === 'individual'
          ? ids
          : []
        ).entries()) {
          const result = await world.invoke(job + '_hold_' + i, {
            recordId: owner.recordId,
            expectedRevision: owner.revision,
            arguments: {
              resourceId,
              quantity: '1',
              interval: {
                kind: 'time',
                start: day + 'T' + assignmentHours[i]![0],
                end: day + 'T' + assignmentHours[i]![1],
              },
            },
          });
          const held = result.capabilityResult as {
            bookingId: string;
            revision: number;
            state: string;
          };
          assert.equal(held?.state, 'hold', JSON.stringify(result));
          const confirmed = await world.invoke(job + '_confirm_' + i, {
            recordId: owner.recordId,
            expectedRevision: owner.revision,
            arguments: {
              bookingId: held.bookingId,
              bookingRevision: held.revision,
            },
          });
          assert.equal(
            (confirmed.capabilityResult as { state: string })?.state,
            'confirmed',
            JSON.stringify(confirmed),
          );
          bookings.push(held.bookingId);
        }
        const url = new URL('/', app.baseUrl);
        url.searchParams.set('surface', desk.surfaceId);
        url.searchParams.set('collectionCompany', COMPANY);
        url.searchParams.set(
          id('parameter', job + '_list_legal_entity_scope'),
          COMPANY,
        );
        url.searchParams.set('date', day);
        const window: DispatchFixture['window'] = async (
          overrides = {},
          index = 0,
        ) =>
          app.runtime.entry.run({ headers: manager }, async (view) => {
            const source = sources[index]!;
            const res = await app.runtime.queryGateway.invoke(view, {
              schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
              queryId: source.windowQueryId,
              arguments: {
                ...(business.positions[index] === 2 && {
                  [id('parameter', types[2] + '_list_legal_entity_scope')]:
                    overrides.company ?? COMPANY,
                }),
                resourceWindow: {
                  company: COMPANY,
                  date: day,
                  ids: [ids[index]!],
                  slots: sources
                    .filter(
                      (s) => s.resourceEntityId === source.resourceEntityId,
                    )
                    .map((s) => s.slotId),
                  ownerFields: [desk.calendarResourceRows.body.title.fieldId],
                  resourceLabel: source.resourceTitle.fieldId,
                  filters: {},
                  ...overrides,
                },
              },
            });
            assert.ok(res.resourceWindow, JSON.stringify(res));
            return res.resourceWindow;
          });
        if (myJobs) {
          const principal = await app.runtime.entry.run(
            { headers: manager },
            async (view) => view.principalId,
          );
          await admin.query(
            `INSERT INTO platform.staff_accounts(tenant_id,environment_id,principal_id,user_handle,display_name,recovery_contact,status)
             VALUES($1,$2,$3::uuid,decode(repeat(md5($3::uuid::text),2),'hex'),'Manager','attended','active') ON CONFLICT DO NOTHING`,
            [tenantId, environmentId, principal],
          );
          await admin.query(
            `INSERT INTO platform.staff_record_links(tenant_id,environment_id,principal_id,entity_id,record_id,linked_by)
             VALUES($1,$2,$3,$4,$5,$3)`,
            [
              tenantId,
              environmentId,
              principal,
              id('entity', types[2]!),
              ids[business.positions.indexOf(2)]!,
            ],
          );
        }
        await run({
          app,
          definition,
          databaseUrl,
          calendar,
          subject,
          admin,
          owner,
          ids,
          bookings,
          url,
          window,
        });
      } finally {
        await admin.end();
      }
    },
  );
}

const serveSet = process.argv.includes('--serve-dispatch-set');
if (serveSet || process.argv.includes('--serve-dispatch')) {
  void withDispatchDay(
    businesses[0]!,
    async ({ app, databaseUrl, url, owner, definition, ids }) => {
      let start = url.href;
      if (serveSet) {
        const world = worldOver(
          app.runtime,
          'booking-serving',
          databaseUrl,
          'booking-serving',
        );
        const { job, types } = definition;
        for (const [index, label] of [
          [0, 'U-10'],
          [0, 'U-11'],
          [2, 'Luz'],
          [2, 'Kai'],
        ] as const) {
          const type = types[index]!;
          const created = await world.invoke(type + '_create', {
            recordId: randomUUID(),
            ...(index === 2 && { legalEntityId: COMPANY }),
            values: {
              [id('field', type + '_name')]: label,
              [id('field', type + '_condition')]: id(
                'option',
                type + '_condition_ready',
              ),
            },
            relations: {},
          });
          assert.equal(created.outcome, 'succeeded');
        }
        await world.create(
          job,
          { name: 'R-205', start_day: day, end_day: day },
          { station: ids[0]! },
        );
        const list = new URL(url);
        list.searchParams.set(
          'surface',
          definition.desk.calendarResourceRows.body.listSurfaceId,
        );
        start = list.href;
      }
      const closed = new Promise<void>((resolve) =>
        process.once('SIGTERM', resolve),
      );
      process.stdout.write(
        'DISPATCH_FIXTURE=' +
          JSON.stringify({
            url: start,
            ownerId: owner.recordId,
            ordinary: definition.ordinary.surfaceId,
          }) +
          '\n',
      );
      await closed;
    },
    serveSet ? 'exactSet' : 'individual',
  ).catch((err: unknown) => {
    console.error(err);
    process.exitCode = 1;
  });
}
