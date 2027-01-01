/**
 * Payment history on the actual bills of the company in paid-amount-credits.
 * The database normally refuses a link to the wrong company. Each probe
 * changes one link for the duration of the read and restores it afterwards.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { escapeIdentifier } from 'pg';

import { isOpenItemTargetIssue } from '../../packages/canonical-model/src/open-item.js';
import { parsePinnedOperationCatalog } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { COMPANY } from '../agent/agent-world.js';
import { BILL, HELD, JOB, PAYMENT } from './money-asks-design.js';
import { MANAGER } from './money-asks-world.js';
import { LINE_CREDIT, type takesOff } from './paid-amount-credits.js';
import { entity, relation } from './proof-names.js';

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
  // Use the actual state names in the release. An ordinary payment on a
  // bill and one used to issue a deposit share their source, not a target.
  const source = await w.runtime.entry.run(MANAGER, async (view) => {
    const bindings = parsePinnedOperationCatalog(
      view.projections.operation.payload,
    ).flatMap((operation) =>
      'openItem' in operation && operation.openItem ? [operation.openItem] : [],
    );
    const standard = bindings.flatMap((one) =>
      one.bindingVersion === 'openItem.apply/v1' &&
      one.source.entityId === entity(PAYMENT) &&
      one.target.entityId === entity(BILL)
        ? [one.source]
        : [],
    )[0];
    const deposit = bindings.flatMap((one) =>
      isOpenItemTargetIssue(one) &&
      one.apply.source.entityId === entity(PAYMENT) &&
      one.apply.target.entityId === entity(HELD)
        ? [one.apply.source]
        : [],
    )[0];
    assert.ok(standard && deposit);
    assert.equal(deposit.stateFieldId, standard.stateFieldId);
    assert.deepEqual(deposit.states, standard.states);
    return standard;
  });
  const fields = await w.pool.query<{ name: string }>(
    `SELECT DISTINCT c->>'physicalName' AS name
       FROM platform.active_release_pointers p,
            jsonb_array_elements(north_star_internal.booking_projection(p.tenant_id,p.environment_id,p.release_id,'storageTargetPayload')->'entities') e,
            jsonb_array_elements(e->'columns' || COALESCE(e->'derivedStateFields','[]'::jsonb)) c
      WHERE e->>'entityId'=$1 AND COALESCE(c->>'canonicalFieldId',c->>'fieldId')=$2`,
    [source.entityId, source.stateFieldId],
  );
  assert.equal(fields.rows.length, 1);
  const state = escapeIdentifier(fields.rows[0]!.name);
  const asState = async (
    id: string,
    prior: string,
    next: string,
    read: () => Promise<unknown>,
  ) =>
    during(
      `UPDATE ${payment} SET ${state}=$2 WHERE record_id=$1 AND ${state}=$3`,
      [id, next, prior],
      [id, prior, next],
      read,
    );
  const { settled, partiallySettled, draft, void: voided } = source.states;
  await asState(use.payment, settled, draft, () =>
    missing('a draft payment still counted'),
  );
  await asState(use.payment, settled, voided, () =>
    missing('a voided payment still counted'),
  );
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
  const fresh = await w.priced(JOB, 'Railings', [['Paint', '100']]);
  await w.edit(JOB, fresh.id, { asked: '50' });
  const receipt = await w.receive('100');
  await w.hold(receipt, fresh.id, '50');
  assert.equal(
    await why(fresh.id),
    null,
    'a deposit lost a payment that was partly used',
  );
  await asState(receipt, partiallySettled, voided, () =>
    missing('a deposit counted a voided payment', fresh.id),
  );
  assert.equal(await why(fresh.id), null);
}
