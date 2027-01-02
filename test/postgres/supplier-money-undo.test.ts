// postgres-suite: postgres-789 (estimate 110 s)
/**
 * BILL-CONTROL-1, point 3: money set aside before the bill on the ledger's own
 * account for it, then used and paid back, and all of it taken back in every
 * order; and a day the books are closed through. The books return to nothing.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { COMPANY, NS } from '../agent/agent-world.js';
import { formWith } from '../helpers/bill-control-world.js';
import {
  PAYMENT_TYPE,
  today,
  withMonthlyBooks,
} from '../helpers/monthly-books-world.js';
import {
  AHEAD,
  BACK,
  supplierMoney,
} from '../helpers/supplier-money-designs.js';

const BILL = `${NS}:entity.custom_office_bill`;
const local = (type: string) => type.split(':entity.')[1]!;

test(
  'BILL-CONTROL-1: money paid before the bill is taken back in every order, and not in a closed period',
  { timeout: 600_000 },
  async (t) => {
    await withMonthlyBooks(
      'supplier-money-undo',
      supplierMoney('northstar.ledger:role.supplier_prepayments'),
      async (w) => {
        const bank = w.accounts.get(`${COMPANY} 1010`)!;
        await w.asOwner(
          "SELECT north_star_internal.ledger_put_account($1,gen_random_uuid(),'1600','northstar.ledger:role.supplier_prepayments','Prepayments to suppliers',true)",
          [COMPANY],
        );
        const a = await w.supplier('Supplier A');
        const draft = async (entity: string, amount: string) => {
          const type = local(entity);
          const recordId = randomUUID();
          const own = (name: string) => `${NS}:field.${type}_${name}`;
          const done = await w.world.invoke(`${type}_create`, {
            recordId,
            legalEntityId: COMPANY,
            values: {
              [own('name')]: `${type} ${amount}`,
              [own('currency')]: 'CAD',
              [own('document_date')]: today(),
              [own('amount')]: amount,
            },
            relations: { [`${NS}:relation.${type}_supplier`]: a },
          } as never);
          assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
          return recordId;
        };
        const pay = async (amount: string) => {
          const id = await draft(PAYMENT_TYPE, amount);
          await w.issue(local(PAYMENT_TYPE), id, bank);
          return id;
        };
        /** Issue on the document's own page, with the payment it comes from. */
        const from = async (
          entity: string,
          amount: string,
          payment: string,
        ) => {
          const id = await draft(entity, amount);
          const at = w.recordUrl(local(entity), id);
          const chosen = await w.visit(
            at,
            formWith((await w.visit(at)).html, `${local(entity)}_action_issue`),
          );
          const read = await w.visit(at, {
            ...formWith(chosen.html, 'targetIssueSource'),
            targetIssueSource: payment,
            ...(entity === BACK && { cashAccount: bank }),
          });
          const said = read.html.includes('confirmationGrant')
            ? await w.visit(at, formWith(read.html, 'confirmationGrant'))
            : read;
          return { id, said };
        };
        const use = async (payment: string, bill: string, amount: string) => {
          const at = w.recordUrl(local(PAYMENT_TYPE), payment, {
            openBalances: 'held',
          });
          const read = await w.visit(at, {
            ...formWith((await w.visit(at)).html, 'heldUseReview'),
            balanceTarget: bill,
            balanceAmount: amount,
          });
          return read.html.includes('confirmationGrant')
            ? w.visit(at, formWith(read.html, 'confirmationGrant'))
            : read;
        };
        const state = async (entity: string, id: string) => {
          const one = (await w.documents(entity)).find((row) => row.id === id);
          return `${one?.balance ?? 'none'} ${one?.state ?? 'gone'}`;
        };
        /** Void, as the record's own button sends it; what it answers. */
        const undo = async (entity: string, id: string) => {
          const { revision } = await w.world.read(local(entity), id);
          return w.world
            .invoke(`${local(entity)}_action_void`, {
              recordId: id,
              expectedRevision: revision,
              arguments: {},
            } as never)
            .then(
              (done) => String(done.outcome),
              (error: unknown) => String(error),
            );
        };
        /** What was used of a payment on a bill is taken off again. */
        const takeOff = async (
          payment: string,
          bill: string,
          type = 'custom_office_allocation',
        ) => {
          const use = w.table(`${NS}:entity.${type}`);
          const { rows } = await w.pool.query<{ id: string }>(
            `SELECT record_id AS id FROM ${use.name} WHERE archived_at IS NULL
               AND $1::uuid = ANY(ARRAY(SELECT v::uuid FROM jsonb_each_text(to_jsonb(${use.name}.*)) AS f(k,v) WHERE v ~ '^[0-9a-f-]{36}$'))
               AND $2::uuid = ANY(ARRAY(SELECT v::uuid FROM jsonb_each_text(to_jsonb(${use.name}.*)) AS f(k,v) WHERE v ~ '^[0-9a-f-]{36}$'))`,
            [payment, bill],
          );
          assert.equal(rows.length, 1, 'the use is not one record');
          const done = await w.world.invoke(`${type}_archive`, {
            recordId: payment,
            expectedRevision: (await w.world.read(local(PAYMENT_TYPE), payment))
              .revision,
            arguments: { applicationIds: [rows[0]!.id] },
          } as never);
          assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
        };
        const books = async () =>
          Object.fromEntries(
            Object.entries(await w.books()).filter(([, net]) => net !== '0'),
          );

        await t.test(
          'set aside on the ledger’s own account: the payment cannot go first, then both go',
          async () => {
            const payment = await pay('500');
            const early = await from(AHEAD, '500', payment);
            assert.equal(
              await state(AHEAD, early.id),
              '0 settled',
              early.said.text,
            );
            assert.deepEqual(await books(), {
              '1010': '-50000',
              '1600': '50000',
            });
            assert.notEqual(await undo(PAYMENT_TYPE, payment), 'succeeded');
            assert.notEqual(await undo(AHEAD, early.id), 'succeeded');
            // One press takes it off its account; nothing is chosen to pay.
            await use(payment, '', '');
            assert.equal(await state(AHEAD, early.id), '0 void');
            assert.equal(await state(PAYMENT_TYPE, payment), '500 open');
            assert.deepEqual(await books(), {
              '1010': '-50000',
              '2000': '50000',
            });
            assert.equal(await undo(PAYMENT_TYPE, payment), 'succeeded');
            assert.deepEqual(await books(), {});
          },
        );

        for (const order of ['bill', 'money'] as const)
          await t.test(
            `set aside, used 200.00, 300.00 paid back: taken back from the ${order} first`,
            async () => {
              const payment = await pay('500');
              const early = await from(AHEAD, '500', payment);
              const bill = await w.bill(a, `Cloth ${order}`, '200');
              const used = await use(payment, bill, '200');
              assert.equal(await state(BILL, bill), '0 settled', used.text);
              assert.equal(await state(AHEAD, early.id), '0 void');
              const back = await from(BACK, '300', payment);
              assert.equal(await state(PAYMENT_TYPE, payment), '0 settled');
              assert.deepEqual(await books(), {
                '1010': '-20000',
                '6000': '20000',
              });
              // Nothing goes while something stands on it.
              assert.notEqual(await undo(BILL, bill), 'succeeded');
              assert.notEqual(await undo(PAYMENT_TYPE, payment), 'succeeded');
              const steps = {
                bill: async () => {
                  await takeOff(payment, bill);
                  assert.equal(await undo(BILL, bill), 'succeeded');
                },
                money: async () => {
                  await takeOff(payment, back.id, 'custom_returned_use');
                  assert.equal(await undo(BACK, back.id), 'succeeded');
                },
              };
              await steps[order]();
              assert.notEqual(
                await undo(PAYMENT_TYPE, payment),
                'succeeded',
                'BILL-CONTROL-1 undo: the payment went before what stands on it',
              );
              await steps[order === 'bill' ? 'money' : 'bill']();
              assert.equal(await state(PAYMENT_TYPE, payment), '500 open');
              assert.equal(await undo(PAYMENT_TYPE, payment), 'succeeded');
              assert.deepEqual(await books(), {}, 'not all of it came back');
            },
          );

        await t.test(
          'a closed period takes neither a setting aside, a use, a return nor an undo',
          async () => {
            const payment = await pay('500');
            const early = await from(AHEAD, '400', payment);
            const bill = await w.bill(a, 'Late cloth', '50');
            const before = await books();
            await w.closeThrough(today());
            const more = await from(AHEAD, '100', payment);
            assert.equal(await state(AHEAD, more.id), 'none draft');
            assert.match(more.said.text, /closed/u);
            const back = await from(BACK, '100', payment);
            assert.equal(await state(BACK, back.id), 'none draft');
            const used = await use(payment, bill, '50');
            assert.equal(await state(AHEAD, early.id), '0 settled', used.text);
            assert.equal(await state(BILL, bill), '50 open');
            await use(payment, '', '');
            assert.equal(await state(AHEAD, early.id), '0 settled');
            assert.deepEqual(
              await books(),
              before,
              'BILL-CONTROL-1 closed: something was booked in a closed period',
            );
            await w.closeThrough(null);
            await use(payment, bill, '50');
            assert.equal(await state(BILL, bill), '0 settled');
            assert.deepEqual(await books(), {
              '1010': '-50000',
              '2000': '45000',
              '6000': '5000',
            });
          },
        );
      },
    );
  },
);
