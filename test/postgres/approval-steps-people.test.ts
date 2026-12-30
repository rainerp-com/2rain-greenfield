// postgres-suite: postgres-799 (estimate 220 s)
/**
 * APPROVAL-STEPS-1: who may give which step, and which yes still counts. Two
 * steps are asked at the same time and their yes stays when something else
 * changes; the owner's covers the whole record. On a record type a company made.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  above,
  ABROAD,
  field,
  inOrder,
  OWNER,
  REMARKED,
  role,
  TRIAL_STEPS,
} from '../helpers/approval-steps-design.js';
import { COMPANY } from '../agent/agent-world.js';
import { AGREE, REQUIRED, withKilns } from '../helpers/approval-steps-world.js';

const FEE = field('custom_kiln_order_fee');
const REMARK = field('custom_kiln_order_remark');
const COUNTRY = field('custom_grower_country');
const TRIAL_FEE = field('custom_glaze_trial_fee');
const TRIAL_REMARK = field('custom_glaze_trial_remark');
const TYPE = 'custom_kiln_order';
const shop = { approver: role('shop'), when: ABROAD, onlyWhatItReads: true };
const books = {
  approver: role('books'),
  when: above('10000', 'CAD', 'fee'),
  onlyWhatItReads: true,
};

test(
  'who gives which step, and which yes still counts',
  { timeout: 900_000 },
  async (t) => {
    await withKilns(
      'approval-steps-people',
      async (w) => {
        const { buyer, sam, sue, ben, bea, owner } = w.people;
        const abroad = await w.grower('abroad');
        const make = (fee: string, of = abroad) =>
          w.order(of, [], { [FEE]: fee });
        const steps = async (order: string) =>
          (await w.waiting(order)).map(({ step }) => step);
        const at = async (order: string, step: number) =>
          (await w.waiting(order)).find((one) => one.step === step)!.id;

        await t.test(
          'two people answer two steps at the same moment; the next is asked once',
          async () => {
            const order = await make('20000');
            await w.ask(order);
            assert.deepEqual(await steps(order), [1, 2]);
            const [first, second] = [await at(order, 1), await at(order, 2)];
            const said = await Promise.all([
              w.decide(sam, first),
              w.decide(ben, second),
            ]);
            assert.deepEqual(said, ['nextStep', 'nextStep']);
            assert.deepEqual(await w.stored(order), [
              '1:APPROVED',
              '2:APPROVED',
              '3:PENDING',
            ]);
            // Two people on one step: one yes.
            const last = await at(order, 3);
            assert.equal(await w.decide(owner, last), 'decided');
            assert.equal(await w.decide(owner, last), 'notDecidable');
            assert.equal(await w.press(order), 'succeeded');
          },
        );

        await t.test(
          'a yes that stays covers what its condition read, and which record it was read of',
          async () => {
            const order = await make('20000');
            await w.ask(order);
            await w.decide(sam, await at(order, 1));
            await w.decide(ben, await at(order, 2));
            await w.decide(owner, await at(order, 3));
            // Something no condition reads: only the owner is asked again.
            await w.change(TYPE, order, { [REMARK]: 'other clay' });
            assert.equal(
              await w.press(order),
              REQUIRED,
              'APPROVAL-STEPS-1 change: an old yes let a changed record through',
            );
            await w.ask(order);
            assert.deepEqual(await steps(order), [3]);
            // What the books read: they are asked again, the shop is not.
            await w.change(TYPE, order, { [FEE]: '20000.01' });
            await w.ask(order);
            assert.deepEqual(await steps(order), [2]);
            await w.decide(bea, await at(order, 2));
            assert.deepEqual(await steps(order), [3]);
            await w.decide(owner, await at(order, 3));
            // Another grower in the same country is another grower.
            assert.equal(
              await w.relink(order, await w.grower('abroad')),
              'succeeded',
            );
            assert.equal(await w.press(order), REQUIRED);
            await w.ask(order);
            assert.deepEqual(
              await steps(order),
              [1],
              'APPROVAL-STEPS-1 record: a yes for one record covered another one',
            );
          },
        );

        await t.test(
          'the linked record changes after the yes: the step is asked again',
          async () => {
            const grower = await w.grower(null);
            const order = await make('5', grower);
            await w.ask(order);
            await w.decide(sam, await at(order, 1));
            await w.decide(owner, await at(order, 3));
            assert.equal(
              await w.change('custom_grower', grower, {
                [COUNTRY]: 'northstar.app:option.custom_grower_country_abroad',
              }),
              'succeeded',
            );
            assert.equal(await w.press(order), REQUIRED);
          },
        );

        await t.test(
          'after the action: what a yes went by stays, and a step that was left out is not slipped past',
          async () => {
            const order = await w.trial(abroad, { [TRIAL_FEE]: '9400' });
            await w.ask(order);
            await w.decide(sam, await at(order, 1));
            await w.decide(owner, await at(order, 3));
            assert.equal(await w.press(order, 'pass'), 'succeeded');
            assert.equal(
              await w.change('custom_glaze_trial', order, {
                [TRIAL_FEE]: '50000',
              }),
              'MODULE_APPROVED_AMOUNT_KEPT',
              'APPROVAL-STEPS-1 skipped: a step that was left out was slipped past after the action',
            );
            assert.equal(
              await w.change('custom_glaze_trial', order, {
                [TRIAL_FEE]: null,
              }),
              'MODULE_APPROVED_AMOUNT_KEPT',
              'what cannot be told would be asked',
            );
            assert.equal(
              await w.change('custom_glaze_trial', order, {
                [TRIAL_FEE]: '9000',
              }),
              'succeeded',
            );
            assert.equal(
              await w.change('custom_glaze_trial', order, {
                [TRIAL_REMARK]: 'x',
              }),
              'succeeded',
            );
            assert.match(
              await w.relink(order, await w.grower('here')),
              /would change what that approval goes by/u,
              'what the shop said yes to stays',
            );
          },
        );

        await t.test(
          'whoever gave a step does not ask for the others',
          async () => {
            const order = await make('5');
            await w.ask(order);
            await w.decide(sam, await at(order, 1));
            await assert.rejects(w.ask(order, sam), {
              code: 'MODULE_MOVE_APPROVAL_ASKED_BY_GIVER',
            });
            await assert.rejects(w.ask(order, buyer), {
              code: 'MODULE_MOVE_APPROVAL_ALREADY_REQUESTED',
            });
          },
        );

        await t.test('the asker gives no step of what they asked', async () => {
          const order = await make('5');
          await w.ask(order, sam);
          assert.equal(await w.decide(sam, await at(order, 1)), 'selfRefused');
          assert.equal(await w.decide(sue, await at(order, 1)), 'nextStep');
        });

        await t.test('a second company has none of it', async () => {
          const { company, fay } = await w.elsewhere();
          const order = await make('20000');
          const first = await w.ask(order);
          assert.equal(await w.decide(fay, first), 'notDecidable');
          assert.deepEqual(await w.history(order, fay), []);
          assert.deepEqual(
            await fay((view) => w.app.runtime.recordApprovals.worklist(view)),
            [],
            'APPROVAL-STEPS-1 company: a request was told in another company',
          );
          const told = (who: typeof fay, of: string) =>
            who((view) =>
              w.app.runtime.recordApprovals.stepsOf!(view, AGREE, order, of),
            ).catch(() => undefined);
          assert.equal(await told(fay, company), undefined);
          assert.equal(await told(fay, COMPANY), undefined);
          const [shown] = (await told(ben, COMPANY))!;
          assert.equal(shown?.state, 'waits');
          // Somebody else's step that waits is told as waiting, not as not asked.
          assert.equal(shown?.values?.[0]?.shown, 'Abroad');
        });

        await w.alsoHolds('sam', 'books');
        await t.test('one person gives one step', async () => {
          const order = await make('20000');
          await w.ask(order);
          assert.equal(await w.decide(sam, await at(order, 1)), 'nextStep');
          assert.equal(
            await w.decide(sam, await at(order, 2)),
            'sameDecider',
            'APPROVAL-STEPS-1 person: one person gave two steps of one record',
          );
          assert.equal(await w.decide(bea, await at(order, 2)), 'nextStep');
        });

        // The design changes while records wait.
        const waits = await make('20000');
        await w.ask(waits);
        const old = await at(waits, 1);
        const third = { approver: role('shop'), when: REMARKED };
        await w.publish([
          inOrder([shop, books, third], { severalByOne: true }),
        ]);

        await t.test(
          'a go-live lets nothing through: what waits is asked again',
          async () => {
            assert.equal(await w.decide(sam, old), 'stale');
            assert.equal(await w.press(waits), REQUIRED);
            await w.ask(waits);
            assert.deepEqual(await steps(waits), [1]);
          },
        );

        await t.test(
          'an old yes does not come back with the old value after the stage changed',
          async () => {
            const order = await make('20000');
            await w.ask(order);
            await w.decide(sue, await at(order, 1));
            await w.decide(ben, await at(order, 2));
            // The books are needed no more, and nobody has to ask again: their
            // yes is left over when the action is done.
            await w.change(TYPE, order, { [FEE]: '5' });
            assert.equal(await w.press(order), 'succeeded');
            assert.deepEqual(
              await w.stored(order),
              ['1:CONSUMED', '2:APPROVED x'],
              'APPROVAL-STEPS-1 passage: a yes that was left over did not end',
            );
            assert.equal(await w.press(order, 'reopen'), 'succeeded');
            await w.change(TYPE, order, { [FEE]: '20000' });
            await w.ask(order);
            await w.decide(sue, await at(order, 1));
            assert.deepEqual(
              await steps(order),
              [2],
              'APPROVAL-STEPS-1 passage: a yes of an earlier passage counted again',
            );
          },
        );

        await t.test(
          'where the company allows it one person gives several steps, but never of what they asked',
          async () => {
            const order = await w.order(abroad, [], {
              [FEE]: '20000',
              [REMARK]: 'x',
            });
            await w.ask(order, sam);
            assert.equal(await w.decide(sue, await at(order, 1)), 'nextStep');
            assert.equal(
              await w.decide(ben, await at(order, 2), 'DECLINED', 'no'),
              'decided',
            );
            await w.ask(order, buyer);
            assert.equal(await w.decide(ben, await at(order, 2)), 'nextStep');
            const last = await at(order, 3);
            assert.equal(
              await w.decide(sam, last),
              'sameDecider',
              'APPROVAL-STEPS-1 asker: the tick let somebody approve what they asked for',
            );
            assert.equal(await w.decide(sue, last), 'decided');
            assert.equal(await w.press(order), 'succeeded');
          },
        );
      },
      [
        inOrder([shop, { ...books, withPrevious: true }, { approver: OWNER }]),
        TRIAL_STEPS,
      ],
    );
  },
);
