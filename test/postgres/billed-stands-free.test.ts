// postgres-suite: postgres-288 (estimate 110 s)
/**
 * BILLED-STANDS-1, review round 1, on PostgreSQL: what ordinary designs share
 * is no reason to refuse, and what is left open by a button that names no
 * stages is closed at Issue.
 */
import '../helpers/use-books-design.js';
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  AGREED,
  FITTED,
  FITTING,
  FREE_STEPS,
  LOANER,
  OUTSIDE,
  PERMIT,
  PHASE,
  REPAIR,
} from '../helpers/billed-stands-fixture.js';
import { standsWorld } from '../helpers/billed-stands-world.js';
import { BILL } from '../helpers/proof2-make-contract.js';
import { refused } from '../helpers/proof2-make-deal.js';
import { withMakeWorld } from '../helpers/proof2-make-open.js';

test('ordinary work goes on', { timeout: 1_200_000 }, (t) =>
  withMakeWorld('billed-stands-free', FREE_STEPS, async (w) => {
    const o = await standsWorld(w);
    const permit = async (fitting: string, name: string) => {
      const id = await o.create(PERMIT, { name }, { fitting });
      await o.move(PERMIT, id, 'release');
      return id;
    };
    /** A fitting of 8,000.00 with its permits released, in work. */
    const fitting = async (name: string, permits: readonly string[]) => {
      const id = await o.create(
        FITTING,
        { name, currency: 'CAD' },
        { customer: o.customer },
      );
      await o.create(
        FITTED,
        { line_number: '1', work: 'All', sold_at: '8000' },
        { parent: id },
      );
      const made: string[] = [];
      for (const one of permits) made.push(await permit(id, `${name} ${one}`));
      await o.move(FITTING, id, 'begin');
      return { id, permits: made };
    };
    const bill = async (id: string) =>
      (
        (
          await o.press(
            `${FITTING}_bill_generate`,
            await o.onRecord(FITTING, id),
          )
        ).capabilityResult as { documentId: string }
      ).documentId;
    const issueSaid = (draft: string) =>
      o.issue(draft).then(
        () => 'done',
        (error: Error & { sentence?: string }) =>
          error.sentence ?? error.message,
      );

    await t.test(
      'a loaner is lent again and retired whatever its old repairs billed',
      async () => {
        const loaner = await o.create(LOANER, { name: 'Loaner 1' });
        const { id } = await o.repair('Fix 12', ['150'], undefined, { loaner });
        await o.move(REPAIR, id, 'open');
        await o.issue((await o.billCosts(id)).documentId);
        await o.move(REPAIR, id, 'complete');
        await o.move(REPAIR, id, 'close');
        await o.move(LOANER, loaner, 'give_back');
        // It is let go, and the bill that stays is named.
        const [named] = await o.warned(LOANER, loaner, 'retire');
        for (const action of ['lend', 'give_back', 'retire'])
          assert.equal(
            await refused(o.move(LOANER, loaner, action)),
            'done',
            `an old bill keeps a machine from ${action}`,
          );
        assert.match(
          named ?? '',
          /^Issued bill B-\S+ stands on records that link to this one, and stays billed\.$/u,
          'a machine is retired without a word of its bill',
        );
      },
    );

    await t.test(
      'work that is done stands behind a bill, whatever stage the rule named',
      async () => {
        const one = await fitting('Hall', ['wrong', 'right']);
        const [wrong, right] = one.permits as [string, string];
        await o.move(PERMIT, right, 'finish');
        const draft = await bill(one.id);
        await o.issue(draft);
        assert.equal(await o.total(draft), '8000.00');
        assert.equal(
          await refused(o.move(PERMIT, wrong, 'call_off')),
          'done',
          'a permit is held although a finished one stands',
        );
        const last = await refused(o.move(PERMIT, right, 'annul'));
        assert.notEqual(last, 'done', 'the only work behind a bill is gone');
        assert.match(last, /Make the new permits for it first/u);
        // One called off and one done: what is left is billed.
        const two = await fitting('Barn', ['wrong', 'right']);
        await o.move(PERMIT, two.permits[0]!, 'call_off');
        await o.move(PERMIT, two.permits[1]!, 'finish');
        const said = await refused(bill(two.id));
        assert.equal(said, 'done', 'finished work of 8,000.00 is not billed');
      },
    );

    await t.test(
      'the last work behind a bill is not moved to another record',
      async () => {
        const one = await fitting('Shed', ['only']);
        const other = await fitting('Mill', ['own']);
        await o.issue(await bill(one.id));
        const away = await o.relinkSaid(
          PERMIT,
          one.permits[0]!,
          'fitting',
          other.id,
        );
        assert.notEqual(away, 'done', 'the work behind a bill was moved away');
        assert.match(away, /issued bill B-/u);
        await permit(one.id, 'Shed second');
        for (const target of [other.id, null])
          assert.equal(
            await o.relinkSaid(PERMIT, one.permits[0]!, 'fitting', target),
            'done',
          );
      },
    );

    await t.test(
      'a draft of cancelled work is not issued, also where the button names no stages',
      async () => {
        const one = await fitting('Quay', ['only']);
        const draft = await bill(one.id);
        await o.move(FITTING, one.id, 'cancel');
        const said = await issueSaid(draft);
        assert.notEqual(said, 'done', '8,000.00 is owed for cancelled work');
        assert.match(said, /is Cancelled/u);
        // Its button takes it off again.
        assert.equal(await refused(bill(one.id)), 'done');
        const two = await fitting('Pier', ['only']);
        const second = await bill(two.id);
        await o.move(PERMIT, two.permits[0]!, 'call_off');
        const gone = await issueSaid(second);
        assert.notEqual(gone, 'done', 'a bill of work without its permit');
        assert.match(gone, /bills “Pier”, and every permits record/u);
      },
    );

    await t.test(
      'who opens these bills, but not those of suppliers, closes at 40 %',
      async () => {
        const one = await o.repair('Office', [], '2000');
        await o.move(REPAIR, one.id, 'open');
        await o.issue((await o.billAgreed(one, '40')).documentId);
        await o.move(REPAIR, one.id, 'complete');
        await o.withoutRead(OUTSIDE, async () => {
          const asked = await o.rest(REPAIR, one.id, 'close');
          assert.ok(
            asked.status === 'open',
            'a right to other bills is asked for',
          );
          assert.equal(asked.lines[0]!.left, 'CAD 1,200.00');
          await o.closed(REPAIR, one.id, 'close', {
            seen: asked.seen,
            reason: 'The customer stopped',
          });
        });
        assert.equal(await o.state(REPAIR, one.id), 'closed');
      },
    );

    await t.test(
      'an agreed line of which nothing is billed is not billed yet either',
      async () => {
        /** Completed, with agreed lines, each billed up to its percent. */
        const job = async (
          name: string,
          lines: readonly (readonly [string, string, string | null])[],
        ) => {
          const { id } = await o.repair(name, []);
          const made: string[] = [];
          for (const [k, [work, agreed]] of lines.entries())
            made.push(
              await o.create(
                AGREED,
                { line_number: String(k + 1), work, agreed },
                { parent: id },
              ),
            );
          await o.move(REPAIR, id, 'open');
          for (const [k, [, , upTo]] of lines.entries())
            if (upTo)
              await o.issue(
                (await o.billAgreed({ id, line: made[k] }, upTo)).documentId,
              );
          await o.move(REPAIR, id, 'complete');
          return id;
        };
        const openOf = async (id: string) => {
          const asked = await o.rest(REPAIR, id, 'close');
          return asked.status === 'open'
            ? asked.lines
                .map((one) => `${one.left} of ${one.name}, ${one.percent} %`)
                .sort()
            : asked.status;
        };
        const two = await job('Two', [
          ['North', '8000', '40'],
          ['South', '2000', null],
          ['Free of charge', '0', null],
        ]);
        assert.deepEqual(
          await openOf(two),
          ['CAD 2,000.00 of South, 0 %', 'CAD 4,800.00 of North, 40 %'],
          '4,800.00 is named where 6,800.00 is open',
        );
        const asked = await o.rest(REPAIR, two, 'close');
        await o.closed(REPAIR, two, 'close', {
          seen: asked.status === 'open' ? asked.seen : '',
          reason: 'The customer stopped',
        });
        const [kept] = (await o.keptRest(two)) as [{ rest: unknown[] }];
        assert.equal(kept.rest.length, 2, 'the history keeps both');
        const extra = await job('Extra', [
          ['All', '150', '100'],
          ['Extra', '32', null],
        ]);
        assert.deepEqual(await openOf(extra), ['CAD 32.00 of Extra, 0 %']);
        assert.match(
          await refused(o.move(REPAIR, extra, 'close')),
          /Not billed yet: CAD 32\.00 of Extra \(0 % is billed\)/u,
        );
        // Nothing billed at all: told, and it closes as it always did.
        const none = await job('None', [['All', '2000', null]]);
        assert.equal(await openOf(none), 'none');
        assert.deepEqual(
          await o.warned(REPAIR, none, 'close'),
          ['Not billed yet: CAD 2,000.00 of All (0 % is billed).'],
          'closed at nothing of 2,000.00 without a word',
        );
        assert.equal(await refused(o.move(REPAIR, none, 'close')), 'done');
      },
    );

    await t.test(
      'what an unmarked design lets go is said with the amount or the bill',
      async () => {
        const one = await o.phase('South', '2000', '40');
        const number = await o.number(one.bill);
        const rest = 'Not billed yet: CAD 1,200.00 of South (40 % is billed).';
        assert.deepEqual(
          await o.warned(PHASE, one.id, 'close'),
          [rest],
          'closed at 800.00 of 2,000.00 without a word',
        );
        await o.withoutRead(BILL, async () =>
          assert.deepEqual(await o.warned(PHASE, one.id, 'close'), [
            'A part of an agreed price is not billed yet. You may not see which.',
          ]),
        );
        await o.move(PHASE, one.id, 'close');
        assert.deepEqual(await o.warned(PHASE, one.id, 'open_again'), []);
        assert.deepEqual(
          await o.warned(PHASE, one.id, 'back_to_quote'),
          [
            `Issued bill ${number} stands on this record or on what belongs to it, and stays billed.`,
          ],
          'a quote again with a bill, without a word',
        );
        await o.withoutRead(BILL, async () => {
          const [said] = await o.warned(PHASE, one.id, 'back_to_quote');
          assert.match(said!, /^An issued bill stands/u);
        });
        await o.move(PHASE, one.id, 'back_to_quote');
        // All of it billed: nothing to say.
        const two = await o.phase('North', '500', '100');
        assert.deepEqual(await o.warned(PHASE, two.id, 'close'), []);
      },
    );

    await t.test(
      'a draft made before the price was agreed is taken off by its button',
      async () => {
        const one = await o.repair('Early', ['54']);
        await o.move(REPAIR, one.id, 'open');
        const draft = (await o.billCosts(one.id)).documentId;
        assert.deepEqual(await o.drafted(REPAIR, one.id), ['bill_generate']);
        await o.create(
          AGREED,
          { line_number: '1', work: 'Agreed price', agreed: '150' },
          { parent: one.id },
        );
        assert.deepEqual(
          await o.drafted(REPAIR, one.id),
          ['bill_generate'],
          'its button is gone while 54.00 is on a draft',
        );
        await refused(o.billCosts(one.id));
        assert.deepEqual(await o.drafted(REPAIR, one.id), []);
        assert.notEqual(
          await issueSaid(draft),
          'done',
          '54.00 is owed beside 150.00',
        );
      },
    );
  }),
);
