// postgres-suite: postgres-702 (estimate 89 s)
/**
 * BATCH-277: PRICE-LIST-ANY-1 and LINK-START-1 on one record. The price list
 * decides the price and the item fills in the words; another item changes both,
 * and what a person typed stays. An order whose customer started from its place
 * takes that customer's prices, and follows when the place is changed.
 *
 * Orders and what is asked for are a test case only (rule 17). Exact amounts throughout.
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
  cad,
  changeSet,
  entity,
  field,
  LINES,
  ORDERS,
  PARTS,
  PRICE_RULES,
  PRICE_SETUP,
  relation,
  REPAIRS,
  worksOut,
} from '../helpers/line-prices-fixture.js';
import { typed } from '../helpers/starting-values-world.js';
import { composeSteps } from '../helpers/three-in-one-setup.js';
import { SCOPE, timeWorld } from '../helpers/time-clock-world.js';

type Json = Record<string, unknown>;
const N = 'northstar.app:';
const PLACES = 'custom_places';
/** One thing asked for, on a record of its own: only such a record's item may
 * be changed later. */
const ASKED = 'custom_asked';
/** No change kind writes these actions yet: a link of a saved record. */
const SETS = [
  [ASKED, 'item'],
  [ASKED, 'place'],
  [ORDERS, 'place'],
  [REPAIRS, 'place'],
] as const;
const SHARED = [
  'party',
  'item',
  'price_list',
  'price_list_entry',
  'price_list_assignment',
];

const link = (from: string, to: string, label: string) => ({
  kind: 'addLink',
  entity: entity(from),
  target: entity(to),
  label,
  required: false,
});
/** The owner's own check: no part dearer than its highest price. */
const [PRICE, HIGHEST] = ['price', 'highest_price'].map((name) => ({
  schemaVersion: 'v6',
  kind: 'field',
  fieldId: field(`${PARTS}_${name}`),
  select: 'value',
}));
const noLineAbove = {
  kind: 'addValidation',
  rule: {
    kind: 'validationRule',
    schemaVersion: 'v6',
    ruleId: `${N}rule.custom_highest_price`,
    targetId: entity(PARTS),
    boundOperationIds: ['create', 'update'].map(
      (one) => `${N}operation.${PARTS}_${one}`,
    ),
    trigger: { kind: 'afterDefaultsOrChangedFields', schemaVersion: 'v6' },
    absence: { kind: 'validationThreeValued', schemaVersion: 'v6' },
    effect: 'refuse',
    existingRecords: 'grandfather',
    message: 'The price is above the highest price.',
    fieldAnchors: [PRICE!.fieldId],
    predicate: {
      kind: 'comparison',
      schemaVersion: 'v6',
      operator: 'lessThanOrEqual',
      left: PRICE,
      right: HIGHEST,
    },
  },
};
const STEPS = [
  {
    kind: 'addField',
    entity: entity(PARTS),
    field: { ...cad('Highest price'), required: false },
  },
  noLineAbove,
  changeSet([
    {
      kind: 'addRecordType',
      label: 'Places',
      companyOwnership: 'entityOwned',
      fields: [
        { label: 'Name', type: 'text', required: true },
        { label: 'Usual quantity', type: 'decimal', scale: 2 },
      ],
    },
    {
      kind: 'addRecordType',
      label: 'Asked',
      companyOwnership: 'entityOwned',
      fields: [
        { label: 'Name', type: 'text', required: true },
        { label: 'Quantity', type: 'decimal', scale: 2 },
        cad('Price'),
        cad('Amount'),
        { label: 'What', type: 'text' },
      ],
    },
    link(PLACES, 'party', 'Customer'),
    link(PLACES, 'item', 'Usual item'),
    link(ASKED, PLACES, 'Place'),
    link(ORDERS, PLACES, 'Place'),
    link(REPAIRS, PLACES, 'Place'),
    link(ASKED, 'party', 'Customer'),
    link(ASKED, 'item', 'Item'),
  ]),
  worksOut(ASKED),
  changeSet([
    {
      kind: 'declareStartingValue',
      entity: entity(ASKED),
      fieldId: field(`${ASKED}_price`),
      from: `priceLists ${relation(`${ASKED}_item`)}`,
      quantityField: field(`${ASKED}_quantity`),
      whose: relation(`${ASKED}_customer`),
      day: 'today',
    },
    {
      kind: 'declareStartingValue',
      entity: entity(ASKED),
      fieldId: field(`${ASKED}_quantity`),
      from: `${relation(`${ASKED}_place`)} ${field(`${PLACES}_usual_quantity`)}`,
    },
    {
      kind: 'declareStartingValue',
      entity: entity(ASKED),
      fieldId: field(`${ASKED}_what`),
      from: `${relation(`${ASKED}_item`)} ${field('item_name')}`,
    },
    {
      kind: 'declareStartingValue',
      entity: entity(ASKED),
      fieldId: relation(`${ASKED}_item`),
      from: `${relation(`${ASKED}_place`)} ${relation(`${PLACES}_usual_item`)}`,
    },
    ...[ORDERS, REPAIRS].map((type) => ({
      kind: 'declareStartingValue',
      entity: entity(type),
      fieldId: relation(`${type}_customer`),
      from: `${relation(`${type}_place`)} ${relation(`${PLACES}_customer`)}`,
    })),
  ]),
].map((patch, at) => ({ name: `More ${String(at)}`, draft: () => patch }));

