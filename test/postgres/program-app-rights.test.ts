// postgres-suite: postgres-747 (estimate 150 s)
/**
 * DOOR-1, slice 1c: the yes names what an app reads, and only that counts. One
 * step for each way in which an app could come to more without a new yes: a yes
 * from before there was a role, a role put in by hand, a wider version, turned
 * off and on again, another role, a field that is of a confidential class or
 * that was hidden. What is taken away holds at once.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { openCustomizeService } from '../../apps/api/src/composition-root.js';
import { withTrustedRequestRead } from '../../packages/postgres-provider/src/request-context.js';
import { AuthenticatedRequestEntryAdapter } from '../../packages/runtime/src/request-context.js';
import {
  NS,
  QUILLONS,
  sharedRead,
  withProgramDoorWorld,
  ZIBBETS,
} from '../helpers/program-door-world.js';

const ZIBBET = `${NS}entity.custom_zibbet`;
const field = (name: string) => `${NS}field.custom_zibbet_${name}`;
const appRole = (
  types: readonly string[],
  choices: readonly string[] = ['app'],
  label = 'Yard app',
  roleKey = 'yard-app',
) => ({
  kind: 'saveStaffRole',
  role: {
    roleKey,
    label,
    applicationPermissions: types
      .map((type) => `${NS}permission.custom_${type}_read`)
      .sort(),
    ...(choices.length && { choices }),
  },
});
const hides = (...hiddenFields: string[]) => ({
  kind: 'declareRoleReads',
  roleKey: 'yard-app',
  entity: ZIBBET,
  hiddenFields,
});

/** Two types, and a role for an app that does not see the weight. */
const DESIGN = [
  {
    kind: 'changeSet',
    patches: [
      {
        kind: 'addRecordType',
        label: 'Zibbet',
        companyOwnership: 'entityOwned',
        fields: [
          { label: 'Name', type: 'text', required: true },
          { label: 'Weight', type: 'decimal', scale: 2 },
          { label: 'Rate', type: 'decimal', scale: 2 },
        ],
      },
      {
        kind: 'addRecordType',
        label: 'Quillon',
        fields: [{ label: 'Name', type: 'text', required: true }],
      },
    ],
  },
  appRole(['zibbet']),
  hides(field('weight')),
];

