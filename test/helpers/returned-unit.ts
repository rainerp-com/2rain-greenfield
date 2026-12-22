/**
 * GREEN-TAG-1: the first clicks both returned-unit journeys share. A company
 * with one kind of unit and its questions, one unit of it in stock, and an
 * agreed rental of it that is out with a customer.
 */
import assert from 'node:assert/strict';
import type { TestContext } from 'node:test';

import type { OwnerClicks } from './owner-clicks.js';
import { returnedUnitInitial } from './returned-unit-setup.js';
import { APPROVER_ROLE } from './three-in-one-setup.js';
import {
  agreeRental,
  bookSinceEarlier,
  buy,
  handOver,
  invitePerson,
  newFleetUnit,
  newItem,
  newParty,
  quoteRental,
  setUpCompany,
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

/** The company, a kind with its questions, one unit of it in stock and the
 * person who approves rentals. */
export async function readyToRent(shop: Shop, takes: 'job'[] = []) {
  const { o } = shop;
  const company = await setUpCompany(shop, takes);
  await newItem(o, { sku: 'LOADER', name: 'Compact loader' });
  await newParty(o, 'S-01', 'Supplier A');
  await newParty(o, 'C-01', 'Customer A');
  await buy(o, {
    name: 'Lot 1',
    item: 'Compact loader',
    quantity: '1',
    cost: '5000',
  });
  await newKind(o);
  await newFleetUnit(o, UNIT, 'Compact loader', false, { Kind: KIND });
  const approver = await invitePerson(shop, {
    name: 'Alex Approver',
    role: APPROVER_ROLE.name,
    company,
  });
  await approver.home();
  return { company, approver };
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

/** One press on the chosen line of the record on screen. */
export async function answerLine(o: OwnerClicks, line: string, answer: string) {
  await o.openRow(line, 'Select');
  await o.press(answer);
  assert.match(await o.text(), new RegExp(answer + ' complete\\.', 'u'));
}

/** A refused move of the record on screen, and what the page said. */
export async function refusedMove(o: OwnerClicks, label: string) {
  await o.press(label);
  await o.refused(() => o.press('Confirm ' + label));
  return o.text();
}

/** The page of the one record of `list` in that stage. */
export async function openIn(
  o: OwnerClicks,
  list: string,
  name: string,
  stage: string,
) {
  await o.sidebar(list);
  await o.openRow(name, stage);
  return o.text();
}

export async function unitIs(o: OwnerClicks, stage: string) {
  await o.sidebar('Fleet units');
  await o.openRow(UNIT, stage);
}
