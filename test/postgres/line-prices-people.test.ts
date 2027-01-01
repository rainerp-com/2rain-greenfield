// postgres-suite: postgres-693 (estimate 85 s)
/**
 * PRICE-LIST-ANY-1 on PostgreSQL, with people and companies: two companies
 * with supplier prices of the same name; a list and a line saved at once;
 * another customer on a saved order; 2,000 prices and an order of 100 lines.
 *
 * Orders and buying are a test case only (rule 17).
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';
import { customPermissionBindings } from '../../packages/customization/src/apply.js';
import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { COMPANY } from '../agent/agent-world.js';
import { nextPlatformRelease } from '../helpers/application-before-stock-count-workflow.js';
import {
  BUY_LINES,
  BUYS,
  entity,
  field,
  LINES,
  ORDERS,
  PRICE_RULES,
  PRICE_SETUP,
  relation,
  SUPPLIER_PRICES,
} from '../helpers/line-prices-fixture.js';
import { typed } from '../helpers/starting-values-world.js';
import { composeSteps } from '../helpers/three-in-one-setup.js';
import { SCOPE, timeWorld } from '../helpers/time-clock-world.js';

type Json = Record<string, unknown>;
const N = 'northstar.app:';
const SET = `${ORDERS}_set_customer`;
const SHARED = [
  'party',
  'item',
  'price_list',
  'price_list_entry',
  'price_list_assignment',
];

/** No change kind writes this action yet: the customer of a saved order. */
function design() {
  const { authored } = composeSteps([...PRICE_SETUP, ...PRICE_RULES]);
  authored.package = (
    JSON.parse(
      readFileSync('apps/web/release/app.authored.json', 'utf8'),
    ) as Json
  ).package;
  const operations = authored.operations as Json[];
  const update = operations.find(
    (one) => one.operationId === `${N}operation.${ORDERS}_update`,
  )!;
  operations.push({
    ...update,
    operationId: `${N}operation.${SET}`,
    label: 'Set the customer',
    confirmation: 'humanRequired',
    effect: {
      ...(update.effect as Json),
      kind: 'setRelationEffect',
      relationId: relation(`${ORDERS}_customer`),
    },
  });
  return nextPlatformRelease(
    readCompiledRelease('apps/web/release/app.compiled'),
    authored,
    customPermissionBindings(authored),
  );
}

