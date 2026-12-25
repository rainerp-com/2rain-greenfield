/**
 * PROOF-2, SCENARIOS-HIRE.md: bills along the way on PostgreSQL: each customer's
 * rhythm by a record type of its own, 28 days billed at the price reached with
 * percentages, and drafts that are prepared when they are due.
 */
import assert from 'node:assert/strict';

import { COMPANY } from '../agent/agent-world.js';
import {
  EVERY28,
  INVOICE,
  MONTHLY,
  REACHED,
  STANDARD,
  hires,
  later,
} from './proof2-hire-parts.js';
import { formWith, post } from './proof2-hire-money.js';
import {
  DAY,
  HOUR,
  N,
  at,
  field,
  when,
  words,
  type ProofWorld,
} from './proof-world.js';

export async function openRhythm(w: ProofWorld) {
  await w.books();
  const h = hires(w);
  const [alder, birk] = [await w.party('Alder'), await w.party('Birk')];
  await h.priced(EVERY28, alder, STANDARD);
  const reached = await h.priced(REACHED, alder, {
    ...STANDARD,
    protection_percent: '8',
    environment_percent: '3',
  });
  await h.priced(MONTHLY, alder, STANDARD);
  return { w, h, alder, birk, reached };
}
export type Rhythm = Awaited<ReturnType<typeof openRhythm>>;

/** S5 61 days, by 28 days and by calendar month: the same 2,010.00. */
export async function rhythms({ w, h, alder, birk }: Rhythm) {
  const START = '2027-06-01T00:00';
  const run = async (
    type: typeof EVERY28,
    customer: string,
    bills: readonly (readonly [string, string])[],
  ) => {
    const one = await h.hire(type, customer, START, '2027-08-01T00:00');
    await one.book();
    await one.out();
    const stand: string[] = [];
    for (const [moment, amount] of bills) {
      if (moment === '2027-08-01T00:00') await one.back(moment);
      else await w.clock(moment);
      stand.push(amount);
      await h.billed(one, stand, `${type.label} at ${moment}`);
      await one.issue(later(moment, -0.5).slice(0, 10));
    }
    assert.equal(
      stand.reduce((sum, amount) => sum + Number(amount), 0),
      2010,
    );
  };
  await run(EVERY28, alder, [
    ['2027-06-29T00:00', '840.00'],
    ['2027-07-27T00:00', '840.00'],
    ['2027-08-01T00:00', '330.00'],
  ]);
  await run(MONTHLY, birk, [
    ['2027-07-01T00:00', '1020.00'],
    ['2027-08-01T00:00', '990.00'],
  ]);
}

/** S13 billed as soon as the 28-day price is reached, with percentages. */
export async function reachedPrice({ w, h, alder }: Rhythm) {
  const START = '2027-06-01T09:00';
  const sorted = async (id: string) =>
    (await w.amounts(id)).map(Number).sort((a, b) => b - a);
  const p1 = await h.hire(REACHED, alder, START, later(START, 40));
  await p1.book();
  await p1.out();
  await w.clock(later(START, 15));
  await p1.generate();
  assert.deepEqual(await sorted(p1.id), [], 'billed before day 16');
  await w.clock(at(later(START, 15)) + HOUR);
  for (const press of ['once', 'twice']) {
    assert.equal(await p1.generate(), 'succeeded', press);
    assert.deepEqual(await sorted(p1.id), [840, 67.2, 25.2], press);
  }
  const first = await p1.issue('2027-06-16');
  assert.equal(
    Number(
      (await w.world.read(INVOICE, first)).values[field(`${INVOICE}_total`)],
    ),
    932.4,
  );
  await p1.back(later(START, 20));
  await p1.generate();
  assert.deepEqual(await sorted(p1.id), [840, 67.2, 25.2], 'back on day 20');
  // Another pump, back after 30 days.
  const p2 = await h.hire(REACHED, alder, START, later(START, 40));
  await p2.book();
  await p2.out();
  await w.clock(at(later(START, 15)) + HOUR);
  assert.equal(await p2.generate(), 'succeeded');
  await p2.issue('2027-06-16');
  await p2.back(later(START, 30));
  assert.equal(await p2.generate(), 'succeeded');
  assert.deepEqual(await sorted(p2.id), [840, 180, 67.2, 25.2, 14.4, 5.4]);
  const second = await p2.issue('2027-07-01');
  assert.equal(
    Number(
      (await w.world.read(INVOICE, second)).values[field(`${INVOICE}_total`)],
    ),
    199.8,
  );
  // Undo: voided, it is billed again only when a person asks, once.
  assert.equal(await w.voided(INVOICE, first), 'succeeded');
  assert.deepEqual(await sorted(p1.id), []);
  for (const press of ['once', 'twice']) {
    assert.equal(await p1.generate(), 'succeeded', press);
    assert.deepEqual(await sorted(p1.id), [840, 67.2, 25.2], press);
  }
}

