// postgres-suite: postgres-886 (estimate 420 s)
/**
 * PROVE-1, item 6: a set that is sold as one, made with Customize changes
 * alone, on record types a company builds (the order is the line-stock
 * fixture's, the "Hamper" lists are of this file).
 *
 * WHAT WORKS: an order has one priced line for the set; a second table of the
 * order is filled from the set's list, times how many sets; "Take" takes the
 * parts from stock; a part return brings them back. A second company sees and
 * gets nothing.
 *
 * CURED BY SETS-1: the priced line itself names its set and how many, and its
 * parts are written, held and taken with it. Two different sets on one order
 * each drive their own parts. Before, only the order could name one list, and
 * its parts were filled by a second press; that way still works beside it.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import test from 'node:test';

import { chromium } from '@playwright/test';

import { slipStockPositionRead } from '../../packages/postgres-provider/src/line-stock-position-read.js';
import type { ImmutableJsonValue } from '../../packages/runtime/src/request-runtime-view.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import { ent, fld, rel } from '../helpers/line-stock-fixture.js';
import {
  ISSUE,
  MANAGER,
  NS,
  prepareLineStockWorld,
  SLIP,
} from '../helpers/line-stock-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

const ORDER = 'repair_order';
const LIST = 'hamper';
const PARTS = `${ORDER}_lines`;
const GOODS = `${ORDER}_goods`;
const PUT_BACK = 'custom_repair_order_lines_stock_draft_put_back';
const RETURN = `${NS}operation.custom_repair_order_lines_stock_return_put_back`;

const fill = (recordType: string, lines: string) => ({
  kind: 'declareLineFill',
  schemaVersion: 'v6',
  recordType: ent(recordType),
  lines: rel(`${lines}_parent`),
  sourceLink: rel(`${ORDER}_set`),
  sourceLines: rel(`${LIST}_lines_parent`),
  quantity: fld(`${ORDER}_sets`),
  map: [
    {
      from: fld(`${LIST}_lines_line_number`),
      to: fld(`${PARTS}_line_number`),
      scaled: false,
    },
    {
      from: fld(`${LIST}_lines_description`),
      to: fld(`${PARTS}_description`),
      scaled: false,
    },
    {
      from: rel(`${LIST}_lines_item`),
      to: rel(`${PARTS}_item`),
      scaled: false,
    },
    { from: fld(`${LIST}_lines_qty`), to: fld(`${PARTS}_qty`), scaled: true },
  ],
  states: [`${NS}state.custom_${ORDER}_open`],
});

/** The company's own lists of what a set holds, and the order's priced line. */
const CHANGES = [
  {
    kind: 'changeSet',
    patches: [
      {
        kind: 'addRecordType',
        label: 'Hamper',
        companyOwnership: 'entityOwned',
        fields: [{ label: 'Name', type: 'text', required: true }],
      },
      {
        kind: 'addLineTable',
        entity: ent(LIST),
        label: 'Lines',
        fields: [
          { label: 'Description', type: 'text' },
          { label: 'Qty', type: 'decimal', scale: 2 },
        ],
      },
      {
        kind: 'addLink',
        entity: ent(`${LIST}_lines`),
        label: 'Item',
        target: `${NS}entity.item`,
      },
      {
        kind: 'addLink',
        entity: ent(ORDER),
        label: 'Set',
        target: ent(LIST),
      },
      {
        kind: 'addField',
        entity: ent(ORDER),
        field: { label: 'Sets', type: 'decimal', scale: 2 },
      },
      {
        kind: 'addLineTable',
        entity: ent(ORDER),
        label: 'Goods',
        fields: [
          { label: 'Words', type: 'text' },
          { label: 'Price', type: 'decimal', scale: 2 },
          { label: 'How many', type: 'decimal', scale: 2 },
        ],
      },
      {
        kind: 'addLink',
        entity: ent(GOODS),
        label: 'Set',
        target: ent(LIST),
      },
      {
        kind: 'addLink',
        entity: ent(`${LIST}_lines`),
        label: 'Inside',
        target: ent(LIST),
      },
      {
        kind: 'declareStructure',
        schemaVersion: 'v6',
        recordType: ent(LIST),
        lines: rel(`${LIST}_lines_parent`),
        child: rel(`${LIST}_lines_inside`),
        quantity: fld(`${LIST}_lines_qty`),
        item: rel(`${LIST}_lines_item`),
      },
    ],
  },
  fill(ORDER, PARTS),
];

