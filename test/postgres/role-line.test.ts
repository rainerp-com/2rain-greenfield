// postgres-suite: postgres-900 (estimate 120 s)
/**
 * ROLE-LINE-1 on PostgreSQL: a rule that compares a line with a field of the
 * shared record it links to is decided for a person whose role counts in one
 * company and sees that list by a tick. What the person may not see refuses
 * the save in words that say so and tell no value.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import type { RoleChoice } from '../../packages/canonical-model/src/index.js';
import { firstPartyImmediateEdits } from '../../packages/domain/src/app/immediate-edits.js';
import { OperationsAgentSession } from '../../packages/operations-agent/src/index.js';
import { plainRefusalSentence } from '../../apps/web/src/plain-refusals.js';
import { NS } from '../agent/agent-world.js';
import {
  ARRIVAL,
  BASE_UNIT,
  BOOK,
  CALL,
  COMPANY,
  GOODS,
  hiddenPriceRule,
  lineChanges,
  lineWorld,
  OFFER,
  ownJobRule,
  PLACING,
  PLAN,
} from '../helpers/role-line-world.js';
import {
  field,
  hide,
  MACHINE,
  ownJobs,
  PRICE,
  relation,
  shop,
} from '../helpers/role-reads-fixture.js';

const NOT_SEEN = 'MODULE_VALIDATION_OPERAND_UNREADABLE';
const notSeen = (what: string, of: string) =>
  `${NOT_SEEN} This needs “${what}” of the linked “${of}”, which you may not see. Nothing was saved. Ask somebody who may see it.`;
const refused = (words: string) => `MODULE_VALIDATION_REFUSED ${words}`;

let shared: ReturnType<typeof opened> | undefined;
const world = () => (shared ??= opened());
async function opened() {
  const w = await lineWorld('role-line');
  const customer = await w.sharedOne('party', {
    party_name: 'Ruben Oak',
    party_number: 'C-41',
  });
  const shelf = await w.sharedOne('location', {
    location_code: 'S-9',
    location_name: 'Shelf nine',
    location_type: `${NS}:option.warehouse`,
  });
  const book = await w.sharedOne(BOOK, {
    [`${BOOK}_name`]: 'Winter',
    [`${BOOK}_code`]: 'W-3',
  });
  const arrivals = new Map<string, string>();
  for (const company of [COMPANY, w.companyB])
    arrivals.set(
      company,
      await w.made(ARRIVAL, { name: 'Pumps' }, {}, w.ana, company),
    );
  let number = 0;
  /** The line of F1: so many of the pump, in this unit. */
  const goods = (received: string, unit: string, company = COMPANY) =>
    w.benSaves(
      GOODS,
      { line_number: String(++number), received, unit },
      { parent: arrivals.get(company)!, product: w.pump },
      company,
    );
  return { ...w, customer, shelf, book, arrivals, goods };
}

test('F1: with the tick “Items” the line of 2 EA is saved, and a wrong unit is refused with the words of the rule', async () => {
  const w = await world();
  await w.benHolds({ company: COMPANY, ticks: ['items'] });
  assert.equal(await w.goods('2', 'EA'), 'succeeded');
  assert.equal(await w.goods('3', 'BOX'), refused(BASE_UNIT));
  assert.equal(await w.goods('0', 'EA'), refused(BASE_UNIT));
});

test('without the tick the save is refused, and the words say why and tell no value', async () => {
  const w = await world();
  await w.benHolds({ company: COMPANY, ticks: ['customers', 'locations'] });
  const right = await w.goods('2', 'EA');
  assert.equal(right, notSeen('Base unit', 'Product'));
  // Right and wrong, and a half of the rule that is false by itself, read
  // the same: nothing can be found out by trying.
  assert.equal(await w.goods('2', 'BOX'), right);
  assert.equal(await w.goods('0', 'EA'), right);
});

