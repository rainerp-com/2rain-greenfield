// postgres-suite: postgres-843 (estimate 200 s)
/**
 * APPROVAL-STEPS-1 on PostgreSQL, on a record type a company made and no code
 * names: first the shop, when the linked grower's country is not ours; then,
 * only above 10,000.00, the books; then the owner. Each silent-harm claim has a
 * case in test/evidence/APPROVAL-STEPS-1.expected-red.json.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { field } from '../helpers/approval-steps-design.js';
import { REQUIRED, withKilns } from '../helpers/approval-steps-world.js';

const REMARK = field('custom_kiln_order_remark');

test(
  'first the shop, then above 10,000.00 the books, then the owner',
  { timeout: 900_000 },
  async (t) => {
    await withKilns('approval-steps', async (w) => {
      const { sam, sue, ben, owner } = w.people;
      const abroad = await w.grower('abroad');
      const here = await w.grower('here');

      await t.test('the books are left out up to 10,000.00', async () => {
        const order = await w.order(abroad, ['6000', '4000']);
        assert.equal(await w.press(order), REQUIRED);
        const first = await w.ask(order);
        assert.deepEqual(
          (await w.waiting(order)).map(({ step, role }) => [step, role]),
          [[1, 'shop']],
        );
        assert.equal(await w.decide(ben, first), 'notDecidable');
        assert.equal(await w.decide(sam, first), 'nextStep');
        const [last, ...more] = await w.waiting(order);
        assert.deepEqual(
          [last?.step, last?.role, more.length],
          [3, '@owner', 0],
        );
        assert.equal(await w.press(order), REQUIRED);
        assert.equal(await w.decide(owner, last!.id), 'decided');
        assert.equal(await w.press(order), 'succeeded');
        assert.deepEqual(await w.stored(order), ['1:CONSUMED', '3:CONSUMED']);
      });

      await t.test('a grower of ours needs no shop', async () => {
        const order = await w.order(here, ['50']);
        await w.ask(order);
        assert.deepEqual(
          (await w.waiting(order)).map(({ step }) => step),
          [3],
        );
      });

      await t.test(
        'a line is added after the yeses: everything is asked again, the books too',
        async () => {
          const order = await w.order(abroad, ['9000']);
          assert.equal(await w.decide(sam, await w.ask(order)), 'nextStep');
          const [old] = await w.waiting(order);
          assert.equal(await w.decide(owner, old!.id), 'decided');
          await w.line(order, '1000.01', '2');
          assert.equal(
            await w.press(order),
            REQUIRED,
            'APPROVAL-STEPS-1 change: an old yes let a changed record through',
          );
          assert.equal(await w.decide(sue, await w.ask(order)), 'nextStep');
          const [books] = await w.waiting(order);
          assert.equal(books?.role, 'books');
          assert.equal(await w.decide(ben, books!.id), 'nextStep');
          const [last] = await w.waiting(order);
          assert.equal(await w.decide(owner, last!.id), 'decided');
          assert.equal(await w.press(order), 'succeeded');
        },
      );

      await t.test('what cannot be told is asked, with a reason', async () => {
        const nobody = await w.order(null, []);
        const first = await w.ask(nobody);
        const said = (await w.history(nobody, sam)).find(
          ({ approvalId }) => approvalId === first,
        );
        assert.equal(
          said?.amountStep?.because,
          'unknown',
          'APPROVAL-STEPS-1 unknown: a condition that cannot be told left the step out',
        );
        assert.deepEqual(said?.amountStep?.unknown, [
          'Grower (Grower): Country is empty',
        ]);
        await assert.rejects(w.decide(sam, first, 'APPROVED', ''), {
          code: 'MODULE_MOVE_APPROVAL_REASON_REQUIRED',
        });
        assert.equal(await w.decide(sam, first), 'nextStep');
        assert.equal((await w.waiting(nobody))[0]?.role, 'books');
      });

      await t.test('sent back with a reason, and asked again', async () => {
        const order = await w.order(abroad, ['5']);
        const first = await w.ask(order);
        assert.equal(
          await w.decide(sam, first, 'DECLINED', 'too far'),
          'decided',
        );
        assert.equal(await w.press(order), REQUIRED);
        const again = await w.ask(order);
        assert.notEqual(again, first);
        assert.deepEqual(await w.stored(order), ['1:DECLINED', '1:PENDING']);
      });

      await t.test(
        'after the action: what a yes went by stays, and a step that was left out is not slipped past',
        async () => {
          const order = await w.order(abroad, ['9400']);
          assert.equal(await w.decide(sam, await w.ask(order)), 'nextStep');
          assert.equal(
            await w.decide(owner, (await w.waiting(order))[0]!.id),
            'decided',
          );
          assert.equal(await w.press(order), 'succeeded');
          await assert.rejects(
            w.line(order, '50000', '2'),
            { code: 'MODULE_APPROVED_AMOUNT_KEPT' },
            'APPROVAL-STEPS-1 after: a line raised the total past the books',
          );
          await w.line(order, '600', '3');
          assert.equal(
            await w.change('custom_kiln_order', order, { [REMARK]: 'x' }),
            'succeeded',
          );
        },
      );
    });
  },
);
