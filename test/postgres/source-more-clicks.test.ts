// postgres-suite: postgres-754 (estimate 240 s)
/**
 * SOURCES-MORE-1, clicked in a real browser: a pottery makes a list of the hours
 * at its kilns and one of what waits for a yes, over a record type named
 * nowhere in the code. It names them, chooses and orders their columns, says how
 * far back the hours go, and changes all of that again.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { startComposedApplication } from '../../apps/api/src/composition-root.js';
import type { CustomizationPatch } from '../../packages/customization/src/index.js';
import { COMPANY, NS, worldOver } from '../agent/agent-world.js';
import { releaseOf } from '../helpers/clocks-fixture.js';
import { clicksOn } from '../helpers/happened-world.js';
import { readApp } from '../helpers/labour-cost-fixture.js';
import { applied, withClocks } from '../helpers/line-host-fixture.js';
import { listClicks } from '../helpers/list-clicks.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { timeWorld, type TimeWorld } from '../helpers/time-clock-world.js';

const KILN = 'custom_kiln';
const kiln = `${NS}:entity.${KILN}`;
const pottery = () => {
  const base = readApp();
  const chain = [
    {
      kind: 'addRecordType',
      label: 'Kiln',
      companyOwnership: 'entityOwned',
      fields: [{ label: 'Name', type: 'text', required: true }],
    },
    {
      kind: 'declareLifecycle',
      entity: kiln,
      initial: 'Cold',
      states: [{ label: 'Cold' }, { label: 'Firing' }],
      transitions: [{ label: 'Light', from: 'Cold', to: 'Firing' }],
    },
    { kind: 'requireApproval', entity: kiln, action: 'Light' },
  ] as unknown as CustomizationPatch[];
  const authored = applied(base, withClocks(base, chain, [kiln]));
  return releaseOf({ ...authored, package: base.package });
};

test('SOURCES-MORE-1 clicks', { timeout: 900_000 }, async (t) => {
  await withEphemeralPostgres(
    'source-more-clicks',
    async ({ connection: c }) => {
      const options = {
        databaseUrl: `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`,
        tenantSlug: 'source-more-clicks',
      };
      const app = await startComposedApplication({
        ...options,
        compiledApplication: pottery() as never,
        port: 0,
      });
      const { page, close } = await clicksOn(app.baseUrl);
      let world: TimeWorld | undefined;
      try {
        page.setDefaultTimeout(20_000);
        const w = (world = await timeWorld('source-more-clicks', undefined, {
          ...worldOver(
            app.runtime,
            String(c.database),
            options.databaseUrl,
            options.tenantSlug,
          ),
          close: () => Promise.resolve(),
        } as never));
        await w.link(w.ana);
        await w.link(w.ben);
        const { said, form, setUp, columns, ship, rows, heads, ...clicks } =
          listClicks(page, app.baseUrl);
        // There are two companies here, so the page is opened in one of them.
        const fromMenu = async (name: string) => {
          await clicks.fromMenu(name);
          const at = new URL(page.url());
          at.searchParams.set(
            `${NS}:parameter.${KILN}_list_legal_entity_scope`,
            COMPANY,
          );
          await page.goto(at.href);
        };
        const [big, small] = [
          await w.record(KILN, 'Big kiln'),
          await w.record(KILN, 'Small kiln'),
        ];
        // Yesterday, by the clock: 2 h and 1.5 h.
        const at = (hour: number, minute = 0) => {
          const day = new Date(Date.now() - 86_400_000);
          day.setUTCHours(hour, minute, 0, 0);
          return w.clock(day.toISOString());
        };
        await at(8);
        await w.clockIn(w.ana, KILN, big);
        await w.clockIn(w.ben, KILN, small);
        await at(9, 30);
        for (const [who, minute] of [
          [w.ben, 30],
          [w.ana, 60],
        ] as const) {
          await at(9, minute);
          await w.run(who.actor, async (view) => {
            const [open] = (await app.runtime.timeClock.myOpenEntries(view))
              .entries;
            await app.runtime.timeClock.ownClockOut(view, {
              entryId: open!.entryId,
              entryRevision: open!.revision,
            });
          });
        }
        await w.clock(null);

        await t.test('hours at the kilns, a list of their own', async () => {
          await setUp('New list: Clocked time');
          assert.match(
            await said(),
            /One row is: One time that a person was clocked in on a record\./u,
          );
          await form().getByLabel('Name of the list').fill('At the kilns');
          await form().getByLabel('View name').fill('Everybody');
          await form().getByLabel('How many days back').fill('30');
          await columns('Record', 'Hours', 'Person');
          await form()
            .getByLabel('Sort by', { exact: true })
            .selectOption({ label: 'Hours' });
          const review = await ship();
          assert.match(review, /A new list, "At the kilns", in the menu/u);
          assert.match(review, /"At the kilns" list goes back 30 days/u);
          await fromMenu('At the kilns');
          assert.deepEqual(
            await heads(),
            ['Record', 'Hours', 'Person'],
            (await said()).slice(0, 900),
          );
          assert.deepEqual(await rows(), [
            'Small kiln 1.5 h Ben Okafor',
            'Big kiln 2 h Ana Ruiz',
          ]);
          assert.match(await said(), /Only the last 30 days, from \d{4}-/u);
        });

        await t.test('renamed, turned round, and further back', async () => {
          await setUp('At the kilns');
          await page
            .getByRole('link', { name: 'Change the view Everybody' })
            .click();
          await form().waitFor();
          await form().getByLabel('Name of the list').fill('Firing hours');
          await form().getByLabel('How many days back').fill('60');
          await columns('Person', 'Record', 'Hours');
          const review = await ship();
          assert.match(review, /goes back 60 days/u);
          await fromMenu('Firing hours');
          assert.deepEqual(await heads(), ['Person', 'Record', 'Hours']);
          assert.match(await said(), /Only the last 60 days/u);
          assert.equal((await rows()).length, 2);
        });

        await t.test('what waits for a yes, a list of its own', async () => {
          await w.run('buyer', (view) =>
            app.runtime.recordApprovals.submit(
              view,
              `${NS}:operation.${KILN}_action_light`,
              { recordId: big, expectedRevision: 1 },
              COMPANY,
            ),
          );
          await setUp('New list: Approvals that wait');
          await form().getByLabel('Name of the list').fill('To answer');
          await form().getByLabel('View name').fill('Open');
          await columns('What was asked', 'Record', 'Asked by');
          await ship();
          await fromMenu('To answer');
          assert.deepEqual(await heads(), [
            'What was asked',
            'Record',
            'Asked by',
          ]);
          assert.deepEqual(await rows(), ['Light Big kiln Ben Okafor']);
          assert.doesNotMatch(await said(), /Only the last/u);
          await page.getByRole('link', { name: /Big kiln/u }).click();
          await page.waitForLoadState('load');
          assert.match(await said(), /Big kiln/u);
        });

        await t.test(
          'answered beside its row, by buttons added here',
          async () => {
            await page.goto(`${app.baseUrl}/?customize`);
            const missing = page.locator('form[data-acts-without-button]');
            await missing.evaluate((element) => {
              for (let at: Element | null = element; at; at = at.parentElement)
                if (at instanceof HTMLDetailsElement) at.open = true;
            });
            for (const act of ['Approve', 'Send back'])
              await missing
                .getByLabel(
                  new RegExp(`To answer — ${act} \\(beside each row\\)`, 'u'),
                )
                .check();
            const review = await ship('Add these buttons');
            assert.match(review, /Behind it is “Approve”/u);
            assert.match(
              review,
              /The button gives nobody a right\. Only whoever the company named to approve/u,
            );
            const answer = async (
              kiln: string,
              act: string,
              reason: string,
            ) => {
              await fromMenu('To answer');
              await page
                .locator('tr[data-record-id]', { hasText: kiln })
                .getByRole('button', { name: `${act}: ${kiln}` })
                .click();
              await page.waitForLoadState('load');
              assert.match(await said(), /What was asked Light Record Kiln/u);
              await page.getByLabel('Reason').fill(reason);
              await page.getByRole('button', { name: 'Review' }).click();
              await page.waitForLoadState('load');
              const read = await said();
              assert.ok(read.includes(reason), read.slice(0, 900));
              await page
                .getByRole('button', { name: act, exact: true })
                .last()
                .click();
              await page.waitForLoadState('load');
              return said();
            };
            // The buttons are a change of the application, and what was asked
            // before one is not approved after it.
            assert.match(
              await answer('Big kiln', 'Approve', 'The clay is dry'),
              /or the application itself, changed after the request was made/u,
            );
            assert.match(
              await answer('Big kiln', 'Send back', 'Ask once more'),
              /It is sent back, with your reason\./u,
            );
            for (const recordId of [big, small])
              await w.run('buyer', (view) =>
                app.runtime.recordApprovals.submit(
                  view,
                  `${NS}:operation.${KILN}_action_light`,
                  { recordId, expectedRevision: 1 },
                  COMPANY,
                ),
              );
            assert.match(
              await answer('Big kiln', 'Approve', 'The clay is dry'),
              /It is approved\./u,
            );
            assert.match(
              await answer('Small kiln', 'Send back', 'The clay is wet'),
              /It is sent back, with your reason\./u,
            );
            await fromMenu('To answer');
            assert.deepEqual(await rows(), []);
            const states = await w.run('buyer', async (view) =>
              Promise.all(
                [big, small].map(async (recordId) =>
                  (
                    await app.runtime.recordApprovals.history(view, {
                      entityId: kiln,
                      recordId,
                      companyId: COMPANY,
                    })
                  ).map(({ status, decisionReason }) => [
                    status,
                    decisionReason,
                  ]),
                ),
              ),
            );
            assert.deepEqual(states, [
              [
                ['DECLINED', 'Ask once more'],
                ['APPROVED', 'The clay is dry'],
              ],
              [['DECLINED', 'The clay is wet']],
            ]);
          },
        );
      } finally {
        await close();
        await world?.close();
        await app.close();
      }
    },
    LINEAGE_INSTALL_VOLUME,
  );
});
