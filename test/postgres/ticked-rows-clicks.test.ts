// postgres-suite: postgres-839 (estimate 420 s)
/**
 * TICK-ACT-1 by clicking, in a real browser on the running application. A repair
 * shop puts a button over the ticked rows of its jobs: of four, three are closed
 * and one is named with its open clock. Then the same block on a record type that
 * no code names: a day and a number typed for several rows, all of them or none.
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
import { timeWorld, type TimeWorld } from '../helpers/time-clock-world.js';

const base = JSON.parse(
  readFileSync('apps/web/release/app.authored.json', 'utf8'),
) as Record<string, unknown>;
const ZORB = 'custom_zorb';
/** Jobs people clock on, and a record type nobody has heard of. */
const DESIGN = {
  kind: 'changeSet',
  patches: [
    ...withClocks(base, [lineTypes[0]!, lineTypes[2]!], [JOB_ID]).flatMap(
      (one) => (one.kind === 'changeSet' ? one.patches : [one]),
    ),
    patch({
      kind: 'addRecordType',
      label: 'Zorb',
      companyOwnership: 'entityOwned',
      fields: [
        { label: 'Name', type: 'text', required: true },
        { label: 'Seen on', type: 'date' },
        { label: 'Spokes', type: 'decimal', scale: 2 },
      ],
    }),
  ],
};

