// postgres-suite: postgres-901 (estimate 150 s)
/**
 * PROGRAMS-APPS-SIGNED-1: one app that was signed and works, in a store that then
 * has the real sign-in: each door is shut, also past the application and for a
 * call that is under way; with the word on (in this test alone) all of it works
 * again. And the two processes as a server runs them: what they refuse, that the
 * front says when nobody answers, and a new design that goes live beside them.
 */
import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import test from 'node:test';

import {
  withTrustedRequestRead,
  withTrustedRequestTransaction,
} from '../../packages/postgres-provider/src/request-context.js';
import { NS, sha, ZIBBETS } from '../helpers/program-door-world.js';
import {
  programPlace,
  staffMode,
  startPrograms,
} from '../helpers/program-processes.js';
import { closePrograms, openPrograms } from '../helpers/programs-word.js';
import {
  field,
  withSignedApp,
  ZIBBET,
  type SignedApp,
} from '../helpers/signed-app-world.js';

const right = (name: string) => `${NS}permission.custom_zibbet_${name}`;
const act = (name: string) => `${NS}operation.custom_zibbet_${name}`;
const DESIGN = [
  {
    kind: 'saveStaffRole',
    role: {
      roleKey: 'yard-app',
      label: 'Yard app',
      applicationPermissions: ['create', 'read', 'update'].map(right),
      choices: ['app', 'appAlone'],
    },
  },
  {
    kind: 'declareLifecycle',
    entity: ZIBBET,
    initial: 'Open',
    states: [{ label: 'Open' }, { label: 'Done' }],
    transitions: [{ label: 'Finish', from: 'Open', to: 'Done' }],
  },
];

const SHUT =
  /^staff (?:door|answer) does not start: programs of a company are not open in this database\. The owner opens them with a new version of the platform, and no setting does\.\n$/u;

/** One that must end by itself, with these words and nothing else. */
async function refuses(
  mode: 'door' | 'answer',
  settings: Readonly<Record<string, string>>,
  says: RegExp,
) {
  const one = staffMode(mode, settings);
  const late = setTimeout(() => void one.stop(), 40_000);
  assert.equal(await one.ended, 1, one.said());
  clearTimeout(late);
  assert.match(one.said(), says);
  assert.equal(one.said().split('\n').length, 2, one.said());
}

const ofApp = (app: SignedApp) => {
  const { connection, company, key, principal } = app;
  return { connection, company, key, principal };
};

