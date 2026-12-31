// postgres-suite: postgres-899 (estimate 220 s)
/**
 * STANDING-YES-1, slice 1, on PostgreSQL: a payment that a workflow prepared, in a
 * company with two cash accounts: whoever says yes says which one it moves. And an
 * Issue that waits for an approval is not prepared at all.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { proposalProblem } from '../../packages/canonical-model/src/workflow-rests.js';
import { COMPANY } from '../agent/agent-world.js';
import { booksGaps } from '../helpers/books-gaps-world.js';
import {
  BILL_TYPE,
  booksAuthored,
  supplierTypes,
} from '../helpers/monthly-books-designs.js';
import { today, withMonthlyBooks } from '../helpers/monthly-books-world.js';
import { preparedPress } from '../helpers/prepared-press.js';
import { deskOver } from '../helpers/workflow-flow-desk.js';
import { J, NUDGE, nudgesFor } from '../helpers/workflow-prepared-world.js';
import {
  MOORING,
  mooringInvoice,
  mooringPayment,
  PAID,
} from '../helpers/write-off-designs.js';

const NS = 'northstar.app';
const ISSUE = (type: string) => `${NS}:operation.${type}_action_issue`;
type Json = Record<string, unknown>;

test('a payment that code prepared: the person picks the cash account, and it happens once', async () => {
  const chain: Json[] = [mooringInvoice()];
  chain.push(mooringPayment(chain));
  // A bill whose lines may say their account: what they may say is no cash account.
  chain.push(supplierTypes(), {
    kind: 'declareOpenItemPosting',
    entity: BILL_TYPE,
    defaultRoleId: 'northstar.ledger:role.expense',
    allowedRoleIds: ['northstar.ledger:role.expense'],
    lineAccounts: true,
  });
  chain.push(NUDGE);
  await withMonthlyBooks('prepared-books', chain, async (w) => {
    const desk = await deskOver(
      w.app.runtime,
      { ...w.connection, compiledApplication: w.compiledApplication as never },
      { database: new URL(w.databaseUrl).pathname.slice(1) },
      w.pool,
      ['nudge'],
      (before) => ({
        authored: booksAuthored([...chain, ...(before as Json[])]),
      }),
    );
    await desk.automate(
      nudgesFor({
        receive: { act: ISSUE(PAID) },
        owe: { act: ISSUE('custom_office_bill') },
      }),
    );
    const { prepared, read, review, agree } = preparedPress(desk);
    const g = booksGaps(w);
    const recordId = randomUUID();
    const own = (local: string) => `${NS}:field.${PAID}_${local}`;
    await g.done(`${PAID}_create`, {
      recordId,
      legalEntityId: COMPANY,
      values: {
        [own('name')]: 'Paid',
        [own('currency')]: 'CAD',
        [own('document_date')]: today(),
        [own('amount')]: '12',
      },
      relations: {
        [`${NS}:relation.${PAID}_customer`]: await w.supplier('Member One'),
      },
    });
    const at = await prepared('receive', `${NS}:entity.${PAID}`, recordId);
    const form = await read(at, null);
    assert.ok(form.kind === 'ask', J(form));
    const [[ask, offered] = []] = Object.entries(form.choices ?? {});
    const till = offered?.find(({ label }) => /^1000 /u.test(label));
    assert.ok(ask && till && offered!.length > 1, J(form));
    const none = await read(at, {});
    assert.ok(none.kind === 'ask' && none.problem, J(none));
    const seen = review(await read(at, { [ask]: till.id }));
    assert.match(J(seen.parts), /1000/u);
    assert.equal((await g.entries()).length, 0, 'the review posted');
    await agree(at, { [ask]: till.id }, seen);
    const [entry, ...more] = await g.entries();
    assert.match(entry!, / 1000D1200 /u);
    assert.deepEqual(more, []);

    // Two accounts that a line may say, so there is something to choose there.
    await w.asOwner(
      'SELECT north_star_internal.ledger_put_account($1,$2,$3,$4,$5,true)',
      [COMPANY, randomUUID(), '6050', 'northstar.ledger:role.expense', 'Fuel'],
    );
    const bill = randomUUID();
    const of = (local: string) => `${NS}:field.custom_office_bill_${local}`;
    await g.done('custom_office_bill_create', {
      recordId: bill,
      legalEntityId: COMPANY,
      values: {
        [of('name')]: 'Rent and fuel',
        [of('currency')]: 'CAD',
        [of('document_date')]: today(),
      },
      relations: {
        [`${NS}:relation.custom_office_bill_supplier`]:
          await w.supplier('Landlord'),
      },
    });
    await g.done('custom_office_bill_lines_create', {
      recordId: randomUUID(),
      legalEntityId: COMPANY,
      values: {
        [of('lines_line_number')]: '1',
        [of('lines_item')]: 'Rent',
        [of('lines_amount')]: '40',
        [of('lines_account_number')]: '6050',
      },
      relations: {
        [`${NS}:relation.custom_office_bill_lines_parent`]: bill,
      },
    });
    const owed = await prepared('owe', BILL_TYPE, bill);
    // Nothing is asked: it is read at once, and moves no cash.
    assert.match(J(review(await read(owed, null)).parts), /6050/u);
    // The desk's own logins; the runtime is the world's to close.
    await Promise.all([desk.worker.end(), desk.runtimePool.end()]);
  });
});

test('an Issue that waits for an approval is refused when it is drafted, in words', () => {
  const issue = ISSUE(MOORING);
  const waits = (amount?: unknown) =>
    proposalProblem(
      booksAuthored([
        mooringInvoice(),
        ...(amount
          ? [
              {
                kind: 'requireApproval',
                entity: `${NS}:entity.${MOORING}`,
                action: 'Issue',
              },
            ]
          : []),
      ]),
      issue,
    );
  assert.equal(waits(), null);
  assert.match(String(waits(true)), /needs an approval of its own/u);
});
