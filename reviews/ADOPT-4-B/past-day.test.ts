/** READ-ADOPT-4-B: "what is owed on that day", where the use of an older payment lay in the past,
 * was taken off once the books began, and its bill was then made void outside them. */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  EVE,
  INVOICE,
  OLD,
  PAYMENT,
  START,
  withOlderPapers,
  type Paper,
} from '../../test/helpers/older-papers-world.js';

test('a past day', { timeout: 300_000 }, async (t) => {
  await withOlderPapers('read-adopt-4-b-past', async (w) => {
    const party = await w.supplier('Party A');
    const at = await w.company('PAST');
    const bill: Paper = [INVOICE, await w.paper(at, INVOICE, party, '100')];
    const pays: Paper = [PAYMENT, await w.paper(at, PAYMENT, party, '40')];
    const off = await w.use(pays, [bill[1], '40']);
    // All of it was pressed on its own day, long ago.
    const client = await w.pool.connect();
    await client.query('BEGIN');
    await client.query("SET LOCAL session_replication_role='replica'");
    const { rowCount } = await client.query(
      `UPDATE platform.trust_business_change_documents SET recorded_at=$2::date+interval '12 hours' WHERE record_id=ANY($1::text[])`,
      [[bill[1], pays[1]], OLD],
    );
    await client.query('COMMIT');
    client.release();
    assert.ok(rowCount! >= 3);
    await w.begin(at);
    await off();
    await w.voidIt(bill);
    await w.bring(at, [pays]);
    await w.stands(at, -4000, 'today');
    for (const day of [EVE, START, w.today()]) {
      const { text } = await w.visit(
        `${w.app.baseUrl}/?openAccounts=receivable&company=${at}&day=${day}`,
      );
      t.diagnostic(
        `owed on ${day}: ${/Compared with the ledger.{0,260}/u.exec(text.replace(/\s+/gu, ' '))?.[0] ?? text.slice(0, 400)}`,
      );
    }
  });
});
