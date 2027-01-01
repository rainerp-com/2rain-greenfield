/**
 * Payment history on the actual bills of the company in paid-amount-credits.
 * The database normally refuses a link to the wrong company. Each probe
 * changes one link for the duration of the read and restores it afterwards.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

import { COMPANY } from '../agent/agent-world.js';
import { BILL, JOB, PAYMENT } from './money-asks-design.js';
import { LINE_CREDIT, type takesOff } from './paid-amount-credits.js';
import { relation } from './proof-names.js';

export async function checkPaidHistory(
  w: Awaited<ReturnType<typeof takesOff>>,
) {
  const other = randomUUID();
  const one = await w.priced(JOB, 'Windows', [['Glass', '100']]);
  await w.edit(JOB, one.id, { asked: '50' });
  const bill = await w.billAndIssue(JOB, one.id);
  const line = await w.lineOf(bill);
  const use = await w.pay(bill, '100', bill);
  const why = (job = one.id) => w.stops(JOB, 'settle', job);
  const missing = async (reason: string, job = one.id) =>
    assert.match(
      (await why(job).catch((error: Error) => error.message)) ?? '',
      /CAD 50\.00 is missing/u,
      reason,
    );
  assert.equal(
    await why(),
    null,
    'a payment without lines lost its namesake bill',
  );

  const parent = async (type: string) => {
    const { rows } = await w.pool.query<{ name: string }>(
      `SELECT DISTINCT r #>> '{relationColumn,physicalName}' AS name
         FROM platform.active_release_pointers p,
              jsonb_array_elements(north_star_internal.booking_projection(p.tenant_id,p.environment_id,p.release_id,'storageTargetPayload')->'relations') r
        WHERE r->>'relationId'=$1`,
      [relation(`${type}_lines_parent`)],
    );
    assert.equal(rows.length, 1);
    return `"${rows[0]!.name}"`;
  };
  const table = async (type: string) =>
    `north_star_module.${await w.tableOf(type)}`;
  const change = async (sql: string, values: unknown[]) => {
    const client = await w.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query('SET LOCAL session_replication_role = replica');
      assert.equal((await client.query(sql, values)).rowCount, 1);
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  };
  const during = async (
    sql: string,
    put: unknown[],
    restore: unknown[],
    read: () => Promise<unknown>,
  ) => {
    await change(sql, put);
    try {
      await read();
    } finally {
      await change(sql, restore);
    }
  };
  const payment = await table(PAYMENT);
  const used = await table('custom_payment_uses');
  const away = (name: string) =>
    `UPDATE ${name} SET legal_entity_id=$2 WHERE record_id=$1`;
  await during(
    away(used),
    [use.applicationId, other],
    [use.applicationId, COMPANY],
    () => missing('a foreign application paid the bill'),
  );
  await during(
    away(payment),
    [use.payment, other],
    [use.payment, COMPANY],
    () => missing('a payment in another company still counted'),
  );
  await during(
    `UPDATE ${payment} SET archived_at=$2 WHERE record_id=$1`,
    [use.payment, new Date()],
    [use.payment, null],
    () => missing('a removed payment still counted'),
  );
  const absent = randomUUID();
  await during(
    `UPDATE ${payment} SET record_id=$2 WHERE record_id=$1`,
    [use.payment, absent],
    [absent, use.payment],
    () => missing('a payment without a source was still counted'),
  );
  await during(
    'UPDATE platform.open_item_supplied_lines SET legal_entity_id=$2 WHERE item_id=$1 AND line_id=$3',
    [bill, other, line],
    [bill, COMPANY, line],
    () => missing('a supply in another company linked the bill'),
  );

  // A removed source line is still part of the history of the right job.
  const jobs = await table(`${JOB}_lines`);
  const work = one.lines[0]!;
  await during(
    `UPDATE ${jobs} SET archived_at=$2 WHERE record_id=$1`,
    [work, new Date()],
    [work, null],
    async () =>
      assert.equal(await why(), null, 'a removed source hid its payment'),
  );
  const second = await w.priced(JOB, 'Doors', [['Paint', '100']]);
  await w.edit(JOB, second.id, { asked: '50' });
  await during(
    `UPDATE ${jobs} SET legal_entity_id=$2, ${await parent(JOB)}=$3 WHERE record_id=$1`,
    [work, other, second.id],
    [work, COMPANY, one.id],
    () => missing('a child from another company lent its payment', second.id),
  );

  // An application on a bill cannot also pay a second type with the same ID.
  // Even a line of that other type with both matching IDs cannot be guessed.
  const credit = await w.lineCredit(bill, line, '75', null);
  const short = async () =>
    assert.match(
      (await why()) ?? '',
      /CAD 25\.00 is missing/u,
      'a foreign line increased the part of the payment still standing',
    );
  await short();
  const elsewhere = await w.billAndIssue(JOB, second.id);
  const extra = await w.lineOf(elsewhere);
  await during(
    `UPDATE ${await table(`${BILL}_lines`)} SET legal_entity_id=$2, ${await parent(BILL)}=$3 WHERE record_id=$1`,
    [extra, other, bill],
    [extra, COMPANY, elsewhere],
    short,
  );
  const credits = await table(`${LINE_CREDIT}_lines`);
  const on = await parent(LINE_CREDIT);
  const { rows } = await w.pool.query<{ id: string }>(
    `SELECT record_id::text AS id FROM ${credits} WHERE ${on}=$1`,
    [credit],
  );
  assert.equal(rows.length, 1);
  await during(
    `UPDATE ${await table(LINE_CREDIT)} SET record_id=$2 WHERE record_id=$1`,
    [credit, bill],
    [bill, credit],
    () =>
      during(
        `UPDATE ${credits} SET record_id=$2, ${on}=$3 WHERE record_id=$1`,
        [rows[0]!.id, line, bill],
        [line, rows[0]!.id, credit],
        async () =>
          assert.match(
            await w.settle(one.id),
            /A bill for this record could not be identified/u,
            'a credit and a bill with matching IDs were treated as one paper',
          ),
      ),
  );
  await short();
}
