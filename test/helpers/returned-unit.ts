/**
 * GREEN-TAG-1: the first clicks both returned-unit journeys share. A company
 * with one kind of unit and its questions, one unit of it in stock, and an
 * agreed rental of it that is out with a customer.
 */
import assert from 'node:assert/strict';
import type { TestContext } from 'node:test';

import type { OwnerClicks } from './owner-clicks.js';
import { returnedUnitInitial } from './returned-unit-setup.js';
import {
  agreeRental,
  bookSinceEarlier,
  handOver,
  move,
  quoteRental,
  withThreeInOne,
  type Shop,
} from './three-in-one.js';

export const UNIT = 'Loader 1';
export const KIND = 'Compact loaders';
/** The question, and whether the unit may go out without a good answer. */
export const QUESTIONS = [
  ['Brakes hold', true],
  ['No oil leaks', true],
  ['Paint is clean', false],
] as const;

export const withReturnedUnits = (
  t: TestContext,
  run: (shop: Shop) => Promise<void>,
) => withThreeInOne(t, run, { worker: true, initial: returnedUnitInitial });

export async function newKind(o: OwnerClicks) {
  await o.sidebar('Unit kinds');
  await o.press('New');
  await o.fill('Name', KIND);
  for (const [index, [question, must]] of QUESTIONS.entries()) {
    if (index) await o.press('Add line');
    const line = `Line ${String(index + 1)} `;
    await o.fill(line + 'question', question);
    await o.fill(line + 'must pass', must ? 'Yes' : 'No');
  }
  await o.press('Save draft');
}

/** A rental agreed, booked and handed over at once. */
export async function rentOut(shop: Shop, approver: OwnerClicks, name: string) {
  const { o } = shop;
  const rental = { name, address: await quoteRental(o, name) };
  await agreeRental(o, approver, rental);
  await bookSinceEarlier(shop, UNIT, rental.address);
  await handOver(o, rental.address);
  return rental;
}

/** The page of the one record of `list` that is called `name`. */
export async function openIn(o: OwnerClicks, list: string, name: string) {
  await o.sidebar(list);
  await o.open(name);
  return o.text();
}

export async function unitIs(o: OwnerClicks, state: string) {
  assert.match(
    await openIn(o, 'Fleet units', UNIT),
    new RegExp(`${UNIT} is ${state}\\.|\\b${state}\\b`, 'u'),
  );
}
export { move };
