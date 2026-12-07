/**
 * VISUAL-1 evidence: whole pages at 1280 and 390, taken against a composed
 * application on an ephemeral PostgreSQL (Docker), from whichever checkout is
 * the working directory. Not a test: run it from the repository root of the
 * tree to photograph (origin/main for "before", the packet for "after"):
 *
 *   node --import tsx docs/execution/screenshots/VISUAL-1/shoot.ts <before|after> <out-dir>
 *
 * A Customize-built record type (Equipment) is drafted, approved and activated
 * first, so every picture of it shows what an owner's own type gets.
 */
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

import { chromium, type Page } from '@playwright/test';

const [phase = 'after', outArgument = 'docs/execution/screenshots/VISUAL-1'] =
  process.argv.slice(2);
const out = resolve(outArgument);
mkdirSync(out, { recursive: true });
const root = process.cwd();
const load = (path: string) => import(pathToFileURL(resolve(root, path)).href);

const WIDTHS = [1280, 390] as const;

async function shot(page: Page, name: string, fullPage = true): Promise<void> {
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  await page.screenshot({
    path: `${out}/${phase}-${name}-${String(page.viewportSize()!.width)}.png`,
    fullPage,
  });
  console.log(`shot ${phase}-${name}-${String(page.viewportSize()!.width)}`);
}

async function addEquipment(page: Page, base: string): Promise<string> {
  await page.goto(`${base}/?customize`);
  const form = page.locator('form[data-customize-form="addRecordType"]');
  await form.locator('input[name="label"]').fill('Equipment');
  const fields: readonly (readonly [string, string, string?])[] = [
    ['Serial number', 'text'],
    ['Purchase date', 'date'],
    ['Hours used', 'number'],
    ['Insured', 'yesNo'],
    ['Condition', 'choice', 'Like new, Good, Worn, Needs repair'],
  ];
  for (const [index, [label, type, options]] of fields.entries()) {
    const n = String(index + 2);
    await form.locator(`input[name="field_${n}_label"]`).fill(label);
    await form.locator(`select[name="field_${n}_type"]`).selectOption(type);
    if (options)
      await form.locator(`input[name="field_${n}_options"]`).fill(options);
  }
  await form.locator('input[name="field_2_required"]').check();
  await form
    .locator('select[name="field_2_unique"]')
    .selectOption('everywhere');
  await form.getByRole('button', { name: 'Draft this record type' }).click();
  await page
    .locator('[data-customize-result="drafted"]')
    .waitFor({ timeout: 240_000 });
  await page
    .getByRole('button', { name: 'Approve' })
    .click({ timeout: 240_000 });
  await page
    .getByRole('button', { name: 'Activate now' })
    .click({ timeout: 240_000 });
  await page
    .locator('[data-customize-result="activated"]')
    .waitFor({ timeout: 240_000 });
  await page.getByRole('link', { name: 'Open Equipment' }).click();
  return page.url();
}

async function fillEquipment(page: Page, name: string): Promise<void> {
  await page.getByLabel('Name', { exact: true }).fill(name);
  await page.getByLabel('Serial number', { exact: true }).fill(`SN-${name}`);
  await page.getByLabel('Purchase date', { exact: true }).fill('2025-03-14');
  await page.getByLabel('Hours used', { exact: true }).fill('1240');
  await page
    .getByRole('combobox', { exact: true, name: 'Condition' })
    .selectOption({ label: 'Good' });
}

async function save(page: Page): Promise<void> {
  await page
    .locator('[data-platform-slot="record:commandBar"]')
    .getByRole('button', { name: 'Save' })
    .first()
    .click();
  await page.waitForLoadState('load');
}

async function main(): Promise<void> {
  const { withEphemeralPostgres, LINEAGE_INSTALL_VOLUME } = await load(
  'test/helpers/postgres.ts',
);
  const { startComposedApplication } = await load(
  'apps/api/src/composition-root.ts',
);
  const { scriptedModel } = await load('packages/operations-agent/src/index.ts');

  await withEphemeralPostgres(
  'visual-1-shots',
  async ({ connection }: { connection: Record<string, unknown> }) => {
    const application = await startComposedApplication({
      databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
      port: 0,
      seedProfile: 'distributor',
      assistantModel: async () => scriptedModel([() => ({ text: 'Ok.' })]),
      tenantSlug: 'visual-1-shots',
    });
    const browser = await chromium.launch({
      executablePath: '/opt/pw-browsers/chromium',
    });
    try {
      const page = await browser.newPage({
        viewport: { width: 1280, height: 800 },
      });
      page.setDefaultTimeout(60_000);
      const base: string = application.baseUrl;
      const list = await addEquipment(page, base);
      for (const name of ['Forklift FL-07', 'Scissor lift SL-02']) {
        await page.goto(list);
        await page.getByRole('link', { name: 'New', exact: true }).first().click();
        await fillEquipment(page, name);
        await save(page);
      }
      await page.goto(list);
      await page.getByRole('link', { name: 'Forklift FL-07' }).first().click();
      const record = page.url();
      await page.goto(list);
      await page.getByRole('link', { name: 'New', exact: true }).first().click();
      const create = page.url();
      await page.goto(base);
      await page
        .getByRole('navigation', { name: 'Release navigation' })
        .getByRole('link', { name: 'Customers and suppliers', exact: true })
        .click();
      await page.getByRole('link', { name: 'New', exact: true }).first().click();
      const partyCreate = page.url();

      for (const width of WIDTHS) {
        await page.setViewportSize({ width, height: width > 900 ? 800 : 844 });
        const steps: readonly [string, () => Promise<void>][] = [
          ['today', async () => { await page.goto(base); await shot(page, 'today'); }],
          ['list', async () => { await page.goto(list); await shot(page, 'custom-list'); }],
          ['record', async () => { await page.goto(record); await shot(page, 'custom-record'); }],
          [
            'create',
            async () => {
              await page.goto(create);
              await shot(page, 'custom-create');
              await page.getByLabel('Name', { exact: true }).fill('Telehandler TH-11');
              // A short window, so the form scrolls under its header.
              await page.setViewportSize({ width, height: width > 900 ? 460 : 560 });
              await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
              await page.waitForTimeout(400);
              await shot(page, 'custom-create-scrolled', false);
              await page.setViewportSize({ width, height: width > 900 ? 800 : 844 });
            },
          ],
          [
            'edit-error',
            async () => {
              await page.goto(record);
              await page.getByRole('link', { name: 'Edit', exact: true }).first().click();
              await page
                  .getByLabel('Serial number', { exact: true })
                  .fill('SN-Scissor lift SL-02');
              await page.evaluate(() => {
                const form = document.querySelector<HTMLFormElement>('#surface-record-form');
                if (form) form.noValidate = true;
              });
              await save(page);
              await shot(page, 'custom-edit-error');
            },
          ],
          ['party', async () => { await page.goto(partyCreate); await shot(page, 'party-create'); }],
        ];
        for (const [label, step] of steps) {
          try {
            await step();
          } catch (error) {
            console.error(`step ${label} at ${String(width)} failed:`, error);
          }
        }
      }
    } finally {
      await browser.close();
      await application.close();
    }
  },
  LINEAGE_INSTALL_VOLUME,
);
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
