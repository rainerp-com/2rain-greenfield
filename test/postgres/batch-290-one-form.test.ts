// postgres-suite: postgres-796 (estimate 200 s)
/**
 * BATCH-290 in Chromium: one made-up type that has every part of this batch at
 * once. Its form takes many lines, finds what a line names by a partner's own
 * code and adds a new one beside a link; its lines stand for sets; its page
 * shows a total, a formula's words and "Make a copy"; its list is an Excel file.
 */
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

import { chromium } from '@playwright/test';

import {
  applyCustomizationPatches,
  parseCustomizationPatch,
  parseFormula,
} from '../../packages/customization/src/index.js';
import { recordCopyOffers } from '../../packages/customization/src/change-kinds/declare-record-copy.js';
import { readFileTables } from '../../packages/runtime/src/file-table.mjs';
import { COMPANY } from '../agent/agent-world.js';
import { base } from '../helpers/combined-business.js';
import { pickerOf } from '../helpers/formula-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import {
  ent,
  fld,
  NS,
  OFFERS,
  ORDER,
  orderChange,
  QUIB,
  quibChange,
  rel,
  stockChange,
} from '../helpers/sets-design.js';
import { following, setsWorld } from '../helpers/sets-world.js';

const KEEPER = 'keeper';
const MARK = 'mark';
const type = (label: string, fields: readonly object[]) => ({
  kind: 'addRecordType',
  label,
  companyOwnership: 'entityOwned',
  fields,
});
const linkTo = (
  from: string,
  target: string,
  label: string,
  required = false,
) => ({
  kind: 'addLink',
  entity: ent(from),
  target: ent(target),
  label,
  required,
});
const types = {
  kind: 'changeSet',
  patches: [
    type('Keeper', [{ label: 'Name', type: 'text', required: true }]),
    linkTo(ORDER, KEEPER, 'Keeper'),
    type('Mark', [{ label: 'Code', type: 'text', required: true }]),
    linkTo(MARK, KEEPER, 'Keeper', true),
    linkTo(MARK, QUIB, 'Quib', true),
    ...[
      { label: 'Wagons', type: 'decimal', scale: 2 },
      { label: 'Share', type: 'decimal', scale: 2 },
      { label: 'Most lines', type: 'number' },
    ].map((field) => ({ kind: 'addField', entity: ent(ORDER), field })),
  ],
};
const beside = {
  kind: 'declareNewBeside',
  entity: ent(KEEPER),
  where: 'everywhere',
  asks: [],
};
const codes = {
  kind: 'declarePartnerCodes',
  entity: ent(MARK),
  codes: 'on',
  partner: rel(`${MARK}_keeper`),
  thing: rel(`${MARK}_quib`),
  code: fld(`${MARK}_code`),
};
const total = {
  kind: 'addDerivedValue',
  schemaVersion: 'v6',
  entity: ent(ORDER),
  value: {
    kind: 'total',
    label: 'Lines in all',
    relationId: rel(`${OFFERS}_parent`),
    operator: 'count',
    showOn: ['page'],
  },
};
const limit = {
  kind: 'declareTakenLimit',
  entity: ent(ORDER),
  total: fld(`${ORDER}_lines_in_all`),
  atMost: fld(`${ORDER}_most_lines`),
  message: 'So many do not fit.',
};
const LIST = `${NS}surface.custom_${ORDER}_list`;
const file = {
  kind: 'saveListView',
  surface: LIST,
  label: 'As a file',
  columns: ['name', 'wagons'].map(
    (one) => `${NS}list_column.custom_${ORDER}_list_${one}`,
  ),
  sort: [],
  filters: [],
  fileDates: 'DD.MM.YYYY',
};
const FIRST = [stockChange(), following('quib')];