async function openShop() {
  const w = await timeWorld('line-prices-people', design());
  const invoke = (operation: string, input: Json, company: string = COMPANY) =>
    w.run(w.ana.actor, (view) => {
      const operationId = `${N}operation.${operation}`;
      const { operationMediation, operationGateway } = w.world.runtime;
      return operationGateway.invoke(
        view,
        {
          schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
          operationId,
          input: input as never,
          idempotencyKey: randomUUID(),
          confirmationGrant:
            operation === SET
              ? operationMediation.issueConfirmationGrant(
                  view,
                  operationId,
                  input as never,
                )
              : null,
        },
        operationMediation.issueInvocation(view, 'UI', company),
      );
    });
  const create = async (
    type: string,
    values: Json,
    links: Json = {},
    company: string = COMPANY,
  ) => {
    const recordId = randomUUID();
    const done = await invoke(
      `${type}_create`,
      {
        recordId,
        ...(SHARED.includes(type) ? {} : { legalEntityId: company }),
        values: Object.fromEntries(
          Object.entries(typed(values)).map(([key, value]) => [
            field(`${type}_${key}`),
            value,
          ]),
        ),
        relations: Object.fromEntries(
          Object.entries(links).map(([key, id]) => [
            relation(`${type}_${key}`),
            id,
          ]),
        ),
      },
      company,
    );
    assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
    return recordId;
  };
  const read = async (type: string, id: string, company: string = COMPANY) =>
    (
      await w.run(w.ana.actor, (view) =>
        w.world.runtime.queryGateway.invoke(view, {
          schemaVersion: 'northstar.semantic-query-request/v1',
          queryId: `${N}query.${type}_get`,
          arguments: {
            recordId: id,
            ...(SHARED.includes(type) ? {} : { [SCOPE(type)]: company }),
          },
        } as never),
      )
    ).records[0]!;
  const shown = async (type: string, id: string, company?: string) => {
    const { values } = await read(type, id, company);
    const at = (name: string) => values[field(`${type}_${name}`)] ?? null;
    return [
      at('price') === null ? null : Number(at('price')),
      at('amount') === null ? null : Number(at('amount')),
      at('price_comes_from'),
    ];
  };
  let parties = 0;
  const party = (name: string) =>
    create('party', { number: `P-${String((parties += 1))}`, name });
  const item = (name: string) =>
    create('item', { sku: name, name, base_unit: 'EA', description: name });
  const list = async (
    name: string,
    of: string,
    price: string,
    customers: readonly string[],
  ) => {
    const id = await create('price_list', {
      code: name,
      name,
      currency: 'CAD',
      priority: '10',
      status: `${N}option.price_list_status_active`,
    });
    const entry = await create(
      'price_list_entry',
      { item_id: of, minimum_quantity: '1', unit_price: price },
      { price_list: id },
    );
    for (const party_id of customers)
      await create('price_list_assignment', { party_id }, { price_list: id });
    return { id, entry };
  };
  const order = (customer: string) =>
    create(
      ORDERS,
      { name: 'Order', currency: 'CAD', order_date: '2026-07-02' },
      { customer },
    );
  const line = (of: string, itemId: string, at: number, values: Json = {}) =>
    create(
      LINES,
      { line_number: String(at), quantity: '2', ...values },
      { parent: of, item: itemId },
    );
  const { rows } = await w.admin.query<{ plan: never }>(
    `SELECT north_star_internal.booking_projection(tenant_id, environment_id, release_id, 'storageTargetPayload') AS plan
       FROM platform.active_release_pointers`,
  );
  const plan = rows[0]!.plan as {
    entities: {
      entityId: string;
      physicalTableName: string;
      columns: { canonicalFieldId: string; physicalName: string }[];
    }[];
    relations: {
      relationId: string;
      relationColumn: { physicalName: string };
    }[];
  };
  const table = (type: string) => {
    const found = plan.entities.find((e) => e.entityId === entity(type))!;
    return {
      name: `north_star_module."${found.physicalTableName}"`,
      column: (name: string) =>
        `"${found.columns.find((c) => c.canonicalFieldId === field(`${type}_${name}`))!.physicalName}"`,
      link: (name: string) =>
        `"${plan.relations.find((r) => r.relationId === relation(`${type}_${name}`))!.relationColumn.physicalName}"`,
      all: [
        ...found.columns.map((c) => c.physicalName),
        ...plan.relations
          .filter((r) => r.relationId.startsWith(relation(`${type}_`)))
          .map((r) => r.relationColumn.physicalName),
      ],
    };
  };
  return {
    w,
    invoke,
    create,
    read,
    shown,
    party,
    item,
    list,
    order,
    line,
    table,
  };
}
let opened: ReturnType<typeof openShop> | undefined;
const shop = () => (opened ??= openShop());

test('two companies with supplier prices of the same name', async () => {
  const s = await shop();
  const [supplier, nut] = [await s.party('Both buy here'), await s.item('NUT')];
  const buy = async (company: string, price: string) => {
    await s.create(
      SUPPLIER_PRICES,
      { name: 'Contract', currency: 'CAD', price, from_quantity: '1' },
      { item: nut, supplier },
      company,
    );
    return async () => {
      const order = await s.create(
        BUYS,
        { name: 'Buy', currency: 'CAD', order_date: '2026-07-02' },
        { supplier },
        company,
      );
      const line = await s.create(
        BUY_LINES,
        { line_number: '1', quantity: '10' },
        { parent: order, item: nut },
        company,
      );
      return (await s.shown(BUY_LINES, line, company)).slice(0, 2);
    };
  };
  const ours = await buy(COMPANY, '3');
  const theirs = await buy(s.w.companyB, '7');
  assert.deepEqual(await ours(), [3, 30]);
  assert.deepEqual(await theirs(), [7, 70]);
});

