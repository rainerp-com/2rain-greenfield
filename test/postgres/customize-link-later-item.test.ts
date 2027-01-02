// postgres-suite: postgres-224 (estimate 163 s)
/**
 * MAKE-STOCK-1: a link to an item, added later to a record type that is kept
 * per company, goes live. Before, any such link was refused by its own foreign
 * key: the storage login reads the rows of the company's type and none of the
 * items. The probe that replaces that read still finds a link to nothing.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { beforeTrialPlaces } from '../helpers/before-trial-places.js';
import { stockCostBase } from '../helpers/finish-world.js';
import { partForRecordService } from '../helpers/part-for-record-world.js';
import { ARRIVAL, entity, JOB } from '../helpers/part-for-record-designs.js';

test(
  'MAKE-STOCK-1: an item link added later to a company type goes live',
  { timeout: 900_000 },
  async (t) => {
    await withEphemeralPostgres(
      'link-later-item',
      async ({ connection, pool }) => {
        await t.test('it goes live, and no other link is probed', async () => {
          await pool.query(
            `ALTER DATABASE "${String(connection.database)}" SET track_functions = 'pl'`,
          );
          const link = (label: string, target: string) => ({
            kind: 'addLink',
            entity: entity(JOB),
            label,
            target: entity(target),
          });
          // With a link to another type kept per company, which goes live as
          // before.
          // The check of a program before the trial places (0523) stored its
          // records in the company, so its link stands there to be mistaken.
          const w = await beforeTrialPlaces(() =>
            partForRecordService(
              stockCostBase(),
              {
                kind: 'changeSet',
                patches: [link('Came with', ARRIVAL), link('Makes', 'item')],
              },
              'link-later-item',
              connection,
              pool,
            ),
          );
          try {
            const { rows } = await pool.query<{ valid: boolean; on: string }>(
              `SELECT convalidated AS valid, confrelid::regclass::text AS on FROM pg_constraint
              WHERE contype='f' AND conrelid=$1::regclass AND confrelid=$2::regclass`,
              [w.table(entity(JOB)).name, w.table(entity('item')).name],
            );
            assert.deepEqual(rows, [
              { valid: true, on: w.table(entity('item')).name },
            ]);
          } finally {
            await w.close();
          }
          // The probe was asked for the item link, which the check before going
          // live stored once, and for no other of this app: neither at its
          // installation nor for the other link.
          const asked = async () =>
            (
              await pool.query<{ n: number }>(
                "SELECT coalesce(sum(calls),0)::int AS n FROM pg_stat_user_functions WHERE funcname='module_links_unmatched'",
              )
            ).rows[0]!.n;
          for (let n = 0; n < 50 && (await asked()) === 0; n += 1)
            await new Promise((resolve) => setTimeout(resolve, 200));
          assert.equal(await asked(), 1, 'another link is probed too');
        });
        await t.test('a stored link to nothing is still found', async () => {
          const db = await pool.connect();
          try {
            await db.query('BEGIN');
            await db.query(
              'CREATE TABLE north_star_module.probe_from(a uuid, b uuid); CREATE TABLE north_star_module.probe_to(a uuid, b uuid)',
            );
            const unmatched = async () =>
              (
                await db.query<{ is: boolean }>(
                  "SELECT north_star_internal.module_links_unmatched('probe_from',ARRAY['a','b'],'probe_to',ARRAY['a','b']) AS is",
                )
              ).rows[0]!.is;
            await db.query(
              'INSERT INTO north_star_module.probe_from VALUES (gen_random_uuid(), NULL)',
            );
            assert.equal(await unmatched(), false, 'an empty link is no link');
            await db.query(
              'INSERT INTO north_star_module.probe_from VALUES (gen_random_uuid(), gen_random_uuid())',
            );
            assert.equal(await unmatched(), true, 'a link to nothing passes');
            await db.query(
              'INSERT INTO north_star_module.probe_to SELECT * FROM north_star_module.probe_from',
            );
            assert.equal(await unmatched(), false);
          } finally {
            await db.query('ROLLBACK');
            db.release();
          }
        });
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