test('the word shuts every door of an app, and the two processes start by it alone', async (t) => {
  await withSignedApp(DESIGN, async (app) => {
    const { pool, pools, company, connection, key, byOwner } = app;
    assert.equal(await app.choose(), 'needsPasskey');
    await app.sign();
    const made = (name: string) => ({
      act: act('create'),
      key: `make-${name}-0001`,
      values: { [field('name')]: name },
    });
    const call = async (
      path: 'list' | 'do' | 'ask' | 'asks' | 'wishes',
      asked: unknown,
    ) => {
      await app.forgetCalls();
      return app.call(connection, key, asked, { path });
    };
    const list = { list: ZIBBETS };
    assert.equal((await call('list', list)).status, 200);
    const [first] = (await call('list', list)).body.records!;
    const waiting = await call('ask', {
      act: act('update'),
      key: 'ask-before-0001',
      record: first!.id,
      revision: 1,
      values: { [field('weight')]: '20' },
    });
    assert.equal(waiting.status, 200, JSON.stringify(waiting.body));

    const { host, port, database } = pool.options;
    const place = await programPlace(
      (user) =>
        `postgresql://${user}@${String(host)}:${String(port)}/${String(database)}`,
    );
    const { door, answer } = place.settings;
    const asks = () =>
      app.as(
        pools.runtime,
        app.owner,
        async (client) =>
          (
            await client.query(
              'SELECT * FROM platform.program_ask_rows(NULL,$1,NULL,10)',
              [company],
            )
          ).rowCount,
      );
    // What it says it would like, and what the form of an owner shows of that.
    const WISHED = {
      wishes: [
        { act: act('update'), because: 'It is the same each time.', aDay: 5 },
      ],
    };
    const shows = async () =>
      (
        await byOwner('SELECT * FROM platform.standing_yes_askers($1)', [
          company,
        ])
      ).length;
    try {
      assert.equal(await asks(), 1);
      assert.equal((await call('wishes', WISHED)).status, 200);
      assert.equal(await shows(), 1);
      // Two calls of the time before: one that knocked, and one that was taken.
      await app.forgetCalls();
      const request = sha('one request');
      const knocked = (await app.pass(ofApp(app), request)).pass!;
      const taken = await app.taken(ofApp(app));
      const table = await app.tableOf('custom_zibbet');
      const reads = async () =>
        withTrustedRequestRead(
          pools.program,
          await app.contextOf(taken),
          async (client) =>
            (
              await client.query<{ n: number }>(
                `SELECT count(*)::int AS n FROM ${table}`,
              )
            ).rows[0]!.n,
        );
      assert.ok((await reads()) > 0);

      await pool.query(
        "UPDATE north_star_internal.staff_store_mode SET mode='pilot'",
      );

      await t.test('a call under way ends, and none begins', async () => {
        await assert.rejects(reads());
        assert.equal(await app.take(knocked, request), undefined);
        for (const path of ['list', 'do', 'ask', 'asks', 'wishes'] as const) {
          const said = await call(path, path === 'list' ? list : made('Elm'));
          assert.deepEqual(
            [said.status, said.body],
            [401, { error: 'Not accepted.' }],
          );
        }
        // By hand as well, in a call that was taken before.
        await assert.rejects(
          withTrustedRequestTransaction(
            pools.program,
            await app.contextOf(taken),
            (client) =>
              client.query('SELECT platform.program_wishes_say($1)', [
                JSON.stringify(WISHED.wishes),
              ]),
          ),
          /programs\.closed|program\.notCalling/u,
        );
        const past = await app.pass(ofApp(app), request);
        assert.deepEqual([past.outcome, past.pass], ['refused', null]);
      });

      await t.test('nobody is asked, and nobody connects one', async () => {
        assert.equal(await asks(), 0);
        assert.equal(await shows(), 0);
        await assert.rejects(
          byOwner(
            'SELECT platform.program_app_put($1,gen_random_uuid(),$2,$3,$4)',
            [company, 'Another', 'Tess Alder', 'Nowhere'],
          ),
          /connection\.notOpen/u,
        );
        await assert.rejects(app.sign());
      });

      await t.test(
        'one of two keys ends: what the other asked waits on',
        async () => {
          const { id } = await app.newKey(
            ofApp(app),
            new Date(Date.now() + 3_600_000),
          );
          await byOwner('SELECT platform.connection_key_end($1,$2,$3)', [
            company,
            connection,
            id,
          ]);
          const { rows } = await pool.query<{ status: string }>(
            'SELECT status FROM platform.workflow_proposals WHERE connection_id=$1',
            [connection],
          );
          assert.deepEqual(rows, [{ status: 'open' }]);
        },
      );

      await t.test('neither process starts, and says why', async () => {
        await Promise.all([
          refuses('door', door, SHUT),
          refuses('answer', answer, SHUT),
        ]);
      });

      await openPrograms(pool);
      // What an app would like to do alone is asked for only where one may act alone.
      assert.equal(
        (
          await pool.query<{ open: boolean }>(
            'SELECT north_star_internal.standing_wishes_open() AS open',
          )
        ).rows[0]!.open,
        false,
      );
      // The login has ten connections, and this test's own pools rest on some.
      await pool.query(
        "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE usename='north_star_program' AND state='idle'",
      );
      await t.test('with the word on, only its own login serves', async () => {
        await Promise.all([
          refuses(
            'door',
            {
              ...door,
              PROGRAM_DOOR_DATABASE_URL: answer.PROGRAM_ANSWER_DATABASE_URL,
            },
            /as north_star_door alone/u,
          ),
          refuses(
            'answer',
            {
              ...answer,
              PROGRAM_ANSWER_DATABASE_URL:
                door.PROGRAM_DOOR_DATABASE_URL.replace(
                  'north_star_door',
                  'postgres',
                ),
            },
            /as north_star_program alone/u,
          ),
        ]);
      });

      await t.test(
        'a file at the place of the socket is left alone',
        async () => {
          const file = answer.PROGRAM_ANSWER_SOCKET.replace('.sock', '.txt');
          await writeFile(file, 'mine');
          await refuses(
            'answer',
            { ...answer, PROGRAM_ANSWER_SOCKET: file },
            /names a file that is no socket\. Nothing was taken away/u,
          );
        },
      );

      let programs = await startPrograms(place);
      const outside = async (asked: unknown, path: 'list' | 'do' = 'list') => {
        for (let time = 1; ; time += 1) {
          await app.forgetCalls();
          const said = await place.call(connection, key, path, asked);
          if (said.status !== 503 || time === 5) return said;
        }
      };
      try {
        await t.test('the app works in the real sign-in', async () => {
          assert.equal((await outside(list)).status, 200);
          const birch = await outside(made('Birch'), 'do');
          assert.equal(birch.status, 200, JSON.stringify(birch.body));
          // What was asked before the word went off waits still.
          assert.equal(await asks(), 1);
          const { rows } = await pool.query<{ kind: string; n: number }>(
            `SELECT execution_principal_kind AS kind, count(*)::int AS n FROM platform.trust_business_change_documents WHERE record_id=$1 GROUP BY 1`,
            [birch.body.record],
          );
          assert.deepEqual(rows, [{ kind: 'SERVICE', n: 1 }]);
        });
        await t.test('a second one does not take the place of the first', () =>
          refuses('answer', answer, /another one answers/u),
        );
        await t.test('a new design goes live beside them', async () => {
          // The design is made live as in the demo; whoever approves one in the real
          // sign-in is in `program-apps-signed-clicks`.
          const mode = (to: 'demo' | 'pilot') =>
            pool.query(
              'UPDATE north_star_internal.staff_store_mode SET mode=$1',
              [to],
            );
          await mode('demo');
          await app.goLive({
            kind: 'addField',
            entity: ZIBBET,
            field: { label: 'Colour', type: 'text' },
          });
          await mode('pilot');
          const said = await outside(list);
          assert.equal(said.status, 200, JSON.stringify(said.body));
          const cedar = await outside(made('Cedar'), 'do');
          assert.equal(cedar.status, 200, JSON.stringify(cedar.body));
        });
        await t.test('nobody answers: the front says so once', async () => {
          await programs.answer.kill();
          await app.forgetCalls();
          for (let time = 0; time < 2; time += 1) {
            await app.forgetCalls();
            assert.equal(
              (await place.call(connection, key, 'list', list)).status,
              503,
            );
          }
          await app.forgetCalls();
          const lost = await place.call(connection, key, 'do', made('Dogwood'));
          assert.match(lost.body.error!, /with the same key/u);
          assert.deepEqual(programs.door.said().split('\n').slice(1), [
            'PROGRAM_DOOR_FAILED {"what":"answer"}',
            '',
          ]);
          await programs.stop();
          // The socket that the killed one left is cleared, and the act is done once.
          programs = await startPrograms(place);
          const again = await outside(made('Dogwood'), 'do');
          assert.equal(again.status, 200, JSON.stringify(again.body));
        });
        await t.test(
          'the word off while both run, and an owner may still turn it off',
          async () => {
            await closePrograms(pool);
            await app.forgetCalls();
            assert.equal(
              (await place.call(connection, key, 'list', list)).status,
              401,
            );
            await app.turn('paused');
            await openPrograms(pool);
            assert.equal(
              (await place.call(connection, key, 'list', list)).status,
              401,
            );
            assert.equal(await asks(), 0);
          },
        );
      } finally {
        await programs.stop();
      }
      assert.ok(!programs.said().includes(key));
    } finally {
      await place.clear();
    }
  });
});
