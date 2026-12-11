// postgres-suite: postgres-64 (estimate 10 s)
/**
 * ME-2a COMPANY-ACCESS-WALK, part 1 (design read amendment 6): the one shared
 * company-access predicate, `north_star_internal.company_may`, is proved equal
 * to every hand-written company predicate a later packet might turn into a
 * one-line wrapper, over the four fixture principals of the design note §7
 * (pa scoped to A, pb to B, pab to both, pall unscoped) and the three ways a
 * membership dies (membership, role or grant revoked). It is also proved
 * against an independent oracle written here, so "equal to ledger_may" cannot
 * pass by both being wrong.
 *
 * The NULL company is where the hand-written predicates differ today; each
 * difference is asserted by name, so a wrapper that changes it is a red.
 *
 * Part 2 (the surface walk over the generic record path) is
 * test/postgres/company-access-walk-records.test.ts; the structural map that
 * fails when a surface or family is missing is
 * test/architecture/company-access-walk.test.ts.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import {
  loadMigrations,
  runMigrations,
} from '../../packages/postgres-provider/src/migrations.js';
import { withEphemeralPostgres } from '../helpers/postgres.js';
import { withDecisionAccount } from '../helpers/staff-decision-checks.js';

type Pair = readonly [permission: string, resource: string];
const JOURNAL: Pair = [
  'northstar.ledger:permission.journal_read',
  'northstar.ledger:capability.journal',
];
const BOOKS: Pair = [
  'northstar.ledger:permission.books_configure',
  'northstar.ledger:capability.books',
];
const TAX: Pair = [
  'northstar.tax:permission.registration_read',
  'northstar.tax:capability.tax_catalog',
];
const RECORD: Pair = [
  'northstar.app:permission.sales_order_read',
  'northstar.app:entity.sales_order',
];
const UNGRANTED: Pair = [
  'northstar.app:permission.vendor_bill_read',
  'northstar.app:entity.vendor_bill',
];
const GRANTED = [JOURNAL, BOOKS, TAX, RECORD];

test('company_may equals every hand-written company predicate', async (t) => {
  await withEphemeralPostgres('company-may', async ({ pool, connection }) => {
    const client = await pool.connect();
    try {
      await runMigrations(client, await loadMigrations('db/migrations'));
      const tenant = randomUUID();
      const environment = randomUUID();
      await client.query(
        "INSERT INTO platform.tenants(id,slug) VALUES ($1,'company-may')",
        [tenant],
      );
      await client.query(
        "INSERT INTO platform.environments(tenant_id,id,slug) VALUES ($1,$2,'company-may')",
        [tenant, environment],
      );
      const [A, B, UNKNOWN] = [randomUUID(), randomUUID(), randomUUID()];
      const role = async (
        key: string,
        revoked = false,
        grantRevoked = false,
      ) => {
        const id = randomUUID();
        await client.query(
          `INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key,revoked_at)
           VALUES ($1,$2,$3,$4,CASE WHEN $5::boolean THEN transaction_timestamp() END)`,
          [tenant, environment, id, key, revoked],
        );
        for (const [permission, resource] of GRANTED)
          await client.query(
            `INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id,revoked_at)
             VALUES ($1,$2,$3,$4,$5,CASE WHEN $6::boolean THEN transaction_timestamp() END)`,
            [tenant, environment, id, permission, resource, grantRevoked],
          );
        return id;
      };
      const live = await role('walk-clerk');
      const deadRole = await role('walk-dead-role', true);
      const deadGrant = await role('walk-dead-grant', false, true);
      const principal = async (
        memberships: readonly (readonly [
          company: string | null,
          roleId: string,
          revoked?: boolean,
        ])[],
      ) => {
        const id = randomUUID();
        for (const [company, roleId, revoked = false] of memberships)
          await client.query(
            `INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id,revoked_at)
             VALUES ($1,$2,$3,$4,$5,$6,CASE WHEN $7::boolean THEN transaction_timestamp() END)`,
            [tenant, environment, randomUUID(), id, roleId, company, revoked],
          );
        return id;
      };
      // The oracle: the companies each principal may act in, written by hand.
      const ALL = 'every company';
      const principals = {
        pa: { id: await principal([[A, live]]), may: [A] },
        pb: { id: await principal([[B, live]]), may: [B] },
        pab: {
          id: await principal([
            [A, live],
            [B, live],
          ]),
          may: [A, B],
        },
        pall: { id: await principal([[null, live]]), may: ALL },
        revokedMembership: {
          id: await principal([[null, live, true]]),
          may: [],
        },
        revokedRole: { id: await principal([[null, deadRole]]), may: [] },
        revokedGrant: { id: await principal([[null, deadGrant]]), may: [] },
        stranger: { id: randomUUID(), may: [] },
      } as const;

      /** Every predicate's answer for one principal, company and pair. */
      const answers = async (
        principalId: string,
        company: string | null,
        [permission, resource]: Pair,
      ) => {
        await client.query(
          `SELECT set_config('north_star.tenant_id',$1,false),
                  set_config('north_star.environment_id',$2,false),
                  set_config('north_star.principal_id',$3,false)`,
          [tenant, environment, principalId],
        );
        const { rows } = await client.query<Record<string, boolean>>(
          `SELECT north_star_internal.company_may($1::uuid,$2,$3) AS company_may,
                  north_star_internal.ledger_may($1::uuid,$2,$3) AS ledger_may,
                  CASE WHEN ($2,$3) = ($4,$5) THEN north_star_internal.ledger_may_read($1::uuid) END AS ledger_may_read,
                  CASE WHEN $3 = $6 THEN north_star_internal.tax_granted($1::uuid,$2,'company') END AS tax_granted,
                  platform.document_granted($1::text,$2,$3) AS document_granted`,
          [company, permission, resource, ...JOURNAL, TAX[1]],
        );
        return rows[0]!;
      };

      await t.test(
        'company_may answers the hand-written oracle for every principal',
        async () => {
          for (const [name, { id, may }] of Object.entries(principals))
            for (const company of [A, B, UNKNOWN])
              for (const pair of [...GRANTED, UNGRANTED]) {
                const expected =
                  pair !== UNGRANTED &&
                  (may === ALL || (may as readonly string[]).includes(company));
                assert.equal(
                  (await answers(id, company, pair)).company_may,
                  expected,
                  `company_may oracle: ${name} in ${company === A ? 'A' : company === B ? 'B' : 'an unknown company'} on ${pair[0]}`,
                );
              }
        },
      );

      await t.test(
        'every hand-written predicate equals company_may for a named company',
        async () => {
          for (const [name, { id }] of Object.entries(principals))
            for (const company of [A, B, UNKNOWN])
              for (const pair of [...GRANTED, UNGRANTED]) {
                const row = await answers(id, company, pair);
                for (const [predicate, value] of Object.entries(row)) {
                  if (value === null) continue;
                  assert.equal(
                    value,
                    row.company_may,
                    `company_may equivalence: ${predicate} differs from company_may for ${name} on ${pair[0]}`,
                  );
                }
              }
        },
      );

      await t.test(
        'the NULL company differences are stated, never silently changed',
        async () => {
          // company_may and ledger_may never permit a NULL company. Three
          // hand-written predicates treat NULL as "unscoped memberships only"
          // (tax_granted, document_granted, ledger_may_read). A wrapper must keep
          // its caller's NULL behaviour or change it on purpose.
          const pall = await answers(principals.pall.id, null, JOURNAL);
          const pa = await answers(principals.pa.id, null, JOURNAL);
          assert.deepEqual(
            [pall, pa],
            [
              {
                company_may: false,
                ledger_may: false,
                ledger_may_read: true,
                tax_granted: null,
                document_granted: true,
              },
              {
                company_may: false,
                ledger_may: false,
                ledger_may_read: false,
                tax_granted: null,
                document_granted: false,
              },
            ],
          );
          const tax = await answers(principals.pa.id, null, TAX);
          assert.equal(tax.tax_granted, false);
          assert.equal(
            (await answers(principals.pall.id, null, TAX)).tax_granted,
            true,
          );
        },
      );

      await t.test('company_may is executable by its owner only', async () => {
        const { rows } = await client.query<{ entry: string }>(
          `SELECT r.rolname AS entry FROM pg_roles r
            WHERE NOT r.rolsuper
              AND r.oid <> (SELECT proowner FROM pg_proc WHERE oid = 'north_star_internal.company_may(uuid,text,text)'::regprocedure)
              AND has_function_privilege(r.oid, 'north_star_internal.company_may(uuid,text,text)'::regprocedure, 'EXECUTE')
            ORDER BY 1`,
        );
        assert.deepEqual(
          rows,
          [],
          'company_may is executable beyond its owner',
        );
      });

      await t.test(
        "review choices never drop a company's choice for another company's volume",
        async () => {
          // ME-2a fix round (finding 5): 70 newer choices in company B and one
          // older choice in company A. A reviewer in company A only sees A's
          // choice whatever B's volume; before, a bound of 64 taken across
          // companies pushed it out. The registration is a fixture kind, so
          // the candidates function and the list run exactly as released.
          const f = {
            tenantId: randomUUID(),
            environmentId: randomUUID(),
            principal: randomUUID(),
            company: A,
          };
          await pool.query(
            'INSERT INTO platform.tenants(id,slug) VALUES($1,$1::uuid::text)',
            [f.tenantId],
          );
          await pool.query(
            'INSERT INTO platform.environments(tenant_id,id,slug) VALUES($1,$2,$2::uuid::text)',
            [f.tenantId, f.environmentId],
          );
          await pool.query(
            'SELECT platform.set_release_approver_eligibility($1,$2,true,$3,$4)',
            [f.tenantId, f.principal, randomUUID(), randomUUID()],
          );
          await pool.query(`CREATE TABLE north_star_internal.walk_choice_targets(t uuid,e uuid,company uuid,id uuid,at timestamptz);
            CREATE FUNCTION north_star_internal.walk_choices(t uuid,e uuid) RETURNS TABLE(id uuid,company uuid,created_at timestamptz)
            LANGUAGE sql STABLE AS $$ SELECT w.id,w.company,w.at FROM north_star_internal.walk_choice_targets w WHERE (w.t,w.e)=(t,e) $$;
            CREATE FUNCTION north_star_internal.walk_choice_terms(uuid,uuid,uuid,uuid,text,text,uuid)
            RETURNS jsonb LANGUAGE sql AS $$ SELECT jsonb_build_object('label','walk choice') FROM north_star_internal.walk_choice_targets
              WHERE (t,e,id)=($1,$2,$7) AND company IS NOT DISTINCT FROM $4 $$;
            CREATE FUNCTION north_star_internal.walk_choice_consume(proof platform.staff_decision_proofs,facts jsonb)
            RETURNS text LANGUAGE sql AS $$ SELECT 'complete' $$;
            INSERT INTO platform.staff_decision_kinds(kind,outcomes,company_mode,label,terms_reader,consume_function,authority_function,choices_reader)
              VALUES('walk-choice','{accept}','required','Walk choice','walk_choice_terms','walk_choice_consume',
                'staff_release_approver_authority','walk_choices');`);
          const own = randomUUID();
          await pool.query(
            `INSERT INTO north_star_internal.walk_choice_targets
               SELECT $1::uuid,$2::uuid,$3::uuid,$4::uuid,'2026-01-01'::timestamptz
               UNION ALL SELECT $1::uuid,$2::uuid,$5::uuid,gen_random_uuid(),'2026-02-01'::timestamptz + n * interval '1 minute'
                 FROM generate_series(1,70) n`,
            [f.tenantId, f.environmentId, A, own, B],
          );
          // The released readers of company kinds carry no bound across
          // companies of their own (a 'none' kind has one company, NULL):
          // the candidates function bounds each reader per company.
          const bounded = await pool.query<{ reader: string }>(
            `SELECT DISTINCT k.choices_reader::text AS reader FROM platform.staff_decision_kinds k
               JOIN pg_proc p ON p.proname = k.choices_reader::text
               JOIN pg_namespace n ON n.oid = p.pronamespace AND n.nspname = 'north_star_internal'
              WHERE k.choices_reader IS NOT NULL AND k.company_mode <> 'none' AND p.prosrc ~* '\\mlimit\\M' ORDER BY 1`,
          );
          assert.deepEqual(
            bounded.rows.map((row) => row.reader),
            [],
            'company walk review choices: a choices reader bounds its rows across companies',
          );
          await withDecisionAccount(pool, connection, f, async (a) => {
            const choices = await a.identity.choices(a.handle);
            assert.deepEqual(
              choices
                .filter((row) => row.kind === 'walk-choice')
                .map((row) => [row.target, row.company]),
              [[own, A]],
              'company walk review choices: company B volume moved company A choices',
            );
          });
        },
      );
    } finally {
      client.release();
    }
  });
});
