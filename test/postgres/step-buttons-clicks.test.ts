// postgres-suite: postgres-616 (estimate 260 s)
/**
 * BUTTON-ACTS-1 clicked in a real browser, on a record type no line of the
 * program knows: a pottery books the firings of its kiln. The owner turns on
 * numbers and "Correct time" in Customize, finds the buttons they write there,
 * and makes them the shop's own: other words, another order of what is asked, a
 * second button that says its reason by itself. Then a person named for it uses
 * them. The figures are worked out by hand: 08:00 to 12:00 at 36.00 an hour is
 * 4.00 h and 144.00; until 11:30 it is 3.50 h and 126.00. Three firings without
 * a number get KF-0101 to KF-0103, the oldest first, and pressed twice nothing
 * more.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import test from 'node:test';

import { chromium } from '@playwright/test';

import { startComposedApplication } from '../../apps/api/src/composition-root.js';
import {
  applyCustomizationPatches,
  draftTimeEntries,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import { installableRelease } from '../helpers/combined-business.js';
import { readApp } from '../helpers/labour-cost-fixture.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { nameFor } from '../helpers/time-correctors.js';
import {
  timeWorld,
  type TimeWorld,
  type World,
} from '../helpers/time-clock-world.js';

const N = 'northstar.app:';
const FIRINGS = 'custom_kiln_firings';
const ENTITY = `${N}entity.${FIRINGS}`;
const JARS = 'custom_glaze_jars';

/** What the pottery has before it adds the two engines. */
function pottery(): CustomizationPatch[] {
  const base = readApp();
  const chain = [
    {
      kind: 'addRecordType',
      label: 'Kiln firings',
      companyOwnership: 'entityOwned',
      fields: [{ label: 'Name', type: 'text', required: true }],
    },
  ] as unknown as CustomizationPatch[];
  const applied = applyCustomizationPatches(base, chain);
  assert.equal(applied.status, 'applied', JSON.stringify(applied));
  const clocks = draftTimeEntries(
    (applied as { authored: Record<string, unknown> }).authored as never,
    { entityId: ENTITY },
    chain,
  );
  return [
    ...chain,
    {
      kind: 'changeSet',
      patches: [...clocks],
    } as unknown as CustomizationPatch,
    {
      kind: 'declareJournalCostObject',
      entityId: ENTITY,
      scope: 'line',
      relationId: `${N}relation.custom_journal_firing`,
      operationId: `${N}operation.bookkeeping_draft_post`,
    } as unknown as CustomizationPatch,
    {
      kind: 'declareLabourCost',
      entity: ENTITY,
      worker: `${N}entity.party`,
    } as unknown as CustomizationPatch,
    // Numbered since before there were buttons: nothing is stored of one.
    {
      kind: 'addRecordType',
      label: 'Glaze jars',
      companyOwnership: 'entityOwned',
      fields: [{ label: 'Name', type: 'text', required: true }],
    } as unknown as CustomizationPatch,
    {
      kind: 'declareNumbering',
      entity: `${N}entity.${JARS}`,
      label: 'Jar number',
      prefix: 'GJ',
      start: '0001',
      earlier: 'inOrder',
    } as unknown as CustomizationPatch,
  ];
}

