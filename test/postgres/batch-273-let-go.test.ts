// postgres-suite: postgres-902 (estimate 200 s)
/**
 * BATCH-273, joined tests on PostgreSQL: "Do not bill it again" (MONEY-ASKS-1)
 * where a bill holds its record (BILLED-STANDS-1) and the sections of a job
 * share one bill (SECTIONS-ONE-BILL-1). A voided bill holds nothing, whatever
 * was answered; what was left as not to be billed is billed by no button and
 * is no part of what a deposit can cover.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { COMPANY } from '../agent/agent-world.js';
import { HELD_STEPS } from '../helpers/batch-273-steps.js';
import { REPAIR, STANDS_STEPS } from '../helpers/billed-stands-fixture.js';
import { standsWorld } from '../helpers/billed-stands-world.js';
import { billAgain, letGo, voided } from '../helpers/let-go.js';
import {
  BILL,
  DEAL,
  HELD,
  SECTION,
  WORK,
} from '../helpers/proof2-make-contract.js';
import { day } from '../helpers/proof2-make-deal.js';
import { withMakeWorld } from '../helpers/proof2-make-open.js';
import { N } from '../helpers/proof-names.js';

const LATER =
  /^A later part of the agreed price of .+ is billed on .+\. Parts are taken back last first/u;

test('BATCH-273: work that is not billed again', { timeout: 1_200_000 }, (t) =>
  withMakeWorld(
    'batch-273-let-go',
    [...STANDS_STEPS, ...HELD_STEPS],
    async (w) => {
      const o = await standsWorld(w);
      const said = (run: Promise<unknown>) =>
        run.then(
          () => 'done',
          (error: Error & { sentence?: string }) =>
            error.sentence ?? error.message,
        );
      /** Agreed, each section in work, so that it can be billed. */
      const working = async (name: string, agreed: readonly string[]) => {
        const deal = await o.deal(
          name,
          agreed.map((one, k) => ({
            name: `Part ${String(k + 1)}`,
            agreed: one,
          })),
        );
        await o.move(DEAL, deal.id, 'agree');
        for (const { id } of deal.sections) {
          await o.create(WORK, { name: 'Alone' }, { section: id });
          await o.move(SECTION, id, 'start_work');
        }
        return deal;
      };

      await t.test(
        'a job whose 182.00 was waived can be cancelled; one whose 182.00 stands cannot',
        async () => {
          const { id } = await o.repair('Waived', ['182']);
          await o.move(REPAIR, id, 'open');
          const { documentId } = await o.billCosts(id);
          await o.issue(documentId);
          assert.equal(await o.draftTotal(documentId), '182.00');
          assert.notEqual(await o.go(id, 'cancel'), 'done');
          await letGo(w.world, BILL, documentId);
          assert.equal(
            await o.go(id, 'cancel'),
            'done',
            'a voided bill holds the job it was for',
          );
        },
      );

      await t.test(
        'an earlier share waits for a later one, whichever answer is given; a waived later one does not hold it',
        async () => {
          const { sections } = await working('Shares', ['1000']);
          const [one] = sections;
          const first = await o.issue(
            (await o.billUpTo(one!, '40')).documentId,
          );
          const rest = await o.issue(
            (await o.billUpTo(one!, '100')).documentId,
          );
          for (const answer of [voided, letGo])
            assert.match(
              await said(answer(w.world, BILL, first)),
              LATER,
              'an earlier share was voided under a later one that stands',
            );
          await letGo(w.world, BILL, rest);
          assert.equal(await said(letGo(w.world, BILL, first)), 'done');
          // Both are waived, so none of them stands before the other.
          assert.equal(await said(billAgain(w.world, BILL, first)), 'done');
        },
      );

      await t.test(
        'three sections, one waived: the next bill leaves it out, and a deposit covers the others only',
        async () => {
          const { id, sections } = await working('Three', [
            '2400',
            '1500',
            '700',
          ]);
          const [a, b, c] = sections;
          const waived = await o.issue(
            (await o.billUpTo(c!, '100')).documentId,
          );
          await letGo(w.world, BILL, waived);
          const { documentId } = await o.billUpTo(a!, '100');
          assert.equal((await o.billUpTo(b!, '100')).documentId, documentId);
          assert.notEqual(
            await said(o.billUpTo(c!, '100')),
            'done',
            'a waived section was billed again',
          );
          assert.equal(await o.draftTotal(documentId), '3900.00');
          // 5,000.00 held for a job that still bills 3,900.00.
          const payment = await o.receive('5000');
          const hold = await w.create(
            HELD,
            {
              name: 'Held',
              currency: 'CAD',
              document_date: day(),
              amount: '5000',
            },
            { customer: o.customer, held_for: id },
          );
          const reviewed = await w.app.runtime.entry.run(
            { headers: { cookie: 'northstar-demo-actor=manager' } },
            (view) =>
              w.app.runtime.operationGateway.prepareIssueConfirmation(
                view,
                `${N}operation.${HELD}_action_issue`,
                hold,
                COMPANY,
                { source: payment, applicationId: randomUUID() } as never,
              ),
          );
          const words = JSON.stringify(reviewed.review);
          assert.match(words, /comes to CAD 3,900\.00/u);
          assert.match(words, /CAD 1,100\.00 more than it bills/u);

          // The bill of both sections, waived whole: neither is billed again.
          await o.issue(documentId);
          await letGo(w.world, BILL, documentId);
          for (const part of [a!, b!])
            assert.notEqual(await said(o.billUpTo(part, '100')), 'done');
          await billAgain(w.world, BILL, documentId);
          const again = (await o.billUpTo(a!, '100')).documentId;
          assert.equal((await o.billUpTo(b!, '100')).documentId, again);
          assert.equal(await o.draftTotal(again), '3900.00');
        },
      );
    },
  ),
);
