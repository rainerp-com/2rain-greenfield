// X17 slice 2 ("My jobs"): a served booking application whose person type is
// the account link target. The two local demo principals stand in for two
// workers: the manager is linked to Bea and the buyer to Ivo, and both hold
// the same ordinary roles, so any difference in what they see is the
// membership read's own.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import {
  businesses,
  dispatchRelease,
  id,
  myJobsDefinition,
} from './dispatch-definition.js';
import { withBookingApplication } from './booking-release.js';
import { seedBusinessCalendar } from './business-calendar-seed.js';
import { SEMANTIC_QUERY_REQUEST_VERSION } from '../../packages/runtime/src/semantic-query-gateway.js';
import { SHARED_LIST_QUERY_VERSION } from '../../packages/runtime/src/list-behavior/index.js';

export const bea = { cookie: 'northstar-demo-actor=manager' };
export const ivo = { cookie: 'northstar-demo-actor=buyer' };
export type Viewer = typeof bea;
type App = Parameters<Parameters<typeof withBookingApplication>[1]>[0]['app'];
type Definition = ReturnType<typeof myJobsDefinition>;
type ListResult = Awaited<ReturnType<App['runtime']['queryGateway']['invoke']>>;

export interface MyJobsFixture {
  app: App;
  admin: pg.Pool;
  definition: Definition;
  world: ReturnType<typeof worldOver>;
  tenantId: string;
  environmentId: string;
  principals: { bea: string; ivo: string };
  workers: { bea: string; ivo: string };
  /** A job record in `company` (default A), named; `recordId` may repeat
   * an ID used in another company (IDs are unique per company only). */
  job(
    name: string,
    company?: string,
    recordId?: string,
  ): Promise<{ recordId: string; revision: number }>;
  /** Hold (and, unless `held`, confirm) one slot of a job for a resource. */
  book(
    owner: { recordId: string; revision: number },
    slot: number,
    resourceId: string,
    start: string,
    end: string,
    held?: boolean,
  ): Promise<string>;
  worker(name: string, recordId?: string): Promise<string>;
  link(principal: string, record: string): Promise<void>;
  unlink(principal: string): Promise<void>;
  myJobs(
    who: Viewer,
    options?: {
      date?: string;
      cursor?: string | null;
      pageSize?: number;
      company?: string;
      /** Extra members a caller tries to add to the membership. */
      extra?: Record<string, unknown>;
    },
  ): Promise<ListResult>;
  /** The served My jobs URL for one company and day. */
  url(day: string, company?: string): URL;
  rows(result: ListResult): string[];
}

