// postgres-suite: postgres-910 (estimate 201 s)
/**
 * LOOKUP-KEEP-1 on PostgreSQL: two companies keep mark-ups of their own; and a
 * price made of what an item costs, or of a customer's agreed price, is shown
 * to nobody who may not see those: not by a read, a save or a page.
 *
 * Jobs, customers and parts are a test case only (rule 17).
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import test from 'node:test';

import { startComposedApplication } from '../../apps/api/src/composition-root.js';
import { COMPANY } from '../agent/agent-world.js';
import { rolesOf } from '../helpers/item-cost-people.js';
import { words } from '../helpers/proof-world.js';
import {
  field,
  HOURLY,
  ITEM_PRICE,
  JOBS,
  MATERIALS,
  PARTS,
} from '../helpers/starting-values-fixture.js';
import { N, openStartingShop } from '../helpers/starting-values-shop.js';
import { SCOPE, type Person } from '../helpers/time-clock-world.js';

let shared: ReturnType<typeof openStartingShop> | undefined;
const shop = () => (shared ??= openStartingShop('starting-rights', false));

test('the mark-ups of one company never price a part of another', async () => {
  const s = await shop();
  const { companyB } = s.w;
  const priced = async (company: string) => {
    const [job, material] = [
      await s.create(JOBS, { name: 'Job' }, {}, company),
      await s.create(MATERIALS, { name: 'Seal', cost: '20.00' }, {}, company),
    ];
    const part = await s.create(
      PARTS,
      { line_number: '1', task: 'Fit', quantity: '1' },
      { parent: job.recordId, material: material.recordId },
      company,
    );
    return Number(
      (await s.read(s.w.ana, PARTS, part.recordId, company)).values[
        field(`${PARTS}_selling_price`)
      ],
    );
  };
  assert.equal(await priced(COMPANY), 32);
  assert.equal(await priced(companyB), 22);
  // Nor does a material of the other company answer.
  const mine = await s.create(JOBS, { name: 'Job' });
  const theirs = await s.create(
    MATERIALS,
    { name: 'Seal', cost: '20.00' },
    {},
    companyB,
  );
  await assert.rejects(
    s.create(
      PARTS,
      { line_number: '1', task: 'Fit', quantity: '1' },
      { parent: mine.recordId, material: theirs.recordId },
    ),
    (error: Error) => !/20|32|22/u.test(error.message),
  );
});

test('a price made of a cost, or of an agreed price, is shown to nobody who may not see those', async () => {
  const s = await shop();
  const { ana, ben } = s.w;
  const [customer, item] = [
    (await s.customer('85.00')).recordId,
    (
      await s.create('item', {
        sku: 'BRG-7',
        name: 'Bearing 7',
        standard_cost_cad: '20.00',
        base_unit: 'EA',
        description: 'Test bearing',
      })
    ).recordId,
  ];
  const job = await s.create(JOBS, { name: 'Job', hours: '2' }, { customer });
  const part = await s.create(
    PARTS,
    { line_number: '1', task: 'Fit', quantity: '1' },
    { parent: job.recordId, item },
  );
  const seen = async (who: Person) => {
    const [j, p] = [
      await s.read(who, JOBS, job.recordId),
      await s.read(who, PARTS, part.recordId),
    ];
    const number = (value: unknown) =>
      value === undefined || value === null ? null : Number(value);
    return {
      price: number(p.values[ITEM_PRICE]),
      total: number(j.values[field(`${JOBS}_items_total`)]),
      dear: number(j.values[field(`${JOBS}_dear_items`)]),
      hourly: number(j.values[HOURLY]),
      labour: number(j.values[field(`${JOBS}_labour`)]),
      text: JSON.stringify([j, p]),
      withheld: [...(j.withheldFieldIds ?? []), ...(p.withheldFieldIds ?? [])],
    };
  };
  const all = await seen(ana);
  assert.deepEqual(
    [all.price, all.total, all.dear, all.hourly, all.labour],
    [32, 32, 1, 85, 170],
  );
  const give = await rolesOf(
    s.w.admin,
    { tenantId: s.w.tenant, environmentId: s.w.environment },
    ben.principal,
  );
  await give({ company: null, without: ['vendor_bill_read'] });
  const noCost = await seen(ben);
  assert.deepEqual(
    [noCost.price, noCost.total, noCost.hourly],
    [null, null, 85],
    'the price tells what the item costs',
  );
  assert.doesNotMatch(noCost.text, /plus 60|"32(?:\.0+)?"|20\.00/u);
  for (const id of [
    ITEM_PRICE,
    `${ITEM_PRICE}_looked_up`,
    `${ITEM_PRICE}_comes_from`,
    field(`${JOBS}_items_total`),
    field(`${JOBS}_dear_items`),
  ])
    assert.ok(noCost.withheld.includes(id), `${id} is not named as withheld`);
  // The person still saves: the price is filled in, and not told.
  const own = await s.create(
    PARTS,
    { line_number: '2', task: 'Fit', quantity: '1' },
    { parent: job.recordId, item },
    COMPANY,
    ben,
  );
  assert.ok(!(ITEM_PRICE in own.readBack.values));
  // Whole amounts only: a record ID may begin with 32.
  assert.doesNotMatch(
    JSON.stringify(own.readBack),
    /plus 60|"32(?:\.0+)?"|32\.00/u,
  );
  assert.equal(
    Number((await s.read(ana, PARTS, own.recordId)).values[ITEM_PRICE]),
    32,
  );

  // The pages, with the history of what was written, say no more.
  const app = await startComposedApplication({
    compiledApplication: s.release,
    databaseUrl: s.w.world.databaseUrl,
    port: 0,
    tenantSlug: 'agent-world',
  });
  try {
    // Starting the demo gives its people their first roles again.
    await give({ company: null, without: ['vendor_bill_read'] });
    const page = async (type: string, id: string, actor: string) =>
      words(
        await (
          await fetch(
            `${app.baseUrl}/?${new URLSearchParams({
              surface: `${N}surface.${type}_detail`,
              record: id,
              [SCOPE(type)]: COMPANY,
            })}`,
            { headers: { cookie: `northstar-demo-actor=${actor}` } },
          )
        ).text(),
      );
    const tells = /32\.00|plus 60|(?<!\d)20\.00/u;
    // The job's page shows its lines, their prices and the total.
    assert.match(await page(JOBS, job.recordId, ana.actor), tells);
    const clerk = await page(JOBS, job.recordId, ben.actor);
    assert.match(clerk, /Item price/u);
    assert.doesNotMatch(clerk, tells);
  } finally {
    await app.close();
  }

  await give({ company: null, without: ['price_list_read'] });
  const noPrice = await seen(ben);
  assert.deepEqual(
    [noPrice.hourly, noPrice.labour, noPrice.price],
    [null, null, 32],
    'the job tells the price agreed with its customer',
  );
  assert.doesNotMatch(noPrice.text, /"(?:85|170)(?:\.0+)?"/u);
  await give({ company: null });
  assert.equal((await seen(ben)).price, 32);
});