/** What a formula and a copy are drafted from: the design before them. */
const authored = (() => {
  const applied = applyCustomizationPatches(
    base as never,
    [
      ...quibChange.patches,
      ...orderChange.patches,
      ...FIRST,
      ...types.patches,
      total,
    ].map((change) => {
      const read = parseCustomizationPatch(change);
      assert.equal(read.status, 'parsed', JSON.stringify(read));
      return (read as unknown as { patch: never }).patch;
    }),
  );
  assert.equal(applied.status, 'applied', JSON.stringify(applied));
  return (applied as unknown as { authored: Record<string, unknown> }).authored;
})();
const share = () => {
  const typed = 'ROUND(10 / [Wagons], 2)';
  const parsed = parseFormula(
    typed,
    pickerOf(authored, `custom_${ORDER}`),
    undefined,
    true,
  );
  assert.ok(parsed.status === 'parsed', JSON.stringify(parsed));
  return {
    kind: 'addDerivedValue',
    schemaVersion: 'v6',
    entity: ent(ORDER),
    value: {
      kind: 'derived',
      fieldId: fld(`${ORDER}_share`),
      expression: parsed.term,
      typed,
    },
  };
};
const copy = () => ({
  kind: 'declareRecordCopy',
  entity: ent(ORDER),
  name: 'Again',
  along: recordCopyOffers(authored as never)
    .find((one) => one.entityId === ent(ORDER) && !one.now)!
    .parts.map(({ value }) => value)
    .filter((id) => id !== fld(`${ORDER}_share`)),
  starts: 'asTheyWere',
});

