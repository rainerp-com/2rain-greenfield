// postgres-suite: postgres-843 (estimate 350 s)
/**
 * SCAN-1 slice 3 in Chromium: goods come in by batch and by unit. The company
 * makes a list of what came in, by clicking, ticks its rows, makes their codes
 * with one yes and prints one label for each batch and unit with no yes at all,
 * for that writes nothing. A row without a code is left out by name. The item is
 * shared by all companies, and what batches one has is told to no other.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { draftDocumentTemplate } from '../../packages/customization/src/document-template-draft.js';
import { COMPANY } from '../agent/agent-world.js';
import { managerIsOwner } from '../helpers/daily-stock-world.js';
import { documentPdfText } from '../helpers/document-pdf-text.js';
import { clicksOn } from '../helpers/happened-world.js';
import {
  applyChain,
  ent,
  fld,
  hostChange,
} from '../helpers/line-stock-fixture.js';
import {
  MANAGER,
  NS,
  prepareLineStockWorld,
} from '../helpers/line-stock-world.js';
import { paperTargets } from '../helpers/linked-paper-design.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { switchStockTracking } from '../helpers/stock-tracking-owner.js';
import { comesIn, itemsOf } from '../helpers/tracked-documents.js';

const ITEM = ent('item').replace('custom_', '');
const coded = {
  kind: 'declareRecordCodes',
  entity: ITEM,
  codes: 'addAndMake',
};
const applied = applyChain([hostChange(), coded]);
assert.ok(applied.status === 'applied', JSON.stringify(applied));
const label = draftDocumentTemplate(paperTargets(applied.authored), {
  kind: 'addDocumentTemplateRevision',
  entity: ITEM,
  templateEdit: {
    label: 'Shelf tag',
    documentKind: 'label',
    codes: ['qr'],
    fields: [fld('item_name').replace('custom_', '')],
  },
});

test(
  'what came in gets its codes and its labels, one for each batch and unit',
  { timeout: 900_000 },
  async (t) => {
    await withEphemeralPostgres(
      'arrived-labels-clicks',
      async ({ connection, pool }) => {
        const w = await prepareLineStockWorld(
          connection,
          pool,
          'arrived-labels',
          { documents: true, lineStock: false },
        );
        const { o, page, close } = await clicksOn(w.app.baseUrl);
        try {
          await w.ship({ kind: 'changeSet', patches: [coded, label] });
          const scope = {
            tenantId: w.app.runtime.identity.tenantId,
            environmentId: w.app.runtime.identity.environmentId,
          };
          const owner = await managerIsOwner(w, pool, scope);
          await switchStockTracking(pool, scope, owner, COMPANY);
          const make = itemsOf(w);
          const oil = await make('batch', 'OIL');
          const drill = await make('unit', 'DRILL');
          await comesIn(w.world, oil, w.van, [
            ['O-1', '5'],
            ['O-2', '5'],
          ]);
          // Another batch, that came in on two days.
          const wax = await make('batch', 'WAX');
          for (const quantity of ['3', '4'])
            await comesIn(w.world, wax, w.van, [['W-1', quantity]]);
          await comesIn(w.world, drill, w.van, [['D-7', '1']]);
          page.setDefaultTimeout(30_000);
          const said = async () =>
            (await page.locator('main').innerText()).replace(/\s+/gu, ' ');
          const loaded = () =>
            page.waitForLoadState('load', { timeout: 180_000 });

          await t.test('the list, by one press in Customize', async () => {
            await page.goto(`${w.app.baseUrl}/?customize`);
            const picker = page.locator('[data-customize-form="saveListView"]');
            await picker.evaluate((element) => {
              for (let at: Element | null = element; at; at = at.parentElement)
                if (at instanceof HTMLDetailsElement) at.open = true;
            });
            await picker.locator('select').selectOption({
              label: 'New list: What came in, by lot or number',
            });
            await picker.getByRole('button', { name: 'Set up view' }).click();
            await loaded();
            await page
              .getByRole('button', {
                name: 'Draft “What came in”',
                exact: true,
              })
              .click();
            await loaded();
            const review = await said();
            assert.match(review, /A new list, "What came in", in the menu/u);
            assert.match(review, /the button “Print labels”/u);
            assert.match(
              review,
              /Nothing is changed, kept or sent, so it asks for no yes/u,
            );
            for (const step of ['Approve', 'Activate now']) {
              await page
                .getByRole('button', { name: step, exact: true })
                .first()
                .click({ timeout: 180_000 });
              await loaded();
            }
          });

          const openList = async () => {
            await page.goto(w.app.baseUrl);
            await page
              .locator('nav[data-nav-memory] details')
              .evaluateAll((groups) => {
                for (const group of groups)
                  (group as HTMLDetailsElement).open = true;
              });
            await page
              .getByRole('navigation', { name: 'Release navigation' })
              .getByRole('link', { name: 'What came in', exact: true })
              .first()
              .click();
            await loaded();
          };
          const tick = async (...names: string[]) => {
            for (const name of names)
              await page
                .locator('tr[data-record-id]', { hasText: name })
                .getByRole('checkbox')
                .check();
          };

          await t.test(
            'a code for each ticked batch and unit, after one yes',
            async () => {
              await openList();
              assert.match(await said(), /OIL, O-1.*/u);
              await tick('OIL, O-1', 'DRILL, D-7');
              await o.press('Make their codes');
              const review = await said();
              assert.match(review, /2 rows/u);
              assert.match(review, /OIL, O-1/u);
              await o.press('Confirm: Make their codes, 2 rows');
              assert.match(await said(), /Done: 2 rows/u);
              // Another one of the batch would be one too many.
              await openList();
              await tick('OIL, O-1');
              await o.press('Make their codes');
              assert.match(await said(), /has a code already/u);
            },
          );

          const codesOf = (company: string) =>
            w.app.runtime.entry.run(MANAGER, async (view) =>
              (await w.app.runtime.recordCodes.codesOf(view, company, {
                entityId: ITEM,
                recordId: oil,
              }))!.codes.map(({ code, trackingNumber }) => ({
                code,
                trackingNumber,
              })),
            );
          await t.test(
            'two receipts of one batch, ticked together, make one code',
            async () => {
              await openList();
              const rows = page.locator('tr[data-record-id]', {
                hasText: 'WAX, W-1',
              });
              assert.equal(await rows.count(), 2);
              for (const row of await rows.all())
                await row.getByRole('checkbox').check();
              await o.press('Make their codes');
              await o.press('Confirm: Make their codes, 2 rows');
              const answer = await said();
              assert.match(answer, /has a code already/u);
              const { codes } = (await w.app.runtime.entry.run(
                MANAGER,
                (view) =>
                  w.app.runtime.recordCodes.codesOf(view, COMPANY, {
                    entityId: ITEM,
                    recordId: wax,
                  }),
              ))!;
              assert.equal(codes.length, 1, answer);
            },
          );
          let paper = '';
          await t.test(
            'their labels open with no yes; what has no code is named',
            async () => {
              await openList();
              await tick('OIL, O-1', 'OIL, O-2', 'DRILL, D-7');
              await o.press('Print labels');
              const answer = await said();
              assert.match(answer, /Left out OIL, O-2: .*no code yet/u);
              assert.match(answer, /Open Shelf tag: 2 rows/u);
              assert.equal(
                await page.getByRole('button', { name: /Confirm/u }).count(),
                0,
              );
              paper = (await page
                .locator('[data-tick-paper]')
                .getAttribute('href'))!;
            },
          );
          const print = async (path: string) => {
            const answer = await fetch(new URL(path, w.app.baseUrl), {
              headers: { ...MANAGER.headers, origin: w.app.baseUrl },
            });
            const bytes = Buffer.from(await answer.arrayBuffer());
            return {
              status: answer.status,
              text:
                answer.status === 200
                  ? documentPdfText(bytes)
                  : bytes.toString('utf8'),
              pages: bytes.toString('latin1').match(/\/Type \/Page\b/gu)
                ?.length,
            };
          };
          await t.test('each label says its own number and code', async () => {
            const { status, text, pages } = await print(paper);
            assert.equal(status, 200, text);
            assert.equal(pages, 2);
            const [one] = await codesOf(COMPANY);
            assert.equal(one!.trackingNumber, 'O-1');
            for (const words of ['OIL', 'No. O-1', 'No. D-7', one!.code])
              assert.ok(text.includes(words), `${words}: ${text}`);
          });

          await t.test(
            'the item is shared, the batch is not: another company learns nothing of it',
            async () => {
              const second = randomUUID();
              const opened = await w.world.invoke('legal_entity_create', {
                recordId: second,
                relations: {},
                values: {
                  [`${NS}field.legal_entity_name`]: 'Second company',
                  [`${NS}field.legal_entity_code`]: 'SECOND',
                  [`${NS}field.legal_entity_is_default`]: false,
                  [`${NS}field.legal_entity_status`]: `${NS}option.legal_entity_status_active`,
                },
              });
              assert.equal(opened.outcome, 'succeeded');
              const { recordCodes } = w.app.runtime;
              const code = (await codesOf(COMPANY))[0]!.code;
              const find = (company: string) =>
                w.app.runtime.entry.run(MANAGER, (view) =>
                  recordCodes.find(view, company, code),
                );
              assert.deepEqual(
                (await find(COMPANY)).map((one) => one.trackingNumber),
                ['O-1'],
              );
              assert.deepEqual(await find(second), []);
              assert.deepEqual(await codesOf(second), []);
              const there = new URL(paper, w.app.baseUrl);
              there.searchParams.set('company', second);
              const refused = await print(there.href);
              assert.notEqual(refused.status, 200);
              assert.ok(!refused.text.includes(code), refused.text);
              // The same words may be a code of the other company as well.
              await w.app.runtime.entry.run(MANAGER, (view) =>
                recordCodes.add(
                  view,
                  second,
                  { entityId: ITEM, recordId: oil, trackingNumber: 'X-9' },
                  code,
                ),
              );
              assert.deepEqual(
                (await codesOf(COMPANY)).map((one) => one.trackingNumber),
                ['O-1'],
              );
            },
          );
        } finally {
          await close();
          await w.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