test('each list the ticks know: its own tick lets its rule read, and no other tick does', async () => {
  const w = await world();
  const rows: readonly {
    tick: RoleChoice;
    save: (said: string) => Promise<string>;
    right: string;
    wrong: string;
    sees: string;
  }[] = [
    {
      tick: 'items',
      save: (said) => w.goods('1', said),
      right: 'EA',
      wrong: refused(BASE_UNIT),
      sees: notSeen('Base unit', 'Product'),
    },
    {
      tick: 'customers',
      save: (said) =>
        w.benSaves(
          CALL,
          { name: 'Call', name_said: said },
          { customer: w.customer },
        ),
      right: 'Ruben Oak',
      wrong: refused('That is not the name of this customer.'),
      sees: notSeen('Party name', 'Customer'),
    },
    {
      tick: 'locations',
      save: (said) =>
        w.benSaves(
          PLACING,
          { name: 'Placing', name_said: said },
          { place: w.shelf },
        ),
      right: 'Shelf nine',
      wrong: refused('That is not the name of this place.'),
      sees: notSeen('Location name', 'Place'),
    },
  ];
  for (const { tick } of rows) {
    await w.benHolds({ company: COMPANY, ticks: [tick] });
    for (const row of rows) {
      const own = row.tick === tick;
      assert.equal(
        await row.save(row.right),
        own ? 'succeeded' : row.sees,
        `${row.tick} with the tick ${tick}`,
      );
      assert.equal(await row.save('no such'), own ? row.wrong : row.sees);
    }
  }
});

test('a tick in one company reads nothing for a record of the other', async () => {
  const w = await world();
  await w.benHolds(
    { company: COMPANY, ticks: ['items'] },
    { company: w.companyB },
  );
  assert.equal(await w.goods('2', 'EA'), 'succeeded');
  assert.equal(
    await w.goods('2', 'EA', w.companyB),
    notSeen('Base unit', 'Product'),
  );
  // A role there that names the read of items holds it in one company, which
  // opens no shared list, so it stands in for no tick either.
  await w.benHolds(
    { company: COMPANY, ticks: ['items'] },
    { company: w.companyB, names: ['item'] },
  );
  assert.equal(
    await w.goods('2', 'EA', w.companyB),
    notSeen('Base unit', 'Product'),
  );
  await w.benHolds({ company: w.companyB, ticks: ['items'], names: ['item'] });
  assert.equal(await w.goods('2', 'EA', w.companyB), 'succeeded');
});

test('the tick reads no field it does not show: a rule on a field the company added to items is refused in words', async () => {
  const w = await world();
  const offer = (grade: string) =>
    w.benSaves(
      OFFER,
      { name: 'Offer', grade_said: grade },
      { product: w.pump },
    );
  await w.benHolds({ company: COMPANY, ticks: ['items'] });
  const right = await offer('A2');
  assert.equal(right, notSeen('Grade', 'Product'));
  assert.equal(await offer('B1'), right);
  // Who may read items whole, in every company, is judged by the rule.
  await w.benHolds({ company: null, names: ['item'] });
  assert.equal(await offer('A2'), 'succeeded');
  assert.equal(
    await offer('B1'),
    refused('That is not the grade of this product.'),
  );
});

test('a field that is withheld from the role is not read for its rule', async () => {
  const w = await world();
  // The offer starts at what the pump costs: 52.00.
  const offer = await w.made(OFFER, { name: 'Offer' }, { product: w.pump });
  const plan = (atLeast: string) =>
    w.benSaves(PLAN, { name: 'Plan', at_least: atLeast }, { offer });
  const both = [{ company: null, names: ['item', BOOK] }] as const;
  await w.benHolds(...both);
  assert.equal(await plan('50'), 'succeeded');
  assert.equal(await plan('60'), refused('The offer is lower than that.'));
  // The same role without the right to read what things cost.
  await w.benHolds(...both.map((one) => ({ ...one, costs: false })));
  const right = await plan('50');
  assert.equal(right, notSeen('Price', 'Offer'));
  assert.equal(await plan('60'), right);
});

test('a rule that reads a hidden field, or a record type kept to one’s own, goes live beside neither', () => {
  for (const [rule, kept] of [
    [hiddenPriceRule, hide(MACHINE, PRICE)],
    [ownJobRule, ownJobs],
  ] as const)
    for (const order of [
      [rule, kept],
      [kept, rule],
    ])
      assert.match(
        String(shop(lineChanges[0], ...order).said),
        /a check made when a record is saved/u,
      );
});

