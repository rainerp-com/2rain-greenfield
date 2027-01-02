// postgres-suite: postgres-388 (estimate 149 s)
/**
 * RETURN-CREDIT-1: a price entered with its discount beside it, as a person
 * types it: 7 at 40.00 less 10 %. The line works out 252.00, "Bill lines"
 * bills that, and what comes back is credited after the discount:
 * 2 are 72.00, 1 more is 36.00. Never 80.00 and 40.00.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { NO_CALENDAR } from '../../packages/canonical-model/src/calendar-words.js';
import { saidOf } from '../helpers/page-says.js';
import { withoutCalendar } from '../helpers/without-calendar.js';
import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import {
  LINES,
  returnCreditBench,
  returnCreditInitial,
} from '../helpers/return-credit-world.js';
import { BILL, CREDIT, ORDER } from '../helpers/staff-held-money.js';
import { passkeyPlanningSession } from '../helpers/staff-planning-session.js';

const at = (name: string) => `northstar.app:field.${LINES}_${name}`;

const initial = () =>
  returnCreditInitial(
    {
      columns: [{ label: 'Unit price', format: 'money' }],
    },
    true,
    [
      {
        name: 'A charge that no person types',
        draft: () => ({
          kind: 'addField',
          entity: `northstar.app:entity.${LINES}`,
          field: {
            label: 'Charge',
            type: 'money',
            currency: { kind: 'stored', fieldLabel: 'Currency' },
          },
        }),
      },
      {
        name: 'A currency that stays as it was made',
        draft: () => ({
          kind: 'addDerivedValue',
          schemaVersion: 'v6',
          entity: `northstar.app:entity.${ORDER}`,
          value: {
            kind: 'createOnly',
            fieldId: `northstar.app:field.${ORDER}_currency`,
          },
        }),
      },
      {
        name: 'A discount beside the price',
        draft: () => ({
          kind: 'addField',
          entity: `northstar.app:entity.${LINES}`,
          field: { label: 'Percent off', type: 'decimal', scale: 2 },
        }),
      },
      {
        name: 'The charge is the price less its discount',
        draft: () => ({
          kind: 'addDerivedValue',
          schemaVersion: 'v6',
          entity: `northstar.app:entity.${LINES}`,
          value: {
            kind: 'derived',
            fieldId: at('charge'),
            expression: {
              kind: 'arithmetic',
              operator: 'multiply',
              left: { kind: 'field', fieldId: at('requested') },
              right: { kind: 'field', fieldId: at('unit_price') },
            },
            pricing: { percentOffFieldId: at('percent_off') },
          },
        }),
      },
    ],
  );

test('a discount entered as a discount is credited with the goods', async () => {
  await withStaffBrowser(
    async (f) => {
      const session = await passkeyPlanningSession(f);
      const w = await returnCreditBench(f, session);
      const { b } = w;
      const kit = await w.item('KIT-6', '100');
      const order = await w.order('Discounted', [
        kit,
        '7',
        { unit_price: '40', percent_off: '10' },
      ]);
      const [line] = order.lines as [string];
      const slip = await w.ship(order.id);
      const invoice = await w.billed(order.id);
      assert.equal((await b.header(BILL, invoice.id)).balance, '252');
      for (const [back, amount, owed] of [
        ['2', '72', '180'],
        ['1', '36', '144'],
      ] as const) {
        await w.back(order.id, slip, [[line, back]]);
        // WORDS-PLAIN: without a time zone nobody knows the day of a credit.
        assert.equal(
          await withoutCalendar(f.pool, () => saidOf(w.draftCredit(order.id))),
          NO_CALENDAR,
        );
        await w.done(w.draftCredit(order.id));
        const [draft] = (await w.credits()).filter((c) => c.state === 'draft');
        assert.deepEqual(
          draft!.lines.map((l) => [l.quantity, l.amount]),
          [[back, amount]],
          'the credit forgot the discount',
        );
        await b.issue(CREDIT, draft!.id);
        assert.equal((await b.header(BILL, invoice.id)).balance, owed);
      }
    },
    { drafts: true, initial: initial() },
  );
});
