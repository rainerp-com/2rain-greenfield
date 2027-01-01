// postgres-suite: postgres-710 (estimate 120 s)
/**
 * ROLE-LINE-1 on PostgreSQL: a rule that compares a line with a field of the
 * shared record it links to is decided for a person whose role counts in one
 * company and sees that list by a tick. What the person may not see refuses
 * the save in words that say so and tell no value.
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import type { RoleChoice } from '../../packages/canonical-model/src/index.js';
import { firstPartyImmediateEdits } from '../../packages/domain/src/app/immediate-edits.js';
import { OperationsAgentSession } from '../../packages/operations-agent/src/index.js';
import { validationRefusalForOperation } from '../../apps/web/src/validation-refusal.js';
import { plainRefusalSentence } from '../../apps/web/src/plain-refusals.js';
import { NS } from '../agent/agent-world.js';
import {
  ARRIVAL,
  BASE_UNIT,
  BOOK,
  CALL,
  COMPANY,
  GOODS,
  GRADING,
  hiddenPriceRule,
  lineChanges,
  lineWorld,
  saidOf,
  SHIPMENT,
  OFFER,
  ownJobRule,
  PARCEL,
  PLACING,
  PLAN,
  QUOTE,
} from '../helpers/role-line-world.js';
import {
  field,
  hide,
  MACHINE,
  ownJobs,
  PRICE,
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

test('F1: the line of 2 EA is saved with or without the tick “Items”, and a wrong unit is refused with the words of the rule', async () => {
  const w = await world();
  for (const ticks of [['items'], []] as const) {
    await w.benHolds({ company: COMPANY, ticks });
    assert.equal(await w.goods('2', 'EA'), 'succeeded', ticks.join());
    assert.equal(await w.goods('3', 'BOX'), refused(BASE_UNIT));
    assert.equal(await w.goods('0', 'EA'), refused(BASE_UNIT));
  }
});

test('each list the ticks know: its own tick lets its rule read, and no other tick does', async () => {
  const w = await world();
  const named = (said: string) =>
    w.benSaves(OFFER, { name: 'Offer', item_said: said }, { product: w.pump });
  const rows: readonly {
    tick: RoleChoice;
    save: (said: string) => Promise<string>;
    right: string;
    wrong: string;
    sees: string;
  }[] = [
    {
      tick: 'items',
      save: (said) => named(said),
      right: 'Fuel pump',
      wrong: refused('That is not the name of this product.'),
      sees: notSeen('Item name', 'Product'),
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
  const offer = (company: string) =>
    w.benSaves(
      OFFER,
      { name: 'Offer', item_said: 'Fuel pump' },
      { product: w.pump },
      company,
    );
  const kept = notSeen('Item name', 'Product');
  assert.equal(await offer(COMPANY), 'succeeded');
  assert.equal(await offer(w.companyB), kept);
  // A role there that names the read of items holds it in one company, which
  // opens no shared list, so it stands in for no tick either.
  await w.benHolds(
    { company: COMPANY, ticks: ['items'] },
    { company: w.companyB, names: ['item'] },
  );
  assert.equal(await offer(w.companyB), kept);
  await w.benHolds({ company: w.companyB, ticks: ['items'], names: ['item'] });
  assert.equal(await offer(w.companyB), 'succeeded');
});

test('the tick reads no field it does not show: a rule on a field the company added to items is refused in words', async () => {
  const w = await world();
  const offer = (grade: string) =>
    w.benSaves(
      GRADING,
      { name: 'Grading', grade_said: grade },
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
    w.benSaves(QUOTE, { name: 'Quote', at_least: atLeast }, { offer });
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
  const made = (company: string) =>
    w.made(
      OFFER,
      { name: 'Offer', item_said: 'Fuel pump' },
      { product: w.pump },
      w.ana,
      company,
    );
  const home = await made(COMPANY);
  const away = await made(w.companyB);
  await w.benHolds(
    { company: COMPANY, ticks: ['items'] },
    { company: w.companyB },
  );
  const edit = (recordId: string, revision: number, said: string) =>
    saidOf(
      w.invokeAs(w.ben, `${OFFER}_update`, {
        recordId,
        expectedRevision: revision,
        patch: { [field(`${OFFER}_item_said`)]: said },
      }),
    );
  assert.equal(
    await edit(home, 1, 'no such'),
    refused('That is not the name of this product.'),
  );
  assert.equal(await edit(home, 1, 'Fuel pump'), 'succeeded');
  // What the rule does not read may be changed by anybody who may edit.
  assert.equal(
    await saidOf(
      w.invokeAs(w.ben, `${OFFER}_update`, {
        recordId: away,
        expectedRevision: 1,
        patch: { [field(`${OFFER}_name`)]: 'Offer 2' },
      }),
    ),
    'succeeded',
  );
  assert.equal(await edit(away, 2, 'no such'), notSeen('Item name', 'Product'));
});

test('the lines a button makes are judged as if the person had typed them', async () => {
  const w = await world();
  const shipment = async (said: string) => {
    const id = await w.made(SHIPMENT, { name: `Shipment of ${said}` });
    await w.made(
      PARCEL,
      { line_number: '1', item_said: said },
      { parent: id, product: w.pump },
    );
    return id;
  };
  const right = await shipment('Fuel pump');
  const wrong = await shipment('Oil pump');
  const pack = (recordId: string, who = w.ben) =>
    saidOf(
      w.invokeAs(who, 'custom_shipments_packings_generate', {
        recordId,
        expectedRevision: 1,
      }),
    );
  assert.equal(await pack(right, w.ana), 'succeeded', 'who may see everything');
  await w.benHolds({ company: COMPANY, ticks: ['items'] });
  assert.equal(await pack(right), 'succeeded');
  assert.match(await pack(wrong), /That is not the name of this product\./u);
  await w.benHolds({ company: COMPANY, ticks: ['customers'] });
  const kept = await pack(right);
  assert.match(
    kept,
    /This needs “Item name” of the linked “Product”, which you may not see\. Nothing was saved\./u,
  );
  assert.equal(await pack(wrong), kept);
});

test('the page says the sentence beside the field, and an assistant is decided as the person is', async () => {
  const w = await world();
  await w.benHolds({ company: COMPANY });
  const error = await w
    .made(
      OFFER,
      { name: 'Offer', item_said: 'Fuel pump' },
      { product: w.pump },
      w.ben,
    )
    .then(
      () => null,
      (caught: unknown) => caught,
    );
  const words = notSeen('Item name', 'Product').slice(NOT_SEEN.length + 1);
  assert.equal(plainRefusalSentence(error), words);
  await w.run('buyer', async (view) =>
    assert.deepEqual(
      validationRefusalForOperation(
        view,
        `${NS}:operation.${OFFER}_create`,
        error,
      ),
      { fieldAnchors: [field(`${OFFER}_item_said`)], message: words },
    ),
  );

  const byAssistant = async (
    looked: string,
    create: string,
    values: Record<string, string>,
    relations: Record<string, string>,
  ) => {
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
    await session.call('erp_query', {
      queryId: `${NS}:query.${looked}_get`,
      arguments: { recordId: Object.values(relations)[0]! },
    });
    const planned = (
      await session.call('erp_plan', {
        intents: [{ operationId: `${create}_create`, values, relations }],
      })
    ).content as { planId?: string };
    assert.ok(planned.planId, JSON.stringify(planned));
    return JSON.stringify(
      (
        await session.call('erp_execute', {
          planId: planned.planId,
          executionIdempotencyKey: randomUUID(),
        })
      ).content,
    );
  };
  await w.benHolds({ company: COMPANY, ticks: ['items'] });
  const offer = (said: string) =>
    byAssistant(
      'item',
      OFFER,
      { name: 'Offer', item_said: said },
      { product: w.pump },
    );
  assert.match(await offer('Fuel pump'), /"outcome":"succeeded"/u);
  assert.match(
    await offer('no such'),
    /That is not the name of this product\./u,
  );
  const priced = await w.made(OFFER, { name: 'Priced' }, { product: w.pump });
  await w.benHolds({ company: COMPANY, ticks: ['items'], costs: false });
  assert.ok(
    (
      await byAssistant(
        OFFER,
        QUOTE,
        { name: 'Quote', at_least: '50' },
        { offer: priced },
      )
    ).includes(
      'This needs “Price” of the linked “Offer”, which you may not see.',
    ),
  );
});
