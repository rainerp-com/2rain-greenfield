// postgres-suite: postgres-487 (estimate 110 s)
/**
 * WHOLE-SHOPS-1, the bill of its repair job alone, on PostgreSQL: a quote is
 * billed only at the stages its owner chose, and then with its own amounts.
 * `whole-shop-appliance.test.ts` runs the same job by clicking; it is too long
 * to run twice for a control, so the controls stand on this file.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  draftLineBilling,
  draftLinkedDocument,
  lineBillingKey,
  lineBillingTargets,
} from '../../packages/customization/src/index.js';
import { NS } from '../agent/agent-world.js';
import {
  BEFORE_BUTTONS,
  BILL,
  releaseOf,
  timeBillingAuthored,
} from '../helpers/time-billing-fixture.js';
import { timeBillingWorld } from '../helpers/time-billing-world.js';
import { outcome } from '../helpers/time-clock-world.js';

const QUOTE = 'custom_quotes';
const PRESS = `${QUOTE}_customer_bill_generate`;
const entity = (local: string) => `${NS}:entity.${local}`;

/** Quotes with priced lines, billed once the owner's stage Open is reached. */
const release = () =>
  releaseOf(
    timeBillingAuthored(BEFORE_BUTTONS, [
      (now) =>
        draftLinkedDocument(now, entity('location'), 'Quotes', 'exactDecimal', {
          linesLabel: 'Quote lines',
          valueLabel: 'Quantity',
          columns: [{ label: 'Charge', format: 'money' }],
          headerReference: { label: 'Customer', target: entity('party') },
          reference: { label: 'Product', target: entity('item') },
          stock: 'demandAndTake',
        }),
      (now) => {
        const [target] = lineBillingTargets(now).filter(
          ({ source, document }) =>
            source === entity(QUOTE) && document === entity(BILL),
        );
        return draftLineBilling(
          [target!],
          lineBillingKey(target!),
          'Bill lines',
          {},
          undefined,
          [`${NS}:state.${QUOTE}_open`],
        ).member;
      },
    ]).authored,
  );

let shared: ReturnType<typeof open> | undefined;
const shop = () => (shared ??= open());
async function open() {
  const s = await timeBillingWorld('whole-shops-bills', release());
  const quote = async (name: string) => {
    const recordId = await s.made(
      QUOTE,
      { name, currency: 'CAD' },
      { customer: s.customer, location: s.location },
    );
    for (const [at, charge] of ['85', '95', '120', '0'].entries())
      await s.made(
        `${QUOTE}_lines`,
        {
          line_number: String(at + 1),
          description: `Line ${String(at + 1)}`,
          quantity: '1',
          charge,
        },
        { parent: recordId, product: s.product },
      );
    return recordId;
  };
  return { s, quote };
}

test('a quote nobody accepted is not billed', async () => {
  const { s, quote } = await shop();
  const recordId = await quote('Quote 1');
  assert.match(
    await outcome(s.press(QUOTE, recordId, s.w.ben, PRESS)),
    /Quote 1 is Draft; bill it once it is Open\./u,
    'a quote nobody accepted was billed',
  );
});

test('the invoice of an accepted quote carries the amounts of its lines', async () => {
  const { s, quote } = await shop();
  const recordId = await quote('Quote 2');
  await s.move(QUOTE, recordId, 'open');
  const pressed = await s.press(QUOTE, recordId, s.w.ben, PRESS);
  assert.deepEqual(
    (await s.lines(pressed.documentId!)).map(([, amount]) => Number(amount)),
    [85, 95, 120],
    'the invoice is not 85.00 + 95.00 + 120.00 + 0.00',
  );
});
