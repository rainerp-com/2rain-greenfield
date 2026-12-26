// postgres-suite: postgres-598 (estimate 500 s)
/**
 * CREDIT-FREES-1 on PostgreSQL: rent credited whole and billed again under a
 * new version of its price rule, whose parts have other names. The credit then
 * stays: its days never stand on two bills.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import {
  AHEAD,
  BRINGS_INVOICE,
  withAheadHires,
} from '../helpers/credit-ahead-world.js';
import { ahead } from '../helpers/credit-frees-ahead.js';
import type { HireRule } from '../helpers/rate-hires.js';

const FIRST = { ...AHEAD, later: true } as const satisfies HireRule;

test('a new version of the price rule', { timeout: 900_000 }, (t) =>
  withAheadHires('credit-frees-version', FIRST, async (w) => {
    const { credit, billed } = ahead(w);
    const version = async (
      is: NonNullable<HireRule['ahead']> & { readonly version: string },
    ) => {
      await w.hires.remake([BRINGS_INVOICE, { ...FIRST, ahead: is }]);
      await w.publish(is.version);
    };
    const all = (on: Awaited<ReturnType<typeof w.late>>) =>
      [
        [on.time.line, '1000'],
        [on.fee.line, '120'],
      ] as const;
    const renamed = await w.late(FIRST, 27);

    await t.test(
      'it names its parts otherwise: the same days stand on one bill',
      async () => {
        await version({ version: '2', parts: ['hire_time', 'hire_waiver'] });
        const id = await credit(renamed, all(renamed), 'bill');
        await renamed.generate();
        const lines = (await renamed.lines()).filter(
          ({ invoice }) => invoice !== renamed.invoice,
        );
        assert.deepEqual(lines.map(({ cents }) => cents).sort(), [
          '100000',
          '12000',
        ]);
        await w.books.issueAll(
          lines[0]!.invoice,
          lines.map(({ line }) => line),
          '2026-06-03',
          '1120',
        );
        const said = await w.voidUnused(id).then(
          () => 'done',
          (error: Error & { sentence?: string }) =>
            `${error.message} ${error.sentence ?? ''}`,
        );
        assert.match(
          said,
          /creditVoidBilledAgain/u,
          'the same days stand on two bills',
        );
        assert.deepEqual(await billed(renamed), ['100000', '12000']);

        // What no press makes here is put there by hand, and taken back.
        const client = await w.hires.pool.connect();
        try {
          const { tenantId, environmentId } = w.hires.app.runtime.identity;
          await client.query('BEGIN');
          await client.query(
            "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true)",
            [tenantId, environmentId],
          );
          await client.query('SET LOCAL session_replication_role = replica');
          const ids = lines.map(({ line }) => line);
          const same = async () =>
            (
              await client.query(
                'SELECT 1 FROM north_star_internal.open_item_same_work($1)',
                [renamed.time.line],
              )
            ).rowCount;
          const put = async (sql: string, ...values: unknown[]) => {
            await client.query(sql, values);
            const found = await same();
            await client.query('ROLLBACK TO here');
            return found;
          };
          await client.query('SAVEPOINT here');
          assert.equal(await same(), 1);
          assert.equal(
            await put(
              `UPDATE platform.billing_charge_lines SET covers='[["2026-07-01T00:00:00Z","2026-07-29T00:00:00Z"]]' WHERE line_id=ANY($1::uuid[])`,
              ids,
            ),
            0,
            'a later month is no second bill of these days',
          );
          assert.equal(
            await put(
              `UPDATE platform.billing_charge_lines SET component_id=CASE WHEN line_id=$2 THEN 'hire_time' ELSE 'other' END
                WHERE line_id=ANY($1::uuid[]) OR line_id=$2`,
              ids,
              renamed.time.line,
            ),
            0,
            'where the new version still has the part, its name decides',
          );
          // The rule moved to the lines of the record: the new bill then
          // names a line, and the record as what it is a line of.
          const unit = randomUUID();
          const moved = (record: string) =>
            put(
              `WITH sets AS (UPDATE platform.billing_charge_sets SET service_entity='northstar.app:entity.custom_lines', service_record=$1::uuid
                  WHERE charge_set_id IN (SELECT charge_set_id FROM platform.billing_charge_lines WHERE line_id=ANY($2::uuid[])))
               UPDATE platform.open_item_supplied_lines SET sources=jsonb_build_array(
                   jsonb_build_object('entityId','northstar.app:entity.custom_lines','recordId',$1::text,'revision',1),
                   jsonb_build_object('entityId','northstar.app:entity.custom_hires','recordId',$3::text,'revision',1))
                WHERE line_id=ANY($2::uuid[])`,
              unit,
              ids,
              record,
            );
          assert.equal(await moved(randomUUID()), 0);
          assert.equal(
            await moved(renamed.recordId),
            1,
            'days billed on a line of the record were not seen',
          );
        } finally {
          await client.query('ROLLBACK');
          client.release();
        }
      },
    );
  }),
);
