/**
 * SEVERAL-UNITS-1: what an order with a unit on each line needs and does not
 * have. The first two were red before slice 1, in the words of the refusal;
 * the third says what waits for slice 3.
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

test('the price form prices a line; customer and currency are its record’s', () => {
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

test('a rate plan bills the time a line’s unit was out', () => {
  accepted([...UNIT_STEPS, plan, bound]);
});

// Slice 3 waits for the work on lost units (ruling 6 of the independent read).
test('until slice 3: units that are stock are not asked for by kind too', () => {
  const stock = UNIT_STEPS.find((s) => !NO_STOCK_STEPS.includes(s))!;
  const { failed } = compose([...NO_STOCK_STEPS, ...kinds, stock]);
  assert.deepEqual(
    failed.map(({ name }) => name),
    [stock.name],
  );
});

test('units that are no stock are asked for by kind and by name', () => {
  threeInOneInitial([...NO_STOCK_STEPS, ...kinds]);
});

test('a line books, hands over, exchanges and moves stock as its record does', () => {
  const operations = accepted(UNIT_STEPS).operations as Json[];
  const verbs = operations.flatMap((o) => {
    const b = o.booking as Json | undefined;
    return b?.slotId === SLOT ? [String(b.operation)] : [];
  });
  for (const verb of ['hold', 'confirm', 'cancel', 'start', 'return', 'swap'])
    assert.ok(verbs.includes(verb), `${verb}: ${verbs.join(', ')}`);
});
