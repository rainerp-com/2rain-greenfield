// postgres-suite: postgres-892 (estimate 220 s)
/**
 * TIME-PRICE-1 on PostgreSQL: 2.50 for each hour billed, on the record's own
 * page. Two hours at 64.00 are 128.00 and 5.00; corrected to an hour and a
 * half, the button that drafts the credit gives 32.00 and 1.25 back.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  billRuleButtons,
  draftBillRules,
} from '../../packages/customization/src/bill-rules-draft.js';
import { van } from '../helpers/time-price-lines.js';
import {
  BACK,
  CORRECT,
  correctionSteps,
  CREDIT,
} from '../helpers/time-corrections-fixture.js';
import { nameFor } from '../helpers/time-correctors.js';
import {
  BILL,
  releaseOf,
  timeBillingAuthored,
  VISIT,
} from '../helpers/time-billing-fixture.js';
import { timeBillingWorld } from '../helpers/time-billing-world.js';
import { withTimeLists } from '../helpers/time-lists.js';

const rule = (authored: Record<string, unknown>) => {
  const buttons = billRuleButtons(authored);
  const button = buttons.find(
    (one) =>
      one.source.endsWith(`:entity.${VISIT}`) && one.label === 'Bill time',
  );
  assert.ok(button?.worked, buttons.map((b) => b.description).join(', '));
  return draftBillRules(buttons, {
    button: button.button,
    rules: { workedOut: [van(button.worked.texts[0]!.id)] },
  });
};

test(
  'an amount for each hour, billed on the page and given back',
  { timeout: 600_000 },
  async () => {
    const s = await timeBillingWorld(
      'time-price-corrected',
      releaseOf(
        withTimeLists(
          timeBillingAuthored(undefined, [...correctionSteps, rule]).authored,
        ),
      ),
    );
    const { w } = s;
    await nameFor(w, w.ana, [VISIT]);
    const visit = await s.visit('Van', '64');
    const entryId = await s.clocked(
      w.ben,
      VISIT,
      visit,
      '2025-01-06T16:00:00Z',
      120,
    );
    const page = await s.pressPage(VISIT, visit);
    assert.match(page, /Van, 2 h at 2\.50 an hour: CAD 5\.00/u);
    const invoice = (await s.invoicedFrom(VISIT, visit))!;
    const bill = JSON.stringify(invoice).match(
      /"recordId":"([0-9a-f-]{36})"/u,
    )![1]!;
    const amounts = async (id: string, type = BILL) =>
      (await s.lineRecords(id, type))
        .map(({ values }) =>
          Number(values[`northstar.app:field.${type}_lines_amount`]).toFixed(2),
        )
        .sort((a, b) => Number(b) - Number(a));
    assert.deepEqual(await amounts(bill), ['128.00', '5.00']);
    assert.equal((await s.issue(bill, '133')).outcome, 'succeeded');
    const corrected = await w.invoke(w.ana.actor, CORRECT(VISIT), {
      recordId: visit,
      arguments: {
        act: 'correct',
        reason: 'Left early',
        entryId,
        entryRevision: 2,
        startedAt: '2025-01-06T09:00',
        endedAt: '2025-01-06T10:30',
      },
    });
    assert.equal(corrected.outcome, 'succeeded', JSON.stringify(corrected));
    const back = (await s.press(VISIT, visit, w.ana, BACK)) as unknown as {
      readonly drafted: readonly string[];
    };
    assert.equal(back.drafted.length, 1);
    const credit = back.drafted[0]!;
    assert.deepEqual(await amounts(credit, CREDIT), ['32.00', '1.25']);
    assert.equal((await s.issue(credit, '33.25', CREDIT)).outcome, 'succeeded');
    // All of it was given back: nothing more by the next press.
    await s.refusedPress(VISIT, visit, w.ana, BACK);
  },
);
