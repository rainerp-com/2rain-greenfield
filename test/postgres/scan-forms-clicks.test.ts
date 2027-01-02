// postgres-suite: postgres-616 (estimate 220 s)
/**
 * SCAN-1 slice 2 in Chromium: scans fill boxes and lines on forms of record
 * types no line of the program names. A tea house packs crates: a crate has
 * lines, each with a kettle and how many; a loan names a kettle and a guest.
 * The scanner types as a machine does, into whatever has the focus.
 *
 * By hand: three scans of the red kettle and one of the blue are two lines, 3
 * and 1. A scan into the quantity box leaves the quantity what it was. With the
 * yes in focus, nothing is pressed.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import test from 'node:test';

import { chromium, type Page } from '@playwright/test';

import { startComposedApplication } from '../../apps/api/src/composition-root.js';
import type { CustomizationPatch } from '../../packages/customization/src/index.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import { installableRelease } from '../helpers/combined-business.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { scannerTypes } from '../helpers/scanner-keys.js';

const N = 'northstar.app:';
const KETTLES = 'custom_kettles';
const GUESTS = 'custom_guests';
const CRATES = 'custom_crates';
const LOANS = 'custom_loans';
const SWAPS = 'custom_swaps';
const entity = (local: string) => `${N}entity.${local}`;
const type = (label: string, more: readonly object[] = []) => ({
  kind: 'addRecordType',
  label,
  companyOwnership: 'entityOwned',
  fields: [{ label: 'Name', type: 'text', required: true }, ...more],
});
const DESIGN = [
  type('Kettles'),
  type('Guests'),
  type('Crates', [{ label: 'Boxes', type: 'decimal', scale: 0 }]),
  {
    kind: 'addLineTable',
    entity: entity(CRATES),
    label: 'Packed',
    fields: [
      { label: 'Note', type: 'text' },
      { label: 'How many', type: 'decimal', scale: 0 },
    ],
  },
  {
    kind: 'addLink',
    entity: entity(`${CRATES}_lines`),
    target: entity(KETTLES),
    label: 'Kettle',
  },
  type('Loans', [{ label: 'Days', type: 'decimal', scale: 0 }]),
  {
    kind: 'addLink',
    entity: entity(LOANS),
    target: entity(KETTLES),
    label: 'Kettle',
  },
  {
    kind: 'addLink',
    entity: entity(LOANS),
    target: entity(GUESTS),
    label: 'Guest',
  },
  type('Swaps'),
  ...['Goes out', 'Comes back'].map((label) => ({
    kind: 'addLink',
    entity: entity(SWAPS),
    target: entity(KETTLES),
    label,
  })),
  { kind: 'declareRecordCodes', entity: entity(KETTLES), codes: 'add' },
  { kind: 'declareRecordCodes', entity: entity(GUESTS), codes: 'add' },
] as unknown as CustomizationPatch[];

test(
  'scans fill boxes and lines of forms nobody named, and never send one',
  { timeout: 900_000 },
  async (t) => {
    await withEphemeralPostgres(
      'scan-forms-clicks',
      async ({ connection: c }) => {
        const databaseUrl = `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`;
        const app = await startComposedApplication({
          compiledApplication: installableRelease(DESIGN),
          databaseUrl,
          port: 0,
          tenantSlug: 'scan-forms-clicks',
        });
        const world = worldOver(app.runtime, String(c.database), databaseUrl);
        const browser = await chromium.launch({
          ...(existsSync('/usr/bin/google-chrome')
            ? { channel: 'chrome' }
            : {}),
        });
        try {
          const made = async (of: string, name: string, code?: string) => {
            const recordId = randomUUID();
            const done = await world.invoke(`${of}_create`, {
              recordId,
              legalEntityId: COMPANY,
              values: { [`${N}field.${of}_name`]: name },
              relations: {},
            });
            assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
            if (code)
              await app.runtime.entry.run(
                { headers: { cookie: 'northstar-demo-actor=manager' } },
                (view) =>
                  app.runtime.recordCodes.add(
                    view,
                    COMPANY,
                    { entityId: entity(of), recordId },
                    code,
                  ),
              );
            return recordId;
          };
          const red = await made(KETTLES, 'Red kettle', '5901234123457');
          const blue = await made(KETTLES, 'Blue kettle', 'KT 200');
          const anna = await made(GUESTS, 'Guest Anna', 'G-77');
          const context = await browser.newContext();
          await context.addCookies([
            {
              name: 'northstar-demo-actor',
              value: 'manager',
              url: app.baseUrl,
            },
          ]);
          const page = await context.newPage();
          page.setDefaultTimeout(20_000);
          const said = async (of: Page = page) =>
            (await of.locator('main').innerText()).replace(/\s+/gu, ' ');
          const form = (of: string) =>
            page.goto(
              `${app.baseUrl}/?surface=${N}surface.${of}_form&${N}parameter.${of}_get_legal_entity_scope=${COMPANY}`,
            );
          /** What a scanner sends: keys as fast as they come, then Enter. */
          const scan = (code: string, end: 'Enter' | 'Tab' = 'Enter') =>
            scannerTypes(page, code, end);
          /** Every form that is sent from here on. */
          const sent: string[] = [];
          page.on('request', (request) => {
            if (request.method() === 'POST' && request.isNavigationRequest())
              sent.push(request.postData() ?? '');
          });
          const lines = () =>
            page
              .locator('tr[data-draft-line]')
              .evaluateAll((all) =>
                all.map((row) =>
                  [
                    ...row.querySelectorAll<HTMLInputElement>(
                      'input:not([type="hidden"]), textarea',
                    ),
                  ].map((one) => one.value),
                ),
              );
          const did = page.locator('[data-scan-did]');
          const told = page.locator('[data-scan-said]');

          await t.test(
            'three scans of one kettle and one of another: two lines, 3 and 1',
            async () => {
              await form(CRATES);
              await page.getByLabel(/^Name/u).fill('Crate for the yard');
              await page.locator('h1').first().click();
              // As fast as somebody can hold labels before it.
              for (const code of [
                '5901234123457',
                '5901234123457',
                'kt200x',
                'KT 200',
                '05901234123457',
              ])
                await scan(code);
              await scan('5901234123457');
              await page
                .locator('[data-scan-did]', { hasText: 'How many 3' })
                .waitFor();
              const rows = await lines();
              // Note, how many, kettle.
              assert.deepEqual(rows, [
                ['', '3', 'Red kettle'],
                ['', '1', 'Blue kettle'],
              ]);
              // What was typed before the scans is still there, and unsent.
              assert.equal(
                await page.getByLabel(/^Name/u).inputValue(),
                'Crate for the yard',
              );
              assert.equal(sent.join('\n'), '');
            },
          );

          await t.test(
            'a scan into the quantity box counts, and the box keeps its number',
            async () => {
              const boxes = page.getByLabel('Boxes');
              await boxes.fill('12');
              await scan('KT 200');
              await did.filter({ hasText: 'How many 2' }).waitFor();
              assert.equal(await boxes.inputValue(), '12');
              const many = page.getByLabel('Line 1 how many');
              await many.click();
              await scan('KT 200', 'Tab');
              await did.filter({ hasText: 'How many 3' }).waitFor();
              assert.equal(await many.inputValue(), '3');
              assert.equal(sent.join('\n'), '');
            },
          );

          await t.test(
            'two quick signs and Enter in a number box could be either: not sent',
            async () => {
              const boxes = page.getByLabel('Boxes');
              await boxes.selectText();
              await scan('34');
              await page.waitForTimeout(300);
              assert.equal(await boxes.inputValue(), '34');
              assert.equal(sent.join('\n'), '');
            },
          );

          await t.test('the last scan is taken back in one press', async () => {
            await did.getByRole('button', { name: 'Undo' }).click();
            await page.waitForLoadState('load');
            assert.match(await did.innerText(), /last scan was taken back/u);
            assert.equal(
              await page.getByLabel('Line 2 how many').inputValue(),
              '2',
            );
            sent.length = 0;
          });

          await t.test(
            'a box of a line that is selected takes the kettle that is scanned',
            async () => {
              await page
                .getByRole('button', { name: 'Add line', exact: true })
                .click();
              await page.waitForLoadState('load');
              sent.length = 0;
              const third = page.getByRole('combobox', {
                name: 'Line 3 kettle',
              });
              await third.click();
              await scan('5901234123457');
              await did.filter({ hasText: 'Kettle: Red kettle' }).waitFor();
              assert.equal(await third.inputValue(), 'Red kettle');
              assert.equal(sent.join('\n'), '');
              // A name typed very fast is no code: the box shows what is like
              // it, and a person takes one.
              await third.selectText();
              await scan('Blue ket');
              await told.filter({ hasText: '“Blue ket” is' }).waitFor();
              await page
                .getByRole('option', { name: /Blue kettle/u })
                .waitFor();
              assert.equal(await third.inputValue(), 'Blue ket');
              await page.waitForTimeout(200);
              await page.keyboard.press('Enter');
              await page.waitForFunction(
                () =>
                  [
                    ...document.querySelectorAll<HTMLInputElement>(
                      'tr[data-draft-line] input[role="combobox"]',
                    ),
                  ].at(-1)?.value === 'Blue kettle',
              );
              // The lines above are what they were.
              assert.equal(
                await page.getByLabel('Line 1 how many').inputValue(),
                '3',
              );
            },
          );

          await t.test(
            'what has no place, and what nobody knows, is said and changes nothing',
            async () => {
              const before = await lines();
              await page.locator('h1').first().click();
              await scan('G-77');
              await told.filter({ hasText: 'no place on this form' }).waitFor();
              await scan('NOBODY-HAS-THIS');
              await told
                .filter({ hasText: 'not on any record you can open' })
                .waitFor();
              assert.deepEqual(await lines(), before);
              // An unknown code in a box for words stays there as words.
              const note = page.getByLabel('Line 1 note');
              await note.click();
              await scan('LOT-9/2026');
              await page.waitForTimeout(500);
              assert.equal(await note.inputValue(), 'LOT-9/2026');
              assert.equal(sent.join('\n'), '');
            },
          );

          await t.test('saved, the lines are what was scanned', async () => {
            await page
              .getByRole('button', { name: 'Save draft', exact: true })
              .click();
            await page.waitForLoadState('load');
            assert.match(await said(), /Crate for the yard/u);
            assert.match(await said(), /Red kettle/u);
            assert.match(await said(), /Blue kettle/u);
          });

          await t.test(
            'a plain form: each scan fills the box that takes it, with a way back',
            async () => {
              sent.length = 0;
              await form(LOANS);
              const kettle = page.locator('select[data-takes-label="Kettle"]');
              const guest = page.locator('select[data-takes-label="Guest"]');
              // The form opens with its first box selected: words, not a code.
              await scan('5901234123457');
              await told.filter({ hasText: 'Kettle: Red kettle' }).waitFor();
              assert.equal(await kettle.inputValue(), red);
              assert.equal(await page.getByLabel(/^Name/u).inputValue(), '');
              const days = page.getByLabel('Days');
              await days.fill('14');
              await scan('g-77');
              await told.filter({ hasText: 'Guest: Guest Anna' }).waitFor();
              assert.equal(await guest.inputValue(), anna);
              assert.equal(await days.inputValue(), '14');
              await told.getByRole('button', { name: 'Undo' }).click();
              assert.equal(await guest.inputValue(), '');
              assert.equal(sent.join('\n'), '');
            },
          );

          await t.test(
            'two boxes that take it: the page asks which, and a selected one is not asked',
            async () => {
              await form(SWAPS);
              const out = page.locator('select[data-takes-label="Goes out"]');
              const back = page.locator(
                'select[data-takes-label="Comes back"]',
              );
              await page.locator('h1').first().click();
              await scan('KT 200');
              await told
                .filter({ hasText: 'Where does Kettles: Blue kettle go?' })
                .waitFor();
              await told.getByRole('button', { name: 'Comes back' }).click();
              await told.filter({ hasText: 'Comes back: Blue' }).waitFor();
              assert.equal(await back.inputValue(), blue);
              assert.equal(await out.inputValue(), '');
              await out.focus();
              await scan('5901234123457');
              await told.filter({ hasText: 'Goes out: Red' }).waitFor();
              assert.equal(await out.inputValue(), red);
              assert.equal(await back.inputValue(), blue);
              assert.equal(sent.join('\n'), '');
            },
          );

          await t.test(
            'with the yes in focus a scan presses nothing; by hand Enter still does',
            async () => {
              await page.goto(
                `${app.baseUrl}/?surface=${N}surface.${KETTLES}_detail&record=${red}&${N}parameter.${KETTLES}_get_legal_entity_scope=${COMPANY}`,
              );
              // The scan at the top of a page that fills nothing opens a record.
              await page.locator('h1').first().click();
              await scan('G-77');
              await page.waitForURL(new RegExp(anna, 'u'));
              await form(LOANS);
              await page.getByLabel(/^Name/u).fill('Loan by hand');
              sent.length = 0;
              const save = page.getByRole('button', {
                name: 'Save',
                exact: true,
              });
              await save.focus();
              await scan('KT 200');
              await told.filter({ hasText: 'Kettle: Blue kettle' }).waitFor();
              assert.equal(sent.join('\n'), '');
              await save.focus();
              await page.waitForTimeout(200);
              await Promise.all([
                page.waitForNavigation(),
                page.keyboard.press('Enter'),
              ]);
              assert.equal(sent.length, 1);
              assert.ok(sent[0]!.includes(blue), sent[0]);
              assert.match(await said(), /Loan by hand/u);
            },
          );
        } finally {
          await browser.close();
          await app.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
