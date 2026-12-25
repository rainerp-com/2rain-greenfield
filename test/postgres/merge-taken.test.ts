// postgres-suite: postgres-201 (estimate 106 s)
/**
 * MERGE-RECORDS-1 with BILL-TAKEN-1: a finished order that is billed by what
 * its slips took is not finished while a slip line has goods out that no
 * issued bill holds. A merge would leave that money on a customer nobody can
 * bill any more, without a word.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { BILL, NS, ORDER } from '../helpers/taken-billing-fixture.js';
import { withCreditedBills } from '../helpers/taken-credit-world.js';

test('goods taken and not billed keep a customer from being merged away', async () => {
  await withCreditedBills('merge-taken', async (company) => {
    const { runtime, invoke, order, press, issue, take, partBack, revision } =
      company;
    const party = async (number: string, name: string) => {
      const recordId = randomUUID();
      await invoke('party_create', {
        recordId,
        values: {
          [`${NS}field.party_number`]: number,
          [`${NS}field.party_name`]: name,
          [`${NS}field.party_contact_summary`]: 'Terms',
        },
      });
      return recordId;
    };
    const [old, kept] = [
      await party('C-11', 'Elm'),
      await party('C-12', 'Elm Ltd'),
    ];
    /** What stands in the way of the merge: type, record and why. */
    const inTheWay = async () => {
      const answer = await runtime.entry.run(
        { headers: { cookie: 'northstar-demo-actor=manager' } },
        (view) =>
          runtime.recordMerges.preview(view, {
            entityId: `${NS}entity.party`,
            duplicateId: old,
            keepId: kept,
          }),
      );
      assert.ok(answer.kind === 'preview', JSON.stringify(answer));
      return answer.blockers
        .flatMap((group) =>
          group.shown.map((s) => [group.entityId, s.recordId]),
        )
        .sort();
    };
    const taken = async (name: string) => {
      const sold = await order(
        name,
        [{ quantity: '7', price: '5', total: '35', perSlip: '7' }],
        old,
      );
      return { ...sold, slip: await take(sold, '7') };
    };
    const close = async (recordId: string) =>
      invoke(`${ORDER}_action_close`, {
        recordId,
        expectedRevision: await revision(ORDER, recordId),
      });
    // Everything came back before it was billed: nothing is owed for it.
    const returned = await taken('Order 1');
    await partBack(returned.id, returned.slip, '7');
    await close(returned.id);
    assert.deepEqual(await inTheWay(), []);
    const sold = await taken('Order 2');
    await close(sold.id);
    const waits = [`${NS}entity.${ORDER}`, sold.id];
    assert.deepEqual(
      await inTheWay(),
      [waits],
      '35.00 taken and not billed was taken for finished',
    );
    // On a draft it is not billed yet; issued, only the open bill is named.
    const { documentId } = await press(sold.id);
    const bill = [`${NS}entity.${BILL}`, documentId!];
    assert.deepEqual(await inTheWay(), [bill, waits].sort());
    await issue(documentId!, '35');
    assert.deepEqual(await inTheWay(), [bill]);
  });
});
