// postgres-suite: postgres-145 (estimate 480 s)
/**
 * CLOCK-FIX-1 by clicking, in a real browser on the running application: an
 * owner adds the three changes on their Customize forms, each approved and
 * made live; Ana clocks her day and her job, a wrong entry is put right by
 * the person named for it, a closed job takes no clock, and the last change
 * is rolled back.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import {
  openCustomizeService,
  startComposedApplication,
} from '../../apps/api/src/composition-root.js';
import { COMPANY, NS, worldOver } from '../agent/agent-world.js';
import { clicksOn } from '../helpers/happened-world.js';
import {
  JOB,
  JOB_ID,
  lineTypes,
  patch,
  withClocks,
} from '../helpers/line-host-fixture.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { move, task } from '../helpers/three-in-one.js';
import {
  SCOPE,
  timeWorld,
  type TimeWorld,
} from '../helpers/time-clock-world.js';
import { nameFor } from '../helpers/time-correctors.js';

const DAY = 'custom_work_day';
const base = JSON.parse(
  readFileSync('apps/web/release/app.authored.json', 'utf8'),
) as Record<string, unknown>;
/** A job people clock on, and a record type for their days. */
const DESIGN = {
  kind: 'changeSet',
  patches: [
    ...withClocks(base, [lineTypes[0]!, lineTypes[2]!], [JOB_ID]).flatMap(
      (one) => (one.kind === 'changeSet' ? one.patches : [one]),
    ),
    patch({
      kind: 'addRecordType',
      label: 'Work day',
      companyOwnership: 'entityOwned',
      fields: [{ label: 'Name', type: 'text', required: true }],
    }),
  ],
};