test(
  'BATCH-290: one form and one list with every part at once',
  { timeout: 900_000 },
  async (t) => {
    await withEphemeralPostgres(
      'batch-290-one-form',
      async ({ connection, pool }) => {
        const w = await setsWorld(connection, pool, 'batch-290-one-form', {
          first: FIRST,
          then: [types, beside, codes, total, limit, share(), copy(), file],
        });
        const browser = await chromium.launch({
          ...(existsSync('/usr/bin/google-chrome')
            ? { channel: 'chrome' }
            : {}),
        });
        try {
          const frame = await w.stockItem('FRAME', '20');
          const wheel = await w.stockItem('WHEEL', '40');
          const cart = await w.quib('Cart', [
            { qty: '1', item: frame },
            { qty: '2', item: wheel },
          ]);
          const context = await browser.newContext({ acceptDownloads: true });
          await context.addCookies([
            {
              name: 'northstar-demo-actor',
              value: 'manager',
              url: w.app.baseUrl,
            },
          ]);
          const page = await context.newPage();
          page.setDefaultTimeout(20_000);
          const failed: string[] = [];
          page.on('pageerror', (error) => failed.push(error.message));
          const at = (surface: string, of: string, more = '') =>
            `${w.app.baseUrl}/?surface=${NS}surface.custom_${ORDER}_${surface}&${NS}parameter.custom_${ORDER}_${of}_legal_entity_scope=${COMPANY}${more}`;
          const small = page.frameLocator('dialog.beside-dialog iframe');
          const said = async () => {
            await page.locator('main details').evaluateAll((all) => {
              for (const one of all) (one as HTMLDetailsElement).open = true;
            });
            return (await page.locator('main').innerText()).replace(
              /\s+/gu,
              ' ',
            );
          };
          const names = async (of: string) =>
            (await w.world.list(`${NS}query.custom_${of}_list`)).map((one) => ({
              id: one.recordId,
              name: String(one.values[fld(`${of}_name`)]),
            }));
          let first = '';

          await t.test(
            'a new keeper beside the link, two lines, one found by the keeper’s own code',
            async () => {
              await page.goto(at('form', 'get'));
              await page.getByLabel(/^Name/u).first().fill('All at once');
              await page.getByLabel(/^Wagons/u).fill('0');
              await page.getByLabel(/^Most lines/u).fill('2');
              const keeper = page
                .getByRole('combobox', { name: /keeper/iu })
                .first();
              await keeper.click();
              await keeper.fill('Ada');
              await page.getByRole('option', { name: '+ New keeper' }).click();
              // What was looked for is its name already.
              const asked = small.getByLabel(/^Name/u);
              await asked.waitFor();
              assert.equal(await asked.inputValue(), 'Ada');
              await small.getByRole('button', { name: 'Save' }).click();
              await page
                .locator('dialog.beside-dialog')
                .waitFor({ state: 'detached' });
              const [ada] = await names(KEEPER);
              assert.equal(ada!.name, 'Ada');
              await w.makes(
                MARK,
                { code: '4711' },
                { keeper: ada!.id, quib: cart },
              );
              for (const [line, words, many] of [
                [1, '4711', '2'],
                [2, 'Cart', '1'],
              ] as const) {
                // The form starts with one line.
                if (line > 1) {
                  await page
                    .getByRole('button', { name: 'Add line', exact: true })
                    .click();
                  await page.waitForLoadState('load');
                }
                await page
                  .getByLabel(`Line ${String(line)} how many`)
                  .fill(many);
                const box = page.getByRole('combobox', {
                  name: `Line ${String(line)} quib`,
                });
                await box.click();
                await box.fill(words);
                await page.getByRole('option', { name: /Cart/u }).click();
                // The field asks the server; a save waits until it has answered.
                await page.waitForLoadState('networkidle');
                await box.and(page.locator(':not([aria-busy])')).waitFor();
              }
              assert.equal(
                await page.getByLabel(/^Name/u).first().inputValue(),
                'All at once',
              );
              await page
                .getByRole('button', { name: 'Save draft', exact: true })
                .click();
              await page.waitForURL(/_detail/u);
              const text = await said();
              assert.match(text, /Ada/u);
              assert.match(text, /Lines in all 2/u);
              assert.match(
                text,
                /Share Cannot be worked out\. It divides by nothing\./u,
              );
              [{ id: first }] = (await names(ORDER)) as unknown as [
                { id: string },
              ];
              assert.deepEqual(
                (await w.pieces(first)).map(([item, many]) => [item, many]),
                [
                  [frame, '2'],
                  [wheel, '4'],
                  [frame, '1'],
                  [wheel, '2'],
                ],
              );
            },
          );

          await t.test('one line more is stopped by the total', async () => {
            assert.match(
              await w.refused(w.offer(first, 3, '1', { quib: cart })),
              /So many do not fit\./u,
            );
            assert.equal((await w.pieces(first)).length, 4);
          });

          await t.test('made again from its page, parts once', async () => {
            await page.goto(at('detail', 'get', `&record=${first}`));
            await page.locator('main details').evaluateAll((all) => {
              for (const one of all) (one as HTMLDetailsElement).open = true;
            });
            await page
              .getByRole('button', { name: 'Make a copy' })
              .first()
              .click();
            await page.waitForLoadState('load');
            assert.match(
              await said(),
              /4 of Pieces are parts of another line: they are written anew/u,
            );
            await page
              .locator('[data-step-review] button.primary-action')
              .click();
            await page.locator('[data-step-done]').first().waitFor();
            const made = (await names(ORDER)).filter(({ id }) => id !== first);
            assert.equal(made.length, 1);
            assert.deepEqual(
              (await w.pieces(made[0]!.id)).map(([item, many]) => [item, many]),
              (await w.pieces(first)).map(([item, many]) => [item, many]),
            );
          });

          await t.test('its list leaves as an Excel file', async () => {
            const view = await w.app.runtime.entry.run(
              { headers: { cookie: 'northstar-demo-actor=manager' } } as never,
              (one) =>
                Promise.resolve(
                  (
                    one.projections.surface.payload as unknown as {
                      surfaces: {
                        surfaceId: string;
                        list?: { views: { viewId: string; file?: unknown }[] };
                      }[];
                    }
                  ).surfaces
                    .find(({ surfaceId }) => surfaceId === LIST)!
                    .list!.views.find((own) => own.file)!.viewId,
                ),
            );
            await page.goto(
              at('list', 'list', `&view=${encodeURIComponent(view)}`),
            );
            const [download] = await Promise.all([
              page.waitForEvent('download'),
              page.getByRole('link', { name: 'Excel', exact: true }).click(),
            ]);
            const { tables } = readFileTables(
              await readFile(await download.path()),
              'xlsx',
            );
            const rows = tables[0]!.rows.map((row) => JSON.stringify(row));
            assert.equal(rows.length, 3, 'the head and two orders');
            assert.equal(
              rows.filter((row) => row.includes('All at once')).length,
              2,
            );
            // A company that is none: said, and no error page.
            const nowhere = await fetch(
              at(
                'list',
                'list',
                `&view=${encodeURIComponent(view)}&export=xlsx`,
              ).replace(COMPANY, 'no-company'),
              { headers: { cookie: 'northstar-demo-actor=manager' } },
            );
            assert.ok(nowhere.status < 500, String(nowhere.status));
          });
          assert.deepEqual(failed, [], 'a script of the page failed');
        } finally {
          await browser.close();
          await w.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
