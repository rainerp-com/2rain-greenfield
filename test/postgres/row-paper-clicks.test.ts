// postgres-suite: postgres-242 (estimate 120 s)
/**
 * YEAR-SLIPS-1, part B, clicked in a real browser: on types made up for the
 * test the owner makes a layout for the rows of a report in Customize, names it
 * on a report of its own, changes it, and takes both off again. The layout
 * cannot go while the report uses it, and no record offers it as its paper.
 */
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import test from 'node:test';
import { chromium, expect } from '@playwright/test';
import type { Pool } from 'pg';

import { historyRelease, NS } from '../helpers/change-history-fixture.js';
import { withHistoryWorld } from '../helpers/change-history-world.js';
import { manyRows, tableOf } from '../helpers/many-rows.js';
import { pdfWords } from '../helpers/row-papers-world.js';
import { COMPILE_WAIT } from '../helpers/owner-clicks.js';

const WARDEN = `${NS}:entity.custom_warden`;
const LIST = `${NS}:surface.custom_round_list`;
const DESIGN = [
  {
    kind: 'addRecordType',
    label: 'Warden',
    companyOwnership: 'entityOwned',
    fields: [
      { label: 'Name', type: 'text', required: true },
      { label: 'Hut', type: 'text' },
    ],
  },
  {
    kind: 'addRecordType',
    label: 'Round',
    companyOwnership: 'entityOwned',
    fields: [
      { label: 'Name', type: 'text', required: true },
      { label: 'Hours', type: 'quantity', unit: 'h', scale: 2 },
    ],
  },
  {
    kind: 'addLink',
    entity: `${NS}:entity.custom_round`,
    target: WARDEN,
    label: 'Warden',
    required: false,
  },
];