test('an app reads what the last yes names, and nothing more', async (t) => {
  await withProgramDoorWorld(
    async (world) => {
      const { pool, scope: company, app } = world;
      const [tenant, environment] = world.tenantScope;
      world.onlyRealYes();
      const { host, port, database, user } = pool.options;
      const opened = await openCustomizeService({
        databaseUrl: `postgresql://${String(user)}@${String(host)}:${String(port)}/${String(database)}`,
        tenantSlug: 'order-entry',
      });
      const { service } = opened;
      const draft = async (change: unknown, principalId: string) =>
        service.draft(
          change as Parameters<typeof service.draft>[0],
          'declarativeEditor',
          undefined,
          await new AuthenticatedRequestEntryAdapter(async () => ({
            tenantId: tenant,
            environmentId: environment,
            principalId,
          })).enter({}),
        );
      const goLive = async (change: unknown) => {
        const drafted = await draft(change, world.owner);
        assert.ok(drafted.status === 'drafted', JSON.stringify(drafted));
        assert.equal(
          (await service.approve(drafted.patchId)).status,
          'approved',
        );
        const live = await service.activate(drafted.patchId);
        assert.equal(live.status, 'activated', JSON.stringify(live));
      };
      try {
        const [types, ...roleOfApp] = DESIGN;
        await goLive(types);
        const all = await world.reads(['custom_quillon', 'custom_zibbet']);
        await world.member(world.owner, await world.role(all), null);
        const priya = randomUUID();
        await world.member(priya, await world.role(all), null);
        assert.match(
          JSON.stringify(
            await draft(roleOfApp[0], priya).catch(({ message }) => message),
          ),
          /Only the owner can make or change a role for an app/u,
        );
        for (const change of roleOfApp) await goLive(change);
        const connection = randomUUID();
        await world.byOwner('SELECT platform.program_app_put($1,$2,$3,$4,$5)', [
          company,
          connection,
          'Yard Planner',
          'Tess Alder',
          'A screen in the yard',
        ]);
        const { key } = await world.newKey({ company, connection });
        const principal = (
          await pool.query<{ p: string }>(
            'SELECT service_principal AS p FROM platform.connections WHERE connection_id=$1',
            [connection],
          )
        ).rows[0]!.p;
        await world.create('custom_zibbet', {
          name: 'Alder',
          weight: '12.5',
          rate: '70',
        });
        await world.quillon('Birch');

        const ask = async (list = ZIBBETS) => {
          // “No answer now. Try again later.” is what an app reads while a design
          // goes live; it asks again, as the page for its programmer says.
          for (let time = 1; ; time += 1) {
            await world.forgetCalls();
            const said = await world.call(connection, key, { list });
            if (said.status !== 503 || time === 5) return said;
          }
        };
        const reads = async () => [
          (await ask()).status,
          (await ask(QUILLONS)).status,
        ];
        /** What the table itself shows the answering login in a call of this app,
         * beside the archived rows with which a go-live tries it. */
        const inTable = async (type: string) => {
          await world.forgetCalls();
          const table = await world.tableOf(type);
          const held = await world.taken({
            connection,
            company,
            key,
            principal,
          });
          try {
            return await withTrustedRequestRead(
              world.pools.program,
              await world.contextOf(held),
              async (client) =>
                (
                  await client.query<{ n: number }>(
                    `SELECT count(*)::int AS n FROM ${table} WHERE archived_at IS NULL`,
                  )
                ).rows[0]!.n,
            );
          } finally {
            await world.close(held);
          }
        };
        /** A role that somebody writes past every page. */
        const planted = async (
          grants: Awaited<ReturnType<typeof world.reads>>,
          then: () => Promise<void>,
        ) => {
          const id = await world.role(grants);
          await world.member(principal, id, company);
          try {
            await then();
          } finally {
            await pool.query(
              'UPDATE platform.current_policy_memberships SET revoked_at=clock_timestamp() WHERE role_id=$1',
              [id],
            );
          }
        };
        const everything = [...all, sharedRead('custom_quillon')];
        const roles = async () =>
          (
            await world.as(pool, world.owner, (client) =>
              client.query<{ version: string; label: string }>(
                'SELECT version::text, label FROM north_star_internal.program_app_roles($1)',
                [company],
              ),
            )
          ).rows.map(({ version, label }) => [label, version] as const);
        const choose = async (label = 'Yard app') =>
          (
            await world.byOwner<{ how: string }>(
              'SELECT platform.program_app_role_put($1,$2,$3) AS how',
              [company, connection, new Map(await roles()).get(label)],
            )
          )[0]!.how;
        const sign = async () =>
          JSON.stringify((await world.activate(company, connection)).terms);
        const turn = (status: string) =>
          world.setStatus({ connection, company, key, principal }, status);

        await t.test('a yes to “Nothing” stays a yes to nothing', async () => {
          assert.match(await sign(), /Nothing\. Lists that you choose/u);
          assert.deepEqual(await reads(), [404, 404]);
          await planted(everything, async () => {
            assert.deepEqual(await reads(), [404, 404], 'put in by hand');
            assert.equal(await inTable('custom_zibbet'), 0);
          });
        });

        await t.test('a role is chosen, signed, and then read', async () => {
          assert.equal(await choose(), 'needsPasskey');
          assert.deepEqual(await reads(), [404, 404], 'before the passkey');
          const said = await sign();
          assert.match(said, /"itMayRead":"Zibbet"/u);
          assert.deepEqual(await reads(), [200, 404]);
        });

        const zibbet = async () => {
          const { status, body } = await ask();
          assert.equal(status, 200, JSON.stringify(body));
          return {
            values: body.records![0]!.values,
            not: body.notGiven ?? [],
          };
        };
        await t.test(
          'a field that is shown to its role later waits for a yes',
          async () => {
            const before = await zibbet();
            assert.equal(Number(before.values[field('rate')]), 70);
            assert.ok(!(field('weight') in before.values));
            await goLive(hides());
            const after = await zibbet();
            assert.ok(!(field('weight') in after.values), 'without a yes');
            assert.ok(after.not.includes('Weight'), JSON.stringify(after.not));
            await turn('paused');
            await turn('active');
            assert.ok(!(field('weight') in (await zibbet()).values));
            assert.equal(await choose(), 'needsPasskey');
            await sign();
            assert.equal(
              Number((await zibbet()).values[field('weight')]),
              12.5,
            );
          },
        );
        await t.test('the yes names each confidential field', async () => {
          // No design may have one yet (the compiler refuses the class), so it is
          // put in the design as the database reads it, and undone.
          const client = await pool.connect();
          try {
            await client.query('BEGIN');
            await client.query(
              `ALTER FUNCTION platform.document_app(uuid,uuid,uuid) RENAME TO document_app_kept`,
            );
            await client.query(
              `CREATE FUNCTION platform.document_app(t uuid,e uuid,r uuid DEFAULT NULL) RETURNS jsonb LANGUAGE sql STABLE AS $$
                 SELECT jsonb_set(d,'{fields}',(SELECT jsonb_agg(CASE WHEN f->>'fieldId'='${field('rate')}' THEN f||'{"classification":"confidential"}' ELSE f END) FROM jsonb_array_elements(d->'fields') f))
                   FROM platform.document_app_kept(t,e,r) d $$`,
            );
            const { rows } = await client.query(
              `SELECT field, label, confidential, hidden FROM north_star_internal.program_fields_closed($1,$2,'yard-app',$3::jsonb)`,
              [
                tenant,
                environment,
                JSON.stringify([
                  [`${NS}permission.custom_zibbet_read`, ZIBBET],
                ]),
              ],
            );
            assert.deepEqual(rows, [
              {
                field: field('rate'),
                label: 'Rate',
                confidential: true,
                hidden: false,
              },
            ]);
          } finally {
            await client.query('ROLLBACK');
            client.release();
          }
        });

        await t.test('a wider version gives nothing by itself', async () => {
          await goLive(appRole(['quillon', 'zibbet'], ['app', 'appShared']));
          assert.deepEqual(await reads(), [200, 404]);
          await turn('paused');
          assert.deepEqual(await reads(), [401, 401]);
          await turn('active');
          assert.deepEqual(await reads(), [200, 404], 'turned on again');
          assert.equal(await choose(), 'needsPasskey');
          await planted(everything, async () => {
            assert.deepEqual(await reads(), [200, 404], 'chosen, not signed');
            assert.equal(await inTable('custom_quillon'), 0);
          });
          const said = await sign();
          assert.match(
            said,
            /"itMayRead":"Quillon \(of all your companies\), Zibbet"/u,
          );
          assert.match(said, /"untilNowItReads":"Zibbet"/u);
          assert.deepEqual(await reads(), [200, 200]);
        });

        await t.test('another role: more waits, fewer holds', async () => {
          await goLive(appRole(['zibbet'], ['app'], 'Small app', 'small-app'));
          await goLive(
            appRole(
              ['quillon'],
              ['app', 'appShared'],
              'Quillon app',
              'quillon-app',
            ),
          );
          assert.deepEqual(await reads(), [200, 200]);
          assert.equal(await choose('Small app'), 'holds');
          assert.deepEqual(await reads(), [200, 404]);
          // Signed once, but not in the last word of the owner.
          assert.equal(await choose('Quillon app'), 'needsPasskey');
          assert.deepEqual(await reads(), [200, 404]);
          await sign();
          assert.deepEqual(await reads(), [404, 200]);
          assert.equal(await inTable('custom_quillon'), 1);
          // Without the word for a list that all companies share, as signed.
          await pool.query(
            `UPDATE platform.connection_program_rights SET grants=(SELECT jsonb_agg(g) FROM jsonb_array_elements(grants) g WHERE g->>0 NOT LIKE '%shared_read%')
              WHERE connection_id=$1`,
            [connection],
          );
          assert.equal(await inTable('custom_quillon'), 0);
          assert.equal(await choose('Quillon app'), 'needsPasskey');
          await sign();
        });

        await t.test('a narrower version holds at its go-live', async () => {
          assert.equal(await choose(), 'needsPasskey');
          await sign();
          assert.deepEqual(await reads(), [200, 200]);
          await goLive(appRole(['zibbet']));
          assert.deepEqual(await reads(), [200, 404]);
        });

        await t.test('no person holds it, and it is not offered', async () => {
          await assert.rejects(
            pool.query(
              `INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id)
               SELECT tenant_id,environment_id,gen_random_uuid(),$3,role_id,legal_entity_id FROM platform.current_policy_memberships
                WHERE (tenant_id,environment_id,principal_id)=($1,$2,$4) AND revoked_at IS NULL LIMIT 1`,
              [tenant, environment, world.owner, principal],
            ),
            /program\.roleForApps/u,
          );
          const { rows } = await pool.query<{ def: string }>(
            `SELECT pg_get_functiondef(p.oid) AS def FROM pg_proc p WHERE p.proname='staff_company_role_choices'`,
          );
          assert.match(rows[0]!.def, /permission\.app_role/u);
        });

        await t.test('a role that is no longer for apps is lost', async () => {
          await goLive(appRole(['zibbet'], []));
          assert.deepEqual(await reads(), [404, 404]);
          assert.ok(!new Map(await roles()).has('Yard app'));
        });
        assert.ok(app);
      } finally {
        await opened.close();
      }
    },
    [],
    false,
  );
});