test(
  'an owner adds the stages, the corrections and the day by clicking; the day, a wrong entry and a closed job behave as they were told',
  { timeout: 900_000 },
  async () => {
    await withEphemeralPostgres(
      'clock-fix-clicks',
      async ({ connection }) => {
        const options = {
          databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
          tenantSlug: 'clock-fix-clicks',
        };
        const app = await startComposedApplication({ ...options, port: 0 });
        const opened = await openCustomizeService(options);
        const { o, page, close } = await clicksOn(app.baseUrl);
        let world: TimeWorld | undefined;
        try {
          const set = await opened.service.draft(
            DESIGN as never,
            'visualBuilder',
          );
          assert.ok(set.status === 'drafted', JSON.stringify(set));
          await opened.service.approve(set.patchId);
          await opened.service.activate(set.patchId);

          const main = page.locator('main');
          const text = async () =>
            (await main.innerText()).replace(/\s+/gu, ' ');
          /** Its form on Customize, what the approver reads, live. */
          const publish = async (
            legend: string,
            on: string,
            fill: () => Promise<void>,
            says: readonly RegExp[],
          ) => {
            await page.goto(`${app.baseUrl}/?customize`);
            const form = page
              .locator('form')
              .filter({ has: page.getByText(legend, { exact: true }) });
            await form
              .locator('select[name=offer]')
              .selectOption({ label: on });
            await form.getByRole('button', { name: 'Continue' }).click();
            await fill();
            await page
              .getByRole('button', { name: 'Draft change' })
              .click({ timeout: 120_000 });
            const read = await text();
            for (const line of says) assert.match(read, line);
            await main
              .getByRole('button', { name: 'Approve' })
              .click({ timeout: 180_000 });
            await main
              .getByRole('button', { name: 'Activate now' })
              .click({ timeout: 180_000 });
            assert.match(await text(), /The change is live/u);
          };
          await publish(
            'Where a clock may start',
            'Job',
            () => page.getByLabel('Open', { exact: true }).check(),
            [
              /People can clock in on Job only while it is Open\./u,
              /Clock out is always possible\./u,
            ],
          );
          await publish('Correct time', 'Job', () => Promise.resolve(), [
            /New permission, given by name only: “Correct Job time”\. Nobody holds it when this goes live\./u,
            /the owner does not hold it either/u,
          ]);
          const clockTheDay = () =>
            publish(
              'Clock the whole day',
              'Work day',
              () => Promise.resolve(),
              [/Adds to the Work day page: Start the day, End the day/u],
            );
          await clockTheDay();

          const w = (world = await timeWorld('clock-fix-clicks', undefined, {
            ...worldOver(
              app.runtime,
              String(connection.database),
              options.databaseUrl,
              options.tenantSlug,
            ),
            close: () => Promise.resolve(),
          } as never));
          await w.link(w.ana);
          const job = await w.record(JOB, 'Repair the gate');
          const day = await w.record(DAY, 'Monday');
          const address = (local: string, recordId: string) =>
            `${app.baseUrl}/?${new URLSearchParams({ surface: `${NS}:surface.${local}_detail`, record: recordId, [SCOPE(local)]: COMPANY }).toString()}`;
          const [onJob, onDay] = [address(JOB, job), address(DAY, day)];
          // The company's calendar is six hours behind UTC in May.
          const at = (time: string) =>
            w.clock(new Date(`2031-05-06T${time}:00-06:00`).toISOString());
          const press = async (where: string, label: string) => {
            await o.visit(where);
            await task(o, label);
          };

          const rollBack = async () => {
            await page.goto(`${app.baseUrl}/?customize`);
            await page
              .getByRole('button', { name: 'Roll back the latest change' })
              .click({ timeout: 180_000 });
            assert.match(await text(), /The change is rolled back/u);
          };

          // The clock of the day is taken back while it is the last change: it
          // is gone from its page, and its entry is kept.
          await w.clock('2031-05-05T14:00:00.000Z');
          await press(onDay, 'Start the day as Ana Ruiz');
          await w.clock('2031-05-05T15:00:00.000Z');
          await press(onDay, 'End the day as Ana Ruiz');
          assert.equal((await w.heads()).length, 1);
          await rollBack();
          await o.visit(onDay);
          assert.equal(await o.offers('Start the day as Ana Ruiz'), false);
          assert.equal((await w.heads()).length, 1, 'a roll back lost time');
          await clockTheDay();

          // What “My time” and “Your days” were: the lists that Customize says
          // are ready, added with one press.
          await page.goto(`${app.baseUrl}/?customize`);
          const lists = page.locator('[data-ready-lists]');
          await lists.evaluate((element) => {
            for (let at: Element | null = element; at; at = at.parentElement)
              if (at instanceof HTMLDetailsElement) at.open = true;
          });
          await lists
            .getByRole('button', {
              name: 'Add “Time”, “Time by day”, “Whole days”',
            })
            .click({ timeout: 120_000 });
          await main
            .getByRole('button', { name: 'Approve' })
            .click({ timeout: 180_000 });
          await main
            .getByRole('button', { name: 'Activate now' })
            .click({ timeout: 180_000 });
          assert.match(await text(), /The change is live/u);

          await at('08:00');
          await press(onDay, 'Start the day as Ana Ruiz');
          await at('08:15');
          await press(onJob, 'Clock in as Ana Ruiz');
          const bar = await page
            .locator('[data-time-clock-indicator]')
            .innerText();
          assert.match(bar, /Your day · Monday · since 08:00/u);
          assert.match(bar, /Clocked in · Repair the gate · since 08:15/u);
          await at('10:15');
          await press(onJob, 'Clock out as Ana Ruiz');
          await at('11:00');
          await press(onJob, 'Clock in as Ana Ruiz');
          await at('14:30');
          await press(onJob, 'Clock out as Ana Ruiz');
          await at('16:30');
          await press(onDay, 'End the day as Ana Ruiz');
          const myTime = async () => {
            await page.goto(
              `${app.baseUrl}/?${new URLSearchParams({ surface: `${NS}:surface.custom_whole_days_list`, [`${NS}:parameter.${DAY}_list_legal_entity_scope`]: COMPANY, [`${NS}:parameter.${JOB}_list_legal_entity_scope`]: COMPANY }).toString()}`,
            );
            return text();
          };
          assert.match(
            await myTime(),
            /Monday May 6, 2031 .*8\.5 h 5\.5 h 3 h/u,
          );

          // Ana holds every right, and still does not correct time.
          const correct = page.getByRole('button', {
            name: /^Correct time: .*Ana Ruiz/u,
          });
          await o.visit(onJob);
          assert.equal(await correct.count(), 0, 'Correct is shown to anybody');
          const take = await nameFor(w, w.ana, [JOB]);
          await o.visit(onJob);
          await correct.first().click();
          await page.getByLabel('To', { exact: true }).fill('2031-05-06T09:45');
          await page.getByLabel('Reason').fill('Left at a quarter to ten');
          await page
            .getByRole('button', { name: 'Review', exact: true })
            .click();
          const review = await text();
          assert.match(review, /08:15 to 10:15 \(2 h 0 min\)/u);
          assert.match(review, /08:15 to 09:45 \(1 h 30 min\)/u);
          await page
            .getByRole('button', { name: 'Correct time', exact: true })
            .click();
          assert.match(await text(), /The time of Ana Ruiz is .* now\./u);
          await o.visit(onJob);
          assert.match(await text(), /Corrected/u);
          assert.match(
            await myTime(),
            /8\.5 h 5 h 3\.5 h/u,
            'the day does not follow a corrected job',
          );

          // Taken away while the form is open: the next press is refused.
          await o.visit(onJob);
          await correct.first().click();
          await take();
          await page.getByLabel('To', { exact: true }).fill('2031-05-06T09:00');
          await page.getByLabel('Reason').fill('Too late');
          await page
            .getByRole('button', { name: 'Review', exact: true })
            .click();
          assert.match(await text(), /not here for you to correct/u);

          // A closed job takes no clock, and the page says why.
          await o.visit(onJob);
          await move(o, 'Close');
          await o.visit(onJob);
          assert.equal(await o.offers('Clock in as Ana Ruiz'), false);
          assert.match(
            await text(),
            /This Job is Closed\. People can clock in only while it is Open\. Clocking out is always possible\./u,
          );

          // Added by hand on the closed job: the page says so before the yes.
          const again = await nameFor(w, w.ana, [JOB]);
          await o.visit(onJob);
          await o.press('Add time');
          const box = (name: string) =>
            page.locator(`[name="${NS}:input.${JOB}_add_time_${name}"]`);
          const ana = box('person')
            .locator('option')
            .filter({ hasText: 'Ana Ruiz' });
          await box('person').selectOption((await ana.getAttribute('value'))!);
          await box('from').fill('2031-05-06T14:45');
          await box('to').fill('2031-05-06T15:15');
          await o.fill('Reason', 'Swept the yard');
          await o.press('Review Add time');
          const adding = await text();
          assert.match(adding, /2031-05-06 14:45/u);
          assert.match(
            adding,
            /This Job is Closed, so it is finished now\./u,
            'time goes onto a closed job without a word',
          );
          await o.press('Confirm Add time');
          assert.match(await text(), /Add time: done/u);
          assert.match(await myTime(), /8\.5 h 5\.5 h 3 h/u);
          await again();

          // The lists are taken back: the address says so, the day's clock is
          // still there, and the time on jobs is as it was.
          await rollBack();
          await o.visit(onDay);
          assert.equal(await o.offers('Start the day as Ana Ruiz'), true);
          await o.visit(onJob);
          assert.match(await text(), /Corrected/u);
          await page.goto(`${app.baseUrl}/?myTime`);
          assert.equal(await page.locator('[data-no-list-yet]').count(), 1);
          assert.equal((await w.heads()).length, 5, 'a roll back lost time');
        } catch (error) {
          // What the person saw, for whoever reads a red run.
          console.error(
            '\n' +
              o.trace().slice(-8).join('\n') +
              '\n' +
              (await o.text().catch(() => 'no page')),
          );
          throw error;
        } finally {
          await world?.close();
          await close();
          await opened.close();
          await app.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
