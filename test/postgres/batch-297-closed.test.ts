// postgres-suite: postgres-195 (estimate 40 s)
/**
 * BATCH-297: the public site and the door for a company's own apps, joined with
 * all that came beside them. Asked of a fresh installation: who may ask a person
 * something, one guard for the yes to a connection, no table left out of the
 * guard, and nothing that is open or starts by itself.
 */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import {
  loadMigrations,
  runMigrations,
} from '../../packages/postgres-provider/src/migrations.js';
import { withEphemeralPostgres } from '../helpers/postgres.js';

/** The logins the two pieces brought, and the one the site had before. */
const LOGINS = [
  'north_star_door',
  'north_star_guest',
  'north_star_program',
  'north_star_visitor',
];

test('the site and the door, joined', async (t) => {
  await withEphemeralPostgres('batch-297-closed', async ({ pool }) => {
    const client = await pool.connect();
    try {
      await runMigrations(client, await loadMigrations('db/migrations'));
    } finally {
      client.release();
    }

    await t.test(
      'what stands in a person’s list is a workflow’s, an AI run’s, an app’s or a message, and has nothing of the other three',
      async () => {
        // The CHECKs alone: the rows they are about need no other row here.
        await pool.query(
          'CREATE TABLE public.asked (LIKE platform.workflow_proposals INCLUDING CONSTRAINTS INCLUDING DEFAULTS)',
        );
        const put = (row: Readonly<Record<string, unknown>>) => {
          const names = Object.keys(row);
          return pool.query(
            `INSERT INTO public.asked (${names.join(', ')}) VALUES (${names.map((_one, at) => `$${String(at + 1)}`).join(', ')})`,
            Object.values(row),
          );
        };
        const base = () => ({
          tenant_id: randomUUID(),
          environment_id: randomUUID(),
          proposal_id: randomUUID(),
          company_id: randomUUID(),
          // A message has no chat that waits to hear of it.
          heard: true,
        });
        const act = { act: 'a:operation.b', record_type: 'a:entity.b' };
        const workflow = {
          asked_by: 'workflow',
          run_id: randomUUID(),
          cursor: 1,
          workflow_id: 'made',
          ...act,
          record_id: randomUUID(),
          plan: Buffer.from('{}'),
          plan_digest: createHash('sha256').update('{}').digest('hex'),
          fence: 1,
        };
        const agent = {
          asked_by: 'agent',
          agent_run_id: randomUUID(),
          asked_of: randomUUID(),
          ask_body: '{}',
          until_at: 1,
        };
        const app = {
          asked_by: 'app',
          connection_id: randomUUID(),
          asked_with: randomUUID(),
          ask_key: randomUUID(),
          ...act,
          app_input: '{}',
          app_seen: '[]',
          contract_digest: 'b'.repeat(64),
          until_at: 1,
        };
        // BATCH-298: a message of a colleague, the fourth.
        const tells = {
          asked_by: 'tells',
          told_by: randomUUID(),
          asked_of: randomUUID(),
          ask_body: '{"words":"It is posted"}',
        };
        const kinds = { workflow, agent, app, tells };
        for (const [kind, own] of Object.entries(kinds)) {
          await put({ ...base(), ...own });
          // Each column of its own is needed.
          for (const column of Object.keys(own))
            if (column !== 'asked_by')
              await assert.rejects(
                put({ ...base(), ...own, [column]: null }),
                /check constraint|not-null/u,
                `${kind} without ${column}`,
              );
          // And none that only another kind has may stand beside them.
          for (const [other, theirs] of Object.entries(kinds))
            for (const [column, value] of Object.entries(theirs))
              if (
                !(column in own) &&
                // An AI run's question names neither; its CHECK leaves them out.
                !['record_id', 'record_type'].includes(column)
              )
                await assert.rejects(
                  put({ ...base(), ...own, [column]: value }),
                  /workflow_proposals_asker_check/u,
                  `${kind} with ${column} of ${other}`,
                );
        }
        // Why each ended is said in words of its own.
        for (const [kind, reason] of [
          ['workflow', 'app-off'],
          ['workflow', 'no-reply'],
          ['agent', 'too-old'],
          ['app', 'run-ended'],
          ['app', 'left'],
          ['tells', 'left'],
        ] as const)
          await assert.rejects(
            put({ ...base(), ...kinds[kind], status: 'lapsed', reason }),
            /workflow_proposals_asker_check/u,
            `${kind}: ${reason}`,
          );
        for (const [kind, reason] of [
          ['workflow', 'run-stopped'],
          ['agent', 'no-reply'],
          ['agent', 'run-ended'],
          ['app', 'key-ended'],
        ] as const)
          await put({ ...base(), ...kinds[kind], status: 'lapsed', reason });
        await assert.rejects(put({ ...base(), ...agent, asked_by: 'nobody' }));
      },
    );

    await t.test(
      'one guard says who gives the yes to a connection of any kind',
      async () => {
        const { rows } = await pool.query<{ name: string; owner: boolean }>(
          `SELECT p.proname AS name, p.prosrc LIKE '%standing_is_owner(t, e, p)%' AS owner FROM pg_proc p
            WHERE p.proname LIKE 'connection\\_staff\\_authority%'`,
        );
        assert.deepEqual(rows, [
          { name: 'connection_staff_authority', owner: true },
        ]);
      },
    );

    await t.test(
      'no table of the platform is left out of the guard, whichever piece made it',
      async () => {
        const { rows } = await pool.query<{ name: string }>(
          `SELECT c.oid::regclass::text AS name FROM pg_class c
            WHERE c.relnamespace IN ('platform'::regnamespace, 'north_star_internal'::regnamespace) AND c.relkind IN ('r', 'p')
              AND NOT EXISTS (SELECT FROM pg_trigger g WHERE g.tgrelid = c.oid AND g.tgname = 'program_never_writes') ORDER BY 1`,
        );
        assert.deepEqual(
          rows.map(({ name }) => name),
          [
            'platform.connection_act_days',
            'platform.connection_acts',
            'platform.connection_calls',
            'platform.connection_refusals',
            'platform.trust_action_invocations',
          ],
        );
      },
    );

    await t.test(
      'BATCH-298: what batch 296 closed stays closed under the list that came after it',
      async () => {
        const made = (part: object) => ({
          kind: 'declareDocumentGeneration',
          button: part,
        });
        for (const [name, member] of Object.entries({
          alone: { kind: 'declareRowRule', rule: { alone: true } },
          explain: { kind: 'addReportRevision', revision: { explain: {} } },
          eachCustomer: made({ eachCustomer: true }),
          moreLines: made({ moreLines: [] }),
          only: made({ only: {} }),
          answers: made({ answers: [] }),
          'kind answers': made({ kind: 'answers' }),
          addresses: made({ addresses: [] }),
          asks: { kind: 'declareFirstPage', asks: [] },
        })) {
          const { rows } = await pool.query<{ closed: boolean }>(
            'SELECT north_star_internal.staff_member_closed_part($1) AS closed',
            [JSON.stringify(member)],
          );
          assert.equal(rows[0]!.closed, true, `${name} is open`);
        }
        const { rows } = await pool.query<{ closed: boolean }>(
          `SELECT north_star_internal.staff_member_closed_part('{"kind":"declareFirstPage","title":"Desk"}') AS closed`,
        );
        assert.equal(rows[0]!.closed, false);
      },
    );

    await t.test('nothing is open, and nothing starts by itself', async () => {
      const { rows: logins } = await pool.query(
        `SELECT rolname AS name, rolpassword IS NULL AS silent, rolsuper OR rolbypassrls OR rolcreaterole OR rolcreatedb OR rolinherit AS strong,
            ARRAY(SELECT roleid::regrole::text FROM pg_auth_members WHERE member = a.oid) AS of
          FROM pg_authid a WHERE rolname = ANY($1) ORDER BY 1`,
        [LOGINS],
      );
      assert.deepEqual(
        logins,
        LOGINS.map((name) => ({ name, silent: true, strong: false, of: [] })),
      );
      for (const table of [
        'platform.outside_sites',
        'platform.outside_guests',
        'platform.outside_begun',
        'platform.outside_doors',
        'platform.connection_keys',
        'platform.connection_programs',
        'north_star_internal.staff_change_admissions',
      ]) {
        const { rows } = await pool.query(`SELECT 1 FROM ${table}`);
        assert.equal(rows.length, 0, table);
      }
      // No workflow, compose file or image names a login or a setting of either.
      const files = execFileSync('git', ['ls-files'], { encoding: 'utf8' })
        .split('\n')
        .filter((file) =>
          /^\.github\/.*\.ya?ml$|(?:^|\/)Dockerfile|compose[^/]*\.ya?ml$|^package\.json$/u.test(
            file,
          ),
        );
      assert.ok(files.length > 3, String(files));
      for (const file of files)
        assert.doesNotMatch(
          readFileSync(file, 'utf8'),
          /SITE_(?:VISITOR|GUEST)_DATABASE_URL|north_star_(?:door|program|guest|visitor)\b/u,
          file,
        );
    });
  });
});