test('the word that keeps typed amounts stays closed in the real sign-in', async () => {
  const s = await shop();
  const closed = async (value: Json) =>
    (
      await s.w.admin.query<{ closed: boolean }>(
        'SELECT north_star_internal.staff_member_closed_part($1::jsonb) AS closed',
        [JSON.stringify({ kind: 'addDerivedValue', value })],
      )
    ).rows[0]!.closed;
  const formula = { kind: 'derived', fieldId: field(`${LINES}_amount`) };
  assert.equal(await closed(formula), false);
  assert.equal(await closed({ ...formula, savedRecords: 'keep' }), true);
});

test('a list and a line saved at once: the price of before or of after', async () => {
  const s = await shop();
  const [customer, nut] = [await s.party('Busy'), await s.item('PIN')];
  const { entry } = await s.list('Busy', nut, '5', [customer]);
  const order = await s.order(customer);
  const prices = s.table('price_list_entry');
  const other = await s.w.admin.connect();
  try {
    await other.query('BEGIN');
    await other.query(
      `UPDATE ${prices.name} SET ${prices.column('unit_price')} = 6 WHERE record_id = $1`,
      [entry],
    );
    // The list is being saved: the line does not wait for it.
    const during = await s.line(order, nut, 1);
    assert.deepEqual((await s.shown(LINES, during)).slice(0, 2), [5, 10]);
    await other.query('COMMIT');
    const after = await s.line(order, nut, 2);
    assert.deepEqual((await s.shown(LINES, after)).slice(0, 2), [6, 12]);
    assert.deepEqual((await s.shown(LINES, during)).slice(0, 2), [5, 10]);
  } finally {
    other.release();
  }
});

test('another customer: the lines ask again, a typed price stays', async () => {
  const s = await shop();
  const nut = await s.item('CLIP');
  const [first, second] = [await s.party('First'), await s.party('Second')];
  await s.list('For first', nut, '4', [first]);
  await s.list('For second', nut, '3', [second]);
  const order = await s.order(first);
  const lines = [
    await s.line(order, nut, 1),
    await s.line(order, nut, 2, { price: '3.75' }),
  ];
  assert.deepEqual((await s.shown(LINES, lines[0]!)).slice(0, 2), [4, 8]);
  const done = await s.invoke(SET, {
    recordId: order,
    expectedRevision: (await s.read(ORDERS, order)).revision,
    target: second,
  });
  assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
  assert.deepEqual(await s.shown(LINES, lines[0]!), [
    3,
    6,
    'Price list “For second”',
  ]);
  assert.deepEqual(await s.shown(LINES, lines[1]!), [
    3.75,
    7.5,
    'Typed over: Price list “For second”',
  ]);
  // A line somebody else holds refuses it by name; nothing is half done.
  const held = await s.w.admin.connect();
  try {
    await held.query('BEGIN');
    await held.query(
      `SELECT 1 FROM ${s.table(LINES).name} WHERE record_id = $1 FOR UPDATE`,
      [lines[0]],
    );
    const refused = await s
      .invoke(SET, {
        recordId: order,
        expectedRevision: (await s.read(ORDERS, order)).revision,
        target: first,
      })
      .then(
        (one) => JSON.stringify(one),
        (error: Error & { code?: string }) => String(error.code),
      );
    assert.match(refused, /BUSY|RETRY|CONFLICT|UNAVAILABLE/iu);
  } finally {
    await held.query('ROLLBACK');
    held.release();
  }
  assert.deepEqual((await s.shown(LINES, lines[0]!)).slice(0, 2), [3, 6]);
});