export async function withMyJobs(
  run: (f: MyJobsFixture) => Promise<void>,
  business = businesses[0]!,
  pageSize = 50,
) {
  const definition = myJobsDefinition(business, pageSize);
  const { job, types } = definition;
  const scope = id('parameter', job + '_list_legal_entity_scope');
  await withBookingApplication(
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
        // Company A reads its own calendar (an override of the tenant's UTC).
        const calendar = randomUUID();
        await admin.query(
          'INSERT INTO platform.business_calendars(calendar_id,tenant_id,environment_id,company_id) VALUES ($1,$2,$3,$4)',
          [calendar, tenantId, environmentId, COMPANY],
        );
        await admin.query(
          "INSERT INTO platform.business_calendar_versions(tenant_id,calendar_id,version,effective_from,time_zone,business_day_boundary) VALUES ($1,$2,1,'2020-01-01','America/New_York','00:00')",
          [tenantId, calendar],
        );
        const principalOf = (headers: Viewer) =>
          app.runtime.entry.run({ headers }, async (view) => view.principalId);
        const principals = {
          bea: await principalOf(bea),
          ivo: await principalOf(ivo),
        };
        assert.notEqual(principals.bea, principals.ivo);
        for (const [name, principal] of Object.entries(principals))
          await admin.query(
            `INSERT INTO platform.staff_accounts(tenant_id,environment_id,principal_id,user_handle,display_name,recovery_contact,status)
             VALUES($1,$2,$3::uuid,decode(repeat(md5($3::uuid::text),2),'hex'),$4,'attended','active') ON CONFLICT DO NOTHING`,
            [tenantId, environmentId, principal, name],
          );
        // Ordinary access: the buyer holds every role the manager holds, so
        // both can read every job; only the membership read tells them apart.
        await admin.query(
          `INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id)
           SELECT tenant_id,environment_id,gen_random_uuid(),$2,role_id,legal_entity_id
             FROM platform.current_policy_memberships WHERE principal_id=$1 AND revoked_at IS NULL
           ON CONFLICT DO NOTHING`,
          [principals.bea, principals.ivo],
        );
        const world = worldOver(
          app.runtime,
          'booking-serving',
          databaseUrl,
          'booking-serving',
        );
        const workerType = types[2]!;
        const worker: MyJobsFixture['worker'] = async (
          name,
          recordId = randomUUID(),
        ) => {
          const created = await world.invoke(workerType + '_create', {
            recordId,
            values: {
              [id('field', workerType + '_name')]: name,
              [id('field', workerType + '_condition')]: id(
                'option',
                workerType + '_condition_ready',
              ),
            },
            relations: {},
          });
          assert.equal(created.outcome, 'succeeded', JSON.stringify(created));
          return recordId;
        };
        const link: MyJobsFixture['link'] = async (principal, record) => {
          await admin.query(
            `INSERT INTO platform.staff_record_links(tenant_id,environment_id,principal_id,entity_id,record_id,linked_by)
             VALUES($1,$2,$3,$4,$5,$3)`,
            [tenantId, environmentId, principal, definition.worker, record],
          );
        };
        const unlink: MyJobsFixture['unlink'] = async (principal) => {
          const done = await admin.query(
            `UPDATE platform.staff_record_links SET unlinked_at=clock_timestamp(),unlinked_by=$3
              WHERE tenant_id=$1 AND environment_id=$2 AND principal_id=$3 AND unlinked_at IS NULL`,
            [tenantId, environmentId, principal],
          );
          assert.equal(done.rowCount, 1);
        };
        const workers = {
          bea: await worker('Bea', 'ffffffff-ffff-4fff-bfff-fffffffffff1'),
          ivo: await worker('Ivo'),
        };
        await link(principals.bea, workers.bea);
        await link(principals.ivo, workers.ivo);
        const jobFor: MyJobsFixture['job'] = async (
          name,
          company = COMPANY,
          recordId = randomUUID(),
        ) => {
          const created = await world.invoke(job + '_create', {
            recordId,
            legalEntityId: company,
            values: { [id('field', job + '_name')]: name },
            relations: {},
          });
          assert.ok(created.readBack, JSON.stringify(created));
          return {
            recordId: created.readBack.recordId,
            revision: created.readBack.revision,
          };
        };
        const book: MyJobsFixture['book'] = async (
          owner,
          slot,
          resourceId,
          start,
          end,
          held = false,
        ) => {
          const hold = await world.invoke(job + '_hold_' + slot, {
            recordId: owner.recordId,
            expectedRevision: owner.revision,
            arguments: {
              resourceId,
              quantity: '1',
              interval: { kind: 'time', start, end },
            },
          });
          const value = hold.capabilityResult as {
            bookingId: string;
            revision: number;
            state: string;
          };
          assert.equal(value?.state, 'hold', JSON.stringify(hold));
          if (held) return value.bookingId;
          const confirmed = await world.invoke(job + '_confirm_' + slot, {
            recordId: owner.recordId,
            expectedRevision: owner.revision,
            arguments: {
              bookingId: value.bookingId,
              bookingRevision: value.revision,
            },
          });
          assert.equal(
            (confirmed.capabilityResult as { state: string })?.state,
            'confirmed',
            JSON.stringify(confirmed),
          );
          return value.bookingId;
        };
        const myJobs: MyJobsFixture['myJobs'] = (who, options = {}) =>
          app.runtime.entry.run({ headers: who }, (view) =>
            app.runtime.queryGateway.invoke(view, {
              schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
              queryId: id('query', job + '_list'),
              arguments: {
                includeArchived: false,
                list: {
                  cursor: options.cursor ?? null,
                  matchMode: 'substring',
                  pageSize: options.pageSize ?? 50,
                  relationLabels: [],
                  schemaVersion: SHARED_LIST_QUERY_VERSION,
                  search: '',
                  sort: [],
                  membership: {
                    queryId: id('query', workerType + '_diary'),
                    slots: definition.personSlots,
                    ...(options.date ? { date: options.date } : {}),
                    ...options.extra,
                  },
                },
                [scope]: options.company ?? COMPANY,
              },
            }),
          );
        const url: MyJobsFixture['url'] = (day, company = COMPANY) => {
          const target = new URL('/', app.baseUrl);
          target.searchParams.set('surface', id('surface', job + '_list'));
          target.searchParams.set('view', definition.mine);
          target.searchParams.set(scope, company);
          target.searchParams.set('day', day);
          return target;
        };
        await run({
          app,
          admin,
          definition,
          world,
          tenantId,
          environmentId,
          principals,
          workers,
          job: jobFor,
          book,
          worker,
          link,
          unlink,
          myJobs,
          url,
          rows: (result) => result.records.map((r) => r.recordId),
        });
      } finally {
        await admin.end();
      }
    },
  );
}
