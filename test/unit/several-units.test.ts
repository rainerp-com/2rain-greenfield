/**
 * SEVERAL-UNITS-1: what an order with a unit on each line needs and does not
 * have. RED until the build: each test states the outcome wanted and fails
 * today in the words of the refusal. The last two pass today and must stay.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import {
  NO_STOCK_STEPS,
  ORDER,
  SLOT,
  UNIT,
  UNIT_STEPS,
  bound,
  kinds,
  plan,
  price,
} from '../helpers/several-units-steps.js';
import { field, relation, type Json } from '../helpers/proof-names.js';
import {
  threeInOneInitial,
  tryStepsOn,
  type Step,
} from '../helpers/three-in-one-setup.js';

const compose = (steps: readonly Step[]) =>
  tryStepsOn(
    JSON.parse(
      readFileSync('apps/web/release/app.authored.json', 'utf8'),
    ) as Json,
    steps,
  );
/** Every step goes through; otherwise the words of the refusal. */
const accepted = (steps: readonly Step[]) => {
  const made = compose(steps);
  assert.deepEqual(made.failed, []);
  return made.authored;
};

test('WANTED: the price form prices a line; customer and currency are its record’s', () => {
  const authored = accepted([...UNIT_STEPS, price]);
  const plans = authored.billingPlans as { bindings?: Json }[];
  const interval = plans.find((p) => p.bindings)!.bindings!
    .agreedInterval as Json;
  assert.deepEqual(
    [
      interval.customerFieldId,
      interval.currencyFieldId,
      interval.startFieldId,
      interval.endFieldId,
    ],
    [
      relation(`${ORDER}_customer`),
      field(`${ORDER}_currency`),
      field(`${UNIT}_starts_at`),
      field(`${UNIT}_ends_at`),
    ],
  );
});

test('WANTED: a rate plan bills the time a line’s unit was out', () => {
  accepted([...UNIT_STEPS, plan, bound]);
});

test('WANTED: units that are stock are asked for by kind and by name', () => {
  accepted([
    ...NO_STOCK_STEPS,
    ...kinds,
    UNIT_STEPS.find((s) => !NO_STOCK_STEPS.includes(s))!,
  ]);
  threeInOneInitial([...UNIT_STEPS, ...kinds]);
});

test('today: units that are no stock are asked for by kind and by name', () => {
  threeInOneInitial([...NO_STOCK_STEPS, ...kinds]);
});

test('today: a line books, hands over, exchanges and moves stock as its record does', () => {
  const operations = accepted(UNIT_STEPS).operations as Json[];
  const verbs = operations.flatMap((o) => {
    const b = o.booking as Json | undefined;
    return b?.slotId === SLOT ? [String(b.operation)] : [];
  });
  for (const verb of ['hold', 'confirm', 'cancel', 'start', 'return', 'swap'])
    assert.ok(verbs.includes(verb), `${verb}: ${verbs.join(', ')}`);
});