/** S39 drafts are ready in the morning; nobody issues them but a person. */
export async function preparedDrafts({ w, h, alder }: Rhythm) {
  const NOW = '2027-09-10T09:00';
  const outFor = async (days: number, agreed = 90) => {
    const starts = later(NOW, -days);
    const one = await h.hire(EVERY28, alder, starts, later(starts, agreed));
    await one.book();
    await one.out();
    return one;
  };
  const p2 = await outFor(56);
  await w.clock(later(NOW, -28));
  await h.billed(p2, ['840.00']);
  await p2.issue(later(NOW, -28).slice(0, 10));
  const p1 = await outFor(28);
  const p3 = await outFor(5);
  const fourth = await h.hire(EVERY28, alder, later(NOW, 1), later(NOW, 9));
  await w.clock(at(NOW) + HOUR);
  const url = new URL('/', w.app.baseUrl);
  url.searchParams.set('surface', `${N}surface.${INVOICE}_list`);
  url.searchParams.set(
    `${N}parameter.${INVOICE}_list_legal_entity_scope`,
    COMPANY,
  );
  url.searchParams.set('check', '1');
  const morning = async () => {
    const page = await (
      await fetch(url, { headers: { cookie: 'northstar-demo-actor=manager' } })
    ).text();
    const press = {
      checkPress: 'prepare',
      checkKey: formWith(page, 'name="checkKey"').checkKey!,
    };
    const [answer] = await Promise.all([post(url, press), post(url, press)]);
    return words(answer!.html);
  };
  const all = async () =>
    Promise.all([p1, p2, p3, fourth].map((one) => one.amounts()));
  const said = await morning();
  assert.deepEqual(
    await all(),
    [['840.00'], ['840.00', '840.00'], [], []],
    said,
  );
  await morning();
  assert.deepEqual(await all(), [['840.00'], ['840.00', '840.00'], [], []]);
  const draft = async (one: typeof p1) => {
    const invoice = (await w.charges(one.id)).at(-1)!.invoice;
    return {
      invoice,
      number: (await w.world.read(INVOICE, invoice)).values[
        field(`${INVOICE}_number`)
      ],
    };
  };
  for (const one of [p1, p2])
    assert.ok(!(await draft(one)).number, 'an invoice was issued by itself');
  // P-3 comes back after 5 days: a draft the next morning.
  await p3.back(NOW);
  await w.clock(at(NOW) + DAY);
  await morning();
  assert.deepEqual(await p3.amounts(), ['330.00']);
  // Undo: a draft removed is made again only when a person asks for it.
  const { invoice } = await draft(p3);
  for (const line of await w.linesOf(INVOICE, invoice))
    if ((await w.charges(p3.id)).some((c) => c.line === line.recordId))
      assert.equal(
        await w.tried(
          `${INVOICE}_lines_archive`,
          await w.onRecord(`${INVOICE}_lines`, line.recordId),
        ),
        'succeeded',
      );
  assert.equal(
    await w.tried(`${INVOICE}_archive`, await w.onRecord(INVOICE, invoice)),
    'succeeded',
  );
  const after = await morning();
  assert.match(
    after,
    /not prepared\. Its draft invoice was removed, and it was not billed again since\./u,
  );
  assert.deepEqual(await p3.amounts(), []);
  await h.billed(p3, ['330.00']);
}

/** S43 a customer who has ended, or who may buy but not hire. */
export async function notAllowed({ w }: Rhythm) {
  for (const [box, says] of [
    ['no_longer_active', /This customer is no longer active\./u],
    ['buys_only', /This customer may buy but not hire\./u],
  ] as const) {
    const customer = await w.party(`Cedar ${box}`);
    const setBox = async (value: boolean) =>
      w.press('party_update', {
        ...(await w.onRecord('party', customer)),
        patch: { [field(`custom_party_${box}`)]: value },
      });
    await setBox(true);
    // Writing a quote is still possible.
    const quote = await w.create(
      EVERY28.local,
      {
        name: 'Quote',
        currency: 'CAD',
        starts_at: when('2027-06-01T09:00'),
        ends_at: when('2027-06-04T09:00'),
      },
      { customer },
    );
    const agree = async () =>
      w.tried(
        `${EVERY28.local}_action_agree`,
        await w.onRecord(EVERY28.local, quote),
      );
    assert.match(await agree(), says);
    assert.equal(await w.state(EVERY28.local, quote), 'draft');
    await setBox(false);
    assert.equal(await agree(), 'succeeded');
  }
}