/** The priced lines stand for the sets they name (SETS-1). */
const STANDS = {
  kind: 'extendLifecycle',
  entity: ent(ORDER),
  states: [],
  transitions: [],
  stock: {
    lines: rel(`${PARTS}_parent`),
    sets: { thing: rel(`${GOODS}_set`), quantity: fld(`${GOODS}_how_many`) },
  },
};

test(
  'PROVE-1: a set sold as one line, from Customize changes alone',
  { timeout: 900_000 },
  async (t) => {
    await withEphemeralPostgres(
      'prove-1-sold-set',
      async ({ connection, pool }) => {
        const w = await prepareLineStockWorld(
          connection,
          pool,
          'prove-1-sold-set',
          { before: CHANGES, member: { partReturns: true } },
        );
        const browser = await chromium.launch(
          existsSync('/opt/pw-browsers/chromium')
            ? { executablePath: '/opt/pw-browsers/chromium' }
            : { channel: 'chrome' },
        );
        try {
          const jam = await w.stockItem('JAM-1', '20');
          const tea = await w.stockItem('TEA-1', '20');
          const made = async (
            type: string,
            values: Record<string, string>,
            relations: Record<string, string> = {},
          ) => {
            const recordId = randomUUID();
            w.succeeded(
              await w.world.invoke(`custom_${type}_create`, {
                recordId,
                legalEntityId: COMPANY,
                values: Object.fromEntries(
                  Object.entries(values).map(([k, v]) => [
                    fld(`${type}_${k}`),
                    v,
                  ]),
                ) as never,
                relations: Object.fromEntries(
                  Object.entries(relations).map(([k, v]) => [
                    rel(`${type}_${k}`),
                    v,
                  ]),
                ) as never,
              }),
            );
            return recordId;
          };
          const hamper = await made(LIST, { name: 'Breakfast hamper' });
          for (const [n, item, words, qty] of [
            ['1', jam, 'Jam', '2'],
            ['2', tea, 'Tea', '1'],
          ] as const)
            await made(
              `${LIST}_lines`,
              { line_number: n, description: words, qty },
              { parent: hamper, item },
            );
          const order = await made(
            ORDER,
            { name: 'Sale 1', sets: '3' },
            { set: hamper, take_from: w.van },
          );
          await made(
            GOODS,
            { line_number: '1', words: 'Breakfast hamper', price: '45' },
            { parent: order },
          );
          const partsOf = async (of = order) =>
            (
              await pool.query<{ item: string; qty: string }>(
                `SELECT ${w.relation(rel(`${PARTS}_item`))}::text AS item,
                        trim_scale(${w.column(ent(PARTS), fld(`${PARTS}_qty`))})::text AS qty
                   FROM ${w.table(ent(PARTS))}
                  WHERE ${w.relation(rel(`${PARTS}_parent`))} = $1 AND archived_at IS NULL
                  ORDER BY ${w.column(ent(PARTS), fld(`${PARTS}_line_number`))}`,
                [of],
              )
            ).rows.map((r) => [r.item, r.qty]);

          await t.test(
            'the priced line names its parts: two sets on one order, each its own',
            async () => {
              await w.ship(STANDS);
              await w.reloadPlan();
              const pair = await made(LIST, { name: 'Tea for two' });
              await made(
                `${LIST}_lines`,
                { line_number: '1', description: 'Tea', qty: '2' },
                { parent: pair, item: tea },
              );
              const two = await made(
                ORDER,
                { name: 'Sale 2' },
                { take_from: w.van },
              );
              for (const [n, words, price, many, set] of [
                ['1', 'Breakfast hamper', '45', '2', hamper],
                ['2', 'Tea for two', '9', '1', pair],
              ] as const)
                await made(
                  GOODS,
                  { line_number: n, words, price, how_many: many },
                  { parent: two, set },
                );
              assert.deepEqual(await partsOf(two), [
                [jam, '4'],
                [tea, '2'],
                [tea, '2'],
              ]);
              const before = [await w.onHand(jam), await w.onHand(tea)];
              w.succeeded(await w.take(two));
              const own = (await w.slips(two))[0]!.id;
              w.succeeded(await w.post(await w.review(own)));
              assert.deepEqual(
                [await w.onHand(jam), await w.onHand(tea)],
                [before[0]! - 4, before[1]! - 4],
              );
              // They come back whole, so that what follows counts from 20.
              const back = w.succeeded(
                await w.world.invoke(PUT_BACK, {
                  recordId: own,
                  sendAgain: false,
                } as unknown as Record<string, ImmutableJsonValue>),
              ).recordId;
              w.succeeded(await w.post(await w.review(back, RETURN), RETURN));
            },
          );

          await t.test(
            'by clicks: the parts of 3 sets are filled',
            async () => {
              const context = await browser.newContext();
              await context.addCookies([
                {
                  name: 'northstar-demo-actor',
                  value: 'manager',
                  url: w.app.baseUrl,
                },
              ]);
              const page = await context.newPage();
              page.setDefaultTimeout(30_000);
              const url = new URL('/', w.app.baseUrl);
              url.searchParams.set(
                'surface',
                `${NS}surface.custom_${ORDER}_detail`,
              );
              url.searchParams.set('record', order);
              url.searchParams.set(
                `${NS}parameter.custom_${ORDER}_get_legal_entity_scope`,
                COMPANY,
              );
              await page.goto(url.href);
              for (const fold of [
                page.locator('summary[aria-label="More record actions"]'),
                page.locator('summary', { hasText: 'Custom actions' }),
              ])
                if ((await fold.count()) && (await fold.first().isVisible()))
                  await fold.first().click();
              for (const name of [
                /^Fill lines$/u,
                /^Review$/u,
                /^Fill lines$/u,
              ]) {
                await page
                  .getByRole('button', { name })
                  .click()
                  .catch(async (error: unknown) => {
                    assert.fail(
                      `${String(error)} ${(await page.locator('main').innerText()).slice(0, 1500)}`,
                    );
                  });
                await page.waitForLoadState('load');
              }
              await page.waitForLoadState('networkidle');
              assert.deepEqual(
                await partsOf(),
                [
                  [jam, '6'],
                  [tea, '3'],
                ],
                (await page.locator('main').innerText()).slice(0, 1500),
              );
              await context.close();
            },
          );

          let slip = '';
          await t.test('the parts leave stock, once', async () => {
            w.succeeded(await w.take(order));
            slip = (await w.slips(order)).find((s) =>
              s.state.endsWith('_ready'),
            )!.id;
            w.succeeded(await w.post(await w.review(slip)));
            assert.deepEqual(
              [await w.onHand(jam), await w.onHand(tea)],
              [14, 17],
            );
            const again = await w.take(order).then(
              (result) => result.outcome,
              () => 'refused',
            );
            assert.notEqual(again, 'succeeded');
          });

          await t.test('a second company sees and gets nothing', async () => {
            const elsewhere = randomUUID();
            w.succeeded(
              await w.world.invoke('legal_entity_create', {
                recordId: elsewhere,
                relations: {},
                values: {
                  [`${NS}field.legal_entity_name`]: 'Second company',
                  [`${NS}field.legal_entity_code`]: 'SECOND',
                  [`${NS}field.legal_entity_is_default`]: false,
                  [`${NS}field.legal_entity_status`]: `${NS}option.legal_entity_status_active`,
                },
              }),
            );
            const other = worldOver(
              w.app.runtime,
              w.world.databaseName,
              '',
              w.world.tenantSlug,
              elsewhere,
            );
            for (const type of [LIST, ORDER])
              assert.deepEqual(
                await other.list(`${NS}query.custom_${type}_list`),
                [],
              );
            await assert.rejects(other.read(`custom_${LIST}`, hamper));
            await assert.rejects(
              w.review(slip, ISSUE, elsewhere as typeof COMPANY),
            );
            const theirs = await w.world
              .invoke(`custom_${ORDER}_create`, {
                recordId: randomUUID(),
                legalEntityId: elsewhere,
                values: { [fld(`${ORDER}_name`)]: 'Theirs' },
                relations: { [rel(`${ORDER}_set`)]: hamper },
              })
              .then(
                (result) => result.outcome,
                () => 'refused',
              );
            assert.notEqual(theirs, 'succeeded');
          });

          await t.test('one set comes back: its parts come back', async () => {
            const lines = await w.app.runtime.entry.run(MANAGER, (view) =>
              slipStockPositionRead(w.app.runtime.queryGateway)(view, COMPANY, {
                entityId: SLIP,
                recordId: slip,
              }),
            );
            assert.ok(lines?.status === 'ready', JSON.stringify(lines));
            // Which parts make one set is typed by the person, part by part.
            const quantities = [];
            const stored = await partsOf();
            for (const [at, line] of lines.lines.entries())
              quantities.push({
                lineId: line.lineId,
                quantity: String(Number(stored[at]![1]) / 3),
              });
            const back = w.succeeded(
              await w.world.invoke(PUT_BACK, {
                recordId: slip,
                quantities,
                sendAgain: false,
              } as unknown as Record<string, ImmutableJsonValue>),
            ).recordId;
            w.succeeded(await w.post(await w.review(back, RETURN), RETURN));
            assert.deepEqual(
              [await w.onHand(jam), await w.onHand(tea)],
              [16, 18],
            );
          });
        } finally {
          await browser.close();
          await w.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
