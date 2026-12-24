// postgres-suite: postgres-310 (estimate 175 s)
/**
 * MANY-MAKERS-1 (b) clicked in a real browser: an owner adds a button that
 * makes a job for each approved phase of a project, and presses it: the names
 * stand there first.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { withManyMakersClicks } from '../helpers/many-makers-clicks.js';

const NS = 'northstar.app:';

test(
  'MANY-MAKERS-1 clicks: one for each linked record',
  { timeout: 900_000 },
  async (t) => {
    await withManyMakersClicks(
      'many-makers-clicks-linked',
      async ({ w, change, press }) => {
        await t.test('a job for each phase, by name first', async () => {
          const review = await change(
            'A button on Project creates a Job for each Phase',
            'Review button',
            async (form) => {
              await form.locator('input[name="label"]').fill('Make jobs');
              await form
                .locator(`select[name="copy ${NS}field.custom_job_name"]`)
                .selectOption({ label: 'from Name of the Phase' });
              await form.getByLabel('Approved', { exact: true }).check();
            },
          );
          assert.match(
            review,
            /for each “?Phase”? that names it through “?Project”?, is “?Approved”? and has none yet/u,
          );
          const { id, phases } = await w.project('Hall', ['Roof', 'Floor']);
          const shown = await press(
            'project',
            id,
            'custom_project_job_generate',
          );
          assert.match(
            shown.review,
            /Confirm makes 2 records, one for each linked record below.*Made for Floor Roof/u,
          );
          assert.match(shown.result, /Made 2, one for each linked record\./u);
          assert.deepEqual(
            (await w.jobs(phases)).map(({ name }) => name),
            ['Floor', 'Roof'],
          );
        });
      },
    );
  },
);