test(
  'a layout for the rows of a report, made, named, changed and taken off by clicks',
  { timeout: 900_000 },
  async () => {
    await withHistoryWorld(async (w) => {
      const { recordId } = await w.add('custom_warden', { name: 'Ansel' });
      let firstRound = '';
      for (const [name, hours, of] of [
        ['R-1', '3.5', recordId],
        ['R-2', '4', recordId],
        ['R-3', '1', undefined],
      ] as const) {
        const { recordId: made } = await w.add(
          'custom_round',
          { name, hours },
          of ? { warden: of } : {},
        );
        firstRound ||= made;
      }
      const browser = await chromium.launch(
        existsSync(chromium.executablePath()) ? {} : { channel: 'chrome' },
      );
      try {
        const { baseUrl } = w.f.app;
        const context = await browser.newContext();
        await context.addCookies([
          { name: 'northstar-demo-actor', value: 'manager', url: baseUrl },
        ]);
        const page = await context.newPage();
        page.setDefaultTimeout(4 * COMPILE_WAIT);
        const said = async () =>
          (await page.locator('main').innerText()).replace(/\s+/gu, ' ');
        const goLive = async () => {
          const words = await said();
          await page.getByRole('button', { name: 'Approve' }).click();
          await page.getByRole('button', { name: 'Activate now' }).click();
          await expect(page.locator('main')).toContainText(
            'The change is live',
          );
          return words;
        };
        const layouts = () =>
          page.goto(
            `${baseUrl}/?customize=1&documentTemplate=${encodeURIComponent(WARDEN)}`,
          );
        const reports = () =>
          page.goto(
            `${baseUrl}/?${new URLSearchParams({ customize: '', report: LIST }).toString()}`,
          );
        const editReport = async () => {
          await reports();
          await page
            .getByRole('navigation', { name: 'Statements beside this list' })
            .getByRole('link', { name: 'Hours by warden' })
            .click();
        };

        await layouts();
        await page
          .getByRole('link', { name: 'New layout for the rows of a report' })
          .click();
        await page.getByLabel('Name of the layout').fill('Hours of a warden');
        await page.getByLabel('Heading').fill('Hours');
        await page
          .getByLabel('Of your company 1')
          .selectOption({ label: 'Name' });
        await page.locator('[name="field_0"]').selectOption({ index: 1 });
        await page.getByRole('button', { name: 'Draft layout' }).click();
        const made = await goLive();
        assert.match(made, /made by a report that names it, one for each/u);
        assert.match(made, /Shows the figures of the row/u);

        await reports();
        await page
          .locator('[data-report-sources]')
          .getByRole('link', { name: 'Round', exact: true })
          .first()
          .click();
        await page.getByLabel('Report name').fill('Hours by warden');
        await page
          .locator('[name="by0.column"]')
          .selectOption({ label: 'Warden › the record itself' });
        await page
          .locator('[name="figure0.column"]')
          .selectOption({ label: 'Hours' });
        await page
          .locator('[name="papersLayout"]')
          .selectOption({ label: 'Hours of a warden' });
        await page.locator('[name="papersLeast"]').fill('2');
        await page.getByRole('button', { name: 'Draft report' }).click();
        const named = await goLive();
        assert.match(named, /Makes a paper for each Warden › the record/u);
        assert.match(
          named,
          /No paper is made where “Hours” .* smaller than 2/u,
        );

        // No record is asked for such a paper by itself.
        const record = await fetch(
          `${baseUrl}/?${new URLSearchParams({
            surface: `${NS}:surface.custom_warden_detail`,
            record: recordId,
            [`${NS}:parameter.custom_warden_get_legal_entity_scope`]: w.f.scope,
          }).toString()}`,
          { headers: { cookie: 'northstar-demo-actor=manager' } },
        );
        const shown = await record.text();
        assert.match(shown, /Ansel/u);
        assert.doesNotMatch(shown, /Hours of a warden/u);

        // ---- the papers themselves: one press, a look, one yes
        const reportPage = `${baseUrl}/?${new URLSearchParams({
          surface: (await reportSurface(w.f.pool))!,
          [`${NS}:parameter.custom_round_list_legal_entity_scope`]: w.f.scope,
        }).toString()}`;
        await page.goto(reportPage);
        await page.getByRole('link', { name: 'Make papers' }).click();
        const looked = await said();
        assert.match(looked, /1 paper: 1 is new/u);
        assert.match(looked, /No paper for 1 row that names no record/u);
        await page.getByRole('button', { name: 'Make these papers' }).click();
        await expect(page.locator('main')).toContainText(
          'The papers are made and kept',
        );
        const paper = page.getByRole('link', { name: 'Paper 1', exact: true });
        const file = await context.request.get(
          baseUrl + (await paper.getAttribute('href'))!,
        );
        assert.equal(file.headers()['content-type'], 'application/pdf');
        assert.match(pdfWords(await file.body()), /Hours: 7\.5 h/u);
        // Again: everything is as it was, and there is no yes to press.
        await page.goto(reportPage);
        await page.getByRole('link', { name: 'Make papers' }).click();
        await expect(page.locator('main')).toContainText(
          'there is nothing to make',
        );
        await expect(
          page.getByRole('button', { name: 'Make these papers' }),
        ).toHaveCount(0);

        // More than one file: one press saves them all, one after the other.
        const rounds = await tableOf(w.f.pool, firstRound);
        const wardens = await tableOf(w.f.pool, recordId);
        const id = `('00000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid`;
        await manyRows(w.f.pool, wardens, 30, { record_id: id });
        const link = Object.entries(rounds.row).find(
          ([, value]) => value === recordId,
        )![0];
        await manyRows(w.f.pool, rounds, 30, { [link]: id });
        await page.goto(reportPage);
        await page.getByRole('link', { name: 'Make papers' }).click();
        await page.getByRole('button', { name: 'Make these papers' }).click();
        const saved: string[] = [];
        page.on('download', (one) => saved.push(one.suggestedFilename()));
        await page.getByRole('button', { name: /^Save all/u }).click();
        await expect(page.locator('[data-print-said]')).toHaveText(
          'All 2 files are saved.',
        );
        assert.deepEqual(saved, ['Papers 1 to 25.pdf', 'Papers 26 to 31.pdf']);

        // It opens in its own form again, as it was, and is changed there.
        await layouts();
        await page.getByRole('link', { name: 'Revise' }).click();
        assert.equal(await page.getByLabel('Heading').inputValue(), 'Hours');
        await page
          .getByLabel('What the report divides the figures by')
          .fill('By month');
        await page.getByRole('button', { name: 'Draft layout' }).click();
        assert.match(await goLive(), /as a table “By month”/u);

        // In use it stays; without the papers on the report it goes.
        await layouts();
        await page.getByRole('button', { name: 'Draft retirement' }).click();
        await expect(page.locator('main')).toContainText(
          'The report “Hours by warden” makes a paper for each row by this layout',
        );
        await editReport();
        assert.equal(
          await page.locator('[name="papersLeast"]').inputValue(),
          '2',
        );
        await page
          .locator('[name="papersLayout"]')
          .selectOption({ label: 'No papers' });
        await page.getByRole('button', { name: 'Draft report' }).click();
        await goLive();
        await layouts();
        await page.getByRole('button', { name: 'Draft retirement' }).click();
        await goLive();
        // The button went with the choice; what was made stays kept.
        await page.goto(reportPage);
        await expect(page.locator('main')).toContainText('Hours by warden');
        await expect(
          page.getByRole('link', { name: 'Make papers' }),
        ).toHaveCount(0);
        assert.equal(
          (await w.f.pool.query('SELECT FROM platform.report_papers')).rowCount,
          31,
        );
        await editReport();
        await expect(page.locator('[data-row-papers]')).toContainText(
          'There is no layout yet',
        );
      } finally {
        await browser.close();
      }
    }, historyRelease(DESIGN));
  },
);

/** Where the one report of this company has its page. */
async function reportSurface(pool: Pool) {
  const { rows } = await pool.query<{ id: string }>(
    `SELECT s->>'surfaceId' AS id FROM platform.active_release_pointers p
       JOIN platform.tenant_releases r USING (tenant_id,environment_id,release_id)
       JOIN platform.app_package_revisions v ON (v.tenant_id,v.revision_id)=(r.tenant_id,r.app_package_revision_id),
       jsonb_array_elements(convert_from(v.desired_state,'UTF8')::jsonb->'surfaces') s
      WHERE s #>> '{report,body,engine,papers,layout}' IS NOT NULL`,
  );
  return rows[0]?.id;
}
