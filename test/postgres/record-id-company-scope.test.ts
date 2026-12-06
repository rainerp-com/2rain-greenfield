// postgres-suite: postgres-52 (estimate 45 s)
// RECORD-ID-COMPANY-SCOPE: a company-owned record ID names one record per tenant.
// Booking finds its owner and member records by ID alone; a second company's
// record with the same ID froze the first company's job (the STRICT owner
// revision read) or let a tenant-shared class bind the wrong company's unit.
// The governed create (record_creations) now refuses an ID another company of
// the tenant holds in that table, and the migration refuses a stored twin.
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import type { PoolClient } from 'pg';
import {
  loadMigrations,
  runMigrations,
} from '../../packages/postgres-provider/src/migrations.js';
import { withEphemeralPostgres } from '../helpers/postgres.js';
import { seedBusinessCalendar } from '../helpers/business-calendar-seed.js';

const fixtureId = (label: string) =>
  createHash('md5')
    .update(label)
    .digest('hex')
    .replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/u, '$1-$2-$3-$4-$5');
const tenant = fixtureId('tenant'),
  environment = fixtureId('env'),
  staff = fixtureId('staff'),
  release = fixtureId('release');
const owner = (n: number) => fixtureId('owner' + String(n));
const resource = (n: number) => fixtureId('resource' + String(n));
const company0 = fixtureId('company0'),
  company1 = fixtureId('company1');
const visit = 'example.booking:entity.visit',
  asset = 'example.booking:entity.asset';
interface Result {
  bookingId: string;
  revision: number;
  state: string;
  refused?: string;
}

interface World {
  admin: PoolClient;
  left: PoolClient;
  twin: PoolClient;
  migrate: () => Promise<unknown>;
  apply: (
    client: PoolClient,
    verb: string,
    args: object,
    kind: string,
  ) => Promise<Result>;
  governed: (run: () => Promise<void>, tenantId?: string) => Promise<void>;
}

/**
 * The Booking fixture installed BEFORE this packet's migration, with the
 * company-owned key of the compiler's lowering, so the migration meets stored
 * rows. Visits are company-owned (company0 even, company1 odd); assets are
 * tenant-shared unless a scenario gives one a company.
 */
async function booking(
  label: string,
  before: (admin: PoolClient) => Promise<void>,
  run: (world: World) => Promise<void>,
): Promise<void> {
  await withEphemeralPostgres(label, async ({ pool }) => {
    const admin = await pool.connect(),
      left = await pool.connect(),
      twin = await pool.connect(),
      issuer = await pool.connect();
    try {
      const all = await loadMigrations('db/migrations');
      const at = all.findIndex((m) =>
        m.name.endsWith('_record_id_company_scope.sql'),
      );
      assert.ok(at > 0, 'the packet migration is in the stream');
      await runMigrations(admin, all.slice(0, at));
      await admin.query(
        await readFile('test/fixtures/booking-commitments.sql', 'utf8'),
      );
      await admin.query(`
        ALTER TABLE north_star_module.test_booking_owners DROP CONSTRAINT test_booking_owners_pkey,
          ADD PRIMARY KEY (tenant_id, environment_id, legal_entity_id, record_id);
        ALTER TABLE north_star_module.test_booking_resources DROP CONSTRAINT test_booking_resources_pkey,
          ADD UNIQUE NULLS NOT DISTINCT (tenant_id, environment_id, legal_entity_id, record_id);
        GRANT SELECT, UPDATE ON north_star_module.test_booking_resources TO north_star_module_runtime`);
      await seedBusinessCalendar(admin, {
        tenantId: tenant,
        timeZone: 'America/Denver',
        boundary: '08:00',
      });
      await before(admin);
      await issuer.query('SET ROLE north_star_approval_issuer');
      const policy =
        'northstar.current-policy/' +
        String(
          (
            await admin.query(
              'SELECT policy_version FROM platform.current_policy_epochs WHERE tenant_id=$1',
              [tenant],
            )
          ).rows[0]!.policy_version,
        );
      const requests = new Map<PoolClient, string>();
      const enter = async (client: PoolClient, local: boolean) => {
        const requestId = randomUUID();
        requests.set(client, requestId);
        await client.query(
          'SELECT set_config($5,$1,$6),set_config($7,$2,$6),set_config($8,$3,$6),set_config($9,$4,$6)',
          [
            tenant,
            environment,
            staff,
            requestId,
            'north_star.tenant_id',
            local,
            'north_star.environment_id',
            'north_star.principal_id',
            'north_star.request_id',
          ],
        );
      };
      await left.query('SET ROLE north_star_runtime');
      await enter(left, false);
      // One released command; every verb except a hold carries an exact approval.
      const apply = async (
        client: PoolClient,
        verb: string,
        args: object,
        kind: string,
      ): Promise<Result> => {
        const action =
          'example.booking:operation.' + verb.toLowerCase() + '_' + kind;
        const key = randomUUID();
        let grantId: string | null = null;
        if (verb !== 'hold') {
          grantId = randomUUID();
          await issuer.query(
            'SELECT platform.attest_booking_approval($1,$2,$3,$4,$4,$5,$6,$7,$8,$9,$10)',
            [
              grantId,
              tenant,
              environment,
              staff,
              release,
              1,
              action,
              key,
              args,
              'UI',
            ],
          );
        }
        const { rows } = await client.query<{ result: Result }>(
          'SELECT platform.booking_apply($1,1,$2,$3,$4,$5) AS result',
          [
            release,
            action,
            key,
            args,
            {
              executionPrincipal: { kind: 'HUMAN', principalId: staff },
              requestId: requests.get(client),
              channel: 'UI',
              policyVersion: policy,
              approvalGrantId: grantId,
            },
          ],
        );
        return rows[0]!.result;
      };
      // A governed write on the twin session, always rolled back: an
      // unsealed creation cannot commit, so nothing it tried survives.
      const governed = async (run: () => Promise<void>, tenantId = tenant) => {
        await twin.query('BEGIN');
        try {
          await enter(twin, true);
          await twin.query(
            "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true),set_config('north_star.creation_action','example.booking:operation.create',true)",
            [tenantId, tenantId === tenant ? environment : tenantId],
          );
          await run();
        } finally {
          await twin.query('ROLLBACK');
        }
      };
      await run({
        admin,
        left,
        twin,
        migrate: () => runMigrations(admin, all),
        apply,
        governed,
      });
    } finally {
      for (const client of [admin, left, twin, issuer]) client.release();
    }
  });
}

