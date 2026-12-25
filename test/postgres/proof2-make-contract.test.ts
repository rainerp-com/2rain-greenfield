// postgres-suite: postgres-361 (estimate 350 s)
/**
 * PROOF-2, SCENARIOS-MAKE.md 1, 11, 13, 15, 16, 29 to 33 and 37 to 39: work
 * agreed in sections, each billed up to a percent with its share of a deposit,
 * on PostgreSQL. Set up by the changes of Customize; every record and press
 * goes through the operation or the form its page sends, and every expected
 * figure is the scenario's own. "TODAY WRONG" states what the program does now
 * beside what the scenario expects, and turns red when the cure is in.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  parseCustomizationPatch,
  shareBillingTargets,
} from '../../packages/customization/src/index.js';
import {
  BILL,
  CONTRACT_STEPS,
  DEAL,
  WORKED_OUT,
  paper,
  workHours,
} from '../helpers/proof2-make-contract.js';
import { entity } from '../helpers/proof-names.js';
import { office } from '../helpers/proof2-make-deal.js';
import * as days from '../helpers/proof2-make-deal-days.js';
import { withMakeWorld } from '../helpers/proof2-make-open.js';
import {
  composeSteps,
  initialOf,
  type Step,
} from '../helpers/three-in-one-setup.js';

test('work agreed in sections', { timeout: 1_200_000 }, (t) =>
  withMakeWorld('proof2-make-contract', CONTRACT_STEPS, async (w) => {
    await w.books();
    const o = office(w, await w.party('Customer A'));
    await t.test('1 a deposit used in step with each section, and back', () =>
      days.depositInStep(o),
    );
    await t.test('1 odd cents of a deposit: nothing is left', () =>
      days.depositCents(o),
    );
    await t.test('1 two people bill the same percent: one charge', () =>
      days.twoAtOnce(o),
    );
    await t.test('30 billing by percent loses no cent', async () => {
      await days.percentCents(o);
    });
    await t.test('30 the first charge is not taken back before the last', () =>
      days.firstBeforeLast(o),
    );
    await t.test('31 when a section can be billed', () => days.whenBilled(o));
    await t.test(
      '31 a section whose only work order is cancelled is not billed again',
      async () => {
        assert.match(
          await days.billedWithoutWork(o),
          /Without North is not billed: every work orders record it was started for is cancelled/u,
        );
      },
    );
    await t.test(
      'TODAY WRONG 33: three sections billed in shares stand on three drafts, expected one',
      async () => {
        assert.equal(await days.oneInvoice(o), 3);
      },
    );
    await t.test(
      'TODAY WRONG 32: a deposit of 10,000.01 on a job of 10,000.00 and a second deposit are held, expected refused',
      async () => {
        assert.deepEqual(await days.depositSize(o), {
          tooMuch: 'done',
          second: 'done',
        });
      },
    );
    await t.test('37 a job closes when everything is billed or dropped', () =>
      days.closedWhenBilled(o),
    );
    await t.test(
      '37 a section billed to 40 % is not called billed, nor the job closed, without a yes',
      async () => {
        const [billed, closed] = await days.closedTooEarly(o);
        assert.match(
          billed!,
          /Not billed yet: CAD 1,200\.00 of Close South \(40 % is billed\)/u,
        );
        assert.match(closed!, /Close South is Done/u);
      },
    );
    await t.test('38 and 39 a work order cancelled, a job a quote again', () =>
      days.goingBack(o),
    );
    await t.test(
      '38 and 39 with 3,200.00 billed its work order is not cancelled and the job is no quote again',
      async () => {
        // The second work order is that of the section nobody billed.
        const [first, second, quote] = await days.goneBackBilled(o);
        assert.match(
          first!,
          /the sections it was made for is billed, on issued bill B-/u,
        );
        assert.equal(second, 'done');
        assert.match(quote!, /Work orders By hand is New/u);
      },
    );
    await t.test(
      'TODAY WRONG 35: a job of 10,700.00 over a limit of 12,000.00 with 1,500.00 unpaid is agreed, expected refused',
      async () => {
        const limited = await w.party('Customer L');
        assert.equal(
          await days.overTheLimit(office(w, limited), limited),
          'done',
        );
      },
    );
    await t.test('11 each section makes its work order with its tasks', () =>
      days.workBySection(o),
    );
    await t.test(
      'TODAY WRONG 11: one press makes three work orders without tasks, expected two with 2 and 1',
      async () => {
        assert.deepEqual(await days.onePress(o), [
          ['Work North', 0],
          ['Work Notes', 0],
          ['Work South', 0],
        ]);
      },
    );
    await t.test('13 the next section follows, after a yes, and once', () =>
      days.whatFollows(o),
    );
    await t.test('15 and 16 an extra: declined, alone, joined, waiting', () =>
      days.extras(o),
    );
    let ready: Awaited<ReturnType<typeof days.doneThenBilled>> | undefined;
    await t.test('29 every task done, then the section', async () => {
      ready = await days.doneThenBilled(o);
    });
    await t.test(
      '29 CANNOT BE SET UP: a list "Ready to bill" of sections; it exists only where a price rule drafts the charges',
      () => {
        assert.deepEqual(ready, { offered: false, asked: 404 });
      },
    );
  }),
);

/** What the compiler says to these steps and one more. */
const refusedWith = (more: Step) => {
  try {
    initialOf(composeSteps([...CONTRACT_STEPS, more]));
  } catch (error) {
    return (error as Error).message;
  }
  return 'compiles';
};
test('CANNOT BE SET UP 22: hours of a work order whose tasks a button makes', () => {
  assert.match(
    refusedWith(workHours),
    /A total cannot count records the server writes itself .*“Make work orders” makes Tasks itself\. Total records that people add themselves, or take that action off first\./u,
  );
});
test('CANNOT BE SET UP 10: a paper that prints the worked-out total, or the sections of the job', () => {
  for (const [block, words] of [
    [
      WORKED_OUT.total,
      /Each header binding must name a selected and admitted result field\./u,
    ],
    [
      WORKED_OUT.sections,
      /A table needs selected result fields from a declared child list with the same record ownership\./u,
    ],
  ] as const)
    assert.match(
      refusedWith({
        name: 'Another paper',
        draft: () => paper('northstar.app:template.custom_full_paper', [block]),
      }),
      words,
    );
});
test('CANNOT BE SET UP 34: a bill with tax is not billed in shares, and a deposit has no tax', () => {
  const some = CONTRACT_STEPS.filter(({ name }) =>
    ['Projects', 'Sections with their price and their tasks', 'Bills'].includes(
      name,
    ),
  );
  const offers = (steps: readonly Step[]) =>
    shareBillingTargets(composeSteps(steps).authored).length;
  assert.ok(offers(some) > 0);
  assert.equal(
    offers([
      ...some,
      {
        name: 'Tax on a bill',
        draft: () => ({
          kind: 'declareDocumentTax',
          schemaVersion: 'v6',
          entity: entity(BILL),
        }),
      },
    ]),
    0,
  );
});
test('CANNOT BE SET UP 35: no rule of an action reads what a customer owes', () => {
  assert.match(
    JSON.stringify(
      parseCustomizationPatch({
        kind: 'guardMove',
        entity: entity(DEAL),
        action: 'Agree',
        requires: { kind: 'withinCreditLimit' },
      }),
    ),
    /Expected 'linkedIn' \| 'notBooked' \| 'linesIn' \| 'partsTaken' \| 'clocksStopped' \| 'partsBack' \| 'partsBilled' \| 'linkedHereIn' \| 'countedInFull' \| 'textGiven' \| 'signed'/u,
  );
});
