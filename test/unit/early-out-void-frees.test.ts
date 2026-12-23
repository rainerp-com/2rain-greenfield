/**
 * EARLY-OUT-1, review round 2, pure: "Put the start back, or void those
 * invoices" is a way out that works. Voiding the invoices for the days billed
 * at ONE of the two prices is enough, whichever it is, also when a bill after
 * them stands.
 *
 * Hires are a test case only (rule 17).
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { Hire } from '../helpers/early-out.js';
import { at, DAY, HOUR } from '../helpers/rate-start.js';

const day = (date: string) => at(`2026-${date}T09:00`);
const START = day('05-04');

test('two prices in one pricing month: voiding the invoices of either one frees the record', () => {
  for (const [name, from, to, billed] of [
    // Days until 26 June; the months open on 24 April, 24 May and 24 June.
    // The second keeps the price that still stands in it.
    ['the earlier price', '05-24', '06-04', 20 * 100 + 33 * 200],
    ['the later price', '06-04', '06-27', 51 * 100 + 2 * 200],
  ] as const) {
    const hire = new Hire(
      { prices: { day: 100 }, schedule: 'days7', early: 'agreedStart' },
      { start: START, end: START + 300 * DAY },
      START,
      null,
    );
    hire.published.push({
      prices: { day: 200 },
      from: day('06-01'),
      at: day('05-20'),
    });
    for (let now = day('05-11'); now <= day('06-22'); now += 7 * DAY)
      hire.pressAll(now + HOUR);
    hire.startAt(day('04-24'));
    const press = () => hire.pressAll(day('06-27'));
    assert.throws(press, /billing\.movedAcrossPrices/u);
    for (const { documentId, covers } of hire.live)
      if (
        covers!.some(
          ([a, b]) => Date.parse(a) < day(to) && Date.parse(b) > day(from),
        )
      )
        hire.void(documentId);
    assert.doesNotThrow(press, `voiding ${name} freed nothing`);
    assert.equal(hire.billed / 100, billed, name);
  }
});
