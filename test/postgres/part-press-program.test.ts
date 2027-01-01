// postgres-suite: postgres-248 (estimate 155 s)
/**
 * PARTS-2 PRESS at the door of a company's own program: what the owner signed that
 * it does alone, it does while its company has the part; and the database says so
 * itself, whatever the process of the program asks.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { withTrustedRequestTransaction } from '../../packages/postgres-provider/src/request-context.js';
import { lendingPart } from '../helpers/part-press-world.js';
import { NS } from '../helpers/program-door-world.js';
import { field, withSignedApp, ZIBBET } from '../helpers/signed-app-world.js';

const act = (name: string) => `${NS}operation.custom_zibbet_${name}`;
const right = (name: string) => `${NS}permission.custom_zibbet_${name}`;

test('a program begins nothing of a part that is away or ending', () =>
  withSignedApp(
    [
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
    ],
    async (app) => {
      const { pool, tenant, environment, company } = app;
      assert.equal(await app.choose(), 'needsPasskey');
      await app.sign();
      const send = async (asked: Record<string, unknown>) => {
        await app.forgetCalls();
        return app.call(app.connection, app.key, asked, { path: 'do' });
      };
      const make = (name: string) =>
        send({
          act: act('create'),
          key: `make-${name}`,
          values: { [field('name')]: name },
        });
      const table = await app.tableOf('custom_zibbet');
      const count = async () =>
        (
          await pool.query<{ n: number }>(
            `SELECT count(*)::int AS n FROM ${table} WHERE tenant_id=$1`,
            [tenant],
          )
        ).rows[0]!.n;
      assert.equal((await make('Before')).status, 200);

      const parts = await lendingPart(
        pool,
        { tenantId: tenant, environmentId: environment },
        {
          acts: [act('create'), act('update')],
          finishes: [act('update')],
          owner: app.owner,
        },
      );
      const here = await count();
      assert.equal((await make('Away')).status, 404);
      await parts.row(company, 'begun');
      const first = await make('Alder');
      assert.equal(first.status, 200, JSON.stringify(first.body));
      await parts.row(company, 'ending');
      const late = await make('Late');
      assert.equal(late.status, 404, JSON.stringify(late.body));
      const again = await make('Alder');
      assert.deepEqual(
        [again.status, again.body],
        [first.status, first.body],
        'the first answer stands',
      );
      const changed = await send({
        act: act('update'),
        key: 'change-it-1',
        record: first.body.record,
        revision: 1,
        values: { [field('name')]: 'Alder two' },
      });
      assert.equal(changed.status, 200, JSON.stringify(changed.body));
      assert.equal(await count(), here + 1);

      // Past the gateway: the login itself opens the act in the database.
      const { rows } = await pool.query<{ p: string; r: string; f: string }>(
        'SELECT pointer_id AS p,release_id AS r,fence::text AS f FROM platform.active_release_pointers WHERE (tenant_id,environment_id)=($1,$2)',
        [tenant, environment],
      );
      await app.forgetCalls();
      const held = await app.taken({
        connection: app.connection,
        company,
        key: app.key,
        principal: app.principal,
      });
      try {
        const context = await app.contextOf(held);
        const opened = (name: string) =>
          withTrustedRequestTransaction(app.pools.program, context, (client) =>
            client.query('SELECT platform.program_act_open($1,$2,$3,$4,$5)', [
              act(name),
              randomUUID(),
              rows[0]!.p,
              rows[0]!.r,
              rows[0]!.f,
            ]),
          );
        await assert.rejects(opened('create'), /part\.ending/u);
      } finally {
        await app.close(held);
      }
    },
  ));