const claim = (
  client: PoolClient,
  table: string,
  type: string,
  company: string,
  id: string,
) =>
  client.query(
    'SELECT north_star_internal.record_creations($1,$2,$3,$4::uuid,ARRAY[$5::uuid]) AS n',
    [table, 'record_id', type, company, id],
  );

const jobTwin =
  'a job ID used in one company cannot be created in another, so it cannot freeze that job';
test(jobTwin, { timeout: 600_000 }, async () => {
  await booking(
    'record-id-job',
    async (admin) => {
      // A twin already stored before the migration: owner 3 is company1's.
      await admin.query(
        `INSERT INTO north_star_module.test_booking_owners (tenant_id,environment_id,record_id,legal_entity_id,parent_id)
         VALUES ($1,$2,$3,$4,$3)`,
        [tenant, environment, owner(3), company0],
      );
    },
    async ({ admin, left, twin, migrate, apply, governed }) => {
      await assert.rejects(
        migrate(),
        /record ID [0-9a-f-]+ is stored in more than one company of tenant/u,
        'a stored twin passed the migration',
      );
      await admin.query(
        'DELETE FROM north_star_module.test_booking_owners WHERE record_id=$1 AND legal_entity_id=$2',
        [owner(3), company0],
      );
      await migrate();
      assert.equal(
        (
          await admin.query(
            "SELECT count(*)::int AS n FROM platform.record_id_claims WHERE physical_table='test_booking_owners' AND company_id IN ($1,$2)",
            [company0, company1],
          )
        ).rows[0]!.n,
        90,
        'every stored visit claims its ID in its own company',
      );
      const hold = (n: number, r: number, start: string, end: string) => ({
        recordId: owner(n),
        expectedOwnerRevision: 1,
        resourceId: resource(r),
        expectedRevision: 0,
        quantity: '1',
        interval: {
          kind: 'time',
          start: '2030-02-12T' + start,
          end: '2030-02-12T' + end,
        },
      });
      const first = await apply(
        left,
        'hold',
        hold(2, 2, '09:00', '10:00'),
        'unit',
      );
      assert.equal(first.state, 'hold', JSON.stringify(first));

      // The harm is real: a twin of company0's job 2 in company1 freezes it.
      await governed(async () => {
        await twin.query(
          `INSERT INTO north_star_module.test_booking_owners (tenant_id,environment_id,record_id,legal_entity_id,parent_id)
           VALUES ($1,$2,$3,$4,$3)`,
          [tenant, environment, owner(2), company1],
        );
        await twin.query('SET LOCAL ROLE north_star_runtime');
        await assert.rejects(
          apply(twin, 'hold', hold(2, 3, '09:00', '10:00'), 'unit'),
          /more than one row|booking\.endpointUnavailable/u,
          'the planted twin did not reach the owner revision read',
        );
      });

      // The governed create of that twin is refused as a repeated ID.
      await governed(async () => {
        await twin.query(
          `INSERT INTO north_star_module.test_booking_owners (tenant_id,environment_id,record_id,legal_entity_id,parent_id)
           VALUES ($1,$2,$3,$4,$3)`,
          [tenant, environment, owner(2), company1],
        );
        await assert.rejects(
          claim(twin, 'test_booking_owners', visit, company1, owner(2)),
          { code: '23505', message: /is already used by another company/u },
          'a job ID another company holds was created',
        );
      });
      // A fresh ID, and the same ID in its own company, still claim.
      await governed(async () => {
        const fresh = randomUUID();
        await twin.query(
          `INSERT INTO north_star_module.test_booking_owners (tenant_id,environment_id,record_id,legal_entity_id,parent_id)
           VALUES ($1,$2,$3,$4,$3)`,
          [tenant, environment, fresh, company1],
        );
        assert.equal(
          (await claim(twin, 'test_booking_owners', visit, company1, fresh))
            .rows[0]!.n,
          1,
        );
        assert.equal(
          (await claim(twin, 'test_booking_owners', visit, company0, owner(2)))
            .rows[0]!.n,
          1,
          'the owning company was refused its own ID',
        );
      });
      // Another tenant may use the same ID: the claim is per tenant.
      const other = randomUUID();
      await governed(async () => {
        await twin.query(
          `INSERT INTO north_star_module.test_booking_owners (tenant_id,environment_id,record_id,legal_entity_id,parent_id)
           VALUES ($1,$1,$2,$3,$2)`,
          [other, owner(2), company1],
        );
        assert.equal(
          (await claim(twin, 'test_booking_owners', visit, company1, owner(2)))
            .rows[0]!.n,
          1,
          'another tenant was refused an ID used in this tenant',
        );
      }, other);

      // Job 2's diary still moves: its hold cancels and a new hold commits.
      const cancelled = await apply(
        left,
        'cancel',
        {
          recordId: owner(2),
          expectedOwnerRevision: 1,
          bookingId: first.bookingId,
          expectedRevision: first.revision,
        },
        'unit',
      );
      assert.equal(cancelled.state, 'cancelled', JSON.stringify(cancelled));
      const again = await apply(
        left,
        'hold',
        hold(2, 3, '10:00', '11:00'),
        'unit',
      );
      assert.equal(again.state, 'hold', JSON.stringify(again));
    },
  );
});

