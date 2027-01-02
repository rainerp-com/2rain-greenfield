// postgres-suite: postgres-294 (estimate 50 s)
/**
 * DOOR-1, slice 1a: a company's own program reads one list through the door, and
 * nothing else happens. On two record types that no line of the program names.
 * Every call here goes the whole way: over a port of this machine to the front,
 * over a socket to the answering process, on their own real database logins.
 */
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import test from 'node:test';

import type pg from 'pg';

import { PostgresCurrentPolicyGateway } from '../../packages/postgres-provider/src/current-policy.js';
import { PostgresRequestRuntimeViewService } from '../../packages/postgres-provider/src/request-runtime-view-service.js';
import { AuthenticatedRequestEntryAdapter } from '../../packages/runtime/src/request-context.js';
import { AuthenticatedRequestRuntimeEntryAdapter } from '../../packages/runtime/src/request-runtime-view.js';
import {
  callTrustedDefiner,
  withReadSnapshot,
  withTrustedRequestRead,
  withTrustedRequestTransaction,
} from '../../packages/postgres-provider/src/request-context.js';
import {
  SemanticQueryPolicyDeniedError,
  SEMANTIC_QUERY_REQUEST_VERSION,
} from '../../packages/runtime/src/semantic-query-gateway.js';
import { writesOf } from '../helpers/definer-writes.js';
import {
  NS,
  QUILLONS,
  sha,
  sharedRead,
  withProgramDoorWorld,
  ZIBBETS,
} from '../helpers/program-door-world.js';

const NOTHING = { error: 'Nothing here that this app may use.' };
const NOT_ACCEPTED = { error: 'Not accepted.' };
/** What the answering login reads beside the records: which design its customer
 * runs, and the rights and the trail of the program that calls. */
const PROGRAM_READS = [
  'active_release_pointers',
  'app_package_revisions',
  'current_policy_epochs',
  'current_policy_memberships',
  'current_policy_permission_grants',
  'current_policy_roles',
  'customization_patches',
  'fresh_tenant_install_evidence',
  'fresh_tenant_intermediate_release_admissions',
  'release_activation_swap_receipts',
  'release_activation_verification_receipts',
  'tenant_release_admissions',
  'tenant_release_chunk_links',
  'tenant_release_projection_links',
  'tenant_releases',
  'trust_action_invocations',
];

