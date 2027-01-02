// postgres-suite: postgres-124 (estimate 44 s)
/**
 * BILL-IN-1, slice A, clicked in a real browser: "Fill from file" on a form with
 * lines, on a kite festival that no line of the program names. Thirty lines come
 * in, each linked or marked; the sums are compared; what a person typed stays;
 * undo; nothing is saved before their own Save. The reader is a script.
 * By hand: kites of 1, 2, … 30 pieces at 10.00 are 4,650.00.
 */
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import test from 'node:test';
import { chromium, devices, expect, type Page } from '@playwright/test';

import { NS } from '../helpers/change-history-fixture.js';
import {
  FESTIVAL,
  festivalRelease,
  KITES,
  of,
  withFestival,
} from '../helpers/given-record-world.js';
import {
  paperReply,
  type AskedPaper,
  type PaperScript,
} from '../helpers/paper-script.js';
import { textPdf } from '../helpers/text-pdf.js';

const thirty = (maker: (line: number) => string) =>
  Array.from({ length: 30 }, (_, i) => ({
    Description: `Kite ${String(i + 1)}`,
    Pieces: String(i + 1),
    Price: '10.00',
    Amount: `${String((i + 1) * 10)}.00`,
    Maker: maker(i + 1),
  }));

test(
  'a paper with thirty lines fills a form with lines, for a person to check and save',
  { timeout: 300_000 },
  async (t) => {
    const asked: AskedPaper[] = [];
    let script: PaperScript = {};
    /** The reader answers after this. */
    let hold: Promise<void> | null = null;
    await withFestival(
      async (w) => {
        const makers: Record<string, string> = {};
        for (const code of ['BW', 'TT'])
          makers[code] = (
            await w.add('custom_kite_maker', { name: `Works ${code}`, code })
          ).recordId;
        const browser = await chromium.launch(
          existsSync(chromium.executablePath()) ? {} : { channel: 'chrome' },
        );
        try {
          const context = await browser.newContext();
          await context.addCookies([
            {
              name: 'northstar-demo-actor',
              value: 'manager',
              url: w.f.app.baseUrl,
            },
          ]);
          const page = await context.newPage();
          page.setDefaultTimeout(20_000);
          const box = (name: string) =>
            page.locator(
              `.draft-header [name$=":${of(FESTIVAL, 'field', name)}"]`,
            );
          const lines = page.locator('[data-draft-line]');
          const cell = (
            line: number,
            name: string,
            kind: 'field' | 'relation' = 'field',
          ) =>
            lines
              .nth(line - 1)
              .locator(`[name$=":${of(KITES, kind, name)}"]`)
              .first();
          const start = async (on: Page = page) => {
            await on.goto(
              `${w.f.app.baseUrl}/?surface=${encodeURIComponent(`${NS}:surface.custom_kite_festival_list`)}`,
            );
            await on.getByRole('link', { name: /^New/u }).first().click();
            await expect(on.locator('#draft-editor-form')).toBeVisible();
          };
          const fill = async (paper: PaperScript) => {
            script = paper;
            await page.locator('[data-fill-input]').setInputFiles({
              name: 'kites.pdf',
              mimeType: 'application/pdf',
              buffer: textPdf(['Kites']),
            });
          };
          const told = page.locator('[data-paper-in]');
          await w.counts();

          await t.test(
            'each line is there, linked or marked, and nothing is saved',
            async () => {
              await start();
              await box('name').fill('My own name');
              await fill({
                fields: { Name: 'Pier kites', Total: '4650.00' },
                lines: {
                  Kites: thirty((line) =>
                    line === 7 ? 'Nobody' : line % 2 ? 'BW' : 'TT',
                  ),
                },
              });
              await expect(told).toContainText('30 lines from kites.pdf');
              assert.equal(
                await lines.count(),
                30,
                'the empty first line stayed, or a line went',
              );
              assert.equal(await cell(30, 'pieces').inputValue(), '30');
              assert.equal(
                await cell(2, 'maker', 'relation').inputValue(),
                makers.TT,
              );
              assert.equal(await cell(7, 'maker', 'relation').inputValue(), '');
              await expect(lines.nth(6)).toContainText(
                'No Maker called "Nobody" was found',
              );
              // What a person typed stays, and the paper's is said beside it.
              assert.equal(await box('name').inputValue(), 'My own name');
              await expect(page.locator('.draft-header')).toContainText(
                'File says: Pier kites',
              );
              // A number read by eye is never certain.
              await expect(lines.nth(0)).toContainText('Check');
              // Only what needs a person is counted, and named.
              await expect(told).toContainText('Line 7 needs a look');
              await expect(told).toContainText(
                'Its sums are those of these lines.',
              );
              // What the design works out is never put in from a paper.
              assert.equal(await cell(1, 'amount').inputValue(), '');
              await expect(page.locator('[data-paper-differs]')).toHaveCount(0);
              assert.deepEqual(
                await w.counts(),
                [0, 0, 0],
                'the fill saved something',
              );
            },
          );

          await t.test(
            'undo gives the form back, with what was typed',
            async () => {
              await told.getByRole('button', { name: 'Undo fill' }).click();
              await expect(page.locator('[data-paper-undone]')).toBeVisible();
              assert.equal(await lines.count(), 1);
              assert.equal(await cell(1, 'description').inputValue(), '');
              assert.equal(await box('name').inputValue(), 'My own name');
              await expect(page.locator('[data-paper-mark]')).toHaveCount(0);
            },
          );

          await t.test(
            'a total that the lines do not make is said with both figures',
            async () => {
              await fill({
                fields: { Total: '5650.00' },
                lines: { Kites: thirty(() => 'BW') },
              });
              await expect(page.locator('[data-paper-differs]')).toContainText(
                'Total: given 5650.00, but it is worked out as 4650.00.',
              );
            },
          );

          await t.test(
            'a value that somebody corrects is marked no longer; their Save saves all',
            async () => {
              await cell(1, 'pieces').fill('5');
              await page.getByRole('button', { name: 'Add line' }).click();
              await expect(lines).toHaveCount(31);
              await expect(
                lines
                  .nth(0)
                  .locator('td', {
                    has: page.locator(
                      `[name$=":${of(KITES, 'field', 'pieces')}"]`,
                    ),
                  })
                  .locator('[data-paper-mark]'),
              ).toHaveCount(0);
              await lines
                .nth(30)
                .getByRole('button', { name: 'Remove line 31' })
                .click();
              await expect(lines).toHaveCount(30);
              await page.getByRole('button', { name: 'Save draft' }).click();
              await expect(
                page.locator('main tr', { hasText: 'Kite 30' }).first(),
              ).toContainText('300.00', { timeout: 60_000 });
              await expect(
                page.locator('main tr', { hasText: 'Kite 1' }).first(),
              ).toContainText('50.00');
              assert.deepEqual(await w.counts(), [1, 30, 0]);
            },
          );

          await t.test(
            'a paper with more lines than the form takes fills nothing',
            async () => {
              await start();
              await fill({
                lines: {
                  Kites: [...thirty(() => 'BW'), ...thirty(() => 'BW')],
                },
              });
              await expect(page.locator('[data-fill-status]')).toContainText(
                'This paper has 60 lines, and this form can take 40 more. Nothing was filled in.',
              );
              assert.equal(await lines.count(), 1);
            },
          );

          await t.test(
            'the open form of one person is nothing to another',
            async () => {
              const own = await page
                .locator('[name="draftSession"]')
                .getAttribute('value');
              const reads = asked.length;
              const claim = new URLSearchParams({
                formFill: 'read',
                mode: 'document',
                surface: (await page
                  .locator('[data-form-fill]')
                  .getAttribute('data-fill-surface'))!,
                draft: own!,
                page: new URL(page.url()).search,
              });
              const answer = await fetch(
                `${w.f.app.baseUrl}/?${claim.toString()}`,
                {
                  method: 'POST',
                  headers: {
                    cookie: 'northstar-demo-actor=buyer',
                    origin: w.f.app.baseUrl,
                    'content-type': 'application/json',
                  },
                  body: JSON.stringify({
                    files: [
                      {
                        name: 'a.pdf',
                        type: 'application/pdf',
                        data: textPdf(['x']).toString('base64'),
                      },
                    ],
                  }),
                },
              );
              assert.equal(answer.status, 404, await answer.text());
              assert.equal(
                asked.length,
                reads,
                'a file was read for somebody else’s form',
              );
            },
          );

          await t.test(
            'a phone opens its camera, and the photo fills the form as a file does',
            async () => {
              // A desk has no such button.
              await expect(page.locator('[data-fill-photo]')).toBeHidden();
              const phone = await browser.newContext(devices['Pixel 7']);
              try {
                await phone.addCookies(await context.cookies());
                // Chromium for a desk does not know the attribute; a phone does.
                await phone.addInitScript(() =>
                  Object.defineProperty(HTMLInputElement.prototype, 'capture', {
                    value: 'environment',
                  }),
                );
                const own = await phone.newPage();
                own.setDefaultTimeout(20_000);
                await start(own);
                script = {
                  fields: { Name: 'Photo kites', Total: '30.00' },
                  lines: { Kites: thirty(() => 'BW').slice(0, 2) },
                };
                const camera = own.locator('[data-fill-camera]');
                assert.equal(
                  await camera.getAttribute('capture'),
                  'environment',
                );
                let goOn = () => {};
                hold = new Promise<void>((resolve) => (goOn = resolve));
                const opened = own.waitForEvent('filechooser');
                await own.getByRole('button', { name: 'Take photo' }).click();
                await (
                  await opened
                ).setFiles({
                  name: 'image.jpg',
                  mimeType: 'image/jpeg',
                  buffer: await own.screenshot({ type: 'jpeg' }),
                });
                // A second photo would be lost without a word while one is read.
                await expect(own.locator('[data-fill-photo]')).toBeDisabled();
                goOn();
                await expect(own.locator('[data-paper-in]')).toContainText(
                  '2 lines from image.jpg',
                );
                await expect(own.locator('[data-draft-line]')).toHaveCount(2);
                assert.ok(
                  asked.at(-1)!.parts.some(({ kind }) => kind === 'image'),
                );
              } finally {
                await phone.close();
              }
            },
          );

          await t.test('the reader is told no ID and no record', () => {
            for (const { system, schema } of asked)
              assert.doesNotMatch(
                system + JSON.stringify(schema),
                /northstar\.app|Works BW|[0-9a-f]{8}-[0-9a-f]{4}-/u,
              );
          });
        } finally {
          await browser.close();
        }
      },
      festivalRelease(),
      {
        scanner: { scan: async ({ digest }) => ({ clean: true, digest }) },
        model: {
          read: async (request) => {
            asked.push(request);
            await hold;
            return { text: paperReply(request, script), stop: 'end' };
          },
        },
      },
    );
  },
);
