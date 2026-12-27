// postgres-suite: postgres-794 (estimate 240 s)
/**
 * APPROVED-AMOUNT-1: an approved amount changes only after the approval is taken
 * back, whichever door the change comes through. Task 21 of the forty, made
 * smaller: an estimate without lines is approved at 980.00 by somebody whose
 * limit is 999.99; 1,020.00 needs the owner. Invented names and amounts. Each
 * silent-harm claim has a case in test/evidence/APPROVED-AMOUNT-1.expected-red.json.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  EST,
  KEPT,
  PO,
  RATE,
  TRIP,
  VISIT,
} from '../helpers/approved-amount-design.js';
import { withApprovedAmounts } from '../helpers/approved-amount-world.js';

const APPROVE = `${EST}_action_approve`;
const ITEM = '71000000-0000-4000-8000-000000000011';
const REOPEN = `${EST}_action_reopen`;
const TAKE_BACK = 'Take the approval back to change the amount.';

test(
  'an approved amount changes only after the approval is taken back',
  { timeout: 1_200_000 },
  async (t) => {
    await withApprovedAmounts('approved-amount', async (company) => {
      const { make, at, edit, press, ask, decide, approve, waiting } = company;
      const { lea, owner, world } = company;
      const estimate = async (amount = '980') => {
        const id = await make(EST, { name: 'E', amount });
        await approve(APPROVE, EST, id);
        return id;
      };

      await t.test(
        'page, assistant, import, the system itself: 980.00 stays, up or down; other fields stay open',
        async () => {
          const id = await estimate();
          for (const door of ['UI', 'AGENT', 'IMPORT', 'SYSTEM'] as const)
            for (const amount of ['1020', '900', null])
              assert.equal(
                await edit(EST, id, { amount }, door),
                `${KEPT}: Approved at 980.00 by Lea Lead. ${TAKE_BACK} “Reopen” does that.`,
                `APPROVED-AMOUNT-1 ${door}: an approval of 980.00 stood on another amount`,
              );
          assert.equal(Number(await at(EST, id, 'amount')), 980);
          assert.equal(await edit(EST, id, { words: 'Ring' }), 'succeeded');
          // The same amount, written again, is no change.
          assert.equal(await edit(EST, id, { amount: '980' }), 'succeeded');
        },
      );

      await t.test(
        'taken back it is open again, 1,020.00 asks the owner, and stays one stage on',
        async () => {
          const id = await estimate();
          assert.equal(await press(REOPEN, EST, id), 'succeeded');
          assert.equal(await edit(EST, id, { amount: '1020' }), 'succeeded');
          assert.match(
            await press(APPROVE, EST, id),
            /^MODULE_MOVE_APPROVAL_REQUIRED/u,
          );
          const { revision } = await world.read(EST, id);
          const first = await ask(APPROVE, {
            recordId: id,
            expectedRevision: revision,
          });
          assert.equal(await decide(lea, first), 'nextStep');
          const second = await waiting(id);
          assert.equal(second.role, '@owner');
          assert.equal(await decide(owner, second.id), 'decided');
          assert.equal(await press(APPROVE, EST, id), 'succeeded');
          assert.equal(await press(`${EST}_action_send`, EST, id), 'succeeded');
          assert.equal(
            await edit(EST, id, { amount: '1030' }),
            `${KEPT}: Approved at 1,020.00 by Lea Lead and Olive Owner. ${TAKE_BACK}`,
            'APPROVED-AMOUNT-1 later stage: an approved amount changed one stage on',
          );
        },
      );

      await t.test(
        'where nobody had to approve, an amount that needs somebody is refused',
        async () => {
          const id = await make(EST, { name: 'E', amount: '400' });
          assert.equal(await press(APPROVE, EST, id), 'succeeded');
          assert.equal(await edit(EST, id, { amount: '500' }), 'succeeded');
          assert.equal(
            await edit(EST, id, { amount: '1020' }),
            `${KEPT}: Nobody had to approve this at its amount. 1,020.00 needs an approval. ${TAKE_BACK} “Reopen” does that.`,
            'APPROVED-AMOUNT-1 below the limit: 1,020.00 went past everybody',
          );
          assert.equal(Number(await at(EST, id, 'amount')), 500);
          // Approved once, taken back, and through again at an amount that
          // needs nobody: the old approval is not what it stands on.
          const again = await estimate();
          assert.equal(await press(REOPEN, EST, again), 'succeeded');
          assert.equal(await edit(EST, again, { amount: '300' }), 'succeeded');
          assert.equal(await press(APPROVE, EST, again), 'succeeded');
          assert.equal(await edit(EST, again, { amount: '310' }), 'succeeded');
          assert.match(
            await edit(EST, again, { amount: '980' }),
            /Nobody had to approve this/u,
            'APPROVED-AMOUNT-1 again: an approval that was taken back still counted',
          );
        },
      );

      await t.test('a button that writes the amount', async () => {
        const id = await estimate();
        const send = `${EST}_action_send_at`;
        assert.match(
          await press(send, EST, id, { amount: '1020' }),
          new RegExp(`^${KEPT}: Approved at 980\\.00 by Lea Lead`, 'u'),
          'APPROVED-AMOUNT-1 button: a move wrote 1,020.00 over 980.00',
        );
        assert.equal(
          await press(send, EST, id, { amount: '980' }),
          'succeeded',
        );
      });

      const rate = await make(RATE, { name: 'Shop', per_hour: '98' });
      const visit = async () => {
        const id = await make(VISIT, { name: 'V', hours: '10' }, { rate });
        await approve(`${VISIT}_action_approve`, VISIT, id);
        assert.equal(Number(await at(VISIT, id, 'fee')), 980);
        return id;
      };

      await t.test('an amount worked out from another field', async () => {
        const id = await visit();
        assert.match(
          await edit(VISIT, id, { hours: '11' }),
          new RegExp(`^${KEPT}: Approved at 980\\.00 by Lea Lead`, 'u'),
          'APPROVED-AMOUNT-1 worked out: more hours moved an approved fee',
        );
        assert.match(
          await press(`${VISIT}_action_send_at`, VISIT, id, { hours: '11' }),
          new RegExp(`^${KEPT}`, 'u'),
          'APPROVED-AMOUNT-1 worked out: a move moved an approved fee',
        );
        assert.equal(Number(await at(VISIT, id, 'fee')), 980);
      });

      await t.test(
        'another record changed: a note keeps 980.00; a linked step moves it on; taken back it is read again',
        async () => {
          const [id, sent] = [await visit(), await visit()];
          assert.equal(
            await edit(RATE, rate, { per_hour: '102' }),
            'succeeded',
          );
          assert.equal(await edit(VISIT, id, { words: 'Gate 4' }), 'succeeded');
          assert.equal(
            Number(await at(VISIT, id, 'fee')),
            980,
            'APPROVED-AMOUNT-1 linked: a note turned 980.00 into 1,020.00',
          );
          const trip = await make(TRIP, { name: 'T' }, { visit: sent });
          assert.equal(
            await company.confirm(`${TRIP}_action_finish`, trip),
            'succeeded',
          );
          assert.match(
            await edit(VISIT, sent, { hours: '12' }),
            new RegExp(`^${KEPT}: Approved at 980\\.00`, 'u'),
            'APPROVED-AMOUNT-1 linked step: moved on by a trip, the fee was open',
          );
          assert.equal(
            await press(`${VISIT}_action_reopen`, VISIT, id),
            'succeeded',
          );
          assert.equal(await edit(VISIT, id, { words: 'Gate 5' }), 'succeeded');
          assert.equal(Number(await at(VISIT, id, 'fee')), 1020);
          assert.equal(await edit(RATE, rate, { per_hour: '98' }), 'succeeded');
        },
      );

      await t.test(
        'changed before this version: it is shown, no order is made from it, and taken back it is asked again',
        async () => {
          const make_ = `${EST}_order_generate`;
          const good = await estimate();
          assert.equal(await press(make_, EST, good), 'succeeded');
          const id = await estimate();
          await company.before(EST, id, 'amount', '1020');
          const shown = (await company.history(EST, id)).findLast(
            ({ status }) => status === 'CONSUMED',
          );
          assert.equal(Number(shown?.amountStep?.amount), 980);
          assert.equal(Number(shown?.amountNow?.amount), 1020);
          assert.equal(
            await press(make_, EST, id),
            `${KEPT}: Approved at 980.00 by Lea Lead, now 1,020.00. Nothing was made from it. Take the approval back and ask for it again. “Reopen” does that.`,
            'APPROVED-AMOUNT-1 next step: an order was made at 1,020.00 on an approval of 980.00',
          );
          // Its other fields are open, and so is the way to what was approved.
          assert.equal(await edit(EST, id, { words: 'Ring' }), 'succeeded');
          assert.match(
            await edit(EST, id, { amount: '1030' }),
            new RegExp(`^${KEPT}: Approved at 980\\.00`, 'u'),
            'APPROVED-AMOUNT-1 before: an amount changed once was open for good',
          );
          assert.equal(await edit(EST, id, { amount: '980' }), 'succeeded');
          assert.equal(await press(make_, EST, id), 'succeeded');
        },
      );

      /** An order of one line, approved and released. */
      const released = async (quantity: string, price: string) => {
        const made = await world.create(PO, {
          supplier_party_id: '71000000-0000-4000-8000-000000000001',
          order_date: '2026-01-01T00:00:00.000Z',
          expected_date: null,
          currency: 'CAD',
          supplier_reference: 'Offer 12',
          notes: null,
        });
        const line = await world.create(
          `${PO}_line`,
          {
            line_number: '1',
            item_id: ITEM,
            ordered_quantity: quantity,
            unit_price: price,
          },
          { order: made.recordId },
        );
        await approve(`${PO}_release`, PO, made.recordId);
        return { order: made.recordId, line: line.recordId };
      };
      const amend = (line: string, quantity: string) =>
        press(`${PO}_line_apply_amendment`, `${PO}_line`, line, {
          ordered_quantity: quantity,
        });
      const deliver = (order: string) =>
        press(`custom_${PO}_order_generate`, PO, order);
      const changedSince = async (order: string) =>
        (await company.history(PO, order)).find((one) => one.amountNow)
          ?.amountNow?.amount;

      await t.test(
        'an order closed short, 900.00 to 540.00, is inside what was approved',
        async () => {
          const { order, line } = await released('10', '90');
          await company.receive(order, line, ITEM, '6');
          assert.equal(await company.closeRest(line), 'succeeded');
          assert.equal(
            Number(await at(`${PO}_line`, line, 'ordered_quantity')),
            6,
          );
          assert.equal(
            await changedSince(order),
            undefined,
            'APPROVED-AMOUNT-1 closed short: the page asks for an approval of 540.00 again',
          );
          assert.equal(
            await deliver(order),
            'succeeded',
            'APPROVED-AMOUNT-1 closed short: 540.00 of an approved 900.00 could not be used',
          );
          // The approval stands: 8 is another amount, 10 is what was approved.
          assert.match(
            await amend(line, '8'),
            new RegExp(`^${KEPT}`, 'u'),
            'APPROVED-AMOUNT-1 after closing: 720.00 was saved on an approval of 900.00',
          );
          assert.equal(await amend(line, '10'), 'succeeded');
        },
      );

      await t.test(
        'an order at 900.01, or at 540.00 in another currency, is not',
        async () => {
          const over = await released('1', '900');
          assert.equal(await deliver(over.order), 'succeeded');
          await company.before(`${PO}_line`, over.line, 'unit_price', '900.01');
          assert.equal(Number(await changedSince(over.order)), 900.01);
          assert.match(
            await deliver(over.order),
            new RegExp(
              `^${KEPT}: Approved at 900\\.00 by Lea Lead, now 900\\.01\\. Nothing was made`,
              'u',
            ),
            'APPROVED-AMOUNT-1 bound: 900.01 passed for an approved 900.00',
          );
          const abroad = await released('1', '900');
          await company.before(`${PO}_line`, abroad.line, 'unit_price', '540');
          assert.equal(await deliver(abroad.order), 'succeeded');
          await company.before(PO, abroad.order, 'currency', 'USD');
          assert.match(
            await deliver(abroad.order),
            new RegExp(`^${KEPT}: Approved at 900\\.00`, 'u'),
            'APPROVED-AMOUNT-1 currency: 540.00 USD passed for an approved 900.00 CAD',
          );
        },
      );

      await t.test(
        'a released purchase order: whoever may amend a line does not move its total',
        async () => {
          const { order, line } = await released('1', '900');
          assert.match(
            await amend(line, '2'),
            new RegExp(
              `^${KEPT}: Approved at 900\\.00 by Lea Lead\\. No action of this record takes the approval back, so its amount stays\\.`,
              'u',
            ),
            'APPROVED-AMOUNT-1 order: 900.00 became 1,800.00 by an amendment',
          );
          assert.equal(
            Number(await at(`${PO}_line`, line, 'ordered_quantity')),
            1,
          );
          assert.equal(await deliver(order), 'succeeded');
        },
      );
    });
  },
);