test(
  'ticked rows by clicking: three jobs close and one is named; a day and a number on several rows, all or none, and never twice',
  { timeout: 900_000 },
  async (t) => {
    await withEphemeralPostgres(
      'ticked-rows-clicks',
      async ({ connection }) => {
        const options = {
          databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
          tenantSlug: 'ticked-rows-clicks',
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
          const w = (world = await timeWorld('ticked-rows-clicks', undefined, {
            ...worldOver(
              app.runtime,
              String(connection.database),
              options.databaseUrl,
              options.tenantSlug,
            ),
            close: () => Promise.resolve(),
          } as never));

          const main = page.locator('main');
          const text = async () =>
            (await main.innerText()).replace(/\s+/gu, ' ');
          /** The one button block, for the ticked rows of a list, live. */
          const button = async (
            list: string,
            label: string,
            does: string,
            refused: string,
            asks: Readonly<Record<string, string>>,
            says: readonly RegExp[],
          ) => {
            await page.goto(`${app.baseUrl}/?customize`);
            const form = page.locator('form').filter({
              has: page.getByText('Add a button', {
                exact: true,
              }),
            });
            await form.locator('select[name=popup]').selectOption({
              label: `${list} — one action (over the ticked rows)`,
            });
            await form.getByRole('button', { name: 'Choose fields' }).click();
            await page.getByLabel('Button label').fill(label);
            await page
              .getByLabel('What it does on each ticked row')
              .selectOption({ label: does });
            await page
              .getByLabel('When one row is refused')
              .selectOption({ label: refused });
            for (const [field, how] of Object.entries(asks))
              await page
                .locator(`select[name="ticked:ask:${NS}:field.${field}"]`)
                .selectOption({ label: how });
            await page
              .getByRole('button', { name: 'Draft button' })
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
          const listOf = (local: string) =>
            `${app.baseUrl}/?${new URLSearchParams({ surface: `${NS}:surface.${local}_list`, [`${NS}:parameter.${local}_list_legal_entity_scope`]: COMPANY }).toString()}`;
          const tick = async (...names: string[]) => {
            for (const name of names)
              await main
                .getByRole('checkbox', { name: new RegExp(` ${name}$`, 'u') })
                .check();
          };
          const stateOf = async (id: string) => {
            const { values } = await w.world.read(JOB, id);
            const [state] = Object.entries(values).flatMap(([field, value]) =>
              field.includes(':derived_state_field.') ? [String(value)] : [],
            );
            return state?.split('_').at(-1);
          };

          await t.test(
            'four jobs ticked: three close, the one with an open clock is named and stays',
            async () => {
              await button(
                'Job',
                'Finish the ticked jobs',
                'Close',
                'The others are done: each row by itself',
                {},
                [
                  /“Job” gets the button “Finish the ticked jobs” over the ticked rows\. It does “Close”/u,
                  /a refused one is named, and the others are done/u,
                  /No permission is added/u,
                ],
              );
              await w.link(w.ana);
              const ids: Record<string, string> = {};
              for (const name of ['Gate', 'Pump', 'Saw', 'Drill'])
                ids[name] = await w.record(JOB, name);
              await w.clockIn(w.ana, JOB, ids.Saw!);
              await o.visit(listOf(JOB));
              await tick('Gate', 'Pump', 'Saw', 'Drill');
              await o.press('Finish the ticked jobs');
              const read = await text();
              assert.match(read, /3 rows/u);
              assert.match(read, /Gate Open becomes Closed/u);
              assert.match(read, /Left out Saw: .*clock/iu);
              for (const id of Object.values(ids))
                assert.equal(await stateOf(id), 'open', 'reading closed one');
              // The form as it is sent, kept to send it a second time.
              const sent = await main
                .locator('form')
                .filter({
                  has: page.locator('button[name=tickStep][value=press]'),
                })
                .evaluate((form) => [
                  ...new FormData(form as HTMLFormElement).entries(),
                ]);
              await o.press('Confirm: Finish the ticked jobs, 3 rows');
              assert.match(await text(), /Done: 3 rows/u);
              assert.deepEqual(
                await Promise.all(
                  ['Gate', 'Pump', 'Saw', 'Drill'].map((name) =>
                    stateOf(ids[name]!),
                  ),
                ),
                ['closed', 'closed', 'open', 'closed'],
              );
              // The same form once more: nothing is done twice.
              const again = await page.evaluate(
                async ({ url, fields }) =>
                  (
                    await fetch(url, {
                      method: 'POST',
                      body: new URLSearchParams(fields),
                    })
                  ).text(),
                {
                  url: listOf(JOB),
                  fields: [
                    ...sent.map(([name, value]) => [name, String(value)]),
                    ['tickStep', 'press'],
                  ],
                },
              );
              assert.match(again, /Done: none/u);
              assert.match(again, /this form did it before/u);
            },
          );

          await t.test(
            'a type no code names: one day for all, a number in each row; one changed meanwhile stops all',
            async () => {
              await button(
                'Zorb',
                'Note them',
                'Change fields',
                'Nothing is done: all rows or none',
                {
                  [`${ZORB}_seen_on`]: 'Once for all rows',
                  [`${ZORB}_spokes`]: 'In each row',
                },
                [
                  /The person types “Seen on” once for all of them/u,
                  /The person types “Spokes” in each row/u,
                  /All of it is done, or none/u,
                ],
              );
              const field = (local: string) => `${NS}:field.${ZORB}_${local}`;
              const [one, two] = [
                await w.record(ZORB, 'One'),
                await w.record(ZORB, 'Two'),
              ];
              const seen = async (id: string) => {
                const { values } = await w.world.read(ZORB, id);
                return [values[field('seen_on')], values[field('spokes')]];
              };
              await o.visit(listOf(ZORB));
              await tick('One', 'Two');
              await o.press('Note them');
              await page
                .getByLabel('Seen on', { exact: true })
                .fill('2031-05-06');
              await page.getByLabel('Spokes, One').fill('3.5');
              await page.getByLabel('Spokes, Two').fill('4');
              await o.press('Read what will happen');
              assert.match(
                await text(),
                /One Seen on: nothing becomes May 6, 2031; Spokes: nothing becomes 3\.5/u,
              );
              // GOING-OUT-1: a date years ahead is said, and may be confirmed.
              assert.match(
                await text(),
                /“Seen on” is 2031-05-06, \d+ days from today\. That is further away than a year\./u,
              );
              // Somebody else changes one of them meanwhile.
              const edited = await w.invoke('manager', `${ZORB}_update`, {
                recordId: two,
                expectedRevision: 1,
                patch: { [field('name')]: 'Two B' },
              });
              assert.equal(edited.outcome, 'succeeded');
              await o.press('Confirm: Note them, 2 rows');
              const again = await text();
              assert.match(again, /Nothing was done yet/u);
              assert.match(again, /Two B: it changed/u);
              assert.deepEqual(await seen(one), [null, null]);
              await o.press('Confirm: Note them, 1 row');
              assert.match(await text(), /Done: 1 row/u);
              assert.deepEqual(await seen(one), ['2031-05-06', '3.50']);
              assert.deepEqual(await seen(two), [null, null]);
            },
          );
        } catch (error) {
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
