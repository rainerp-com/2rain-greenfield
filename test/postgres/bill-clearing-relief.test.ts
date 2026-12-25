// postgres-suite: postgres-123 (estimate 17 s)
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  loadMigrations,
  runMigrations,
} from '../../packages/postgres-provider/src/migrations.js';
import { checkReliefSequences } from '../helpers/clearing-relief-sequences.js';
import { withEphemeralPostgres } from '../helpers/postgres.js';

const a = '00000000-0000-4000-8000-000000000001';
const b = '00000000-0000-4000-8000-000000000002';
const c = '00000000-0000-4000-8000-000000000003';
const part = (id: string, quantity = '1') => ({ id, quantity });
const relief = 'north_star_internal.bill_clearing_relief';

test('SQL receipt relief follows line identity and the exact split across partial bills and voids', async () => {
  await withEphemeralPostgres('receipt-relief', async ({ pool }) => {
    const client = await pool.connect();
    try {
      await runMigrations(client, await loadMigrations('db/migrations'));
      const split = async (units: string, minor: string, lines: unknown) =>
        (
          await client.query({
            text: `SELECT bill_line_id,clearing_minor::text,trim_scale(remaining_quantity)::text,remaining_minor::text
           FROM ${relief}($1,$2,$3)`,
            values: [units, minor, JSON.stringify(lines)],
            rowMode: 'array',
          })
        ).rows;
      assert.deepEqual(
        await split('3', '10000', [part(c), part(a), part(b)]),
        [
          [a, '3333', '2', '6667'],
          [b, '3334', '1', '3333'],
          [c, '3333', '0', '0'],
        ],
        'receipt cents did not follow ascending line IDs',
      );
      assert.deepEqual(
        await split('10', '500', [part(b, '0.01'), part(a, '9.99')]),
        [
          [a, '500', '0.01', '0'],
          [b, '0', '0', '0'],
        ],
        'the final fraction must remain billable after the last cent',
      );
      assert.deepEqual(
        await split('1', '1', [part(a, '0.499999999999999999')]),
        [[a, '0', '0.500000000000000001', '1']],
        'rounded a sub-half share up',
      );
      assert.deepEqual(
        await split(
          '99999999999999999999.999999999999999999',
          '9223372036854775807',
          [part(a, '99999999999999999999.999999999999999999')],
        ),
        [[a, '9223372036854775807', '0', '0']],
        'lost precision on the largest credit',
      );
      const reject = async (
        q: string,
        m: string,
        lines: unknown,
        code: string,
        message: string,
      ) => {
        await assert.rejects(
          split(q, m, lines),
          (e: unknown) => {
            assert.equal(
              e instanceof Error && e.message,
              'billClaim.' + code,
              message,
            );
            return true;
          },
          message,
        );
      };
      await reject(
        '0',
        '1',
        [part(a)],
        'entitlementInconsistent',
        'accepted a credit with no open units',
      );
      await reject(
        '1',
        '-1',
        [part(a)],
        'entitlementInconsistent',
        'accepted a negative open credit',
      );
      await reject(
        'NaN',
        '1',
        [part(a)],
        'entitlementInconsistent',
        'accepted nonfinite units',
      );
      await reject(
        '0.0000000000000000001',
        '1',
        [part(a)],
        'entitlementInconsistent',
        'accepted excess open precision',
      );
      await reject('1', '1', [], 'linesRequired', 'accepted an empty bill');
      await reject('1', '1', null, 'linesRequired', 'accepted missing lines');
      await reject(
        '2',
        '1',
        [part(a), part(a)],
        'lineInvalid',
        'counted a line twice',
      );
      await reject(
        '2',
        '1',
        [{ quantity: '1' }],
        'lineInvalid',
        'accepted a missing line ID',
      );
      await reject(
        '1',
        '1',
        [part(a, '0')],
        'quantityInvalid',
        'accepted a zero quantity',
      );
      await reject(
        '1',
        '1',
        [part(a, '0.0000000000000000001')],
        'quantityInvalid',
        'silently rounded a line quantity',
      );
      await reject(
        '1',
        '1',
        [part(a, 'NaN')],
        'quantityInvalid',
        'accepted a nonfinite line quantity',
      );
      await reject(
        '1',
        '1',
        [part(a), part(b)],
        'entitlementExhausted',
        'billed another line after exhausting units',
      );
      await reject(
        '3',
        '1',
        [part(a, '2'), part(b, '2')],
        'quantityExceedsRemaining',
        'billed more than the running remainder',
      );
      // Use every non-void step of BC-0's independent property oracle.
      // Each input already reflects earlier charges and any stored voids.
      const cases: { q: string; m: string; taken: string }[] = [];
      const expected: string[][] = [];
      checkReliefSequences((open, billed, cleared, after) => {
        cases.push({ q: open.quantity, m: String(open.minor), taken: billed });
        expected.push([String(cleared), after.quantity, String(after.minor)]);
      });
      assert.ok(cases.length > 10000);
      for (let offset = 0; offset < cases.length; offset += 1000) {
        const { rows } = await client.query({
          text: `SELECT s.clearing_minor::text,trim_scale(s.remaining_quantity)::text,s.remaining_minor::text
            FROM jsonb_array_elements($1::jsonb) WITH ORDINALITY AS x(v,n)
            CROSS JOIN LATERAL ${relief}((v->>'q')::numeric,(v->>'m')::bigint,
              jsonb_build_array(jsonb_build_object('id',$2::uuid,'quantity',v->>'taken'))) AS s
            ORDER BY x.n`,
          values: [JSON.stringify(cases.slice(offset, offset + 1000)), a],
          rowMode: 'array',
        });
        assert.deepEqual(
          rows,
          expected.slice(offset, offset + 1000),
          'SQL and BC-0 disagree at batch ' + offset,
        );
      }
    } finally {
      client.release();
    }
  });
});
