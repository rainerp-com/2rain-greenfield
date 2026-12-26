// postgres-suite: postgres-658 (estimate 220 s)
/**
 * PAPER-NAMES-1, clicked: the owner designs a packing slip and a work order on
 * the Customize form, choosing fields of linked records by the words of the
 * lists, reads what the approver reads, approves and goes live; a person opens
 * the slip and the job and makes both papers.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';

import { chromium, type Browser, type Page } from '@playwright/test';
import { startComposedApplication } from '../../apps/api/src/composition-root.js';
import {
  parseCustomizationPatch,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import { installableRelease } from '../helpers/combined-business.js';
import { documentPdfText } from '../helpers/document-pdf-text.js';
import {
  entity,
  JOB_TYPES,
  SLIP_TYPES,
} from '../helpers/paper-names-design.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

const TYPES = [SLIP_TYPES, JOB_TYPES].map((patches) => {
  const result = parseCustomizationPatch({ kind: 'changeSet', patches });
  assert.equal(result.status, 'parsed', JSON.stringify(result));
  return (result as { patch: CustomizationPatch }).patch;
});
/** Where a person wants to look at the pages and papers; unset in CI. */
const SHOW = process.env.PAPER_NAMES_SHOW;

test(
  'a person designs a packing slip and a work order by clicking, and makes both',
  { timeout: 900_000 },
  async () => {
    await withEphemeralPostgres(
      'paper-names-clicks',
      async ({ connection: c, pool }) => {
        await pool.query(
          "ALTER DATABASE postgres SET north_star.isolated_document_demo = 'on'",
        );
        const app = await startComposedApplication({
          databaseUrl: `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`,
          tenantSlug: 'paper-names-clicks',
          compiledApplication: installableRelease(TYPES),
          port: 0,
          documentDemoScanner: true,
        });
        const installed = [
          chromium.executablePath(),
          '/opt/pw-browsers/chromium',
          '/usr/bin/google-chrome',
        ].find((path) => existsSync(path));
        let browser: Browser | undefined;
        try {
          browser = await chromium.launch(
            installed ? { executablePath: installed } : {},
          );
          const page = await browser.newPage({
            viewport: { width: 1280, height: 900 },
            deviceScaleFactor: SHOW ? 2 : 1,
          });
          const faults: string[] = [];
          page.on('pageerror', (error) => faults.push(error.message));
          const main = page.locator('main');
          const show = async (name: string, of: Page = page) => {
            if (!SHOW) return;
            mkdirSync(SHOW, { recursive: true });
            await of.screenshot({
              path: join(SHOW, `${name}.png`),
              fullPage: name.startsWith('form'),
            });
          };

          const design = async (
            type: string,
            name: string,
            fields: readonly string[],
            table: {
              readonly heading: string;
              readonly columns: readonly string[];
            } | null,
            words: readonly string[],
          ) => {
            await page.goto(
              `${app.baseUrl}/?${new URLSearchParams({ customize: '1', documentTemplate: entity(type) }).toString()}`,
            );
            const form = page.locator(
              '[data-customize-form="addDocumentTemplateRevision"]',
            );
            await form.getByLabel('Template name').fill(name);
            await form
              .getByLabel('Document kind')
              .selectOption({ label: 'Work order' });
            await form.getByLabel('Heading', { exact: true }).fill(name);
            for (const [index, label] of fields.entries())
              await form
                .locator(`select[name="field_${String(index)}"]`)
                .selectOption({ label: `${label} (custom ${type} get)` });
            if (table) {
              const lines = form.locator('details').filter({
                has: page.locator('summary', { hasText: 'Line table' }),
              });
              await lines.locator('summary').click();
              await lines.getByLabel('Table heading').fill(table.heading);
              for (const [index, label] of table.columns.entries())
                await lines
                  .locator(`select[name="column_${String(index)}"]`)
                  .selectOption({ label: `Lines · ${label}` });
            }
            await show(`form-${type}`);
            await form
              .getByRole('button', { name: 'Draft template revision' })
              .click({ timeout: 120_000 });
            const told = await main.innerText();
            for (const one of words)
              assert.ok(told.includes(one), `${one} in:\n${told}`);
            await show(`approver-${type}`);
            await main
              .getByRole('button', { name: 'Approve' })
              .click({ timeout: 180_000 });
            await main
              .getByRole('button', { name: 'Activate now' })
              .click({ timeout: 180_000 });
            assert.match(await main.innerText(), /The change is live/u);
          };
          await design(
            'slip',
            'Packing slip',
            ['Name', 'Client · Name', 'Client · Address', 'Request · Name'],
            {
              heading: 'In the box',
              columns: ['Quantity', 'Part · SKU', 'Part · Item name'],
            },
            [
              '“Client · Address”',
              'rights of the person who makes the paper',
              'never reads those records again',
            ],
          );
          await design(
            'job',
            'Work order',
            [
              'Name',
              'Machine · Serial number',
              'Machine · Site · Name',
              'Machine · Site · Address',
            ],
            null,
            ['“Machine · Site · Name”', 'then Site, linked by'],
          );

          const world = worldOver(app.runtime, String(c.database));
          const filter = randomUUID();
          const done = await world.invoke('item_create', {
            recordId: filter,
            values: {
              'northstar.app:field.item_name': 'Filter 10 inch',
              'northstar.app:field.item_sku': 'F-10',
              'northstar.app:field.item_base_unit': 'EA',
            },
            relations: {},
          });
          assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
          const add = async (
            ...[local, values, links]: Parameters<typeof world.create>
          ) => (await world.create(`custom_${local}`, values, links)).recordId;
          const client = await add('client', {
            name: 'Maple Farm',
            address: '12 Hill Road',
          });
          const request = await add('request', { name: 'Order 7' }, { client });
          await add(
            'request_lines',
            { line_number: '1', quantity: '6' },
            { parent: request, part: filter },
          );
          const slip = await add(
            'slip',
            { name: 'Slip 1' },
            { client, request },
          );
          await add(
            'slip_lines',
            { line_number: '1', quantity: '3' },
            { parent: slip, part: filter },
          );
          const site = await add('site', {
            name: 'North barn',
            address: '4 Mill Lane',
          });
          const machine = await add(
            'machine',
            { name: 'Loader 7', serial_number: 'SN-4471' },
            { site },
          );
          const job = await add('job', { name: 'Job 9' }, { machine });

          const makes = async (type: string, record: string) => {
            await page.goto(
              `${app.baseUrl}/?${new URLSearchParams({
                surface: `northstar.app:surface.custom_${type}_detail`,
                record,
                [`northstar.app:parameter.custom_${type}_get_legal_entity_scope`]:
                  COMPANY,
              }).toString()}`,
            );
            const panel = page.locator('details[data-documents]');
            await panel.locator('summary').click();
            await panel.getByRole('button', { name: 'Generate PDF' }).click();
            await page.getByText('PDF attached.').waitFor();
            await show(`record-${type}`);
            const { rows } = await pool.query<{ bytes: Buffer }>(
              `SELECT b.bytes FROM platform.document_versions v JOIN platform.document_blobs b
                USING (tenant_id,environment_id,owner_scope,digest) WHERE v.record_id=$1`,
              [record],
            );
            assert.equal(rows.length, 1);
            if (SHOW) writeFileSync(join(SHOW, `${type}.pdf`), rows[0]!.bytes);
            return documentPdfText(rows[0]!.bytes);
          };
          const packing = await makes('slip', slip);
          for (const one of [
            'Client · Name: Maple Farm',
            'Client · Address: 12 Hill Road',
            'Request · Name: Order 7',
            'F-10',
            'Filter 10 inch',
          ])
            assert.ok(packing.includes(one), `${one} in:\n${packing}`);
          const box = packing.slice(packing.indexOf('In the box'));
          assert.match(box, /(^|\D)3(\D|$)/u);
          assert.doesNotMatch(box, /(^|\D)6(\D|$)/u);
          const work = await makes('job', job);
          for (const one of [
            'Machine · Serial number: SN-4471',
            'Machine · Site · Name: North barn',
            'Machine · Site · Address: 4 Mill Lane',
          ])
            assert.ok(work.includes(one), `${one} in:\n${work}`);
          assert.deepEqual(faults, []);
        } finally {
          await browser?.close();
          await app.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