test('a program reads one list through the door, and nothing else', async (t) => {
  await withProgramDoorWorld(async (world) => {
    const { pool, pools, scope: companyA, secondCompany: companyB } = world;
    const [tenant, environment] = world.tenantScope;
    for (const name of ['Alder', 'Birch', 'Cedar', 'Dogwood', 'Elm'])
      await world.zibbet(name);
    await world.zibbet('Fir of the second yard', companyB);
    for (const name of ['Quay', 'Quoin']) await world.quillon(name);

    const reader = await world.role(await world.reads(['custom_zibbet']));
    const planner = await world.connect(companyA, reader);
    const names = (body: { records?: { values: Record<string, unknown> }[] }) =>
      body.records?.map((record) => String(Object.values(record.values)[0]));

    await t.test('page by page it equals the list of the staff', async () => {
      const staff = await world.staffList(ZIBBETS, {
        [`${NS}parameter.custom_zibbet_list_legal_entity_scope`]: companyA,
      });
      assert.equal(staff.length, 5);
      const told: { id: string; values: Record<string, unknown> }[] = [];
      let after: string | null = null;
      let pages = 0;
      do {
        const page = await world.call(planner.connection, planner.key, {
          list: ZIBBETS,
          after,
          most: 2,
        });
        assert.equal(page.status, 200, JSON.stringify(page.body));
        told.push(...page.body.records!);
        after = page.body.next!;
        pages += 1;
      } while (after !== null);
      assert.equal(pages, 3);
      const by = (a: { id: string }, b: { id: string }) =>
        a.id < b.id ? -1 : 1;
      assert.deepEqual(
        told.map(({ id, values }) => ({ id, values })).sort(by),
        staff
          .map(({ recordId, values }) => ({ id: recordId, values }))
          .sort(by),
      );
      const { rows } = await pool.query<{ usename: string }>(
        "SELECT DISTINCT usename FROM pg_stat_activity WHERE usename IN ('north_star_door','north_star_program') ORDER BY 1",
      );
      assert.deepEqual(
        rows.map((row) => row.usename),
        ['north_star_door', 'north_star_program'],
      );
    });

    await t.test(
      'a program of another company is told only of its own, and cannot name one',
      async () => {
        const other = await world.connect(companyB, reader);
        const page = await world.call(other.connection, other.key, {
          list: ZIBBETS,
        });
        assert.deepEqual(names(page.body), ['Fir of the second yard']);
        // Its key at the first company's address.
        const crossed = await world.call(planner.connection, other.key, {
          list: ZIBBETS,
        });
        assert.deepEqual([crossed.status, crossed.body], [401, NOT_ACCEPTED]);
        const named = await world.call(other.connection, other.key, {
          list: ZIBBETS,
          [`${NS}parameter.custom_zibbet_list_legal_entity_scope`]: companyA,
        });
        assert.equal(named.status, 400);
      },
    );

    await t.test(
      'a list without its tick, one that is not there and an act answer alike',
      async () => {
        await world.forgetCalls();
        for (const list of [
          `${NS}query.posted_stock_balance_list`,
          `${NS}query.custom_nothing_list`,
          `${NS}query.custom_zibbet_get`,
          `${NS}operation.custom_zibbet_create`,
        ]) {
          const said = await world.call(planner.connection, planner.key, {
            list,
          });
          assert.deepEqual([said.status, said.body], [404, NOTHING], list);
        }
        const trail = await pool.query(
          `SELECT DISTINCT execution_principal_kind AS kind, channel, outcome, initiating_human_id AS person
             FROM platform.trust_action_invocations WHERE execution_principal_id=$1`,
          [planner.principal],
        );
        assert.deepEqual(trail.rows, [
          { kind: 'SERVICE', channel: 'API', outcome: 'DENIED', person: null },
        ]);
      },
    );

    await t.test(
      'a type that all companies share is told by its own tick alone',
      async () => {
        await world.forgetCalls();
        const both = await world.role(await world.reads(['custom_quillon']));
        const shop = await world.connect(companyA, both);
        const ask = () =>
          world.call(shop.connection, shop.key, { list: QUILLONS });
        assert.deepEqual((await ask()).body, NOTHING, 'the read alone');
        const mark = [sharedRead('custom_quillon')] as const;
        // In another role of the same program it adds nothing.
        const apart = await world.role(mark);
        await world.member(shop.principal, apart, companyA);
        assert.deepEqual((await ask()).body, NOTHING, 'the tick apart');
        await world.grant(both, mark);
        assert.deepEqual(names((await ask()).body)!.sort(), ['Quay', 'Quoin']);
        // The same role held by a person of one company: refused as ever.
        const priya = randomUUID();
        await world.member(priya, both, companyA);
        const view = await personView(priya);
        await assert.rejects(
          world.app.runtime.queryGateway.invoke(view, {
            schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
            queryId: QUILLONS,
            arguments: { includeArchived: false },
          }),
          SemanticQueryPolicyDeniedError,
        );
        // Nor on a type of ours, where a person's own tick would open it.
        const contacts = await world.role([
          ...(await world.reads(['party'])),
          sharedRead('party'),
        ]);
        const paul = randomUUID();
        await world.member(paul, contacts, companyA);
        await assert.rejects(
          world.app.runtime.queryGateway.invoke(await personView(paul), {
            schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
            queryId: `${NS}query.party_list`,
            arguments: { includeArchived: false },
          }),
          SemanticQueryPolicyDeniedError,
          'a person was told by the tick of a program',
        );
        await world.revoke(both, sharedRead('custom_quillon')[0]);
        assert.deepEqual((await ask()).body, NOTHING, 'the tick taken off');
      },
    );

    await t.test(
      'a column that an engine works out is named as not given, never blank or zero',
      async () => {
        await world.forgetCalls();
        const types = ['item', 'custom_zibbet', 'posted_stock_balance'];
        const stock = await world.role([
          ...(await world.reads(types)),
          sharedRead('item'),
        ]);
        const shop = await world.connect(companyA, stock);
        const ask = async (list: string) =>
          (await world.call(shop.connection, shop.key, { list })).body;
        // Every column of the company's own list: a value of the record, or named.
        const items = await ask(`${NS}query.item_stock_list`);
        assert.ok(items.records!.length > 0);
        for (const label of ['On hand', 'Usable', 'Reserved', 'Available'])
          assert.ok(items.notGiven!.includes(label), label);
        assert.ok(!items.notGiven!.includes('SKU'));
        for (const { values } of items.records!)
          assert.deepEqual(
            Object.keys(values).filter((id) => !id.startsWith(`${NS}field.`)),
            [],
          );
        // A list whose rows an engine completes: its stored records, and what is
        // missing.
        const balances = await ask(`${NS}query.posted_stock_balance_list`);
        assert.ok(balances.records!.length > 0, JSON.stringify(balances));
        // Also what a list shows of a type that is not ticked for this app.
        assert.ok(
          balances.notGiven!.includes('Location: the name (the ID is given)'),
          String(balances.notGiven),
        );
        // Nothing is missing from a list of values alone.
        assert.equal((await ask(ZIBBETS)).notGiven, undefined);
      },
    );

    await t.test(
      'an address that is not there, a wrong key and one switched off answer alike',
      async () => {
        await world.forgetCalls();
        const wrong = randomBytes(32).toString('base64url');
        const from = '127.0.0.9';
        const asked = { list: ZIBBETS };
        const answers = [
          await world.call(randomUUID(), planner.key, asked, { from }),
          await world.call(planner.connection, wrong, asked, { from }),
          await world.call(planner.connection, null, asked, { from }),
        ];
        await world.setStatus(planner, 'paused');
        answers.push(
          await world.call(planner.connection, planner.key, asked, { from }),
        );
        await world.setStatus(planner, 'active');
        for (const said of answers)
          assert.deepEqual([said.status, said.body], [401, NOT_ACCEPTED]);
        assert.equal(
          (await world.call(planner.connection, planner.key, asked)).status,
          200,
        );
      },
    );

    await t.test('a wrong key does not use up the program', async () => {
      await world.forgetCalls();
      const from = '127.0.0.7';
      const wrong = randomBytes(32).toString('base64url');
      const statuses: number[] = [];
      for (let time = 0; time < 100; time += 1)
        statuses.push(
          (
            await world.call(
              planner.connection,
              wrong,
              { list: ZIBBETS },
              { from },
            )
          ).status,
        );
      // The source is stopped before the database is asked; the program is not.
      assert.equal(statuses.filter((status) => status === 401).length, 30);
      assert.equal(statuses.filter((status) => status === 429).length, 70);
      const own = await world.call(planner.connection, planner.key, {
        list: ZIBBETS,
      });
      assert.equal(own.status, 200);
    });

    await t.test('what the front refuses before it asks', async () => {
      await world.forgetCalls();
      const from = '127.0.0.11';
      const said = async (more: Parameters<typeof world.call>[3]) =>
        (
          await world.call(
            planner.connection,
            planner.key,
            { list: ZIBBETS },
            { from, ...more },
          )
        ).status;
      assert.equal(
        await said({ headers: { origin: 'https://a.example' } }),
        403,
      );
      assert.equal(await said({ raw: Buffer.alloc(256 * 1024 + 1, 32) }), 413);
      assert.equal(await said({ raw: 'not json' }), 400);
      assert.equal(
        await said({ raw: JSON.stringify({ list: ZIBBETS, most: 201 }) }),
        400,
      );
    });

    await t.test(
      'two at a time for a program, three for its company, 120 a minute',
      async () => {
        await world.forgetCalls();
        const second = await world.connect(companyA, reader);
        const outcome = async (program: typeof planner) =>
          (await world.pass(program, randomBytes(32))).outcome;
        assert.deepEqual(
          [
            await outcome(planner),
            await outcome(planner),
            await outcome(planner),
            await outcome(second),
            await outcome(second),
          ],
          ['open', 'open', 'tooMany', 'open', 'tooMany'],
        );
        // One that was taken late still runs when its minute is over.
        await world.forgetCalls();
        const long = [await world.taken(planner), await world.taken(planner)];
        await pool.query(
          "UPDATE platform.connection_calls SET opened_at=opened_at-interval '70 seconds',deadline=clock_timestamp()+interval '10 seconds'",
        );
        assert.equal(await outcome(planner), 'tooMany');
        await world.close(long[0]!);
        assert.equal(await outcome(planner), 'open');
        await world.forgetCalls();
        for (let time = 0; time < 120; time += 1)
          await world.close(await world.taken(planner));
        const over = await world.call(planner.connection, planner.key, {
          list: ZIBBETS,
        });
        assert.equal(over.status, 429);
        assert.match(
          over.body.error!,
          /^Too many calls\. Try again in \d+ sec/u,
        );
        assert.equal(await outcome(second), 'open', 'another program goes on');
        // A minute later the rows of those calls serve the next ones.
        const rows = async () =>
          (
            await pool.query<{ n: number }>(
              'SELECT count(*)::int AS n FROM platform.connection_calls',
            )
          ).rows[0]!.n;
        const kept = await rows();
        await pool.query(
          "UPDATE platform.connection_calls SET opened_at=opened_at-interval '2 minutes',take_by=take_by-interval '2 minutes',deadline=deadline-interval '2 minutes'",
        );
        const later = await world.taken(planner);
        assert.equal(await rows(), kept);
        await world.close(later);
      },
    );

    await t.test('a pass is taken once', async () => {
      await world.forgetCalls();
      const request = randomBytes(32);
      const { pass } = await world.pass(planner, request);
      assert.equal(await world.take(pass!, randomBytes(32)), undefined);
      const both = await Promise.all([
        world.take(pass!, request),
        world.take(pass!, request),
      ]);
      assert.equal(both.filter(Boolean).length, 1, 'two took one pass');
      // The first transaction of its work fails: the pass stays used.
      const held = { ...both.find(Boolean)!, digest: request };
      await assert.rejects(
        withTrustedRequestTransaction(
          pools.program,
          await world.contextOf(held),
          () => Promise.reject(new Error('the work failed')),
        ),
        /the work failed/u,
      );
      assert.equal(await world.take(pass!, request), undefined);
      await world.close(held);
    });

    await t.test(
      'the handle is good for its own request, in time, until it is closed',
      async () => {
        await world.forgetCalls();
        const held = await world.taken(planner);
        const works = async (more: Partial<typeof held> = {}) =>
          withTrustedRequestTransaction(
            pools.program,
            await world.contextOf({ ...held, ...more }),
            async (client) =>
              (await client.query<{ n: number }>('SELECT 1 AS n')).rows[0]!.n,
          );
        assert.equal(await works(), 1);
        const ended = { name: 'AuthenticationRequiredError' };
        await assert.rejects(
          works({ handle: randomBytes(32).toString('hex') }),
          ended,
          'a guessed handle',
        );
        await assert.rejects(
          works({ digest: randomBytes(32) }),
          ended,
          'another request',
        );
        await assert.rejects(
          works({ principal_id: world.owner }),
          ended,
          'another name',
        );
        // The pages' login is not asked at all, and answers no program.
        await assert.rejects(
          withTrustedRequestTransaction(
            pools.runtime,
            await world.contextOf(held),
            () => Promise.resolve(0),
          ),
          { name: 'UnsafeDatabaseRoleError' },
        );
        await assert.rejects(
          callTrustedDefiner(
            pools.program,
            await world.contextOf(held),
            'SELECT 1',
            [],
          ),
          /carries no call of a program/u,
        );
        await pool.query(
          'UPDATE platform.connection_calls SET deadline=clock_timestamp() WHERE deadline IS NOT NULL',
        );
        await assert.rejects(works(), ended, 'after its deadline');
        await world.forgetCalls();
        const next = await world.taken(planner);
        await world.close(next);
        await assert.rejects(works(next), ended, 'after it was closed');
      },
    );

    await t.test(
      'switched off in the middle of a page: the page is not sent',
      async () => {
        await world.forgetCalls();
        const page = async (meanwhile: () => Promise<unknown>) => {
          const held = await world.taken(planner);
          const context = await world.contextOf(held);
          try {
            return await withReadSnapshot(pools.program, async () => {
              const count = await withTrustedRequestRead(
                pools.program,
                context,
                async (client) =>
                  (
                    await client.query<{ n: number }>(
                      'SELECT count(*)::int AS n FROM platform.active_release_pointers',
                    )
                  ).rows[0]!.n,
              );
              await meanwhile();
              return count;
            });
          } finally {
            await world.close(held);
          }
        };
        assert.equal(await page(() => Promise.resolve()), 1, 'left on');
        // On again whatever is found, for the tests that follow.
        await assert
          .rejects(
            page(() => world.setStatus(planner, 'paused')),
            {
              name: 'AuthenticationRequiredError',
              message: 'program call ended',
            },
          )
          .finally(() => world.setStatus(planner, 'active'));
        // Its key ended is the same.
        const replaced = await world.connect(companyA, reader);
        const held = await world.taken(replaced);
        await world.newKey(replaced);
        await assert.rejects(
          withTrustedRequestTransaction(
            pools.program,
            await world.contextOf(held),
            () => Promise.resolve(0),
          ),
          { name: 'AuthenticationRequiredError' },
        );
      },
    );

    await t.test(
      'switching off waits for a write that is under way',
      async () => {
        await world.forgetCalls();
        const held = await world.taken(planner);
        const order: string[] = [];
        let off: Promise<void> | undefined;
        await withTrustedRequestTransaction(
          pools.program,
          await world.contextOf(held),
          async () => {
            off = world.setStatus(planner, 'paused').then(() => {
              order.push('off');
            });
            // Until it is seen to wait, or has not waited.
            while (order.length === 0) {
              const { rows } = await pool.query<{ n: number }>(
                "SELECT count(*)::int AS n FROM pg_stat_activity WHERE usename='north_star_runtime' AND wait_event_type='Lock'",
              );
              if (rows[0]!.n > 0) break;
            }
            order.push('written');
          },
        );
        await off;
        await world.setStatus(planner, 'active');
        assert.deepEqual(order, ['written', 'off'], 'it did not wait');
      },
    );

    // Before anything below makes that login a member for a while.
    await t.test(
      'the logins hold exactly what the list for the owner says',
      async () => {
        // Every right written down for the two, in every schema there is.
        const { rows } = await pool.query<{ who: string; what: string }>(
          `WITH both_of AS (SELECT oid FROM pg_roles WHERE rolname IN ('north_star_door','north_star_program'))
            SELECT a.grantee::regrole::text AS who, 'runs '||p.proname AS what
             FROM pg_proc p, LATERAL aclexplode(p.proacl) a WHERE a.grantee IN (TABLE both_of)
            UNION ALL SELECT a.grantee::regrole::text, a.privilege_type||' '||CASE WHEN c.relnamespace='north_star_module'::regnamespace
                THEN 'records' ELSE c.oid::regclass::text END FROM pg_class c, LATERAL aclexplode(c.relacl) a WHERE a.grantee IN (TABLE both_of)
            UNION ALL SELECT a.grantee::regrole::text, a.privilege_type||' of a column of '||c.attrelid::regclass
             FROM pg_attribute c, LATERAL aclexplode(c.attacl) a WHERE a.grantee IN (TABLE both_of)
            UNION ALL SELECT a.grantee::regrole::text, a.privilege_type||' '||n.nspname FROM pg_namespace n, LATERAL aclexplode(n.nspacl) a WHERE a.grantee IN (TABLE both_of)
            UNION ALL SELECT m.member::regrole::text, 'as '||m.roleid::regrole FROM pg_auth_members m WHERE m.member IN (TABLE both_of)
            UNION ALL SELECT m.roleid::regrole::text, 'is '||m.member::regrole FROM pg_auth_members m WHERE m.roleid IN (TABLE both_of)
            UNION ALL SELECT o.refobjid::regrole::text, 'owns '||o.objid FROM pg_shdepend o WHERE o.deptype='o' AND o.refobjid IN (TABLE both_of)`,
        );
        const said = [
          ...new Set(rows.map(({ who, what }) => `${who}: ${what}`)),
        ].sort();
        assert.deepEqual(
          said,
          [
            'north_star_door: USAGE platform',
            'north_star_door: runs connection_call_open',
            'north_star_door: runs connection_call_refused',
            // PROGRAMS-APPS-SIGNED-1: whether programs are open here, before it listens.
            'north_star_door: runs programs_here',
            ...[
              'INSERT platform.trust_action_invocations',
              ...PROGRAM_READS.map((table) => `SELECT platform.${table}`),
              'SELECT records',
              'USAGE north_star_internal',
              'USAGE north_star_module',
              'USAGE platform',
              'runs connection_call_close',
              'runs connection_call_principal',
              'runs connection_pass_take',
              'runs item_followed',
              'runs nsm_search_key_v1',
              'runs nsm_unicode_case_fold_v1',
              'runs part_reads',
              'runs part_things_read',
              'runs part_acts',
              'runs part_press',
              'runs part_state',
              'runs parts_of',
              'runs pg_advisory_xact_lock',
              // CHANGE-RULE-THEN-1 (0560): what the write of a program is held to where its
              // record was posted. Without a live call none of them tells anything, and never an amount.
              'runs posting_rule_standing',
              'runs posting_rule_then',
              'runs posting_rule_types',
              ...[
                'answer',
                'close',
                'days',
                'number',
                'open',
                'stand',
                'write',
              ].map((name) => `runs program_act_${name}`),
              'runs program_ask_open',
              'runs program_ask_withdraw',
              'runs program_asks',
              'runs program_fields_signed',
              'runs program_scope',
              'runs program_signed_now',
              'runs program_type',
              'runs program_wishes_say',
              'runs programs_here',
              'runs read_tenant_release_artifacts',
              'runs thing_answers',
              'runs trust_json_contains_exposed_classified_value',
              'runs trusted_environment_id',
              'runs trusted_tenant_id',
            ].map((what) => `north_star_program: ${what}`),
          ].sort(),
        );
        // And what is open to everybody, or comes in some other way: no table more,
        // and no function that works with the rights of another but a trigger.
        const { rows: more } = await pool.query<{ name: string }>(
          `SELECT c.oid::regclass::text AS name FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
            WHERE n.nspname NOT IN ('pg_catalog','information_schema') AND n.nspname !~ '^pg_' AND c.relkind IN ('r','p','v','m','f')
              AND CASE WHEN c.relrowsecurity AND c.relforcerowsecurity AND has_table_privilege('north_star_program',c.oid,'SELECT')
                    AND EXISTS (SELECT FROM aclexplode(c.relacl) a WHERE a.grantee='north_star_program'::regrole)
                  THEN (n.nspname,c.relname)<>('platform','trust_action_invocations')
                    AND (has_table_privilege('north_star_program',c.oid,'INSERT,UPDATE,DELETE,TRUNCATE') OR has_any_column_privilege('north_star_program',c.oid,'INSERT,UPDATE'))
                  ELSE has_any_column_privilege('north_star_program',c.oid,'SELECT,INSERT,UPDATE') OR has_table_privilege('north_star_program',c.oid,'DELETE,TRUNCATE') END
           UNION ALL SELECT p.oid::regprocedure::text FROM pg_proc p
            WHERE p.prosecdef AND p.prorettype<>'trigger'::regtype AND has_function_privilege('north_star_program',p.oid,'EXECUTE')
              AND NOT EXISTS (SELECT FROM aclexplode(p.proacl) a WHERE a.grantee='north_star_program'::regrole)`,
        );
        assert.deepEqual(more, []);
        // And the front, which faces the internet, in whatever way: its own two.
        const { rows: front } = await pool.query<{ name: string }>(
          `SELECT DISTINCT p.proname AS name FROM pg_proc p
            WHERE p.prorettype<>'trigger'::regtype AND has_function_privilege('north_star_door',p.oid,'EXECUTE')
              AND (p.prosecdef OR p.proname LIKE 'program\\_%' OR p.proname LIKE 'connection\\_%') ORDER BY 1`,
        );
        assert.deepEqual(
          front.map(({ name }) => name),
          ['connection_call_open', 'connection_call_refused', 'programs_here'],
        );
        // Rules add up, so each table it reads has exactly one that counts for it, one
        // for everybody included, and that one asks for the live call. The table of
        // rights asks by the memberships, which ask it.
        const { rows: rules } = await pool.query<{ name: string; of: string }>(
          `SELECT c.oid::regclass::text AS name, string_agg(coalesce(p.polname,'none'), ',') AS of
             FROM pg_class c CROSS JOIN LATERAL aclexplode(c.relacl) a
             LEFT JOIN pg_policy p ON p.polrelid=c.oid AND p.polcmd IN ('r','*')
              AND EXISTS (SELECT FROM unnest(p.polroles) x WHERE x=0 OR pg_has_role('north_star_program',x,'USAGE'))
            WHERE a.grantee='north_star_program'::regrole AND a.privilege_type='SELECT'
            GROUP BY c.oid HAVING count(*)<>1 OR NOT bool_and(p.polname='program_reads' AND pg_get_expr(p.polqual,p.polrelid)
              ~ CASE WHEN c.relname IN ('current_policy_roles','current_policy_permission_grants') THEN 'platform\\.current_policy_memberships'
                  WHEN c.relnamespace='north_star_module'::regnamespace THEN 'north_star_internal\\.program_(type|scope)\\('
                  ELSE 'north_star_internal\\.program_scope\\(\\)' END)`,
        );
        assert.deepEqual(rules, []);
        await assert.rejects(
          pools.door.query('SELECT 1 FROM platform.connections'),
          /permission denied/u,
        );
        await assert.rejects(
          pools.door.query('SELECT platform.connection_pass_take($1,$2)', [
            'a',
            sha('a'),
          ]),
          /permission denied/u,
        );
        await assert.rejects(
          pools.runtime.query('SELECT platform.connection_pass_take($1,$2)', [
            'a',
            sha('a'),
          ]),
          /permission denied/u,
        );
        for (const role of [
          'north_star_runtime',
          'north_star_module_runtime',
          'north_star_module_materializer',
          'north_star_identity',
        ])
          await assert.rejects(
            pools.program.query(`SET ROLE ${role}`),
            /permission denied/u,
            role,
          );
      },
    );

    await t.test(
      'the answering login waits briefly, and holds nobody up for long',
      async () => {
        await world.forgetCalls();
        const table = await world.tableOf('custom_zibbet');
        const { rows } = await pools.program.query<Record<string, string>>(
          `SELECT current_setting('lock_timeout') AS lock, current_setting('statement_timeout') AS statement,
             current_setting('idle_in_transaction_session_timeout') AS idle,
             (SELECT rolconnlimit::text FROM pg_roles WHERE rolname=session_user) AS connections`,
        );
        assert.deepEqual(rows[0], {
          lock: '2s',
          statement: '10s',
          idle: '15s',
          connections: '10',
        });
        // While a change of the design holds the table, a call gives up soon.
        const change = await pool.connect();
        try {
          await change.query('BEGIN');
          await change.query(`LOCK TABLE ${table} IN ACCESS EXCLUSIVE MODE`);
          const from = performance.now();
          const { status } = await world.call(planner.connection, planner.key, {
            list: ZIBBETS,
          });
          assert.ok(status >= 500, String(status));
          assert.ok(performance.now() - from < 6_000, 'it waited on');
        } finally {
          await change.query('ROLLBACK');
          change.release();
        }
        // One that is taken over lifts its own limits and holds the connection:
        // turning off gives up after a while, ending the keys does not, and then
        // no call reads any more.
        await world.forgetCalls();
        const held = await world.taken(planner);
        const bad = await pools.program.connect();
        try {
          await bad.query('SET idle_in_transaction_session_timeout=0');
          await bad.query('BEGIN');
          const scope = [
            ...world.tenantScope,
            held.handle,
            held.digest.toString('hex'),
          ];
          const mine = 'platform.connection_call_principal($1,$2,$3,$4,true)';
          const { rows: one } = await bad.query<{ p: string | null }>(
            `SELECT ${mine} AS p`,
            scope,
          );
          assert.equal(one[0]!.p, planner.principal);
          await assert.rejects(
            world.setStatus(planner, 'paused'),
            /lock timeout/u,
          );
          await world.byOwner('SELECT platform.connection_key_end_all($1,$2)', [
            planner.company,
            planner.connection,
          ]);
          const { rows: none } = await bad.query<{ p: string | null }>(
            `SELECT ${mine} AS p`,
            scope,
          );
          assert.equal(none[0]!.p, null, 'it reads on without a key');
        } finally {
          await bad.query('ROLLBACK');
          bad.release(true);
        }
        Object.assign(planner, await world.newKey(planner));
        // Itself it can take no lock that stops a page from reading or writing.
        for (const mode of ['SHARE ROW EXCLUSIVE', 'EXCLUSIVE', 'SHARE'])
          await assert.rejects(
            world.as(pools.program, planner.principal, (client) =>
              client.query(`LOCK TABLE ${table} IN ${mode} MODE`),
            ),
            /permission denied/u,
            mode,
          );
      },
    );

    await t.test(
      'no report runs past the live call and the tick: a function with rights of its own asks first',
      async () => {
        await world.forgetCalls();
        // Every such function that this login may run, with what it asks before
        // it reads. A report of the pages is opened for apps by a line here, and
        // only when it asks for the live call and for `program_type` of every
        // type that it reads; until then its column is told as not given.
        const functions: Readonly<
          Record<string, { asks: RegExp; run: string; says?: unknown }>
        > = {
          connection_call_close: {
            asks: /connection_calls/u,
            run: 'platform.connection_call_close(gen_random_uuid()::text,NULL,NULL)',
          },
          connection_call_principal: {
            asks: /program_call\(/u,
            run: "platform.connection_call_principal(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),'a','a',false)",
          },
          connection_pass_take: {
            asks: /connection_calls/u,
            run: "platform.connection_pass_take('a',sha256('a'))",
          },
          // PARTS-2, reads: for the company of the call alone.
          part_reads: {
            asks: /part_scope\(\)/u,
            run: "platform.part_reads(ARRAY['a.b:part.c'])",
          },
          part_things_read: {
            asks: /part_scope\(\)/u,
            run: 'platform.part_things_read()',
          },
          // PARTS-2: for the company of the call alone.
          item_followed: {
            asks: /thing_answers\(company/u,
            run: `north_star_internal.item_followed('${companyA}',ARRAY[gen_random_uuid()],current_date)`,
          },
          part_acts: {
            asks: /parts_of\(acts\)/u,
            run: "north_star_internal.part_acts(ARRAY['a.b:operation.c'],NULL)",
          },
          part_press: {
            asks: /parts_of\(acts\)/u,
            run: "north_star_internal.part_press(ARRAY['a.b:operation.c'],NULL,false)",
          },
          part_state: {
            asks: /part_scope\(\)/u,
            run: `platform.part_state(ARRAY['${companyA}'::uuid],ARRAY['a.b:part.c'],NULL)`,
          },
          parts_of: {
            asks: /part_scope\(\)/u,
            run: "platform.parts_of(ARRAY['a.b:operation.c'])",
          },
          thing_answers: {
            asks: /part_scope\(\)/u,
            run: `north_star_internal.thing_answers('${companyA}','a.b',ARRAY[gen_random_uuid()],current_date)`,
          },
          // CHANGE-RULE-THEN-1: for the company of the call alone.
          posting_rule_standing: {
            asks: /part_scope\(\)/u,
            run: `north_star_internal.posting_rule_standing('${companyA}',ARRAY['a.b:entity.c'],ARRAY[gen_random_uuid()])`,
          },
          posting_rule_then: {
            asks: /part_scope\(\)/u,
            run: "north_star_internal.posting_rule_then(gen_random_uuid(),'a.b:entity.c')",
          },
          posting_rule_types: {
            asks: /part_scope\(\)/u,
            run: 'north_star_internal.posting_rule_types()',
          },
          program_act_answer: {
            asks: /program_scope\(\)/u,
            run: "platform.program_act_answer('a',gen_random_uuid())",
          },
          program_act_close: {
            asks: /program_act_now\(\)/u,
            run: "platform.program_act_close('{}')",
          },
          program_act_days: {
            asks: /program_act_now\(\)/u,
            run: `platform.program_act_days('${companyA}',now(),ARRAY[0])`,
          },
          program_act_number: {
            asks: /program_act_now\(\)/u,
            run: "platform.program_act_number('a')",
          },
          program_act_open: {
            asks: /program_call\(/u,
            run: "platform.program_act_open('a',gen_random_uuid(),gen_random_uuid(),gen_random_uuid(),0)",
          },
          program_act_stand: {
            asks: /program_scope\(\)/u,
            run: `platform.program_act_stand('${NS}operation.custom_zibbet_create')`,
          },
          program_act_write: {
            asks: /program_act_now\(\)/u,
            run: "platform.program_act_write(gen_random_uuid(),NULL,'{}')",
          },
          program_ask_open: {
            asks: /program_asking\(\)/u,
            run: "platform.program_ask_open('a',gen_random_uuid(),NULL,NULL,'{}','{}',NULL)",
          },
          program_ask_withdraw: {
            asks: /program_asking\(\)/u,
            run: 'platform.program_ask_withdraw(gen_random_uuid(),gen_random_uuid())',
          },
          program_asks: {
            asks: /program_scope\(\)/u,
            run: 'platform.program_asks(NULL)',
          },
          program_fields_signed: {
            asks: /program_scope\(\)/u,
            run: 'platform.program_fields_signed()',
          },
          program_scope: {
            asks: /program_call\(/u,
            run: 'north_star_internal.program_scope()',
          },
          program_signed_now: {
            asks: /program_scope\(\)/u,
            run: 'north_star_internal.program_signed_now()',
          },
          program_wishes_say: {
            asks: /program_asking\(\)/u,
            run: "platform.program_wishes_say('[]')",
          },
          program_type: {
            asks: /program_scope\(\)/u,
            run: `north_star_internal.program_type('${NS}entity.custom_zibbet',false)`,
          },
          read_tenant_release_artifacts: {
            asks: /program_(scope|call)\(|trusted_tenant_id\(\)/u,
            run: 'platform.read_tenant_release_artifacts(gen_random_uuid())',
          },
          // PROGRAMS-APPS-SIGNED-1: two yes or no of the whole store, asked before
          // the process listens. It reads nothing of a company.
          programs_here: {
            asks: /^\s*SELECT north_star_internal\.code_open\('programs'\), EXISTS \(SELECT FROM north_star_internal\.staff_store_mode WHERE mode='pilot'\)\s*$/u,
            run: 'platform.programs_here()',
            says: { open: true, signs: false },
          },
        };
        const { rows } = await pool.query<{ name: string; source: string }>(
          `SELECT p.proname AS name, p.prosrc AS source FROM pg_proc p
            WHERE p.prosecdef AND p.prorettype<>'trigger'::regtype AND has_function_privilege('north_star_program',p.oid,'EXECUTE') ORDER BY 1`,
        );
        assert.deepEqual(
          rows.map(({ name }) => name),
          Object.keys(functions).sort(),
        );
        for (const { name, source } of rows) {
          assert.match(source, functions[name]!.asks, name);
          // Without a live call it says nothing, whatever the settings are.
          const said = await world
            .as(pools.program, planner.principal, async (client) =>
              (
                await client.query<{ said: unknown }>(
                  `SELECT to_jsonb(x) AS said FROM ${functions[name]!.run} x`,
                )
              ).rows.filter(({ said }) => said !== null && said !== false),
            )
            .catch((error: Error) => {
              assert.match(error.message, /program\.|connection\.|denied/u);
              return [];
            });
          const { says } = functions[name]!;
          assert.deepEqual(
            said,
            says === undefined ? [] : [{ said: says }],
            name,
          );
        }
      },
    );

    await t.test(
      'the answering login leaves no trail row, yes or approval in the name of a person',
      () =>
        world.asMember(async () => {
          await world.forgetCalls();
          const denied = (work: Promise<unknown>, how: RegExp, what: string) =>
            assert.rejects(
              work,
              (error: Error) => {
                assert.match(error.message, how, what);
                return true;
              },
              what,
            );
          const row = `INSERT INTO platform.trust_action_invocations(tenant_id,environment_id,invocation_id,invocation_version,request_id,action_id,channel,
            outcome,correlation_id,release_id,release_content_hash,execution_principal_kind,execution_principal_id,initiating_human_id,
            policy_evidence_version,policy_decision,policy_version,policy_evaluator_version,policy_inputs,metadata,failure_code)
          SELECT $1,$2,gen_random_uuid(),'northstar.action-invocation/v1',current_setting('north_star.request_id')::uuid,'test:made.up',$3,'DENIED',
            gen_random_uuid(),r.release_id,r.content_hash,$4,$5,$6,'northstar.policy-decision-evidence/v1','DENY','v','v',$7::jsonb,'{}','TEST'
            FROM platform.active_release_pointers p JOIN platform.tenant_releases r USING (tenant_id,environment_id,release_id)
           WHERE (p.tenant_id,p.environment_id)=($1,$2)`;
          const write = (
            client: pg.PoolClient,
            kind: string,
            who: string,
            person: string | null = null,
            channel = 'API',
            company?: string,
          ) =>
            client.query(row, [
              tenant,
              environment,
              channel,
              kind,
              who,
              person,
              JSON.stringify(
                company
                  ? {
                      legalEntityId: {
                        classification: 'INTERNAL',
                        representation: 'VALUE',
                        value: company,
                      },
                    }
                  : {},
              ),
            ]);
          const { owner } = world;
          // As a person; as the program without a call; on the pages' login.
          await denied(
            world.as(pools.program, owner, (c) =>
              write(c, 'HUMAN', owner, owner, 'UI'),
            ),
            /program\.attribution/u,
            'as the owner',
          );
          for (const login of [pools.program, pools.runtime])
            await denied(
              world.as(login, planner.principal, (c) =>
                write(c, 'SERVICE', planner.principal),
              ),
              /program\.notCalling/u,
              'without a call',
            );
          await denied(
            world.as(pools.runtime, owner, (c) =>
              write(c, 'HUMAN', owner, planner.principal, 'UI'),
            ),
            /program\.attribution/u,
            'a program as the person who asked',
          );
          const held = await world.taken(planner);
          const calling = async (
            ...row: [string, string, (string | null)?, string?, string?]
          ) =>
            withTrustedRequestTransaction(
              pools.program,
              await world.contextOf(held),
              (client) => write(client, ...row),
            );
          await calling('SERVICE', planner.principal, null, 'API', companyA);
          await denied(
            calling('HUMAN', planner.principal, null, 'API'),
            /program\.attribution/u,
            'as another kind',
          );
          await denied(
            calling('SERVICE', planner.principal, owner, 'API'),
            /program\.attribution/u,
            'for a person',
          );
          await denied(
            calling('SERVICE', planner.principal, null, 'UI'),
            /program\.notCalling/u,
            'on the channel of a page',
          );
          await denied(
            calling('SERVICE', planner.principal, null, 'API', companyB),
            /program\.otherCompany/u,
            'for another company',
          );

          // In the owner's name, on the login of the answering process.
          const program = (sql: string, values: unknown[]) =>
            world.as(pools.program, owner, (client) =>
              client.query(sql, values),
            );
          await denied(
            program('SELECT platform.connection_key_put($1,$2,$3)', [
              companyA,
              planner.connection,
              sha('mine'),
            ]),
            /connection\.ownerOnly/u,
            'a key',
          );
          await denied(
            program('SELECT * FROM platform.connection_calls_list($1)', [
              companyA,
            ]),
            /connection\.ownerOnly/u,
            'the list of refusals',
          );
          // An open ask of a run (stored past its foreign keys): on the pages' login
          // the owner is a person and hears how it stands, on this one is nobody.
          const ask = randomUUID();
          const fixture = await pool.connect();
          try {
            await fixture.query('BEGIN');
            await fixture.query("SET LOCAL session_replication_role='replica'");
            const run = randomUUID();
            await fixture.query(
              `INSERT INTO platform.workflow_runs(tenant_id,environment_id,run_id,instance_id,workflow_id,pointer_id,release_id,release_root,initial_fence,execution_fence,status)
             VALUES ($1,$2,$3,gen_random_uuid(),'test:workflow.made_up',gen_random_uuid(),gen_random_uuid(),repeat('a',64),1,1,'WAITING')`,
              [tenant, environment, run],
            );
            await fixture.query(
              `INSERT INTO platform.workflow_proposals(tenant_id,environment_id,run_id,cursor,proposal_id,workflow_id,company_id,act,record_type,record_id,plan,plan_digest,fence)
             VALUES ($1,$2,$3,0,$4,'test:workflow.made_up',$5,'move','test:entity.made_up',gen_random_uuid(),'{}',encode(sha256('{}'),'hex'),1)`,
              [tenant, environment, run, ask, companyA],
            );
            await fixture.query('COMMIT');
          } finally {
            fixture.release();
          }
          const decline = async (login: pg.Pool) =>
            world.as(
              login,
              owner,
              async (client) =>
                (
                  await client.query<{ said: string }>(
                    "SELECT platform.workflow_decline_proposal($1,encode(sha256('{}'),'hex'),'no') AS said",
                    [ask],
                  )
                ).rows[0]!.said,
            );
          assert.equal(await decline(pools.program), 'refused');
          assert.equal(await decline(pools.runtime), 'lapsed');
          for (const table of [
            'confirmation_grants',
            'ledger_approval_grants',
            'open_item_approval_grants',
            'booking_approval_grants',
            'inventory_document_grants',
            'custody_grants',
            'record_move_approval_decisions',
            'current_policy_memberships',
            'current_policy_permission_grants',
          ])
            for (const act of [
              `INSERT INTO platform.${table} DEFAULT VALUES`,
              `UPDATE platform.${table} SET tenant_id=tenant_id`,
            ])
              await denied(
                program(act, []),
                /permission denied|program\.needsAPerson/u,
                act,
              );
          // Nor with the rights of a function that may, as the posting engines spend
          // an approval: the guard is on the table and looks at who is connected.
          await pool.query(`CREATE FUNCTION public.door_probe(tab regclass) RETURNS void LANGUAGE plpgsql SECURITY DEFINER AS
          $$ BEGIN EXECUTE format('INSERT INTO %1$s SELECT * FROM %1$s WHERE false', tab);
             IF tab <> 'platform.custody_grants'::regclass THEN -- one is never changed, by anybody
               EXECUTE format('UPDATE %s SET tenant_id=tenant_id WHERE false', tab); END IF; END $$`);
          const spend = (login: pg.Pool, table: string) =>
            world.as(login, owner, (client) =>
              client.query('SELECT public.door_probe($1::regclass)', [
                `platform.${table}`,
              ]),
            );
          for (const table of [
            'confirmation_grants',
            'ledger_approval_grants',
            'open_item_approval_grants',
            'booking_approval_grants',
            'inventory_document_grants',
            'custody_grants',
          ]) {
            await denied(
              spend(pools.program, table),
              /program\.needsAPerson/u,
              `an approval in ${table}`,
            );
            await spend(pools.runtime, table);
          }
          await pool.query('DROP FUNCTION public.door_probe(regclass)');
          await world.close(held);
        }),
    );

    await t.test(
      'the answering login writes five tables of the platform, a question to a person, and nothing else, whatever function it runs',
      () =>
        world.asMember(async () => {
          const open = {
            'platform.trust_action_invocations':
              'the trail row of a program, held by its own guard',
            'platform.connection_calls': 'its call: taken and closed',
            'platform.connection_refusals': 'the count of what it refused',
            'platform.connection_acts':
              'its one act of a call, by functions alone',
            'platform.connection_act_days':
              'how many it did on a day, the same way',
            // And platform.workflow_proposals, which keeps its guard: open only in
            // the call that asks (program-app-ask.test.ts); and so is platform.program_wishes.
          };
          const { rows: bare } = await pool.query<{ name: string }>(
            `SELECT c.oid::regclass::text AS name FROM pg_class c
            WHERE c.relnamespace IN ('platform'::regnamespace,'north_star_internal'::regnamespace) AND c.relkind IN ('r','p')
              AND NOT EXISTS (SELECT FROM pg_trigger g WHERE g.tgrelid=c.oid AND g.tgname='program_never_writes' AND g.tgenabled='O')`,
          );
          assert.deepEqual(
            bare.map((row) => row.name).sort(),
            Object.keys(open).sort(),
            'a new table: SELECT north_star_internal.program_guard_tables(); at the end of its migration',
          );
          // The same from the other side: every function with rights of its own
          // that this login may run, and all that it writes.
          const { rows: functions } = await pool.query<{
            name: string;
            source: string;
            run: boolean;
          }>(
            `SELECT p.pronamespace::regnamespace||'.'||p.proname AS name, p.prosrc AS source,
              p.prosecdef AND p.prorettype<>'trigger'::regtype AND has_function_privilege('north_star_program',p.oid,'EXECUTE') AS run
             FROM pg_proc p WHERE p.pronamespace IN ('platform'::regnamespace,'north_star_internal'::regnamespace)`,
          );
          const writes = writesOf(functions);
          const runs = [
            ...new Set(
              functions.filter(({ run }) => run).map(({ name }) => name),
            ),
          ].sort();
          assert.ok(runs.length > 400, `only ${runs.length} were read`);
          assert.ok(
            writes('platform.fixed_asset_dispose').tables.includes(
              'platform.ledger_entries',
            ),
            'what a called function writes is not read',
          );
          const known = new Set(
            (
              await pool.query<{ name: string }>(
                `SELECT c.oid::regclass::text AS name FROM pg_class c WHERE c.relkind IN ('r','p')
                AND c.relnamespace IN ('platform'::regnamespace,'north_star_internal'::regnamespace)`,
              )
            ).rows.map((row) => row.name),
          );
          assert.deepEqual(
            runs.flatMap((name) =>
              writes(name)
                .tables.filter((table) => !known.has(table))
                .map((table) => `${name} writes ${table}`),
            ),
            [],
            'a table that is not read as one',
          );
          // Records of the company's own types, whose table such a function puts
          // together. Each writes a guarded table in the same call, so it is
          // refused as a whole.
          const records: Readonly<Record<string, string>> = {
            'north_star_internal.credit_limit_begin':
              'platform.credit_limit_starts',
            'platform.custody_append': 'platform.custody_grant_uses',
            'platform.ledger_apply_document_post':
              'platform.ledger_approval_grants',
            'platform.ledger_apply_opening': 'platform.ledger_entries',
            'platform.ledger_apply_stock_setup':
              'platform.ledger_approval_grants',
            // BILL-TWICE-1: the trial void calls the guarded grant in this
            // transaction and raises even if the void would be allowed.
            'platform.open_item_void_tried':
              'platform.open_item_approval_grants',
            // PARTS-2: the row of a thing is locked and keeps its values.
            'platform.part_row_add': 'platform.part_rows',
            // DOOR-2: only what the act of this very transaction names; asked in
            // program-app-do.test.ts.
            'platform.program_act_write': 'platform.connection_acts',
          };
          assert.deepEqual(
            runs.filter((name) => writes(name).dynamic),
            Object.keys(records),
          );
          for (const [name, table] of Object.entries(records))
            assert.ok(writes(name).tables.includes(table), `${name}: ${table}`);
          const trial = functions.filter(
            ({ name, run }) => run && name === 'platform.open_item_void_tried',
          );
          assert.equal(trial.length, 1);
          assert.match(
            trial[0]!.source,
            /RAISE EXCEPTION 'openItem\.voidGoes';\s*END\s*$/u,
          );
        }),
    );

    await t.test(
      'the answering login reads for its live call alone, whatever its settings say',
      async () => {
        await world.forgetCalls();
        const other = randomUUID();
        const [zibbets, quillons, companies] = await Promise.all(
          ['custom_zibbet', 'custom_quillon', 'legal_entity'].map(
            world.tableOf,
          ),
        );
        // Rows of another customer in the same tables, stored past their keys.
        const fixture = await pool.connect();
        try {
          await fixture.query('BEGIN');
          await fixture.query("SET LOCAL session_replication_role='replica'");
          for (const table of [
            zibbets!,
            quillons!,
            'platform.current_policy_epochs',
          ])
            await fixture.query(await world.copyFor(table), [other, tenant]);
          await fixture.query('COMMIT');
        } finally {
          fixture.release(true);
        }
        const theirs = await world.connect(companyB, reader);
        const [mine, second] = [
          await world.taken(planner),
          await world.taken(theirs),
        ];
        const { rows: tables } = await pool.query<{ name: string }>(
          `SELECT c.oid::regclass::text AS name FROM pg_class c, LATERAL aclexplode(c.relacl) a
            WHERE a.grantee='north_star_program'::regrole AND a.privilege_type='SELECT'`,
        );
        assert.ok(tables.length > 30, `only ${tables.length} are read`);
        /** How many rows each table shows under these settings; those with none left out. */
        const seen = async (
          settings: Partial<
            Record<'tenant' | 'environment' | 'handle' | 'request', string>
          >,
          held = mine,
        ) => {
          const client = await pools.program.connect();
          try {
            await client.query('BEGIN');
            await client.query(
              `SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true),
                 set_config('north_star.principal_id',$3,true),set_config('north_star.program_call',$4,true),set_config('north_star.program_request',$5,true)`,
              [
                settings.tenant ?? tenant,
                settings.environment ?? environment,
                world.owner,
                settings.handle ?? held.handle,
                settings.request ?? held.digest.toString('hex'),
              ],
            );
            const { rows } = await client.query<{ name: string; n: number }>(
              tables
                .map(
                  ({ name }) =>
                    `SELECT '${name}' AS name, count(*)::int AS n FROM ${name}`,
                )
                .join(' UNION ALL '),
            );
            return new Map(
              rows.filter(({ n }) => n > 0).map(({ name, n }) => [name, n]),
            );
          } finally {
            await client.query('ROLLBACK');
            client.release();
          }
        };
        const count = async (table: string, company?: string) =>
          (
            await pool.query<{ n: number }>(
              `SELECT count(*)::int AS n FROM ${table} WHERE (tenant_id,environment_id)=($1,$3) AND ($2::uuid IS NULL OR to_jsonb(${table.split('.').pop()})->>'legal_entity_id'=$2::text)`,
              [tenant, company ?? null, environment],
            )
          ).rows[0]!.n;
        const a = await seen({});
        const b = await seen({}, second);
        assert.deepEqual(
          [a.get(zibbets!), b.get(zibbets!)],
          [await count(zibbets!, companyA), await count(zibbets!, companyB)],
        );
        assert.ok(a.get(zibbets!)! > b.get(zibbets!)!);
        // Of the records only what was ticked, and the company of the call itself:
        // no invoice, no price, and no type that all companies share.
        const records = (told: Map<string, number>) =>
          [...told.keys()]
            .filter((name) => name.startsWith('north_star_module.'))
            .sort();
        assert.deepEqual(records(a), [zibbets!, companies!].sort());
        assert.equal(a.get(companies!), 1, 'the company of the call alone');
        await world.close(second);
        // The read of a shared type wants its own mark beside it, in one role; then
        // the program sees this customer's, and never another's.
        const readsQuillons = await world.role(
          await world.reads(['custom_quillon']),
        );
        const marked = await world.role([sharedRead('custom_quillon')]);
        const both = await world.role([
          ...(await world.reads(['custom_quillon'])),
          sharedRead('custom_quillon'),
        ]);
        const third = await world.connect(companyB, readsQuillons);
        await world.member(third.principal, marked, companyB);
        const asking = await world.taken(third);
        assert.deepEqual(records(await seen({}, asking)), [companies!]);
        await world.member(third.principal, both, companyB);
        const whole = await seen({}, asking);
        assert.equal(whole.get(quillons!), await count(quillons!));
        assert.deepEqual(records(whole), [quillons!, companies!].sort());
        await world.revoke(both, sharedRead('custom_quillon')[0]);
        assert.deepEqual(records(await seen({}, asking)), [companies!]);
        await world.close(asking);
        assert.equal(a.get('platform.current_policy_memberships'), 1);
        assert.equal(a.get('platform.active_release_pointers'), 1);
        for (const [what, settings] of Object.entries({
          'another customer': { tenant: other },
          'another environment': { environment: randomUUID() },
          'no call': { handle: '' },
          'a made up call': { handle: 'a'.repeat(64) },
          'another request': { request: 'a'.repeat(64) },
          'the call of another customer’s program, under these settings': {
            tenant: other,
            handle: second.handle,
            request: second.digest.toString('hex'),
          },
        }))
          assert.deepEqual([...(await seen(settings))], [], what);
        // The design is read by a function with rights of its own: the same.
        const release = (
          await pool.query<{ id: string }>(
            'SELECT release_id AS id FROM platform.active_release_pointers WHERE tenant_id=$1',
            [tenant],
          )
        ).rows[0]!.id;
        const parts = (handle: string) =>
          world.as(pools.program, world.owner, async (client) => {
            await client.query(
              `SELECT set_config('north_star.program_call',$1,true),set_config('north_star.program_request',$2,true)`,
              [handle, mine.digest.toString('hex')],
            );
            return (
              await client.query(
                'SELECT 1 FROM platform.read_tenant_release_artifacts($1)',
                [release],
              )
            ).rowCount!;
          });
        assert.ok((await parts(mine.handle)) > 0);
        assert.equal(await parts(''), 0);
        // It can change no record, with a call or without.
        for (const change of [
          `UPDATE ${zibbets} SET revision=revision`,
          `INSERT INTO ${zibbets}(tenant_id) SELECT tenant_id FROM ${zibbets}`,
          `DELETE FROM ${zibbets}`,
        ])
          await assert.rejects(
            withTrustedRequestTransaction(
              pools.program,
              await world.contextOf(mine),
              (client) => client.query(change),
            ),
            /permission denied/u,
            change,
          );
        await world.close(mine);
        assert.deepEqual([...(await seen({}))], [], 'a call that ended');
      },
    );

    await t.test(
      'a program is no person anywhere, and stands in its company alone',
      async () => {
        const refused = (sql: string, values: unknown[], how: RegExp) =>
          assert.rejects(pool.query(sql, values), (error: Error) => {
            assert.match(error.message, how);
            return true;
          });
        // One of its own, whatever these leave behind.
        const one = await world.connect(companyA, reader);
        for (const company of [null, companyB])
          await assert.rejects(
            world.member(one.principal, reader, company),
            /program\.otherCompany/u,
          );
        await refused(
          `UPDATE platform.current_policy_memberships SET legal_entity_id=NULL WHERE principal_id=$1`,
          [one.principal],
          /program\.otherCompany/u,
        );
        await refused(
          `INSERT INTO platform.staff_accounts(tenant_id,environment_id,principal_id,user_handle,display_name,recovery_contact,status)
             VALUES($1,$2,$3,$4,'Nobody','attended','active')`,
          [tenant, environment, one.principal, randomBytes(32)],
          /program\.notAPerson/u,
        );
        await refused(
          'UPDATE platform.connections SET service_principal=$2 WHERE connection_id=$1',
          [planner.connection, world.owner],
          /connection\.principalFixed/u,
        );
        const ended = await world.connect(companyA, reader);
        await world.setStatus(ended, 'revoked');
        const { rows } = await pool.query(
          `SELECT north_star_internal.is_not_a_person($1,$2,$3) AS ended,
             north_star_internal.is_not_a_person($1,$2,$4) AS owner`,
          [tenant, environment, ended.principal, world.owner],
        );
        assert.deepEqual(rows, [{ ended: true, owner: false }]);
      },
    );

    await t.test(
      'only the owner makes and ends a key, and sees what was refused',
      async () => {
        await world.forgetCalls();
        const { key, id } = await world.newKey(planner);
        const from = '127.0.0.13';
        const status = async (used: string) =>
          (
            await world.call(
              planner.connection,
              used,
              { list: ZIBBETS },
              { from },
            )
          ).status;
        assert.deepEqual(
          [await status(planner.key), await status(key)],
          [401, 200],
        );
        const manager = randomUUID();
        await world.member(
          manager,
          await world.role([
            [
              'northstar.runtime:permission.connector_configure',
              'northstar.runtime:connector.connections',
            ],
          ]),
          null,
        );
        await assert.rejects(
          world.as(pools.runtime, manager, (client) =>
            client.query('SELECT platform.connection_key_end($1,$2,$3)', [
              companyA,
              planner.connection,
              id,
            ]),
          ),
          /connection\.ownerOnly/u,
          'who may only configure',
        );
        const [ended] = await world.byOwner<{ ended: boolean }>(
          'SELECT platform.connection_key_end($1,$2,$3) AS ended',
          [companyA, planner.connection, id],
        );
        assert.equal(ended!.ended, true);
        assert.equal(await status(key), 401);
        // Changed over: the old one works beside the new until the time that was set.
        const later = new Date(Date.now() + 3_600_000);
        const first = await world.newKey(planner);
        const next = await world.newKey(planner, later);
        assert.deepEqual(
          [await status(first.key), await status(next.key)],
          [200, 200],
        );
        // Never three: a third ends the one that was ending.
        const third = await world.newKey(planner, later);
        assert.deepEqual(
          [
            await status(first.key),
            await status(next.key),
            await status(third.key),
          ],
          [401, 200, 200],
        );
        // "End now" ends one that was to end later.
        await world.byOwner('SELECT platform.connection_key_end($1,$2,$3)', [
          companyA,
          planner.connection,
          next.id,
        ]);
        assert.deepEqual(
          [await status(next.key), await status(third.key)],
          [401, 200],
        );
        await assert.rejects(
          world.newKey(planner, new Date(Date.now() + 8 * 86_400_000)),
          /connection\.changeOver/u,
        );
        assert.equal(await status(third.key), 200);
        // Another company's connection under this company's name is not there.
        await assert.rejects(
          world.byOwner('SELECT platform.connection_key_put($1,$2,$3)', [
            companyB,
            planner.connection,
            sha('crossed'),
          ]),
          /connection\.notFound/u,
        );
        const told = await world.byOwner<{
          connection_id: string;
          code: string;
          refused: string;
          last_asked: string | null;
        }>('SELECT * FROM platform.connection_calls_list($1)', [companyA]);
        const of = new Map<string, { n: number; asked: string | null }>();
        for (const row of told.filter(
          (line) => line.connection_id === planner.connection,
        ))
          of.set(row.code, {
            n: (of.get(row.code)?.n ?? 0) + Number(row.refused),
            asked: row.last_asked ?? of.get(row.code)?.asked ?? null,
          });
        assert.deepEqual([...of.keys()].sort(), [
          'failed',
          'malformed',
          'notAllowed',
          'off',
          'origin',
          'tooLarge',
          'tooMany',
          'wrongKey',
        ]);
        assert.equal(of.get('notAllowed')!.n, 4);
        assert.match(of.get('notAllowed')!.asked!, /^northstar\.app:/u);
        assert.deepEqual(
          (
            await world.byOwner<{ connection_id: string }>(
              'SELECT * FROM platform.connection_calls_list($1)',
              [companyB],
            )
          ).filter((line) => line.connection_id === planner.connection),
          [],
        );
      },
    );

    await t.test(
      'whatever asks for a login by name asks the answering one no less',
      () =>
        world.asMember(async () => {
          const kinds: Readonly<Record<string, string>> = {
            'north_star_internal.advance_semantic_aggregate_generation':
              'its own scope: names it',
            'north_star_internal.agent_caller':
              'lets the worker of runs pass; of all others a person at the pages alone',
            'north_star_internal.agent_trail_person':
              'for the pages’ login alone',
            'north_star_internal.connection_guard':
              'lets the connector worker pass; all others need a right',
            'north_star_internal.connection_kind_guard':
              'names the logins that open such keys; all others need the owner',
            'north_star_internal.file_reader_only':
              'for the reader of files alone',
            'north_star_internal.inventory_base_unit_change_allowed':
              'asks the module login only, as of the pages',
            'north_star_internal.inventory_business_period':
              'its own scope: names it',
            'north_star_internal.is_not_a_person': 'names it',
            'north_star_internal.part_scope':
              'names it: only while its call is live, for its own company',
            'north_star_internal.program_ask_answerable':
              'for the pages’ login alone: only a person answers',
            'north_star_internal.program_call': 'for it alone',
            'north_star_internal.program_guard_tables': 'refuses it',
            'north_star_internal.program_row_allowed': 'names it',
            'north_star_internal.staff_change_admission_written':
              'writes down who it was',
            'north_star_internal.staff_configure_store_writers':
              'takes rights from the pages’ login, and so from its member',
            'north_star_internal.staff_verification_provenance':
              'writes down who it was',
            'north_star_internal.workflow_manage_start':
              'writes down who it was',
            'platform.agent_run_ask': 'for the worker of runs alone',
            'platform.agent_run_asks': 'for the worker of runs alone',
            'platform.agent_run_due': 'for the worker of runs alone',
            'platform.agent_run_erase': 'for the pages’ login alone',
            'platform.agent_run_heard': 'for the worker of runs alone',
            'platform.agent_run_people': 'for the worker of runs alone',
            'platform.agent_run_save': 'for the worker of runs alone',
            'platform.agent_task_erase': 'for the pages’ login alone',
            'platform.agent_task_lists_worked': 'for the worker of runs alone',
            'platform.bulk_jobs_due': 'for the worker of runs alone',
            'platform.connection_call_close': 'for it alone',
            'platform.connection_call_open': 'for the front alone',
            'platform.connection_call_refused': 'for the front alone',
            'platform.connection_inbound_target':
              'for the connector worker alone',
            'platform.connection_item_claim': 'for the connector worker alone',
            'platform.connection_link_apply':
              'lets the connector worker pass; all others need a right',
            'platform.connection_pass_take': 'for it alone',
            'platform.connection_secret_put':
              'lets the logins that keep such keys pass; all others need a right',
            'platform.connection_secret_read':
              'for whoever opens the keys of that kind alone',
            'platform.pay_listen_key':
              'for the listener of payment services alone',
            'platform.pay_message_put':
              'for the listener of payment services alone',
            'platform.pay_message_refused':
              'for the listener of payment services alone',
            'platform.pay_work_next': 'for the connector worker alone',
            'platform.pay_work_told': 'for the connector worker alone',
            'platform.person_ask_answer': 'for the pages’ login alone',
            'platform.person_asks': 'for the pages’ login alone',
            'platform.person_tell': 'for the pages’ login alone',
            'platform.program_act_close': 'for it alone',
            'platform.program_act_number': 'for it alone',
            'platform.program_act_write': 'for it alone',
            'platform.read_tenant_release_artifacts':
              'asks it for its live call',
            'platform.task_journal_write': 'for the pages’ login alone',
          };
          const { rows } = await pool.query<{ name: string }>(
            `SELECT p.pronamespace::regnamespace||'.'||p.proname AS name FROM pg_proc p
            WHERE p.pronamespace IN ('platform'::regnamespace,'north_star_internal'::regnamespace,'north_star_module'::regnamespace)
              AND p.prosrc ~ 'session_user|''north_star_(runtime|module_runtime)''' ORDER BY 1`,
          );
          assert.deepEqual(
            rows.map((row) => row.name),
            Object.keys(kinds),
          );
          // No row policy, trigger or check asks for a login by name; a policy for
          // the pages' login holds for its member. What names CURRENT_USER gives the
          // two projection writers their rows: both logins switch to those alike.
          const { rows: others } = await pool.query(
            `SELECT policyname AS name FROM pg_policies
             WHERE permissive='RESTRICTIVE' OR regexp_replace(coalesce(qual,'')||coalesce(with_check,''),
               'CURRENT_USER = ''north_star_(receipt|fulfillment)_projection_writer''','','g') ~* 'session_user|current_user|north_star_runtime'
           UNION ALL SELECT tgname FROM pg_trigger WHERE NOT tgisinternal AND tgname<>'program_never_writes' AND pg_get_triggerdef(oid) ~* 'session_user|current_user|''north_star_(runtime|program)'
           UNION ALL SELECT conname FROM pg_constraint WHERE pg_get_constraintdef(oid) ~* 'session_user|current_user'`,
          );
          assert.deepEqual(others, []);
          // One of each kind, on both logins. The scope: another customer's day.
          await pool.query(`CREATE FUNCTION public.door_day(t uuid) RETURNS date LANGUAGE sql SECURITY DEFINER AS
          'SELECT north_star_internal.inventory_business_period(t, now())'`);
          for (const login of [pools.program, pools.runtime]) {
            await assert.rejects(
              world.as(login, world.owner, (client) =>
                client.query('SELECT public.door_day($1)', [randomUUID()]),
              ),
              /INVENTORY_TRUSTED_SCOPE_MISMATCH/u,
            );
            // The row policies: another customer's rows are not there.
            const seen = async (customer: string) =>
              world.as(login, world.owner, async (client) => {
                await client.query(
                  "SELECT set_config('north_star.tenant_id',$1,true)",
                  [customer],
                );
                return (
                  await client.query(
                    'SELECT 1 FROM platform.active_release_pointers',
                  )
                ).rowCount;
              });
            assert.deepEqual(
              [await seen(tenant), await seen(randomUUID())],
              [1, 0],
            );
            // A right: who holds none is refused.
            await assert.rejects(
              world.as(login, randomUUID(), (client) =>
                client.query(
                  "SELECT platform.connection_add($1,'a-kite',1,NULL)",
                  [companyA],
                ),
              ),
              /connection\.ownerOnly/u,
            );
          }
          await pool.query('DROP FUNCTION public.door_day(uuid)');
          // For the pages' login alone.
          await assert.rejects(
            pools.program.query(
              "SELECT platform.task_journal_write($1,$2,$3,NULL,false,'x',NULL,NULL,NULL,NULL,NULL,true,NULL)",
              [tenant, environment, world.owner],
            ),
            /taskJournal\.refused/u,
          );
          // Settings of a login are not inherited: it has each that its own has.
          const { rows: settings } = await pool.query<{
            who: string;
            has: string[];
          }>(
            `SELECT setrole::regrole::text AS who, ARRAY(SELECT unnest(setconfig) ORDER BY 1) AS has FROM pg_db_role_setting
            WHERE setrole IN ('north_star_runtime'::regrole,'north_star_program'::regrole,'north_star_door'::regrole) ORDER BY 1`,
          );
          const silent = [
            'log_parameter_max_length=0',
            'log_parameter_max_length_on_error=0',
          ];
          assert.deepEqual(settings, [
            { who: 'north_star_door', has: silent },
            {
              who: 'north_star_program',
              has: [
                'idle_in_transaction_session_timeout=15s',
                'lock_timeout=2s',
                ...silent,
                'statement_timeout=10s',
              ],
            },
            { who: 'north_star_runtime', has: silent },
          ]);
        }),
    );

    await t.test(
      'a connection whose keys another login opens takes no key of a program',
      async () => {
        const [made] = await world.byOwner<{ id: string }>(
          "SELECT platform.connection_add($1,'kite-post',1,NULL) AS id",
          [companyA],
        );
        const put = () =>
          world.newKey({ company: companyA, connection: made!.id });
        // The list of such kinds, with a made-up one in it.
        const { rows: stood } = await pool.query<{ text: string }>(
          "SELECT pg_get_functiondef('north_star_internal.connection_key_logins()'::regprocedure) AS text",
        );
        await pool.query(`CREATE OR REPLACE FUNCTION north_star_internal.connection_key_logins() RETURNS TABLE (connector_id text,key_login name)
          LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$ VALUES ('kite-post'::text,'north_star_kite_worker'::name) $$`);
        try {
          await assert.rejects(put(), /connection\.noProgram/u);
          await world.newKey(planner);
        } finally {
          await pool.query(stood[0]!.text);
        }
        await put();
      },
    );

    await t.test(
      'BATCH-298: a connection that takes payments takes no key of a program',
      async () => {
        const [made] = await world.byOwner<{ id: string }>(
          "SELECT platform.pay_connection_add($1,'tern-pay',1,'acct-tern',ARRAY['CAD']) AS id",
          [companyA],
        );
        await assert.rejects(
          world.newKey({ company: companyA, connection: made!.id }),
          /connection\.noProgram/u,
        );
      },
    );

    await t.test(
      'BATCH-298: a mailbox, a feed of rows, a payment service and an app are signed once each, with the words of their own kind',
      async () => {
        const id = () => randomUUID();
        const [mailbox, feed, app] = [id(), id(), id()];
        const { owner } = world;
        const sealed = ['v1', Buffer.alloc(12), Buffer.alloc(32)];
        await world.byOwner('SELECT platform.mail_box_put($1,$2,$3,$4,$5,$6)', [
          companyA,
          mailbox,
          {
            address: 'office@tern.example',
            host: 'mail.tern.example',
            port: '465',
            user: 'office',
          },
          ...sealed,
        ]);
        await pool.query(
          "INSERT INTO platform.outside_services VALUES ('tern-lines','Tern lines','quantity','In its settings.')",
        );
        await pool.query(
          "INSERT INTO platform.connections(tenant_id,environment_id,company_id,connection_id,connector_id,contract_version,created_by) VALUES ($1,$2,$3,$4,'tern-lines',1,$5)",
          [tenant, environment, companyA, feed, owner],
        );
        await pool.query(
          `INSERT INTO platform.outside_feeds(tenant_id,environment_id,company_id,connection_id,connector_id,source_id,label,account_there,first_day,made_by)
             VALUES ($1,$2,$3,$4,'tern-lines','northstar.outside:source.rows','Tern lines','T-1','2026-01-01',$5)`,
          [tenant, environment, companyA, feed, owner],
        );
        const [paid] = await world.byOwner<{ id: string }>(
          "SELECT platform.pay_connection_add($1,'tern-pay',1,'acct-tern-2',ARRAY['CAD']) AS id",
          [companyA],
        );
        await world.byOwner('SELECT platform.program_app_put($1,$2,$3,$4,$5)', [
          companyA,
          app,
          'Tern app',
          'Tern',
          'Nowhere',
        ]);
        const kinds: readonly (readonly [string, RegExp])[] = [
          [mailbox, /^Send this company’s papers from office@tern\.example/u],
          [feed, /^Read all movements of T-1 at Tern lines/u],
          [paid!.id, /to take payments of customers in CAD$/u],
          [app, /^Connect the app Tern app$/u],
        ];
        for (const [connection, words] of kinds) {
          const { terms } = await world.activate(companyA, connection);
          const [told] = (terms as { targets: { label: string }[] }).targets;
          assert.match(told!.label, words);
          // The yes is used up: there is nothing left to say yes to.
          await assert.rejects(world.activate(companyA, connection));
        }
        const { rows } = await pool.query<{ id: string; on: string }>(
          `SELECT connection_id AS id, status || ' ' || revision AS on FROM platform.connections
            WHERE connection_id = ANY($1)`,
          [kinds.map(([one]) => one)],
        );
        assert.deepEqual(
          new Map(rows.map((one) => [one.id, one.on])),
          new Map(kinds.map(([one]) => [one, 'active 2'])),
        );
        const { rows: events } = await pool.query(
          "SELECT 1 FROM platform.mailbox_events WHERE connection_id=$1 AND what='connected'",
          [mailbox],
        );
        assert.equal(events.length, 1, 'the mailbox was not told, or twice');
      },
    );

    await t.test(
      'BATCH-298: no app closes a month, and the boxes for people who look at the books bring it nothing',
      async () => {
        const boxes = [
          'closes_month',
          'prepares_month',
          'adds_parties',
        ] as const;
        const all = await world.role(
          boxes.map(
            (one) =>
              [
                `northstar.roles:permission.${one}`,
                `northstar.roles:scope.${one}`,
              ] as const,
          ),
        );
        const person = randomUUID();
        await world.member(person, all, companyA);
        await world.member(planner.principal, all, companyA);
        const held = (principal: string) =>
          world.as(pool, principal, async (client) =>
            (
              await client.query<{ held: boolean }>(
                `SELECT north_star_internal.role_press_held(tick,$1) AS held
                     FROM unnest(ARRAY['closeMonth','prepareMonth','addParties']) tick`,
                [companyA],
              )
            ).rows.map((one) => one.held),
          );
        assert.deepEqual(await held(person), [true, true, true]);
        assert.deepEqual(await held(planner.principal), [false, false, false]);
        // A role text that says both, however it came there: the form refuses it.
        const looks = ['closeMonth', 'readBank', 'seeCompany'];
        const brings = async (choices: readonly string[]) =>
          (
            await pool.query<{ n: number }>(
              `SELECT jsonb_array_length(north_star_internal.staff_choice_grants('{}',
                 jsonb_build_object('applicationPermissions','[]'::jsonb,'choices',$1::jsonb))) AS n`,
              [JSON.stringify(choices)],
            )
          ).rows[0]!.n;
        assert.equal(await brings(looks), 3);
        assert.equal(await brings(['app', ...looks]), await brings(['app']));
      },
    );

    await t.test(
      'who asks only for an AI employee or a robot is listed with its reason',
      async () => {
        const its = 'it is about AI employees themselves';
        const run = 'it is about scheduled runs themselves';
        const role =
          'an AI employee needs its issuance too; a program is held to its own role in its one company';
        const listed: Readonly<Record<string, string>> = {
          'north_star_internal.ai_attribution_guard': its,
          'north_star_internal.ai_change_attribution_guard': its,
          'north_star_internal.ai_refuse_ai_decider': `${its}; standing_never_a_person holds the same column for a program`,
          'north_star_internal.ai_refuse_policy_write':
            'asks is_program beside it',
          'north_star_internal.ai_requester_is_the_person': `${its}; a program asks for no approval before slice 2`,
          'north_star_internal.file_text_askers':
            'an AI employee needs the right to files of the person it works for too; a program is held to its own role',
          'north_star_internal.is_not_a_person': 'the one question itself',
          'north_star_internal.labour_rates_readable': role,
          'north_star_internal.ledger_grant_immutable': `${its}; the row it guards is refused to a program and its login`,
          'north_star_internal.ledger_may': role,
          'north_star_internal.standing_attribution_guard': run,
          'north_star_internal.standing_change_attribution_guard': run,
          'north_star_internal.standing_never_a_person':
            'asks is_program beside it',
          'north_star_internal.standing_requester_is_the_holder': `${run}; a program asks for no approval before slice 2`,
          'north_star_internal.standing_yes_kept':
            'holds a robot’s answer to its count; an app answers nothing',
          'north_star_internal.tax_granted': role,
          'north_star_internal.time_entries_read': role,
          'north_star_internal.time_spans_of': role,
          'platform.ai_employee_revoke_role': its,
          'platform.ai_settings_set': its,
          'platform.billing_publish': 'asks is_program beside it',
          'platform.booking_moments_for_records': role,
          'platform.file_text_find':
            'an AI employee needs the right to files of the person it works for too; a program is held to its own role',
          'platform.time_seconds_for_records': role,
        };
        const { rows } = await pool.query<{ name: string }>(
          `SELECT DISTINCT p.pronamespace::regnamespace||'.'||p.proname AS name FROM pg_proc p
            WHERE p.prosrc ~ 'platform\\.is_(ai_employee|standing_robot)\\(' ORDER BY 1`,
        );
        assert.deepEqual(
          rows.map((row) => row.name),
          Object.keys(listed),
        );
        // What migration 0469 exchanged in functions that stood, each of them found.
        const exchanged: Readonly<Record<string, readonly string[]>> = {
          'north_star_internal.is_not_a_person(': [
            'ai_employee_issue',
            'ai_require_owner',
            'ledger_apply_stock_setup',
            'ledger_stock_setup_read',
            'open_item_receipt_cost',
            'role_press_held',
            'staff_approver_choices',
            'staff_holds_customize_author',
            'staff_require_decision_authority',
            'staff_reviewer_authority',
            'staff_reviewer_target',
            'staff_sole_owner',
            'stock_cost_owner',
          ],
          'platform.is_program(': ['ai_refuse_policy_write', 'billing_publish'],
          "'north_star_program'": [
            'advance_semantic_aggregate_generation',
            'inventory_business_period',
          ],
        };
        for (const [asks, names] of Object.entries(exchanged)) {
          const found = await pool.query<{ name: string }>(
            `SELECT p.proname AS name FROM pg_proc p WHERE p.proname=ANY($1) AND strpos(p.prosrc,$2)>0
                AND p.pronamespace IN ('platform'::regnamespace,'north_star_internal'::regnamespace) ORDER BY 1`,
            [names, asks],
          );
          assert.deepEqual(
            found.rows.map((row) => row.name),
            names,
          );
        }
      },
    );

    /** A person at the pages, who holds what they were given. */
    function personView(principal: string) {
      return new AuthenticatedRequestRuntimeEntryAdapter(
        new AuthenticatedRequestEntryAdapter(async () => ({
          tenantId: tenant,
          environmentId: environment,
          principalId: principal,
        })),
        new PostgresRequestRuntimeViewService(pools.runtime),
        new PostgresCurrentPolicyGateway(pools.runtime, []),
      ).run({}, (made) => made);
    }
  });
});
