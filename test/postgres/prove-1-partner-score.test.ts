// postgres-suite: postgres-855 (estimate 380 s)
/**
 * PROVE-1, item 1: a partner's score, made as a company would make it, on the
 * made-up types Partner and Delivery. Counts whose condition compares two
 * fields of a delivery, divided into percentages, also for the period written
 * on the partner; one percentage drafted by clicking in the formula editor.
 * A second company with the same design reads nothing. Last, what the
 * platform's own suppliers and purchase orders do NOT allow, each refused.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  applyCustomizationPatches,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import { installableRelease } from '../helpers/combined-business.js';
import { readApp } from '../helpers/labour-cost-fixture.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import {
  N,
  databaseUrlOf,
  entity,
  field,
  listAddress,
  openCompany,
  ownerAt,
  publish,
  recordAddress,
  relation,
  said,
} from '../helpers/prove-1-company.js';

const PARTNER = 'custom_partner';
const DELIVERY = 'custom_delivery';
const delivery = (local: string) => field(`${DELIVERY}_${local}`);
const partner = (local: string) => field(`${PARTNER}_${local}`);
const byLabel = (label: string) => ({ kind: 'value', label });
const onPartner = (value: Record<string, unknown>) => ({
  kind: 'addDerivedValue',
  schemaVersion: 'v6',
  entity: entity(PARTNER),
  // The form and the assistant place a total on both unless told otherwise.
  value: { showOn: ['page', 'list'], ...value },
});
const link = relation(`${DELIVERY}_partner`);
const count = (label: string, rest: Record<string, unknown> = {}) =>
  onPartner({
    kind: 'total',
    label,
    relationId: link,
    operator: 'count',
    ...rest,
  });
const percent = (label: string, part: string, of: string) =>
  onPartner({
    kind: 'derivedTotal',
    label,
    scale: 2,
    expression: {
      kind: 'arithmetic',
      operator: 'multiply',
      left: {
        kind: 'arithmetic',
        operator: 'divide',
        scale: 4,
        left: byLabel(part),
        right: byLabel(of),
      },
      right: { kind: 'decimalLiteral', value: '100' },
    },
  });
const same = (left: string, operator: string, right: string) => ({
  fieldId: delivery(left),
  operator,
  otherFieldId: delivery(right),
});
const ON_TIME = same('arrived', 'lessThanOrEqual', 'promised');
const RIGHT_QUANTITY = same('received', 'equal', 'ordered');
const RIGHT_PRICE = same('charged', 'equal', 'agreed');
const IN_PERIOD = {
  fieldId: delivery('arrived'),
  from: { fieldId: partner('period_from'), inclusive: true },
  to: { fieldId: partner('period_to'), inclusive: true },
};

const number = (label: string, required = true) => ({
  label,
  type: 'decimal',
  scale: 2,
  required,
});

const DESIGN = [
  {
    kind: 'addRecordType',
    label: 'Partner',
    companyOwnership: 'entityOwned',
    fields: [
      { label: 'Name', type: 'text', required: true },
      { label: 'Period from', type: 'date' },
      { label: 'Period to', type: 'date' },
    ],
  },
  {
    kind: 'addRecordType',
    label: 'Delivery',
    companyOwnership: 'entityOwned',
    fields: [
      { label: 'Name', type: 'text', required: true },
      { label: 'Promised', type: 'date', required: true },
      { label: 'Arrived', type: 'date', required: true },
      number('Ordered'),
      number('Received'),
      number('Agreed'),
      number('Charged'),
      number('On time mark', false),
    ],
  },
  {
    kind: 'addLink',
    entity: entity(DELIVERY),
    target: entity(PARTNER),
    label: 'Partner',
  },
  {
    kind: 'changeSet',
    patches: [
      count('Deliveries made'),
      count('Came on time', { where: [ON_TIME] }),
      count('Quantity right', { where: [RIGHT_QUANTITY] }),
      count('Price right', { where: [RIGHT_PRICE] }),
      percent('On time %', 'Came on time', 'Deliveries made'),
      percent('Right quantity %', 'Quantity right', 'Deliveries made'),
      percent('Right price %', 'Price right', 'Deliveries made'),
      count('In the period', { window: IN_PERIOD, showOn: ['page'] }),
      count('In the period on time', {
        window: IN_PERIOD,
        where: [ON_TIME],
        showOn: ['page'],
      }),
      percent('Period on time %', 'In the period on time', 'In the period'),
    ],
  },
] as unknown as CustomizationPatch[];

const SCORE = [
  'Deliveries made',
  'Came on time',
  'On time %',
  'Right quantity %',
  'Right price %',
  'In the period',
  'Period on time %',
] as const;

test(
  'PROVE-1: a partner’s score, on made-up types',
  { timeout: 900_000 },
  (t) =>
    withEphemeralPostgres(
      'prove-1-partner-score',
      async ({ connection: c }) => {
        const url = databaseUrlOf(c);
        const compiled = installableRelease(DESIGN);
        const a = await openCompany(
          compiled,
          url,
          String(c.database),
          'prove-1-a',
        );
        const { browser, page } = await ownerAt(a.app.baseUrl);
        try {
          await t.test(
            'by clicks: each delivery marks itself, and the owner divides them in the formula editor',
            async () => {
              const write = async (
                type: string,
                target: string,
                formula: string,
                newLabel = '',
              ) => {
                await page.goto(
                  `${a.app.baseUrl}/?customize&formula=${entity(type)}`,
                );
                const form = page.locator(
                  'form[data-customize-form="formula"]',
                );
                await form
                  .locator('select[name="fieldId"]')
                  .selectOption({ label: target });
                if (newLabel)
                  await form.locator('input[name="newLabel"]').fill(newLabel);
                await form.locator('textarea[name="formula"]').fill(formula);
                await publish(
                  page,
                  form.getByRole('button', { name: 'Draft formula' }),
                );
              };
              await write(
                DELIVERY,
                'On time mark',
                'if(days([Promised], [Arrived]) <= 0, 1, 0)',
              );
              await write(
                PARTNER,
                'A new value (a formula over totals)',
                'divide(sum([Delivery].[On time mark]) * 100, count([Delivery]), 2)',
                'On time by hand',
              );
              // The deliveries are put on the partner's page as a part.
              await page.goto(`${a.app.baseUrl}/?customize`);
              const choose = page.locator('#customize-layout-page');
              await choose.evaluate((element) => {
                for (
                  let up: Element | null = element;
                  up;
                  up = up.parentElement
                )
                  if (up instanceof HTMLDetailsElement) up.open = true;
              });
              await choose.selectOption(`${N}surface.${PARTNER}_detail/detail`);
              await page.getByRole('button', { name: 'Choose page' }).click();
              await page.waitForLoadState('load');
              const offer = page.locator('[data-part-add] > details').filter({
                has: page.locator('> summary', { hasText: /^Delivery$/u }),
              });
              await offer.locator('> summary').click();
              await publish(
                page,
                offer.getByRole('button', { name: 'Add to this page' }),
              );
            },
          );

          const make = (
            who: string,
            name: string,
            promised: string,
            arrived: string,
            [ordered, received]: [string, string],
            [agreed, charged]: [string, string],
          ) =>
            a.made(
              DELIVERY,
              {
                name,
                promised,
                arrived,
                ordered,
                received,
                agreed,
                charged,
              },
              { partner: who },
            );
          const north = await a.made(PARTNER, {
            name: 'North Mill',
            period_from: '2026-04-01',
            period_to: '2026-04-05',
          });
          const south = await a.made(PARTNER, { name: 'South Yard' });
          const none = await a.made(PARTNER, { name: 'Quiet Partner' });
          await make(
            north,
            'D-1',
            '2026-03-10',
            '2026-03-09',
            ['10', '10'],
            ['5', '5'],
          );
          await make(
            north,
            'D-2',
            '2026-03-10',
            '2026-03-12',
            ['10', '8'],
            ['5', '5'],
          );
          await make(
            north,
            'D-3',
            '2026-04-05',
            '2026-04-05',
            ['4', '4'],
            ['2.5', '2.75'],
          );
          await make(
            north,
            'D-4',
            '2026-04-20',
            '2026-04-21',
            ['6', '6'],
            ['1', '1'],
          );
          await make(
            south,
            'D-5',
            '2026-04-01',
            '2026-04-03',
            ['1', '1'],
            ['9', '9'],
          );

          const shown = async (label: string) => {
            const found = new RegExp(
              `(?:^| )${label} (-?\\d+(?:\\.\\d+)?|—|-)`,
              'u',
            ).exec(await said(page));
            return found?.[1];
          };
          const open = async (id: string) => {
            await page.goto(recordAddress(a.app.baseUrl, PARTNER, id));
            // Beyond the first six, a page folds its figures away.
            const more = page.locator('main summary', {
              hasText: /^\s*More details/u,
            });
            if (await more.count()) await more.first().click();
          };

          await t.test('the page of a partner says its score', async () => {
            await open(north);
            const got: Record<string, string | undefined> = {};
            for (const label of [...SCORE, 'On time by hand'])
              got[label] = await shown(label);
            // 2 of 4 on time, 3 of 4 right in quantity and in price; of the
            // one delivery from 1 to 5 April, it was on time.
            assert.deepEqual(
              got,
              {
                'Deliveries made': '4',
                'Came on time': '2',
                'On time %': '50.00',
                'Right quantity %': '75.00',
                'Right price %': '75.00',
                'In the period': '1',
                'Period on time %': '100.00',
                'On time by hand': '50.00',
              },
              await said(page),
            );
            await open(south);
            assert.equal(await shown('On time %'), '0.00');
            assert.equal(await shown('Right price %'), '100.00');
            // Nothing delivered: no percentage, never 0 %.
            await open(none);
            assert.equal(await shown('Deliveries made'), '0');
            assert.doesNotMatch(await said(page), /On time % \d/u);
          });

          await t.test('the list says it for every partner', async () => {
            await page.goto(listAddress(a.app.baseUrl, PARTNER));
            const cells = async (name: string, label: string) =>
              (
                await page
                  .locator('tr', { hasText: name })
                  .locator(`[data-column-label="${label}"]`)
                  .innerText()
              ).trim();
            assert.equal(await cells('North Mill', 'On time %'), '50.00');
            assert.equal(await cells('North Mill', 'Right price %'), '75.00');
            assert.equal(await cells('North Mill', 'On time by hand'), '50.00');
            assert.equal(await cells('South Yard', 'On time %'), '0.00');
          });

          await t.test(
            'the deliveries behind it stand on the page, and a figure opens the ones it counted',
            async () => {
              await open(north);
              const text = await said(page);
              for (const name of ['D-1', 'D-2', 'D-3', 'D-4'])
                assert.match(text, new RegExp(name, 'u'));
              assert.doesNotMatch(text, /D-5/u);
              await page.getByRole('link', { name: 'D-2' }).first().click();
              await page.waitForLoadState('load');
              assert.match(await said(page), /On time mark 0/u);
              // A figure opens exactly the records it counted.
              const press = async (figure: string, at = 0) => {
                await open(north);
                await page
                  .locator('main a[data-total-opens]')
                  .filter({ hasText: new RegExp(`^${figure}$`, 'u') })
                  .nth(at)
                  .click();
                await page.waitForLoadState('load');
              };
              const behind = async () =>
                (
                  await page
                    .locator('[data-total-records] tbody td:first-child')
                    .allInnerTexts()
                ).sort();
              // "On time %": the four deliveries, and the two totals of it.
              await press('50.00');
              assert.deepEqual(await behind(), ['D-1', 'D-2', 'D-3', 'D-4']);
              assert.match(
                await said(page),
                /On time %: 50\.00 Worked out from: .*Came on time: 2/u,
              );
              await page.getByRole('link', { name: 'Came on time: 2' }).click();
              await page.waitForLoadState('load');
              assert.deepEqual(await behind(), ['D-1', 'D-3']);
              // The period of the partner: 1 to 5 April, one delivery.
              await press('100.00');
              assert.deepEqual(await behind(), ['D-3']);
              await page.getByRole('link', { name: 'D-3' }).click();
              await page.waitForLoadState('load');
              assert.match(await said(page), /D-3/u);
            },
          );

          await t.test('a second company gets nothing', async () => {
            const b = await openCompany(
              compiled,
              url,
              String(c.database),
              'prove-1-b',
            );
            try {
              for (const type of [PARTNER, DELIVERY])
                assert.deepEqual(
                  await b.world.list(`${N}query.${type}_list`),
                  [],
                );
              await assert.rejects(b.world.read(PARTNER, north));
              const { browser: other, page: theirs } = await ownerAt(
                b.app.baseUrl,
              );
              try {
                await theirs.goto(recordAddress(b.app.baseUrl, PARTNER, north));
                assert.doesNotMatch(
                  await said(theirs),
                  /North Mill|D-1|On time/u,
                );
              } finally {
                await other.close();
              }
            } finally {
              await b.app.close();
            }
          });

          await t.test(
            'the platform’s own suppliers and orders: what is refused',
            () => {
              const total = (of: string, value: Record<string, unknown>) =>
                ({
                  kind: 'addDerivedValue',
                  schemaVersion: 'v6',
                  entity: entity(of),
                  value: { kind: 'total', ...value },
                }) as unknown as CustomizationPatch;
              const refused = (patch: CustomizationPatch) => {
                try {
                  const applied = applyCustomizationPatches(readApp(), [patch]);
                  if (applied.status !== 'applied')
                    return JSON.stringify(applied);
                  installableRelease([patch]);
                  return 'allowed';
                } catch (error) {
                  return (error as Error).message;
                }
              };
              // An order names its supplier by text, not by a link.
              assert.match(
                refused(
                  total('party', {
                    label: 'Orders',
                    relationId: relation('purchase_order_supplier'),
                    operator: 'count',
                  }),
                ),
                /A total reads the lines of one parent-scoped relation/u,
              );
              // When the goods came is on the receipt, which no total counts.
              assert.match(
                refused(
                  total('purchase_order', {
                    label: 'Receipts in time',
                    relationId: relation('goods_receipt_order'),
                    operator: 'count',
                    where: [
                      {
                        fieldId: field('goods_receipt_effective_at'),
                        operator: 'lessThanOrEqual',
                        otherFieldId: field('purchase_order_expected_date'),
                      },
                    ],
                  }),
                ),
                /A total cannot count records the server writes itself/u,
              );
              assert.match(
                refused({
                  kind: 'addLink',
                  entity: entity('purchase_order'),
                  target: entity('party'),
                  label: 'Rated supplier',
                } as unknown as CustomizationPatch),
                /points to a record type you built/u,
              );
            },
          );
        } finally {
          await browser.close();
          await a.app.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    ),
);