test('a shared list no tick knows is refused in words', async () => {
  const w = await world();
  await w.benHolds({
    company: COMPANY,
    ticks: ['items', 'customers', 'locations'],
  });
  assert.equal(
    await w.benSaves(
      PLAN,
      { name: 'Plan', code_said: 'W-3' },
      { price_book: w.book },
    ),
    notSeen('Code', 'Price book'),
  );
});

test('an edit is decided the same way, in the company of the record', async () => {
  const w = await world();
  const made = async (company: string) =>
    w.made(
      GOODS,
      { line_number: '900', received: '2', unit: 'EA' },
      { parent: w.arrivals.get(company)!, product: w.pump },
      w.ana,
      company,
    );
  const home = await made(COMPANY);
  const away = await made(w.companyB);
  await w.benHolds(
    { company: COMPANY, ticks: ['items'] },
    { company: w.companyB },
  );
  let revision = 1;
  const edit = async (recordId: string, unit: string, received: string) => {
    try {
      await w.invokeAs(w.ben, `${GOODS}_update`, {
        recordId,
        expectedRevision: recordId === home ? revision : 1,
        patch: {
          [field(`${GOODS}_unit`)]: unit,
          [field(`${GOODS}_received`)]: received,
        },
      });
      revision += 1;
      return 'succeeded';
    } catch (error) {
      const { code, message } = error as { code?: string; message: string };
      return `${String(code)} ${message}`;
    }
  };
  assert.equal(await edit(home, 'EA', '3'), 'succeeded');
  assert.equal(await edit(home, 'BOX', '3'), refused(BASE_UNIT));
  assert.equal(await edit(away, 'EA', '3'), notSeen('Base unit', 'Product'));
});

test('the page says the sentence, and the assistant is decided as the person is', async () => {
  const w = await world();
  const line = (unit: string) => ({
    recordId: randomUUID(),
    legalEntityId: COMPANY,
    values: {
      [field(`${GOODS}_line_number`)]: String(700 + Math.random() * 99).slice(
        0,
        3,
      ),
      [field(`${GOODS}_received`)]: '2',
      [field(`${GOODS}_unit`)]: unit,
    },
    relations: {
      [relation(`${GOODS}_parent`)]: w.arrivals.get(COMPANY)!,
      [relation(`${GOODS}_product`)]: w.pump,
    },
  });
  const byAssistant = async (unit: string) => {
    const session = new OperationsAgentSession({
      immediateEdits: firstPartyImmediateEdits(),
      runtime: w.world.runtime,
      personHeaders: { cookie: 'northstar-demo-actor=buyer' },
      companyId: COMPANY,
      businessCalendar: {
        timeZone: 'America/New_York',
        businessDayBoundary: '00:00',
      },
      autoApproveReversible: true,
      approve: async () => true,
    });
    const { recordId, values, relations } = line(unit);
    return JSON.stringify(
      await session.call('erp_plan', {
        intents: [
          {
            operationId: `${NS}:operation.${GOODS}_create`,
            target: recordId,
            input: { recordId, legalEntityId: COMPANY, values, relations },
          },
        ],
      }),
    );
  };
  await w.benHolds({ company: COMPANY });
  const error = await w.invokeAs(w.ben, `${GOODS}_create`, line('EA')).then(
    () => null,
    (caught: unknown) => caught,
  );
  assert.equal(
    `${NOT_SEEN} ${String(plainRefusalSentence(error))}`,
    notSeen('Base unit', 'Product'),
  );
  const kept = await byAssistant('EA');
  assert.match(kept, /which you may not see/u);
  await w.benHolds({ company: COMPANY, ticks: ['items'] });
  assert.doesNotMatch(await byAssistant('EA'), /may not see|UNREADABLE/u);
  assert.match(
    await byAssistant('BOX'),
    /MODULE_VALIDATION_REFUSED|positive quantity/u,
  );
});