const unitTwin =
  'a tenant-shared class cannot bind another company’s unit through a repeated unit ID';
test(unitTwin, { timeout: 600_000 }, async () => {
  const cls = 61,
    unit = 62;
  await booking(
    'record-id-unit',
    async (admin) => {
      // Unit 62 is company1's; class 61 stays tenant-shared.
      await admin.query(
        'UPDATE north_star_module.test_booking_resources SET legal_entity_id=$2 WHERE record_id=$1',
        [resource(unit), company1],
      );
    },
    async ({ admin, left, twin, migrate, apply, governed }) => {
      await migrate();
      await governed(async () => {
        await twin.query(
          `INSERT INTO north_star_module.test_booking_resources (tenant_id,environment_id,record_id,legal_entity_id)
           VALUES ($1,$2,$3,$4)`,
          [tenant, environment, resource(unit), company0],
        );
        await assert.rejects(
          claim(
            twin,
            'test_booking_resources',
            asset,
            company0,
            resource(unit),
          ),
          { code: '23505', message: /is already used by another company/u },
          'a unit ID another company holds was created',
        );
      });
      const added = await apply(
        left,
        'addMember',
        {
          recordId: resource(cls),
          expectedOwnerRevision: 1,
          resourceId: resource(unit),
          expectedRevision: 0,
          reason: 'fleet change',
        },
        'class',
      );
      assert.ok(!added.refused, JSON.stringify(added));
      assert.deepEqual(
        (
          await admin.query(
            `SELECT u.record_id, u.company_id FROM platform.booking_class_members m
               JOIN platform.booking_resources u ON u.resource_key = m.unit_key
               JOIN platform.booking_resources c ON c.resource_key = m.class_key
              WHERE c.record_id = $1`,
            [resource(cls)],
          )
        ).rows,
        [{ record_id: resource(unit), company_id: company1 }],
        'the class bound a unit other than company1’s',
      );
    },
  );
});
