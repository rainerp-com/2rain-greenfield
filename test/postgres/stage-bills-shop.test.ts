// postgres-suite: postgres-781 (estimate 300 s)
/**
 * STAGE-BILLS-1 on PostgreSQL, a repair shop: "Complete" prepares the bill in
 * the same yes. What is still to bill, each once; an agreed total of 150.00
 * stands for 214.00 of lines, parts and hours; 18.00 more when outside work
 * came in at 135.00 instead of 120.00; and "Reopen" takes the draft back.
 */
import '../helpers/use-books-design.js';
import assert from 'node:assert/strict';
import test from 'node:test';

import { coveredSources } from '../../packages/postgres-provider/src/bill-rules-read.js';
import { withBillingTwins } from '../helpers/billing-twins.js';
import { BILL, JOB, PART_LINE } from '../helpers/proof-jobs.js';
import { entity } from '../helpers/proof-names.js';
import { workshop } from '../helpers/proof2-repair-shop.js';
import { COST } from '../helpers/proof2-repair-stock-steps.js';
import { withRepairWorld } from '../helpers/proof2-repair-world.js';
import { billing, COSTS } from '../helpers/stage-bills-shop.js';
import { kind, SHOP } from '../helpers/stage-bills-steps.js';

test('a job that is completed prepares its bill', { timeout: 900_000 }, (t) =>
  withRepairWorld('stage-bills-shop', SHOP, async (world) => {
    const w = await workshop(world);
    const b = billing(w);

    await t.test('all that is still to bill, on one draft, once', async () => {
      const id = await b.pump('All of it');
      await b.cost(id, 'Travel', '32');
      const said = await b.complete(id);
      assert.deepEqual(await b.amounts(), [['128.00', '54.00', '32.00']], said);
      assert.equal((await b.bills())[0]!.state, 'draft');
      // Undone, nothing is left; done again, the same once more.
      assert.match(await b.undone(id), /The draft bill it made is removed/u);
      assert.deepEqual(await b.amounts(), []);
      await b.complete(id);
      assert.deepEqual(await b.amounts(), [['128.00', '54.00', '32.00']]);
    });

    await t.test('billed before by a button: only the rest', async () => {
      const id = await b.pump('Billed in part');
      const { draft } = await w.bill(id);
      assert.equal(await w.issue(BILL, draft!), '182.00');
      await b.cost(id, 'Travel', '32');
      await b.complete(id);
      assert.deepEqual((await b.amounts()).sort(), [
        ['128.00', '54.00'],
        ['32.00'],
      ]);
      // What was issued before is not touched by the undo.
      await b.undone(id);
      assert.deepEqual(await b.amounts(), [['128.00', '54.00']]);
    });

    await t.test('150.00 agreed for 214.00 of work is 150.00', async () => {
      const id = await b.pump('Agreed');
      await b.cost(id, 'Travel', '32');
      await b.cost(id, 'All of the job', '150', 'agreed_total');
      const said = await b.complete(id);
      assert.deepEqual(await b.amounts(), [['150.00']], said);
      assert.match(said, /Travel on Agreed is covered by “All of the job”/u);
      assert.match(said, /has an agreed total \(“All of the job”\)/u);
      // Whichever button is pressed by itself: nothing beside it.
      for (const button of [w.TAKEN, w.TIME, COSTS])
        assert.match(
          await w.said(w.button(id, button)),
          /has an agreed total|Nothing new to bill/u,
        );
      const [bill] = await b.bills();
      assert.equal(await w.issue(BILL, bill!.id), '150.00');
      // Issued: the undo names the bill, and nothing is undone.
      const back = await b.review(JOB, id, 'undo_complete');
      assert.equal(back.grant ?? null, null);
      assert.match(b.words(back), /was issued since, on \S+\. Void that bill/u);
      // Opened again: half an hour more is covered, an extra comes on top.
      await b.reopen(id);
      await w.clocked(id, 30);
      await b.cost(id, 'A new hose', '32', 'extra');
      await b.complete(id);
      assert.deepEqual(await b.amounts(), [['150.00'], ['32.00']]);
    });

    await t.test('an extra on top: 150.00 and 32.00', async () => {
      const id = await b.pump('Extra');
      await b.cost(id, 'All of the job', '150', 'agreed_total');
      const visit = await b.cost(id, 'A second visit', '32', 'extra');
      await b.cost(id, 'Our own rag', '5', 'ours');
      const [part] = await w.linesOf(PART_LINE, id);
      const same = part!.recordId;
      await withBillingTwins(
        w,
        [{ type: COST, from: visit, to: same }],
        (scope) =>
          scope.under(async () => {
            const covered = await coveredSources(scope, {
              entityId: entity(JOB),
              recordId: id,
            });
            assert.equal(
              covered.has({ entityId: entity(COST), recordId: same }),
              false,
            );
            assert.equal(
              covered.has({ entityId: entity(PART_LINE), recordId: same }),
              true,
              'an extra with the same ID left a covered part billable',
            );
          }),
      );
      const said = await b.complete(id);
      assert.deepEqual(await b.amounts(), [['150.00', '32.00']], said);
      assert.match(said, /Our own rag on Extra is marked as never billed/u);
    });

    await t.test('0.00 agreed is 0.00; not filled in is said', async () => {
      const id = await b.pump('Goodwill');
      await b.cost(id, 'Goodwill', '0', 'agreed_total');
      await b.complete(id);
      assert.deepEqual(await b.amounts(), []);
      const other = await b.pump('Not filled in');
      await b.cost(other, 'All of the job', null, 'agreed_total');
      assert.match(await b.complete(other), /it has no amount yet/u);
      assert.deepEqual(await b.amounts(), []);
    });

    await t.test('two totals on one job are refused, both named', async () => {
      const id = await b.pump('Two');
      await b.cost(id, 'First', '150', 'agreed_total');
      assert.match(
        await w.said(b.cost(id, 'Second', '180', 'agreed_total')),
        /“First” and “Second” are both marked/u,
      );
      await b.complete(id);
      assert.deepEqual(await b.amounts(), [['150.00']]);
    });

    await t.test('billed before it was agreed is named by number', async () => {
      const id = await b.pump('Too late');
      const { draft } = await w.bill(id);
      assert.equal(await w.issue(BILL, draft!), '182.00');
      await b.cost(id, 'All of the job', '150', 'agreed_total');
      const reviewed = await b.review(JOB, id, 'complete');
      assert.equal(reviewed.grant ?? null, null);
      assert.match(
        b.words(reviewed),
        /a part of that is billed on \S+ already\. Void \S+ first/u,
      );
      assert.equal(await w.voided(BILL, draft!), 'done');
      await b.complete(id);
      assert.deepEqual(
        (await b.bills())
          .filter(({ state }) => state === 'draft')
          .map(({ lines }) => lines.map(({ amount }) => amount)),
        [['150.00']],
      );
    });

    await t.test('a covered draft is not issued beside the total', async () => {
      const id = await b.pump('Draft first');
      const { draft } = await w.bill(id);
      await b.cost(id, 'All of the job', '150', 'agreed_total');
      await assert.rejects(w.issue(BILL, draft!));
      await b.complete(id);
      assert.deepEqual(
        (await b.amounts()).filter((one) => one.length),
        [['150.00']],
      );
    });

    await t.test(
      '135.00 instead of 120.00, plus 20 %: 18.00 more',
      async () => {
        const { id } = await w.job('Outside', []);
        await b.fresh();
        const line = await b.cost(id, 'Welding', '144', undefined, {
          expected: '120',
        });
        await b.complete(id);
        assert.deepEqual(await b.amounts(), [['144.00']]);
        const cameIn = async (paid: string) => {
          await b.reopen(id);
          await w.edit(COST, line, { came_in_at: paid });
          return b.complete(id);
        };
        // The 144.00 is a draft: the difference stands beside it, not in it.
        assert.match(await cameIn('135'), /CAD 18\.00 more is billed/u);
        assert.deepEqual(await b.amounts(), [['144.00', '18.00']]);
        const [first] = await b.bills();
        const difference = first!.lines[1]!.text.join(' ');
        assert.match(difference, /Welding, difference/u);
        assert.doesNotMatch(difference, /135|120|20 ?%/u);
        assert.equal(await w.issue(BILL, first!.id), '162.00');
        await b.fresh();
        // 140.00 makes 168.00: 6.00 more, on a bill of its own, once.
        await cameIn('140');
        assert.deepEqual(await b.amounts(), [['6.00']]);
        await b.reopen(id);
        await b.complete(id);
        assert.deepEqual(await b.amounts(), [['6.00']]);
        assert.equal(await w.issue(BILL, (await b.bills())[0]!.id), '6.00');
        // 130.00 makes 156.00: 12.00 less, said and never taken off by itself.
        assert.match(
          await cameIn('130'),
          /came in lower than expected, which makes CAD 12\.00 less/u,
        );
        assert.deepEqual(await b.amounts(), [['6.00']]);
      },
    );

    await t.test('a price of somebody’s own makes no difference', async () => {
      const { id } = await w.job('Own price', []);
      await b.fresh();
      await b.cost(id, 'Filled again', '162', undefined, {
        expected: '120',
        came_in_at: '135',
      });
      await b.cost(id, 'Not expected', '144', undefined, {
        came_in_at: '135',
      });
      const said = await b.complete(id);
      assert.deepEqual(await b.amounts(), [['162.00', '144.00']]);
      assert.match(said, /Filled again on Own price came in at another cost/u);
    });

    await t.test('a mark is held once its line is billed', async () => {
      const { id } = await w.job('Held', []);
      await b.fresh();
      const line = await b.cost(id, 'All of the job', '150', 'agreed_total');
      await b.complete(id);
      const [bill] = await b.bills();
      await w.issue(BILL, bill!.id);
      // Open again, the line may be changed, but not what it was billed as.
      await b.reopen(id);
      await w.edit(COST, line, { came_in_at: '100' });
      assert.match(
        await w.said(w.edit(COST, line, { kind: kind('ordinary') })),
        /bill|invoice/iu,
      );
    });
  }),
);