test(
  'a pottery makes the buttons its own, by clicking',
  { timeout: 900_000 },
  async (t) => {
    await withEphemeralPostgres(
      'step-buttons-clicks',
      async ({ connection: c, pool }) => {
        const databaseUrl = `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`;
        const app = await startComposedApplication({
          compiledApplication: installableRelease(pottery()),
          databaseUrl,
          port: 0,
          tenantSlug: 'step-buttons-clicks',
        });
        const world = worldOver(app.runtime, String(c.database), databaseUrl);
        let opened: TimeWorld | undefined;
        const browser = await chromium.launch({
          ...(existsSync('/usr/bin/google-chrome')
            ? { channel: 'chrome' }
            : {}),
        });
        try {
          const made = async (name: string) => {
            const recordId = randomUUID();
            const done = await world.invoke(`${FIRINGS}_create`, {
              recordId,
              legalEntityId: COMPANY,
              values: { [`${N}field.${FIRINGS}_name`]: name },
              relations: {},
            });
            assert.equal(done.outcome, 'succeeded');
            return recordId;
          };
          const first = await made('Bowls');
          const second = await made('Vases');
          const third = await made('Tiles');
          const context = await browser.newContext();
          await context.addCookies([
            {
              name: 'northstar-demo-actor',
              value: 'manager',
              url: app.baseUrl,
            },
          ]);
          const page = await context.newPage();
          page.setDefaultTimeout(20_000);
          const said = async () =>
            (await page.locator('main').innerText()).replace(/\s+/gu, ' ');
          const customize = () => page.goto(`${app.baseUrl}/?customize`);
          const open = (id: string) =>
            page.goto(
              `${app.baseUrl}/?surface=${N}surface.${FIRINGS}_detail&record=${id}&${N}parameter.${FIRINGS}_get_legal_entity_scope=${COMPANY}`,
            );
          const list = () =>
            page.goto(`${app.baseUrl}/?surface=${N}surface.${FIRINGS}_list`);
          const publish = async () => {
            for (const step of ['Approve', 'Activate now'] as const) {
              const button = page
                .getByRole('button', { name: step, exact: true })
                .first();
              await button.waitFor().catch(async () => {
                assert.fail(`no ${step}: ${(await said()).slice(0, 1500)}`);
              });
              await button.click({ timeout: 120_000 });
              await page.waitForLoadState('load', { timeout: 180_000 });
            }
          };
          /** A kind of change turned on for the firings. */
          const turnOn = async (
            heading: string,
            typed: Record<string, string> = {},
            chosen: Record<string, string> = {},
          ) => {
            await customize();
            const form = page.locator('form', {
              has: page.locator('input[name="changeKind"]'),
              hasText: heading,
            });
            await form
              .locator('select[name="offer"]')
              .selectOption({ label: 'Kiln firings' });
            await form.getByRole('button', { name: 'Continue' }).click();
            for (const [name, value] of Object.entries(typed))
              await page.locator(`main input[name="${name}"]`).fill(value);
            for (const [name, label] of Object.entries(chosen))
              await page
                .locator(`main select[name="${name}"]`)
                .selectOption({ label });
            await page.getByRole('button', { name: 'Draft change' }).click();
            await page.waitForLoadState('load');
            const review = await said();
            await publish();
            return review;
          };
          const labour = async () => {
            await open(first);
            return said();
          };

          await t.test(
            'numbers turned on: the button is written into the design, and gives KF-0101 to KF-0103 once',
            async () => {
              const review = await turnOn(
                'Number by itself',
                { prefix: 'KF', start: '0101', label: 'Firing number' },
                { earlier: 'Get one by a press on their list, oldest first' },
              );
              assert.match(review, /add the button "Give numbers"/u);
              assert.match(review, /The button gives nobody a right/u);
              await list();
              await page
                .getByRole('button', { name: 'Give numbers (3)' })
                .click();
              await page.waitForLoadState('load');
              assert.match(
                await said(),
                /3 records of “Kiln firings”.*none KF-0101 to KF-0103, the oldest record first/u,
              );
              const yes = page.getByRole('button', { name: 'Give numbers' });
              await yes.click();
              await page.waitForLoadState('load');
              assert.match(
                await said(),
                /3 records got their number: KF-0101 to KF-0103\. Every record has its number\./u,
              );
              const numbers = [];
              for (const id of [first, second, third])
                numbers.push(
                  (
                    await app.runtime.entry.run(
                      { headers: { cookie: 'northstar-demo-actor=manager' } },
                      (view) =>
                        app.runtime.queryGateway.invoke(view, {
                          schemaVersion: 'northstar.semantic-query-request/v1',
                          queryId: `${N}query.${FIRINGS}_get`,
                          arguments: {
                            recordId: id,
                            [`${N}parameter.${FIRINGS}_get_legal_entity_scope`]:
                              COMPANY,
                          },
                        } as never),
                    )
                  ).records[0]!.values[`${N}field.${FIRINGS}_firing_number`],
                );
              assert.deepEqual(numbers, ['KF-0101', 'KF-0102', 'KF-0103']);
              await list();
              assert.equal(
                await page
                  .getByRole('button', { name: /^Give numbers/u })
                  .count(),
                0,
                'there is nothing more to give',
              );
            },
          );

          await t.test(
            'the owner turns on “Correct time”, and makes its buttons the shop’s own',
            async () => {
              const review = await turnOn('Correct time');
              assert.match(review, /add the button "Correct time"/u);
              assert.match(review, /add the button "Remove time"/u);
              // Who designs does not hold the right, and still words the button.
              await customize();
              await page
                .getByRole('link', {
                  name: 'Edit Correct time on Kiln firings',
                })
                .first()
                .click();
              await page.waitForLoadState('load');
              await page.getByLabel('Button label').fill('Put hours right');
              await page
                .getByLabel('Heading of its page')
                .fill('Hours at the kiln');
              await page
                .getByLabel('Words of the yes')
                .fill('Yes, these are right');
              const why = page.locator('fieldset', {
                has: page.locator('legend', { hasText: 'Reason' }),
              });
              await why.getByLabel('What it is called').fill('What happened');
              await why.getByLabel('Place on the form').fill('1');
              for (const [name, place] of [
                ['From', '2'],
                ['To', '3'],
              ] as const)
                await page
                  .locator('fieldset', {
                    has: page.locator('legend', {
                      hasText: new RegExp(`^${name}$`, 'u'),
                    }),
                  })
                  .getByLabel('Place on the form')
                  .fill(place);
              await page.getByRole('button', { name: 'Draft button' }).click();
              await page.waitForLoadState('load');
              const words = await said();
              assert.match(
                words,
                /change the button "Put hours right".*Its page is headed “Hours at the kiln”.*The yes reads “Yes, these are right”.*It asks for: “What happened” \(Reason\); “From”; “To”/u,
              );
              assert.match(
                words,
                /Only who holds “Correct Kiln firings time” sees it/u,
              );
              await publish();
            },
          );

          await t.test(
            'a second button of the same act, with its reason filled in',
            async () => {
              await customize();
              const choices = page.locator('select[name="popup"]');
              const option = choices.locator('option', {
                hasText: /^Kiln firings.* — Remove time \(beside each row\)$/u,
              });
              await choices.selectOption((await option.getAttribute('value'))!);
              await page.getByRole('button', { name: 'Choose fields' }).click();
              await page.waitForLoadState('load');
              await page.getByLabel('Button label').fill('Kiln was cold');
              await page.getByLabel('Input source').selectOption({
                label: 'Fixed value',
              });
              await page
                .getByRole('textbox', { name: 'Fixed value' })
                .fill('Clocked in while the kiln was cold');
              await page.getByRole('button', { name: 'Draft button' }).click();
              await page.waitForLoadState('load');
              assert.match(
                await said(),
                /“Reason” is always “Clocked in while the kiln was cold”/u,
              );
              await publish();
            },
          );

          await t.test(
            'numbered from before: its button is added in one press, and taken off for good',
            async () => {
              // Every jar has its number, so the list shows no button to press:
              // the design is what is asked here.
              const buttons = async () => {
                await customize();
                return page
                  .getByRole('link', {
                    name: /^Edit Give numbers on Glaze jars/u,
                  })
                  .count();
              };
              assert.equal(await buttons(), 0);
              await customize();
              const form = page.locator('form[data-acts-without-button]');
              assert.match(
                await form.innerText(),
                /Glaze jars.* — Give numbers \(above the list\)/u,
              );
              // Nothing is ticked beforehand: the company says what it wants.
              assert.equal(await form.locator('input:checked').count(), 0);
              await form.getByLabel(/Glaze jars.* — Give numbers/u).check();
              await form
                .getByRole('button', { name: 'Add these buttons' })
                .click();
              await page.waitForLoadState('load');
              assert.match(await said(), /add the button "Give numbers"/u);
              await publish();
              assert.equal(await buttons(), 1);
              await customize();
              assert.equal(
                await page
                  .locator('form[data-acts-without-button]')
                  .getByLabel(/Glaze jars.* — Give numbers/u)
                  .count(),
                0,
              );
              await page
                .getByRole('link', {
                  name: /^Edit Give numbers on Glaze jars/u,
                })
                .click();
              await page.waitForLoadState('load');
              await page
                .getByRole('button', { name: 'Draft retirement' })
                .click();
              await page.waitForLoadState('load');
              await publish();
              assert.equal(await buttons(), 0);
              await customize();
              assert.equal(
                await page
                  .locator('form[data-acts-without-button]')
                  .getByLabel(/Glaze jars.* — Give numbers/u)
                  .count(),
                0,
                'what the company took off is offered as missing',
              );
            },
          );

          // Only now: a table of the test in the database stops a change of storage.
          const w = await timeWorld('step-buttons-clicks', undefined, {
            ...world,
            close: () => Promise.resolve(),
          } as World);
          opened = w;
          const calendar = randomUUID();
          await pool.query(
            'INSERT INTO platform.business_calendars(calendar_id,tenant_id,environment_id,company_id) VALUES($1,$2,$3,$4)',
            [calendar, w.tenant, w.environment, COMPANY],
          );
          await pool.query(
            "INSERT INTO platform.business_calendar_versions(tenant_id,calendar_id,version,effective_from,time_zone,business_day_boundary) VALUES($1,$2,1,'2000-01-01T00:00:00Z','UTC','00:00')",
            [w.tenant, calendar],
          );
          await w.link(w.ben);
          assert.equal(
            (
              await w.invoke('manager', `${FIRINGS}_set_rate`, {
                recordId: first,
                arguments: {
                  workerRecordId: w.ben.worker,
                  effectiveFrom: '2031-05-01',
                  rate: '36.00',
                  currency: 'CAD',
                },
              })
            ).outcome,
            'succeeded',
          );
          await w.clock('2031-05-06T08:00:00Z');
          const { entryId } = await w.clockIn(w.ben, FIRINGS, first);
          await w.clock('2031-05-06T12:00:00Z');
          await w.clockOut(w.ben, FIRINGS, first, String(entryId), 1);
          await w.clock('2031-05-06T12:30:00Z');
          const short = await w.clockIn(w.ben, FIRINGS, first);
          await w.clock('2031-05-06T12:45:00Z');
          await w.clockOut(w.ben, FIRINGS, first, String(short.entryId), 1);
          await w.clock('2031-05-06T15:00:00Z');

          /** The row of an entry of the part “Time”, known by the buttons in it. */
          const rowOf = (entryId: string) =>
            page.locator('tr', {
              has: page.locator(
                `form.step-button input[name="stepRow"][value="${entryId}"]`,
              ),
            });
          await t.test(
            'who designed the buttons is not shown them: the right is given by name',
            async () => {
              await open(first);
              assert.match(
                await said(),
                /Ben Okafor 2031-05-06 08:00 12:00 4\.00 h/u,
              );
              assert.equal(
                await page
                  .locator('form.step-button input[name="stepRow"]')
                  .count(),
                0,
              );
            },
          );
          await nameFor(w, w.ana, [FIRINGS]);

          await t.test(
            '08:00 to 12:00 becomes 08:00 to 11:30: 3.50 h, 126.00 instead of 144.00, and the first entry stays readable',
            async () => {
              const before = await labour();
              assert.match(before, /08:00 12:00 4\.00 h/u);
              assert.match(
                before,
                /153\.00/u,
                '144.00 and a quarter of an hour',
              );
              const row = rowOf(String(entryId));
              await row
                .getByRole('button', { name: /^Put hours right/u })
                .click();
              await page.waitForLoadState('load');
              assert.equal(
                await page.locator('main h1').innerText(),
                'Hours at the kiln',
              );
              const asked = await page
                .locator('main .form-field > label')
                .allInnerTexts();
              assert.deepEqual(
                asked.map((label) => label.trim()),
                ['What happened', 'From', 'To'],
              );
              assert.equal(
                await page.getByLabel('From').inputValue(),
                '2031-05-06T08:00',
              );
              await page
                .getByLabel('What happened')
                .fill('Left for lunch early');
              await page
                .getByLabel('To', { exact: true })
                .fill('2031-05-06T11:30');
              await page.getByRole('button', { name: 'Review' }).click();
              await page.waitForLoadState('load');
              assert.match(
                await said(),
                /Time 2031-05-06 08:00 to 12:00 \(4 h 0 min\) 2031-05-06 08:00 to 11:30 \(3 h 30 min\)/u,
              );
              await page
                .getByRole('button', { name: 'Yes, these are right' })
                .click();
              await page.waitForLoadState('load');
              assert.match(await said(), /is 2031-05-06 08:00 to 11:30/u);
              const after = await labour();
              assert.match(after, /08:00 11:30 3\.50 h/u);
              assert.match(
                after,
                /135\.00/u,
                '126.00 and a quarter of an hour',
              );
              await page
                .getByText('1 entry was corrected, added or removed')
                .click();
              assert.match(
                await said(),
                /Clocked out 2031-05-06 08:00 to 12:00 \(4 h 0 min\).*Left for lunch early/u,
              );
            },
          );

          await t.test(
            'the button with its reason filled in asks for nothing and takes the other entry out: 126.00 is left',
            async () => {
              await open(first);
              // Two buttons fit in the row; the third stands in its "…".
              const row = rowOf(String(short.entryId));
              await row.locator('summary[aria-label^="More for"]').click();
              await row
                .getByRole('button', { name: /^Kiln was cold/u })
                .click();
              await page.waitForLoadState('load');
              assert.match(
                await said(),
                /Reason Clocked in while the kiln was cold.*Removed: it counts nowhere any more/u,
              );
              await page.getByRole('button', { name: 'Kiln was cold' }).click();
              await page.waitForLoadState('load');
              assert.match(await said(), /counts nowhere any more/u);
              assert.match(await labour(), /126\.00/u);
            },
          );
        } finally {
          await browser.close();
          await opened?.close();
          await app.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