test('another customer with two equal prices: refused, nothing half done', async () => {
  const s = await shop();
  const [easy, twice] = [await s.item('EASY'), await s.item('TWICE')];
  const [first, second] = [await s.party('One'), await s.party('Two')];
  for (const [name, of, price, whose] of [
    ['E1', easy, '4', first],
    ['E2', easy, '3', second],
    ['T1', twice, '6', first],
    ['T2', twice, '5', second],
  ] as const)
    await s.list(name, of, price, [whose]);
  // A second list for the same customer, as an older design could leave it.
  const { id } = await s.list('T3', twice, '7', []);
  const assigned = s.table('price_list_assignment');
  await s.w.admin.query(
    `INSERT INTO ${assigned.name} (tenant_id, environment_id, record_id, ${assigned.column('party_id')}, ${assigned.link('price_list')})
     SELECT tenant_id, environment_id, gen_random_uuid(), $1, $2::uuid FROM ${assigned.name}
      WHERE environment_id IN (SELECT id FROM platform.environments WHERE trial_of IS NULL) LIMIT 1`,
    [second, id],
  );
  const order = await s.order(first);
  // Lines are taken in the order of their ids: one with a new price stands
  // before the one that has two, so the refusal comes after a price was found.
  const refusedLine = await s.line(order, twice, 1);
  let found = await s.line(order, easy, 2);
  for (let at = 3; found > refusedLine; at += 1)
    found = await s.line(order, easy, at);
  const lines = [found, refusedLine];
  const said = await s
    .invoke(SET, {
      recordId: order,
      expectedRevision: (await s.read(ORDERS, order)).revision,
      target: second,
    })
    .then(
      (one) =>
        one.outcome === 'succeeded' ? 'succeeded' : JSON.stringify(one),
      (error: Error) => error.message,
    );
  assert.match(said, /equally close/u);
  assert.deepEqual(
    [
      (await s.shown(LINES, lines[0]!))[0],
      (await s.shown(LINES, lines[1]!))[0],
    ],
    [4, 6],
  );
});

test('2,000 prices and an order of 100 lines', async () => {
  const s = await shop();
  const [customer, washer] = [await s.party('Large'), await s.item('WASHER')];
  const { id, entry } = await s.list('Large', washer, '1', [customer]);
  const prices = s.table('price_list_entry');
  const others = prices.all.filter(
    (one) =>
      ![prices.column('item_id'), prices.column('unit_price')].includes(
        `"${one}"`,
      ),
  );
  const { rowCount } = await s.w.admin.query(
    `INSERT INTO ${prices.name} (tenant_id, environment_id, record_id, ${others.map((one) => `"${one}"`).join(', ')}, ${prices.column('item_id')}, ${prices.column('unit_price')})
     SELECT tenant_id, environment_id, gen_random_uuid(), ${others.map((one) => `"${one}"`).join(', ')}, gen_random_uuid()::text, 2
       FROM ${prices.name}, generate_series(1, 1999) WHERE record_id = $1`,
    [entry],
  );
  assert.equal(rowCount, 1999);
  await s.w.admin.query(`ANALYZE ${prices.name}`);
  assert.ok(id);
  const order = await s.order(customer);
  const lines: string[] = [];
  const started = performance.now();
  for (let at = 1; at <= 100; at += 1)
    lines.push(await s.line(order, washer, at));
  const each = (performance.now() - started) / 100;
  assert.deepEqual((await s.shown(LINES, lines[99]!)).slice(0, 2), [1, 2]);
  // Half a second for a line would make a person wait; measured far below.
  assert.ok(each < 500, `a line takes ${each.toFixed(0)} ms`);
  // Another customer on the whole order.
  const other = await s.party('Larger');
  await s.list('Larger', washer, '3', [other]);
  const before = performance.now();
  const done = await s.invoke(SET, {
    recordId: order,
    expectedRevision: (await s.read(ORDERS, order)).revision,
    target: other,
  });
  const all = performance.now() - before;
  assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
  for (const id of [lines[0]!, lines[99]!])
    assert.deepEqual((await s.shown(LINES, id)).slice(0, 2), [3, 6]);
  assert.ok(all < 20_000, `100 lines ask again in ${all.toFixed(0)} ms`);
  console.log(
    `# among 2,000 prices a line takes ${each.toFixed(0)} ms, another customer on 100 lines ${all.toFixed(0)} ms`,
  );
});