function design() {
  const { authored } = composeSteps([...PRICE_SETUP, ...PRICE_RULES, ...STEPS]);
  authored.package = (
    JSON.parse(
      readFileSync('apps/web/release/app.authored.json', 'utf8'),
    ) as Json
  ).package;
  const operations = authored.operations as Json[];
  for (const [type, link] of SETS) {
    const update = operations.find(
      (one) => one.operationId === `${N}operation.${type}_update`,
    )!;
    operations.push({
      ...update,
      operationId: `${N}operation.${type}_set_${link}`,
      label: `Set the ${link}`,
      confirmation: 'humanRequired',
      effect: {
        ...(update.effect as Json),
        kind: 'setRelationEffect',
        relationId: relation(`${type}_${link}`),
      },
    });
  }
  return nextPlatformRelease(
    readCompiledRelease('apps/web/release/app.compiled'),
    authored,
    customPermissionBindings(authored),
  );
}

test(
  'BATCH-277: the list decides the price, the item fills in the rest',
  { timeout: 900_000 },
  async (t) => {
    const w = await timeWorld('batch-277-item-fills', design());
    const tried = (operation: string, input: Json) =>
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
            confirmationGrant: operation.includes('_set_')
              ? operationMediation.issueConfirmationGrant(
                  view,
                  operationId,
                  input as never,
                )
              : null,
          },
          operationMediation.issueInvocation(view, 'UI', COMPANY),
        );
      });
    const invoke = async (operation: string, input: Json) => {
      const done = await tried(operation, input);
      assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
    };
    const create = async (type: string, values: Json, links: Json = {}) => {
      const recordId = randomUUID();
      const keyed = (from: Json, id: (local: string) => string) =>
        Object.fromEntries(
          Object.entries(from).map(([key, value]) => [
            id(`${type}_${key}`),
            value,
          ]),
        );
      await invoke(`${type}_create`, {
        recordId,
        ...(SHARED.includes(type) ? {} : { legalEntityId: COMPANY }),
        values: keyed(typed(values), field),
        relations: keyed(links, relation),
      });
      return recordId;
    };
    const read = async (type: string, id: string) =>
      (
        await w.run(w.ana.actor, (view) =>
          w.world.runtime.queryGateway.invoke(view, {
            schemaVersion: 'northstar.semantic-query-request/v1',
            queryId: `${N}query.${type}_get`,
            arguments: { recordId: id, [SCOPE(type)]: COMPANY },
          } as never),
        )
      ).records[0]!;
    const relink = async (
      type: string,
      id: string,
      link: string,
      target: string,
    ) =>
      invoke(`${type}_set_${link}`, {
        recordId: id,
        expectedRevision: (await read(type, id)).revision,
        target,
      });
    /** Why it is refused. */
    const refused = (operation: string, input: Json) =>
      tried(operation, input).then(
        (done) => {
          assert.notEqual(done.outcome, 'succeeded');
          return JSON.stringify(done);
        },
        (error: Error) => error.message,
      );
    /** Price, amount, where the price is from; the words, and from where. */
    const shown = async (id: string, type: string = ASKED) => {
      const { values } = await read(type, id);
      const at = (name: string) => values[field(`${type}_${name}`)] ?? null;
      const cents = (name: string) =>
        at(name) === null ? null : Number(at(name)).toFixed(2);
      return [
        cents('price'),
        cents('amount'),
        at('price_comes_from'),
        at('what'),
        at('what_comes_from'),
      ];
    };
    let made = 0;
    const party = (name: string) =>
      create('party', { number: `P-${String((made += 1))}`, name });
    const item = (name: string) =>
      create('item', { sku: name, name, base_unit: 'EA' });
    const lists = new Map<string, string>();
    const list = async (
      name: string,
      customer: string | null,
      prices: readonly (readonly [string, string])[],
    ) => {
      const id = await create('price_list', {
        code: name,
        name,
        currency: 'CAD',
        priority: '10',
        status: `${N}option.price_list_status_active`,
      });
      lists.set(name, id);
      for (const [of, price] of prices)
        await create(
          'price_list_entry',
          { item_id: of, minimum_quantity: '1', unit_price: price },
          { price_list: id },
        );
      if (customer)
        await create(
          'price_list_assignment',
          { party_id: customer },
          { price_list: id },
        );
    };
    /** A second list of the same rank for a customer, which no page makes. */
    const alsoFor = async (listId: string, customer: string) => {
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
      const of = plan.entities.find(
        (one) => one.entityId === entity('price_list_assignment'),
      )!;
      const party_ = of.columns.find(
        (one) =>
          one.canonicalFieldId === field('price_list_assignment_party_id'),
      )!.physicalName;
      const list_ = plan.relations.find(
        (one) =>
          one.relationId === relation('price_list_assignment_price_list'),
      )!.relationColumn.physicalName;
      const { rowCount } = await w.admin.query(
        `INSERT INTO north_star_module."${of.physicalTableName}" (tenant_id, environment_id, record_id, "${party_}", "${list_}")
         SELECT tenant_id, environment_id, gen_random_uuid(), $1, $2::uuid
           FROM north_star_module."${of.physicalTableName}"
          WHERE environment_id IN (SELECT id FROM platform.environments WHERE trial_of IS NULL) LIMIT 1`,
        [customer, listId],
      );
      assert.equal(rowCount, 1);
    };
    const line = (order: string, of: string, values: Json) =>
      create(
        LINES,
        { line_number: String((made += 1)), ...values },
        { parent: order, item: of },
      );
    /** A part of a repair. */
    const part = (repair: string, of: string, values: Json) =>
      create(
        PARTS,
        { line_number: String((made += 1)), ...values },
        { parent: repair, part: of },
      );
    try {
      const [oak, elm] = [await party('Oak'), await party('Elm')];
      const [bolt, nut] = [await item('Bolt'), await item('Nut')];
      await list('A', oak, [
        [bolt, '10'],
        [nut, '4'],
      ]);
      await list('B', elm, [[bolt, '8.5']]);
      const day = { order_date: '2026-07-02' };
      const orderOf = (links: Json) =>
        create(ORDERS, { name: 'Order', currency: 'CAD', ...day }, links);
      const asked = (of: string, values: Json) =>
        create(
          ASKED,
          { name: 'Asked', ...values },
          { customer: oak, item: of },
        );

      await t.test('another item changes the price and the words', async () => {
        const id = await asked(bolt, { quantity: '2' });
        assert.deepEqual(await shown(id), [
          '10.00',
          '20.00',
          'Price list “A”',
          'Bolt',
          'Item name of Item',
        ]);
        await relink(ASKED, id, 'item', nut);
        assert.deepEqual(await shown(id), [
          '4.00',
          '8.00',
          'Price list “A”',
          'Nut',
          'Item name of Item',
        ]);
      });

      await t.test('a typed price stays, and the words follow', async () => {
        const id = await asked(bolt, { quantity: '2', price: '7.5' });
        await relink(ASKED, id, 'item', nut);
        const [price, amount, , what, from] = await shown(id);
        assert.deepEqual(
          [price, amount, what, from],
          ['7.50', '15.00', 'Nut', 'Item name of Item'],
        );
      });

      await t.test('typed words stay, and the price follows', async () => {
        const id = await asked(bolt, {
          quantity: '2',
          what: 'As drawn',
        });
        await relink(ASKED, id, 'item', nut);
        assert.deepEqual((await shown(id)).slice(0, 4), [
          '4.00',
          '8.00',
          'Price list “A”',
          'As drawn',
        ]);
      });

      await t.test(
        'the customer follows the place, and the lines the customer',
        async () => {
          const [north, south] = [
            await create(PLACES, { name: 'North' }, { customer: oak }),
            await create(PLACES, { name: 'South' }, { customer: elm }),
          ];
          const placed = await orderOf({ place: north });
          const open = await line(placed, bolt, { quantity: '2' });
          const own = await line(placed, bolt, { quantity: '2', price: '7.5' });
          assert.deepEqual((await shown(open, LINES)).slice(0, 3), [
            '10.00',
            '20.00',
            'Price list “A”',
          ]);
          await relink(ORDERS, placed, 'place', south);
          assert.deepEqual((await shown(open, LINES)).slice(0, 3), [
            '8.50',
            '17.00',
            'Price list “B”',
          ]);
          assert.deepEqual((await shown(own, LINES)).slice(0, 2), [
            '7.50',
            '15.00',
          ]);
        },
      );
      await t.test(
        'the item follows the place, and the price the item',
        async () => {
          const [here, there] = [
            await create(PLACES, { name: 'Here' }, { usual_item: bolt }),
            await create(PLACES, { name: 'There' }, { usual_item: nut }),
          ];
          const id = await create(
            ASKED,
            { name: 'Asked', quantity: '2' },
            { customer: oak, place: here },
          );
          assert.deepEqual((await shown(id)).slice(0, 4), [
            '10.00',
            '20.00',
            'Price list “A”',
            'Bolt',
          ]);
          await relink(ASKED, id, 'place', there);
          assert.deepEqual((await shown(id)).slice(0, 4), [
            '4.00',
            '8.00',
            'Price list “A”',
            'Nut',
          ]);
        },
      );

      const [northFirst, southFirst] = [
        await create(PLACES, { name: 'First' }, { customer: oak }),
        await create(PLACES, { name: 'Second' }, { customer: elm }),
      ];

      await t.test(
        'the quantity starts from the place, before the price is asked: 12 at 9.00',
        async () => {
          const ash = await party('Ash');
          await list('G', ash, [[bolt, '10']]);
          await create(
            'price_list_entry',
            { item_id: bolt, minimum_quantity: '10', unit_price: '9' },
            { price_list: lists.get('G')! },
          );
          const [dozen, pair] = [
            await create(
              PLACES,
              { name: 'Dozen', usual_quantity: '12' },
              { usual_item: bolt },
            ),
            await create(
              PLACES,
              { name: 'Pair', usual_quantity: '2' },
              { usual_item: bolt },
            ),
          ];
          const id = await create(
            ASKED,
            { name: 'Asked' },
            { customer: ash, place: dozen },
          );
          assert.deepEqual((await shown(id)).slice(0, 2), ['9.00', '108.00']);
          await relink(ASKED, id, 'place', pair);
          assert.deepEqual((await shown(id)).slice(0, 2), ['10.00', '20.00']);
        },
      );

      await t.test(
        'the check refuses the new price of one line: all keep theirs and say so',
        async () => {
          const placed = await create(
            REPAIRS,
            { name: 'Pump' },
            { place: southFirst },
          );
          const lines = [
            await part(placed, bolt, { quantity: '2' }),
            await part(placed, bolt, { quantity: '2', highest_price: '9' }),
            await part(placed, bolt, { quantity: '4' }),
          ];
          await relink(REPAIRS, placed, 'place', northFirst);
          for (const [at, amount] of ['17.00', '17.00', '34.00'].entries()) {
            const [price, comesTo, note] = await shown(lines[at]!, PARTS);
            assert.deepEqual([price, comesTo], ['8.50', amount]);
            assert.match(
              String(note),
              /Since then: Price list “A”, which makes 10\.00, 1\.50 more than here/u,
            );
          }
          // The customer did change: the next part asks at that one's price.
          const next = await part(placed, bolt, { quantity: '2' });
          assert.deepEqual((await shown(next, PARTS)).slice(0, 2), [
            '10.00',
            '20.00',
          ]);
        },
      );

      // Two lists for one customer that ask as much for 8, as an older design
      // could leave them; for 12 one of them is closer.
      const fir = await party('Fir');
      const pin = await item('Pin');
      await list('C', fir, [[pin, '9']]);
      await list('D', null, [[pin, '9.5']]);
      await alsoFor(lists.get('D')!, fir);
      const twelve = await create(
        'price_list_entry',
        {
          item_id: pin,
          minimum_quantity: '12',
          unit_price: '8',
        },
        { price_list: lists.get('C')! },
      );
      assert.ok(twelve);

      await t.test(
        '12 to 8 pieces with two equal prices is refused: 96.00 stays',
        async () => {
          const order = await orderOf({ customer: fir });
          for (const [type, id] of [
            [LINES, await line(order, pin, { quantity: '12' })],
            [
              ASKED,
              await create(
                ASKED,
                { name: 'Asked', quantity: '12' },
                { customer: fir, item: pin },
              ),
            ],
          ] as const) {
            assert.deepEqual((await shown(id, type)).slice(0, 2), [
              '8.00',
              '96.00',
            ]);
            assert.match(
              await refused(`${type}_update`, {
                recordId: id,
                expectedRevision: (await read(type, id)).revision,
                patch: { [field(`${type}_quantity`)]: '8' },
              }),
              /equally close/u,
            );
            assert.deepEqual((await shown(id, type)).slice(0, 2), [
              '8.00',
              '96.00',
            ]);
          }
        },
      );

      await t.test(
        'a place whose customer has two equal prices is refused whole',
        async () => {
          const [north, west] = [
            await create(PLACES, { name: 'North 2' }, { customer: oak }),
            await create(PLACES, { name: 'West' }, { customer: fir }),
          ];
          await list('E', oak, [[pin, '7']]);
          const placed = await orderOf({ place: north });
          const lines = [
            await line(placed, bolt, { quantity: '2' }),
            await line(placed, pin, { quantity: '2' }),
          ];
          assert.match(
            await refused(`${ORDERS}_set_place`, {
              recordId: placed,
              expectedRevision: (await read(ORDERS, placed)).revision,
              target: west,
            }),
            /equally close/u,
          );
          assert.deepEqual(
            [
              (await shown(lines[0]!, LINES)).slice(0, 2),
              (await shown(lines[1]!, LINES)).slice(0, 2),
            ],
            [
              ['10.00', '20.00'],
              ['7.00', '14.00'],
            ],
          );
        },
      );

      await t.test('30 lines ask again when the place is changed', async () => {
        const [north, south] = [
          await create(PLACES, { name: 'North 3' }, { customer: oak }),
          await create(PLACES, { name: 'South 3' }, { customer: elm }),
        ];
        const placed = await orderOf({ place: north });
        const lines: string[] = [];
        const from = performance.now();
        for (let at = 0; at < 30; at += 1)
          lines.push(await line(placed, bolt, { quantity: '2' }));
        const each = (performance.now() - from) / 30;
        const before = performance.now();
        await relink(ORDERS, placed, 'place', south);
        const all = performance.now() - before;
        for (const id of [lines[0]!, lines[29]!])
          assert.deepEqual((await shown(id, LINES)).slice(0, 2), [
            '8.50',
            '17.00',
          ]);
        t.diagnostic(
          `a line takes ${each.toFixed(0)} ms, another place on 30 lines ${all.toFixed(0)} ms`,
        );
        assert.ok(all < 20_000, `${all.toFixed(0)} ms`);
        // The same on a repair, where one part may not cost 10.00.
        const repair = await create(
          REPAIRS,
          { name: 'Thirty' },
          { place: south },
        );
        const parts: string[] = [];
        for (let at = 0; at < 30; at += 1)
          parts.push(
            await part(repair, bolt, {
              quantity: '2',
              ...(at === 15 && { highest_price: '9' }),
            }),
          );
        const again = performance.now();
        await relink(REPAIRS, repair, 'place', north);
        const refusedOne = performance.now() - again;
        for (const id of [parts[0]!, parts[15]!, parts[29]!])
          assert.deepEqual((await shown(id, PARTS)).slice(0, 2), [
            '8.50',
            '17.00',
          ]);
        t.diagnostic(
          `the same with one line refused by a check ${refusedOne.toFixed(0)} ms`,
        );
        assert.ok(refusedOne < 20_000, `${refusedOne.toFixed(0)} ms`);
      });
    } finally {
      await w.close();
    }
  },
);
