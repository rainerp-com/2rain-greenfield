// postgres-suite: postgres-745 (estimate 90 s)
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
  SHARED_READ,
  withProgramDoorWorld,
  ZIBBETS,
} from '../helpers/program-door-world.js';

const NOTHING = { error: 'Nothing here that this app may use.' };
const NOT_ACCEPTED = { error: 'Not accepted.' };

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
          `${NS}query.sales_order_list`,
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
        const mark = [[SHARED_READ, `${NS}entity.custom_quillon`]] as const;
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
          [SHARED_READ, `${NS}entity.party`],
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
        await world.revoke(both, SHARED_READ);
        assert.deepEqual((await ask()).body, NOTHING, 'the tick taken off');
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

    await t.test(
      'the answering login leaves no trail row, yes or approval in the name of a person',
      async () => {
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
          world.as(pools.program, owner, (client) => client.query(sql, values));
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
      },
    );

    await t.test(
      'the answering login writes three tables of the platform and no other, whatever function it runs',
      async () => {
        const open = {
          'platform.trust_action_invocations':
            'the trail row of a program, held by its own guard',
          'platform.connection_calls': 'its call: taken and closed',
          'platform.connection_refusals': 'the count of what it refused',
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
          'platform.card_prepare': 'platform.card_collections',
          'platform.card_recover': 'platform.card_collections',
          'platform.custody_append': 'platform.custody_grant_uses',
          'platform.ledger_apply_document_post':
            'platform.ledger_approval_grants',
          'platform.ledger_apply_stock_setup':
            'platform.ledger_approval_grants',
        };
        assert.deepEqual(
          runs.filter((name) => writes(name).dynamic),
          Object.keys(records),
        );
        for (const [name, table] of Object.entries(records))
          assert.ok(writes(name).tables.includes(table), `${name}: ${table}`);
      },
    );

    await t.test(
      'the logins hold exactly what the list for the owner says',
      async () => {
        const { rows } = await pool.query<{ who: string; what: string }>(
          `SELECT a.grantee::regrole::text AS who, p.proname AS what
             FROM pg_proc p, LATERAL aclexplode(p.proacl) a
            WHERE a.grantee IN ('north_star_door'::regrole,'north_star_program'::regrole)
            UNION ALL SELECT a.grantee::regrole::text, c.oid::regclass::text FROM pg_class c, LATERAL aclexplode(c.relacl) a
            WHERE a.grantee IN ('north_star_door'::regrole,'north_star_program'::regrole)
            UNION ALL SELECT m.member::regrole::text, 'as '||m.roleid::regrole||' '||m.inherit_option||' '||m.admin_option FROM pg_auth_members m
            WHERE m.member IN ('north_star_door'::regrole,'north_star_program'::regrole)
            UNION ALL SELECT m.member::regrole::text, 'is '||m.roleid::regrole FROM pg_auth_members m
            WHERE m.roleid IN ('north_star_door'::regrole,'north_star_program'::regrole) ORDER BY 1,2`,
        );
        assert.deepEqual(
          rows.map(({ who, what }) => `${who}: ${what}`),
          [
            'north_star_door: connection_call_open',
            'north_star_door: connection_call_refused',
            'north_star_program: as north_star_runtime true false',
            'north_star_program: connection_call_close',
            'north_star_program: connection_call_principal',
            'north_star_program: connection_pass_take',
          ],
        );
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
        // The tables of the records take a switch of role, as for the pages.
        const { rows: tables } = await pool.query<{ name: string }>(
          "SELECT c.oid::regclass::text AS name FROM pg_class c WHERE c.relnamespace='north_star_module'::regnamespace AND c.relkind='r' AND has_table_privilege('north_star_module_runtime',c.oid,'SELECT') AND NOT has_table_privilege('north_star_runtime',c.oid,'SELECT') LIMIT 1",
        );
        assert.equal(tables.length, 1);
        await assert.rejects(
          pools.program.query(`SELECT 1 FROM ${tables[0]!.name}`),
          /permission denied/u,
        );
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
      async () => {
        const kinds: Readonly<Record<string, string>> = {
          'north_star_internal.advance_semantic_aggregate_generation':
            'its own scope: names it',
          'north_star_internal.connection_guard':
            'lets the connector worker pass; all others need a right',
          'north_star_internal.inventory_base_unit_change_allowed':
            'asks the module login only, as of the pages',
          'north_star_internal.inventory_business_period':
            'its own scope: names it',
          'north_star_internal.is_not_a_person': 'names it',
          'north_star_internal.program_call': 'for it alone',
          'north_star_internal.program_guard_tables': 'refuses it',
          'north_star_internal.program_row_allowed': 'names it',
          'north_star_internal.staff_change_admission_written':
            'writes down who it was',
          'north_star_internal.staff_configure_store_writers':
            'takes rights from the pages’ login, and so from its member',
          'north_star_internal.staff_verification_provenance':
            'writes down who it was',
          'north_star_internal.workflow_manage_start': 'writes down who it was',
          'platform.connection_call_close': 'for it alone',
          'platform.connection_call_open': 'for the front alone',
          'platform.connection_call_refused': 'for the front alone',
          'platform.connection_inbound_target':
            'for the connector worker alone',
          'platform.connection_item_claim': 'for the connector worker alone',
          'platform.connection_link_apply':
            'lets the connector worker pass; all others need a right',
          'platform.connection_pass_take': 'for it alone',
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
            /connection\.denied/u,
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
          { who: 'north_star_program', has: silent },
          { who: 'north_star_runtime', has: silent },
        ]);
      },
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
        // The list as the first packet with such a kind brings it, with a
        // made-up kind.
        await pool.query(`CREATE FUNCTION north_star_internal.connection_key_logins() RETURNS TABLE (connector_id text,key_login name)
          LANGUAGE sql IMMUTABLE AS $$ VALUES ('kite-post'::text,'north_star_kite_worker'::name) $$`);
        await assert.rejects(put(), /connection\.noProgram/u);
        await world.newKey(planner);
        await pool.query(
          'DROP FUNCTION north_star_internal.connection_key_logins()',
        );
        await put();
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
          'north_star_internal.is_not_a_person': 'the one question itself',
          'north_star_internal.labour_rates_readable': role,
          'north_star_internal.ledger_grant_immutable': `${its}; the row it guards is refused to a program and its login`,
          'north_star_internal.ledger_may': role,
          'north_star_internal.standing_attribution_guard': run,
          'north_star_internal.standing_change_attribution_guard': run,
          'north_star_internal.standing_never_a_person':
            'asks is_program beside it',
          'north_star_internal.standing_requester_is_the_holder': `${run}; a program asks for no approval before slice 2`,
          'north_star_internal.tax_granted': role,
          'north_star_internal.time_entries_read': role,
          'north_star_internal.time_spans_of': role,
          'platform.ai_employee_revoke_role': its,
          'platform.ai_settings_set': its,
          'platform.billing_publish': 'asks is_program beside it',
          'platform.booking_moments_for_records': role,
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
        // What migration 0403 exchanged in functions that stood, each of them found.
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
