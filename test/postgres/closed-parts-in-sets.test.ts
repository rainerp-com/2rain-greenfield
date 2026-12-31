// postgres-suite: postgres-878 (estimate 10 s)
/**
 * OUTSIDE-1-A5, the database alone: a part of a change that is closed when it
 * comes by itself is closed inside a set as well, also where everything that can
 * be opened is open. The twin of the same walk in closed-parts-kept.test.ts.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import test from 'node:test';

import {
  loadMigrations,
  runMigrations,
} from '../../packages/postgres-provider/src/migrations.js';
import {
  STAFF_KINDS_AFTER_OWN_REVIEW,
  STAFF_KINDS_OPENABLE,
  STAFF_PARTS_OPENABLE,
} from '../../packages/postgres-provider/src/staff-review-kinds.js';
import {
  closedInSets,
  OPEN_IN_A_SET,
  OPENS_BY_NAME,
} from '../helpers/closed-in-sets.js';
import { withEphemeralPostgres } from '../helpers/postgres.js';

test('the database closes inside a set what it closes alone', async (t) => {
  await withEphemeralPostgres('closed-parts-in-sets', async ({ pool }) => {
    const client = await pool.connect();
    try {
      await runMigrations(
        client,
        await loadMigrations(resolve('db/migrations')),
      );
      const [tenant, environment] = [randomUUID(), randomUUID()];
      const admitted = async (change: unknown, channel = 'visualBuilder') =>
        (
          await client.query<{ said: boolean }>(
            'SELECT north_star_internal.staff_change_admitted($1,$2,$3,$4) AS said',
            [tenant, environment, channel, JSON.stringify(change)],
          )
        ).rows[0]!.said;
      const taken = async () => {
        const names: string[] = [];
        for (const { name, change } of closedInSets())
          if (await admitted(change)) names.push(name);
        return names.sort();
      };

      await t.test('with nothing opened', async () => {
        assert.deepEqual(await taken(), Object.keys(OPEN_IN_A_SET).sort());
      });

      // Every row a later yes could write, the kinds that wait among them. The
      // sign-in the rows belong to is not needed for the question.
      await client.query("SET session_replication_role = 'replica'");
      await client.query(
        `INSERT INTO north_star_internal.staff_change_admissions
           (tenant_id,environment_id,change_kind,opened,ruling)
         SELECT $1,$2,unnest($3::text[]),true,'a test opens everything'`,
        [
          tenant,
          environment,
          [
            ...STAFF_KINDS_OPENABLE,
            ...STAFF_KINDS_AFTER_OWN_REVIEW,
            ...STAFF_PARTS_OPENABLE,
          ],
        ],
      );
      await client.query('RESET session_replication_role');

      await t.test('with everything opened', async () => {
        assert.deepEqual(
          await taken(),
          [...Object.keys(OPEN_IN_A_SET), ...Object.keys(OPENS_BY_NAME)].sort(),
          'the database admits a set with a part that is closed alone',
        );
      });

      await t.test(
        'each new part of a button, beside a new field',
        async () => {
          const field = { kind: 'addField', entity: 'x', label: 'Note' };
          const set = (target: object) => ({
            kind: 'changeSet',
            patches: [field, { kind: 'declareDocumentGeneration', target }],
          });
          assert.equal(await admitted(set({ kind: 'create' })), true);
          for (const [part, target] of Object.entries({
            moreLines: { kind: 'create', moreLines: [{}] },
            only: { kind: 'create', lines: { only: {} } },
            answers: { kind: 'create', lines: { answers: [] } },
            'kind=answers': { kind: 'answers' },
            addresses: { kind: 'create', addresses: [] },
            // OUTSIDE-1-A6.
            files: { kind: 'create', files: {} },
            'kind=files': { kind: 'files' },
            eachCustomer: {
              kind: 'bill',
              lines: { kind: 'relation', eachCustomer: true },
            },
          }))
            for (const channel of ['visualBuilder', 'conversationalAi'])
              assert.equal(
                await admitted(set(target), channel),
                false,
                `a set is admitted with ${part}`,
              );
        },
      );

      // The set of a ready form has room for a signature alone, so the walk above
      // is stopped before this function is asked. Here it is asked by itself.
      await t.test('the parts of a work plan at a place', async () => {
        const waits = async (member: object) =>
          (
            await client.query<{ said: boolean }>(
              'SELECT north_star_internal.staff_part_waits($1,$2,$3) AS said',
              [
                tenant,
                environment,
                JSON.stringify({ kind: 'changeSet', patches: [member] }),
              ],
            )
          ).rows[0]!.said;
        const guard = (kind: string) => ({
          kind: 'guardMove',
          requires: { kind },
        });
        const set = (part: object) => ({ kind: 'declareBookingSet', ...part });
        assert.equal(
          await waits(guard('planHolds')),
          true,
          'BATCH-303 a plan that has to hold is open in a set',
        );
        for (const part of [{ times: 'change' }, { links: [{}] }])
          assert.equal(
            await waits(set(part)),
            true,
            'BATCH-303 a part of a booking set is open in a set',
          );
        assert.equal(await waits(guard('notBooked')), false);
        assert.equal(await waits(set({ slots: [] })), false);
      });

      await t.test('what an action that is there asks for', async () => {
        const said = async (part: object) =>
          (
            await client.query<{ closed: boolean }>(
              'SELECT north_star_internal.staff_member_closed_part($1) AS closed',
              [
                JSON.stringify({
                  kind: 'extendLifecycle',
                  states: [],
                  transitions: [],
                  ...part,
                }),
              ],
            )
          ).rows[0]!.closed;
        assert.equal(await said({}), false);
        assert.equal(
          await said({ asking: [{ action: 'Fire', asks: [] }] }),
          true,
          'CHANGE-ACT what a live action asks for is open',
        );
        assert.equal(
          await said({ transitions: [{ label: 'Fire', mustFill: ['x'] }] }),
          true,
          'CHANGE-ACT that it has to be filled in is open',
        );
        for (const part of [
          { asking: [{ action: 'Fire', asks: [] }] },
          { transitions: [{ label: 'Fire', mustFill: ['x'] }] },
        ])
          assert.equal(
            (
              await client.query<{ said: boolean }>(
                'SELECT north_star_internal.staff_part_waits($1,$2,$3) AS said',
                [
                  tenant,
                  environment,
                  JSON.stringify({
                    kind: 'changeSet',
                    patches: [{ kind: 'extendLifecycle', ...part }],
                  }),
                ],
              )
            ).rows[0]!.said,
            true,
            'CHANGE-ACT what a live action asks for is open in a set',
          );
      });

      await t.test('files that go along, alone', async () => {
        const said = async (target: object) =>
          (
            await client.query<{ closed: boolean }>(
              'SELECT north_star_internal.staff_member_closed_part($1) AS closed',
              [JSON.stringify({ kind: 'declareDocumentGeneration', target })],
            )
          ).rows[0]!.closed;
        assert.equal(await said({ kind: 'create' }), false);
        for (const target of [
          { kind: 'create', files: {} },
          { kind: 'files' },
          { kind: 'files', button: 'x', files: [] },
        ])
          assert.equal(await said(target), true, 'files alone are let through');
      });
    } finally {
      client.release();
    }
  });
});
