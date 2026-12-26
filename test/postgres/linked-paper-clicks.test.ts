// postgres-suite: postgres-550 (estimate 300 s)
/**
 * PAPERS-LINKED-1, clicked: the owner designs the paper of a job on the
 * Customize form, reads what the approver reads, approves and goes live; a
 * person opens the job, sees its total and makes the paper with that total. One
 * who may not see the sections is asked first, and only a second press makes
 * the paper without them.
 */
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import test from 'node:test';

import { chromium, type Browser } from '@playwright/test';
import { startComposedApplication } from '../../apps/api/src/composition-root.js';
import {
  parseCustomizationPatch,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import { installableRelease } from '../helpers/combined-business.js';
import { documentPdfText } from '../helpers/document-pdf-text.js';
import { JOB } from '../helpers/linked-paper-design.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

const TYPES = parseCustomizationPatch({ kind: 'changeSet', patches: JOB.type });

test(
  'a person designs a paper of linked records by clicking, and another makes it',
  { timeout: 900_000 },
  async () => {
    assert.equal(TYPES.status, 'parsed', JSON.stringify(TYPES));
    await withEphemeralPostgres(
      'linked-paper-clicks',
      async ({ connection: c, pool }) => {
        await pool.query(
          "ALTER DATABASE postgres SET north_star.isolated_document_demo = 'on'",
        );
        const app = await startComposedApplication({
          databaseUrl: `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`,
          tenantSlug: 'linked-paper-clicks',
          compiledApplication: installableRelease([
            (TYPES as { patch: CustomizationPatch }).patch,
          ]),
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
          });
          const faults: string[] = [];
          page.on('pageerror', (error) => faults.push(error.message));
          const main = page.locator('main');

          await page.goto(
            `${app.baseUrl}/?${new URLSearchParams({ customize: '1', documentTemplate: JOB.entity }).toString()}`,
          );
          const form = page.locator(
            '[data-customize-form="addDocumentTemplateRevision"]',
          );
          const linked = form.locator('details').filter({
            has: page.locator('summary', { hasText: 'Records that link here' }),
          });
          const under = form.locator('details').filter({
            has: page.locator('summary', { hasText: 'Under the tables' }),
          });
          const section = (label: string) => ({
            label: `Section (Job) · ${label}`,
          });
          await form.getByLabel('Template name').fill('Job paper');
          await form.getByLabel('Heading', { exact: true }).fill('Our offer');
          await form
            .locator('select[name="field_0"]')
            .selectOption({ label: 'Name (custom job get)' });
          await linked.locator('summary').click();
          await linked.getByLabel('Table heading').fill('What we will build');
          for (const [name, label] of [
            ['linked_0', 'Name'],
            ['linked_1', 'Price'],
            ['linkedOrder', 'Position'],
            ['linkedSum', 'Price'],
          ])
            await linked
              .locator(`select[name="${name!}"]`)
              .selectOption(section(label!));
          await linked
            .locator('select[name="linkedLine_0"]')
            .selectOption({ label: 'Section (Job) · Parts · What' });
          await under.locator('summary').click();
          await under
            .locator('select[name="under_0"]')
            .selectOption({ label: 'Discount (custom job get)' });
          await under.locator('select[name="under_1"]').selectOption({
            label: 'Agreed total, worked out (custom job get)',
          });
          await form
            .getByRole('button', { name: 'Draft template revision' })
            .click({ timeout: 120_000 });
          const told = await main.innerText();
          for (const words of [
            'every record of Section that links here',
            'in order of “Position”',
            'adds up “Price” as “Total”',
            'Under each of them it shows Parts',
            'the figure “Agreed total”',
            'named to them first and left out only when they agree',
          ])
            assert.ok(told.includes(words), `${words} in:\n${told}`);
          await main
            .getByRole('button', { name: 'Approve' })
            .click({ timeout: 180_000 });
          await main
            .getByRole('button', { name: 'Activate now' })
            .click({ timeout: 180_000 });
          assert.match(await main.innerText(), /The change is live/u);

          const world = worldOver(app.runtime, String(c.database));
          const job = (
            await world.create('custom_job', { name: 'Gate', discount: '-30' })
          ).recordId;
          for (const [index, [name, price]] of [
            ['Posts', '2400'],
            ['Frame', '1500'],
            ['Doors', '700'],
          ].entries())
            await world.create(
              'custom_section',
              { name: name!, position: String(index), price: price! },
              { job },
            );
          const open = async () => {
            await page.goto(
              `${app.baseUrl}/?${new URLSearchParams({
                surface: 'northstar.app:surface.custom_job_detail',
                record: job,
                'northstar.app:parameter.custom_job_get_legal_entity_scope':
                  COMPANY,
              }).toString()}`,
            );
            const panel = page.locator('details[data-documents]');
            await panel.locator('summary').click();
            return panel;
          };
          const press = (panel: Awaited<ReturnType<typeof open>>) =>
            panel.getByRole('button', { name: 'Generate PDF' }).click();
          const papers = async () =>
            (
              await pool.query<{ bytes: Buffer }>(
                `SELECT b.bytes FROM platform.document_versions v JOIN platform.document_blobs b
                  USING (tenant_id,environment_id,owner_scope,digest)
                  WHERE v.record_id=$1 ORDER BY v.created_at`,
                [job],
              )
            ).rows.map(({ bytes }) => documentPdfText(bytes));

          const seen = await open();
          assert.match(
            await main.innerText(),
            /Agreed total\s+4,?570(?:\.00)?\s/u,
            'the page says its total',
          );
          await press(seen);
          await page.getByText('PDF attached.').waitFor();
          const [whole] = await papers();
          assert.ok(whole!.includes('What we will build'), whole);
          assert.ok(whole!.includes('Agreed total: 4,570.00'), whole);

          await pool.query(
            "UPDATE platform.current_policy_permission_grants SET revoked_at=clock_timestamp() WHERE permission_id='northstar.app:permission.custom_section_read' AND revoked_at IS NULL",
          );
          const asked = await open();
          await press(asked);
          await page.getByText('This paper leaves out').waitFor();
          assert.match(
            await asked.locator('[data-documents-status]').innerText(),
            /“What we will build”, “Agreed total”\. Nothing was made\. Press Generate PDF again to make it without them\./u,
          );
          assert.equal((await papers()).length, 1, 'made before the yes');
          await press(asked);
          await page.getByText('PDF attached.').waitFor();
          const [, without] = await papers();
          assert.ok(without!.includes('Discount: -30.00'), without);
          assert.ok(!without!.includes('Agreed total'), without);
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
