// postgres-suite: postgres-765 (estimate 300 s)
/**
 * LINES-FOLLOW-1 in Chromium. An owner ticks in Customize what happens when a
 * line is changed later, reads it and puts it live. A person then lowers a line
 * that holds 6 hoses to 4, puts 2 of 5 back with one yes, adds a line in words
 * alone and chooses its item on the same line. Figures by hand: 6 came in, so
 * held, free and out are 6 together after every step.
 */
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import test from 'node:test';
import { chromium, type Browser } from '@playwright/test';

import { withoutFollowing } from '../helpers/lines-follow-designs.js';
import { followingSteps } from '../helpers/lines-follow-world.js';
import { ownerClicks } from '../helpers/owner-clicks.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { JOB, ns } from '../helpers/part-for-record-designs.js';
import { partForRecordService } from '../helpers/part-for-record-world.js';

test(
  'LINES-FOLLOW-1: by clicking: the choice, a line lowered, parts put back with it, and an item chosen later',
  { timeout: 900_000 },
  async () => {
    await withEphemeralPostgres(
      'lines-follow-clicks',
      async ({ connection, pool }) => {
        const w = await partForRecordService(
          withoutFollowing(),
          undefined,
          'lines-follow-clicks',
          connection,
          pool,
        );
        let browser: Browser | undefined;
        try {
          const installed = [
            chromium.executablePath(),
            '/opt/pw-browsers/chromium',
            '/usr/bin/google-chrome',
          ].find((path) => existsSync(path));
          browser = await chromium.launch({
            ...(installed ? { executablePath: installed } : {}),
          });
          const context = await browser.newContext();
          await context.addCookies([
            { name: 'northstar-demo-actor', value: 'manager', url: w.origin },
          ]);
          const page = await context.newPage();
          const o = ownerClicks(page, w.origin, w.origin);
          const { shelve, shelf, of } = followingSteps(w, pool);
          const r = of(JOB);
          const visit = (recordId: string) =>
            o.visit(
              `${w.origin}/?${new URLSearchParams({
                surface: `${ns}surface.${JOB}_detail`,
                record: recordId,
                [`${ns}parameter.${JOB}_get_legal_entity_scope`]: w.scope[2]!,
              }).toString()}`,
            );
          const edit = async (recordId: string) => {
            await visit(recordId);
            await o.press('Edit');
          };

          // The owner's four ticks, read back before the approval.
          await page.goto(`${w.origin}/?customize`);
          const form = page.locator(
            'form[data-customize-form="editLineStock"]',
            {
              has: page.locator('legend', {
                hasText: /^How Jobs holds stock/u,
              }),
            },
          );
          await form.evaluate((element) => {
            for (let up: Element | null = element; up; up = up.parentElement)
              if (up instanceof HTMLDetailsElement) up.open = true;
          });
          for (const name of [
            'follow:held',
            'follow:putBack',
            'follow:help',
            'item_later',
          ])
            await form
              .locator(`input[type="checkbox"][name="${name}"]`)
              .check();
          await form
            .getByRole('button', { name: 'Review how stock is held' })
            .click({ timeout: 180_000 });
          await page.waitForLoadState('load');
          const read = await o.text();
          assert.match(read, /The hold follows in the same save/u);
          assert.match(read, /One yes puts it back in stock/u);
          assert.match(read, /Never the stock of another record/u);
          assert.match(read, /written in words alone/u);
          await o.press('Approve', 180_000);
          await o.press('Activate now', 180_000);

          // 6 held, lowered to 4: 2 free, and the job stays open.
          const hose = await w.item('HOSE');
          await shelve(hose, '6');
          const job = await r.open('Job 14', [[hose, '6']]);
          const line = job.lines[0]!;
          await edit(job.recordId);
          await o.fill('Line 1 needed', '4');
          await o.press('Save draft');
          assert.deepEqual(await shelf(hose), { here: 6, held: 4, free: 2 });
          await edit(job.recordId);
          await o.fill('Line 1 needed', '7');
          await o.press('Save draft');
          await visit(job.recordId);
          assert.match(
            await o.text(),
            /Line 1 · Sample HOSE: it still needs 7 EA, and 6 EA is held for this record\. Nobody keeps the other 1 EA for this record\./u,
          );

          // 5 out, 3 wanted: asked on the same page, left once, then answered.
          await r.need(line, '5');
          await r.take(job.recordId);
          assert.deepEqual(await shelf(hose), { here: 1, held: 0, free: 1 });
          await edit(job.recordId);
          await o.fill('Line 1 needed', '3');
          await o.press('Save draft');
          assert.match(
            await o.text(),
            /Put 2 EA back on .+\? Not saved yet\. Line 1 · .*HOSE.*: 5 EA were taken from stock, and the line then asks for 3 EA\./u,
          );
          await o.press('Do not put anything back');
          assert.match(
            await o.text(),
            /Nothing was put back and nothing was saved\. The lines are as you typed them\./u,
          );
          assert.equal(await r.needs(line), 5);
          assert.deepEqual(await shelf(hose), { here: 1, held: 0, free: 1 });
          await o.press('Save draft');
          await o.press('Put back and save');
          assert.equal(await r.needs(line), 3);
          assert.deepEqual(await shelf(hose), { here: 3, held: 0, free: 3 });

          // A part nobody can name yet.
          const seal = await w.item('SEAL-40');
          await shelve(seal, '3');
          await edit(job.recordId);
          await o.press('Add line');
          await o.fill('Line 2 description', 'seal, about 40 mm');
          await o.fill('Line 2 needed', '1');
          await o.press('Save draft');
          await visit(job.recordId);
          assert.match(
            await o.text(),
            /Lines that have no item yet Line 2 'seal, about 40 mm': choose its item first\. Until then nothing is held or taken for it, and no bill takes it\./u,
          );
          assert.deepEqual(await shelf(seal), { here: 3, held: 0, free: 3 });
          await edit(job.recordId);
          await o.choose('Line 2 product', 'SEAL', 'Sample SEAL-40');
          await o.press('Save draft');
          assert.match(
            await o.text(),
            /Line 2 product: .*SEAL-40.*what is free of it is held for the line at once/u,
            'nobody is asked before the item is chosen',
          );
          assert.deepEqual(await shelf(seal), { here: 3, held: 0, free: 3 });
          await o.press('Confirm and save');
          assert.deepEqual(
            await shelf(seal),
            { here: 3, held: 1, free: 2 },
            await o.text(),
          );
          await visit(job.recordId);
          assert.doesNotMatch(await o.text(), /no item yet/u);
          assert.deepEqual(o.problems(), []);
        } finally {
          await browser?.close();
          await w.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
