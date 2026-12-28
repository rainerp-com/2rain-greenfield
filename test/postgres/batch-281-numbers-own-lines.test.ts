// postgres-suite: postgres-631 (estimate 120 s)
/**
 * BATCH-281: NUMBERS-MANY-1 for somebody whose role changes only the lines it
 * made itself (LINES-FOLLOW-1). Ben gives five numbers on his own finish: the
 * line he saved keeps the first, four are added, and one press puts them into
 * stock at 96.90 each. On a line that somebody else made he is refused, and
 * nothing of that finish changes.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import {
  finishDesign,
  finishWorld,
  FINISHED,
} from '../helpers/finish-world.js';
import { HELPER, ownLinesChange } from '../helpers/lines-follow-designs.js';
import { numbersManySteps } from '../helpers/numbers-many-world.js';
import {
  changed,
  field,
  ns,
  relation,
} from '../helpers/part-for-record-designs.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

const LINES = `${FINISHED}_lines`;
const BEN = { actor: 'buyer' } as const;

test(
  'BATCH-281: five numbers on lines of one’s own, and none on somebody else’s',
  { timeout: 600_000 },
  async () => {
    await withEphemeralPostgres(
      'batch-281-own-numbers',
      async ({ connection, pool }) => {
        const w = await numbersManySteps(
          await finishWorld(
            'batch-281-own-numbers',
            connection,
            pool,
            changed(finishDesign(), ownLinesChange(FINISHED)),
          ),
          pool,
        );
        try {
          const set = await w.item('SET');
          const frame = await w.followed('FRAME', 'unit');
          await w.shelf([[set, '10', '96.9']]);
          const job = await w.making('Job 1', frame, '10', [[set, '10']]);
          await w.take(job.recordId);

          // Ben holds the helper's role and no other, with every right.
          const [tenant, environment] = w.scope;
          const idOf = (who: string) =>
            w.runtime.entry.run(
              { headers: { cookie: `northstar-demo-actor=${who}` } },
              (view) => Promise.resolve(view.principalId),
            );
          const [ben, office] = [await idOf('buyer'), await idOf('manager')];
          const role = randomUUID();
          await pool.query(
            `UPDATE platform.current_policy_memberships SET revoked_at = clock_timestamp()
              WHERE (tenant_id, environment_id, principal_id) = ($1, $2, $3) AND revoked_at IS NULL`,
            [tenant, environment, ben],
          );
          await pool.query(
            `INSERT INTO platform.current_policy_roles (tenant_id, environment_id, role_id, role_key)
             VALUES ($1, $2, $3::uuid, 'staff-business:' || $4 || ':' || $3::text)`,
            [tenant, environment, role, HELPER],
          );
          await pool.query(
            `INSERT INTO platform.current_policy_permission_grants (tenant_id, environment_id, role_id, permission_id, resource_id)
             SELECT DISTINCT $1::uuid, $2::uuid, $3::uuid, g.permission_id, g.resource_id
               FROM platform.current_policy_permission_grants g
               JOIN platform.current_policy_memberships m USING (tenant_id, environment_id, role_id)
              WHERE tenant_id = $1 AND environment_id = $2 AND m.principal_id = $4
                AND m.revoked_at IS NULL AND g.revoked_at IS NULL`,
            [tenant, environment, role, office],
          );
          await pool.query(
            'INSERT INTO platform.current_policy_memberships (tenant_id, environment_id, membership_id, principal_id, role_id) VALUES ($1, $2, gen_random_uuid(), $3, $4)',
            [tenant, environment, ben, role],
          );

          type Who = typeof BEN | undefined;
          const press = async (
            operation: string,
            input: Parameters<typeof w.world.invoke>[1],
            who: Who,
          ) => {
            const done = await w.world.invoke(operation, input, who);
            assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
            return done;
          };
          const document = async (who: Who) => {
            const recordId = randomUUID();
            await press(
              `${FINISHED}_create`,
              {
                recordId,
                legalEntityId: w.scope[2]!,
                values: {
                  [field(`${FINISHED}_name`)]: 'Finish',
                  [field(`${FINISHED}_finished_at`)]: w.instant() as never,
                },
                relations: { [relation(`${FINISHED}_made_on`)]: job.recordId },
              },
              who,
            );
            return recordId;
          };
          const line = async (
            finish: string,
            at: number,
            number: string | null,
            who: Who,
          ) => {
            const recordId = randomUUID();
            await press(
              `${LINES}_create`,
              {
                recordId,
                legalEntityId: w.scope[2]!,
                values: {
                  [field(`${LINES}_line_number`)]: String(at),
                  [field(`${LINES}_quantity`)]: '1',
                  [field(`${LINES}_unit`)]: 'EA',
                  ...(number && {
                    [field(`${LINES}_lot_or_serial_number`)]: number,
                  }),
                },
                relations: {
                  [relation(`${LINES}_parent`)]: finish,
                  [relation(`${LINES}_item`)]: frame,
                  [relation(`${LINES}_stock_location`)]: w.main,
                },
              },
              who,
            );
            return recordId;
          };
          /** Five numbers on a saved line, as its form saves them. */
          const five = async (finish: string, saved: string, first: string) => {
            await press(
              `${LINES}_update`,
              {
                recordId: saved,
                expectedRevision: 1,
                patch: {
                  [field(`${LINES}_lot_or_serial_number`)]: `${first}1`,
                },
              },
              BEN,
            );
            for (const at of [2, 3, 4, 5])
              await line(finish, at, `${first}${String(at)}`, BEN);
          };

          const own = await document(BEN);
          await five(own, await line(own, 1, null, BEN), 'F-00');
          await w.move(FINISHED, own, 'mark_ready');
          await w.putIn(own);
          assert.deepEqual(await w.held(frame), ['5', '484.50']);
          assert.deepEqual(
            await w.costs(own),
            Object.fromEntries(
              [1, 2, 3, 4, 5].map((n) => [`F-00${String(n)}`, '9690']),
            ),
          );

          const theirs = await document(undefined);
          const saved = await line(theirs, 1, null, undefined);
          await assert.rejects(
            five(theirs, saved, 'G-00'),
            { code: 'MODULE_NOT_OWN_LINE' },
            'five numbers were given on a line that somebody else made',
          );
          assert.deepEqual(
            [
              (await w.linesOf(FINISHED, theirs)).length,
              (await w.world.read(LINES, saved)).values[
                `${ns}field.${LINES}_lot_or_serial_number`
              ] ?? null,
            ],
            [1, null],
          );
        } finally {
          await w.runtime.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
