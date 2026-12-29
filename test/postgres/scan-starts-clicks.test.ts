// postgres-suite: postgres-850 (estimate 440 s)
/**
 * SCAN-1 slices 5 and 6 in Chromium, on record types no line of the program
 * names: a tea house says, by clicking in Customize, what a scan starts.
 *
 * A guide's badge, scanned on any page or opened by the address on it, goes to
 * the tour the guide is on (one is open, one is over). On the tour a scanned
 * kettle is counted on its lines: nothing is saved before Save. A scanned blue
 * kettle opens a button that writes, and nothing is written before the press.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { startComposedApplication } from '../../apps/api/src/composition-root.js';
import type { CustomizationPatch } from '../../packages/customization/src/index.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import { installableRelease } from '../helpers/combined-business.js';
import { clicksOn } from '../helpers/happened-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { scannerTypes } from '../helpers/scanner-keys.js';

const N = 'northstar.app:';
const [KETTLES, GUIDES, TOURS] = [
  'custom_kettles',
  'custom_guides',
  'custom_tours',
] as const;
const entity = (local: string) => `${N}entity.${local}`;
const type = (label: string, more: readonly object[] = []) => ({
  kind: 'addRecordType',
  label,
  companyOwnership: 'entityOwned',
  fields: [{ label: 'Name', type: 'text', required: true }, ...more],
});
const DESIGN = [
  type('Kettles'),
  type('Guides'),
  type('Tours', [
    { label: 'Stage', type: 'choice', options: ['Open', 'Over'] },
  ]),
  {
    kind: 'addLink',
    entity: entity(TOURS),
    target: entity(GUIDES),
    label: 'Guide',
  },
  {
    kind: 'addLineTable',
    entity: entity(TOURS),
    label: 'Taken along',
    fields: [
      { label: 'Note', type: 'text' },
      { label: 'How many', type: 'decimal', scale: 0 },
    ],
  },
  {
    kind: 'addLink',
    entity: entity(`${TOURS}_lines`),
    target: entity(KETTLES),
    label: 'Kettle',
  },
  { kind: 'declareRecordCodes', entity: entity(KETTLES), codes: 'addAndMake' },
  { kind: 'declareRecordCodes', entity: entity(GUIDES), codes: 'add' },
] as unknown as CustomizationPatch[];

test(
  'what a scan starts is the company’s to say, and it writes nothing by itself',
  { timeout: 900_000 },
  async (t) => {
    await withEphemeralPostgres(
      'scan-starts-clicks',
      async ({ connection: c }) => {
        const databaseUrl = `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`;
        const app = await startComposedApplication({
          compiledApplication: installableRelease(DESIGN),
          databaseUrl,
          port: 0,
          tenantSlug: 'scan-starts-clicks',
        });
        const world = worldOver(app.runtime, String(c.database), databaseUrl);
        const { page, close } = await clicksOn(app.baseUrl);
        page.setDefaultTimeout(30_000);
        const asManager = {
          headers: { cookie: 'northstar-demo-actor=manager' },
        };
        try {
          const made = async (
            of: string,
            values: Record<string, string>,
            relations: Record<string, string> = {},
            code?: string,
          ) => {
            const recordId = randomUUID();
            const done = await world.invoke(`${of}_create`, {
              recordId,
              legalEntityId: COMPANY,
              values: Object.fromEntries(
                Object.entries(values).map(([name, value]) => [
                  `${N}field.${of}_${name}`,
                  value,
                ]),
              ),
              relations: Object.fromEntries(
                Object.entries(relations).map(([name, value]) => [
                  `${N}relation.${of}_${name}`,
                  value,
                ]),
              ),
            });
            assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
            if (code)
              await app.runtime.entry.run(asManager, (view) =>
                app.runtime.recordCodes.add(
                  view,
                  COMPANY,
                  { entityId: entity(of), recordId },
                  code,
                ),
              );
            return recordId;
          };
          const stage = (name: string) => `${N}option.${TOURS}_stage_${name}`;
          await made(KETTLES, { name: 'Red kettle' }, {}, 'KT-100');
          const blue = await made(
            KETTLES,
            { name: 'Blue kettle' },
            {},
            'KT-200',
          );
          const anna = await made(GUIDES, { name: 'Guide Anna' }, {}, 'G-77');
          const bert = await made(GUIDES, { name: 'Guide Bert' }, {}, 'G-88');
          const over = await made(
            TOURS,
            { name: 'Old walk', stage: stage('over') },
            { guide: anna },
          );
          const walk = await made(
            TOURS,
            { name: 'Garden walk', stage: stage('open') },
            { guide: anna },
          );
          const loaded = () =>
            page.waitForLoadState('load', { timeout: 180_000 });
          const said = async () =>
            (await page.locator('main').innerText()).replace(/\s+/gu, ' ');
          const scan = (code: string) => scannerTypes(page, code);
          const home = () =>
            page.goto(`${app.baseUrl}/?surface=${N}surface.${KETTLES}_list`);
          const record = (of: string, id: string) =>
            page.goto(
              `${app.baseUrl}/?surface=${N}surface.${of}_detail&record=${id}&${N}parameter.${of}_get_legal_entity_scope=${COMPANY}`,
            );
          const live = async () => {
            for (const step of ['Approve', 'Activate now']) {
              await page
                .getByRole('button', { name: step, exact: true })
                .first()
                .click({ timeout: 180_000 });
              await loaded();
            }
          };
          /** The button block, opened for one act on one page. */
          const button = async (words: string, label: string) => {
            await page.goto(`${app.baseUrl}/?customize`);
            const form = page.locator('form').filter({
              has: page.getByText('Add a button', { exact: true }),
            });
            await form.locator('select[name=popup]').selectOption({
              label: words,
            });
            await form.getByRole('button', { name: 'Choose fields' }).click();
            await loaded();
            await page.getByLabel('Button label').fill(label);
          };
          const starts = (how: string) =>
            page
              .getByLabel('A scan starts this button')
              .selectOption({ label: how });
          const draft = async () => {
            await page
              .getByRole('button', { name: 'Draft button' })
              .click({ timeout: 120_000 });
            await loaded();
            return said();
          };

          await t.test('a view of the open tours, by clicking', async () => {
            await page.goto(`${app.baseUrl}/?customize`);
            const picker = page.locator('[data-customize-form="saveListView"]');
            await picker.evaluate((element) => {
              for (let at: Element | null = element; at; at = at.parentElement)
                if (at instanceof HTMLDetailsElement) at.open = true;
            });
            await picker.locator('select').selectOption({ label: 'Tours' });
            await picker.getByRole('button', { name: 'Set up view' }).click();
            await loaded();
            const form = page.locator('[data-customize-form="savedView"]');
            await form.getByLabel('View name').fill('Under way');
            const part = (label: string) =>
              form.getByLabel(`Condition 1: ${label}`, { exact: true });
            await part('what').selectOption({ label: 'Stage' });
            await part('how').selectOption({ label: 'is …' });
            await part('number, day or choice').fill('Open');
            await form.getByRole('button', { name: 'Draft view' }).click();
            await loaded();
            await live();
          });

          await t.test(
            'a badge goes to the open tour of its guide',
            async () => {
              await button(
                'Guides detail — Go to a linked record (on the page)',
                'Current tour',
              );
              await page
                .locator('select[name$=":ask.where"]')
                .selectOption('constant');
              await page
                .locator('input[name$=":ask.where"][name^="constant:"]')
                .fill('Tours: Under way');
              await starts('On any page, and by a tag or a QR code');
              const review = await draft();
              assert.match(
                review,
                /It starts when a record of this page is scanned on a page that is not being filled in, or is opened by a tag or a QR code with our address/u,
              );
              assert.match(review, /still waits for one press/u);
              await live();
              await home();
              await scan('G-77');
              await page
                .waitForURL(`**record=${walk}**`)
                .catch(async () =>
                  assert.fail(`${page.url()}: ${await said()}`),
                );
              assert.match(await said(), /Garden walk/u);
              // The address on a badge says the same to whoever is signed in.
              await page.goto(`${app.baseUrl}/?code=G-77`);
              assert.ok(page.url().includes(walk), page.url());
              // Bert is on none: that is said, and nothing opens.
              await home();
              await scan('G-88');
              await page.waitForURL('**start=**');
              assert.match(
                await said(),
                /No record of that view links to this one/u,
              );
              assert.ok(!page.url().includes(over));
            },
          );

          await t.test(
            'an address with an unknown code tells nothing',
            async () => {
              const answer = await page.goto(`${app.baseUrl}/?code=NOBODY-9`);
              assert.equal(answer!.status(), 404);
              assert.match(
                await said(),
                /No code or number of a record you can open/u,
              );
              // Without a rule of its own a record just opens.
              await page.goto(`${app.baseUrl}/?code=KT-100`);
              assert.match(await said(), /Red kettle/u);
            },
          );

          const lines = async () =>
            (
              await app.runtime.entry.run(asManager, (view) =>
                app.runtime.queryGateway.invoke(view, {
                  schemaVersion: 'northstar.semantic-query-request/v1',
                  queryId: `${N}query.${TOURS}_lines_list`,
                  arguments: {
                    includeArchived: false,
                    [`${N}parameter.${TOURS}_lines_list_legal_entity_scope`]:
                      COMPANY,
                  },
                } as never),
              )
            ).records.map(
              ({ values }) => values[`${N}field.${TOURS}_lines_how_many`],
            );

          await t.test(
            'on the tour each kettle is counted on its lines, saved by Save alone',
            async () => {
              await button(
                'Tours detail — Count one on the lines (on the page)',
                'Take a kettle along',
              );
              await starts('On this page: what was scanned is “What”');
              assert.match(
                await draft(),
                /A scan on this page starts it, with what was scanned as “What”/u,
              );
              await live();
              await record(TOURS, walk);
              await scan('KT-100');
              await page
                .locator('[data-scan-did]', { hasText: 'How many 1' })
                .waitFor();
              assert.deepEqual(await lines(), []);
              await scan('KT-100');
              await page
                .locator('[data-scan-did]', { hasText: 'How many 2' })
                .waitFor();
              await page
                .getByRole('button', { name: /^Save/u })
                .first()
                .click();
              await loaded();
              assert.deepEqual(await lines(), ['2']);
              await record(TOURS, walk);
              await scan('KT-100');
              await page
                .locator('[data-scan-did]', { hasText: 'How many 3' })
                .waitFor();
              // Left without Save, the saved line is what it was.
              await record(TOURS, walk);
              assert.deepEqual(await lines(), ['2']);
            },
          );

          const codes = async () =>
            (await app.runtime.entry.run(asManager, (view) =>
              app.runtime.recordCodes.codesOf(view, COMPANY, {
                entityId: entity(KETTLES),
                recordId: blue,
              }),
            ))!.codes.length;
          await t.test(
            'a button that writes is opened for the kettles that are meant, and waits for its press',
            async () => {
              await page.goto(`${app.baseUrl}/?customize`);
              await page
                .getByRole('link', { name: /^Edit Make a code on Kettles/u })
                .click()
                .catch(async () => {
                  await button(
                    'Kettles detail — Make a code (on the page)',
                    'Make a code',
                  );
                });
              await loaded();
              await starts('On any page: for the record that was scanned');
              await page
                .locator('details', { hasText: 'Only for some records' })
                .locator('summary')
                .first()
                .click();
              const part = (label: string) =>
                page.getByLabel(`Condition 1: ${label}`, { exact: true });
              await part('what').selectOption({ label: 'Name' });
              await part('how').selectOption({ label: 'is …' });
              await part('number, day or choice').fill('Blue kettle');
              assert.match(await draft(), /only where Name is/iu);
              await live();
              assert.equal(await codes(), 1);
              await home();
              await scan('KT-200');
              await page.waitForURL('**start=**');
              assert.match(await said(), /A new code of ten letters/u);
              assert.equal(await codes(), 1);
              await page.locator('[data-step-review] button').click();
              await page.locator('[data-step-done]').first().waitFor();
              assert.equal(await codes(), 2);
              // The red one is not meant: it only opens.
              await home();
              await scan('KT-100');
              await page.waitForURL('**record=**');
              assert.ok(!page.url().includes('start='), page.url());
              // While something is typed, no scan takes a person away.
              await page.goto(
                `${app.baseUrl}/?surface=${N}surface.${GUIDES}_form&${N}parameter.${GUIDES}_get_legal_entity_scope=${COMPANY}`,
              );
              await page.getByLabel(/^Name/u).fill('Guide Clara');
              await page.locator('h1').first().click();
              await scan('KT-200');
              await page.locator('[data-scan-said]').waitFor();
              assert.equal(
                await page.getByLabel(/^Name/u).inputValue(),
                'Guide Clara',
              );
            },
          );

          await t.test(
            'one scan is done once: Back, a reload and a second tab find it done, and the same code scanned again is another',
            async () => {
              const yes = '[data-step-review] button';
              const done = '[data-link-anew]';
              const before = await codes();
              const press = async (on = page) => {
                await on.locator(yes).click();
                await on.locator('[data-step-done]').first().waitFor();
              };
              /** Back, or the same turn anywhere else: said to be done. */
              const isDone = async (on: typeof page, count: number) => {
                await on.locator(done).waitFor();
                assert.equal(await on.locator(yes).count(), 0);
                assert.equal(await codes(), count);
              };
              await home();
              await scan('KT-200');
              await page.waitForURL('**start=**');
              const turn = page.url();
              const tab = await page.context().newPage();
              await tab.goto(turn);
              await tab.locator(yes).waitFor();
              await press();
              assert.equal(await codes(), before + 1);
              // The second tab was read before that yes.
              await press(tab);
              await isDone(tab, before + 1);
              await tab.close();
              await page.goBack();
              await isDone(page, before + 1);
              await page.reload();
              await isDone(page, before + 1);
              // The same code twice more, one after the other: two more.
              for (const more of [2, 3]) {
                const left = page.url();
                await scan('KT-200');
                await page.waitForURL(
                  (url) => url.searchParams.has('start') && url.href !== left,
                );
                await press();
                assert.equal(await codes(), before + more);
              }
              await page.goBack();
              await isDone(page, before + 3);
              await page.locator(`${done} a`).click();
              await press();
              assert.equal(await codes(), before + 4);

              // Without scripts, as a tag or a QR code opens it.
              const bare = await page.context().browser()!.newContext({
                javaScriptEnabled: false,
              });
              try {
                await bare.addCookies(await page.context().cookies());
                const plain = await bare.newPage();
                for (const more of [5, 6]) {
                  await plain.goto(`${app.baseUrl}/?code=KT-200`);
                  assert.match(plain.url(), /start=/u);
                  await press(plain);
                  assert.equal(await codes(), before + more);
                }
                await plain.goBack();
                await isDone(plain, before + 6);
              } finally {
                await bare.close();
              }
            },
          );

          await t.test(
            'two that a scan would start alike are refused',
            async () => {
              await button(
                'Guides detail — Add a code (on the page)',
                'Another badge',
              ).catch(() => undefined);
              await starts('On any page: for the record that was scanned');
              assert.match(
                await draft(),
                /A scan would start both “Current tour” and “Another badge”/u,
              );
            },
          );
          assert.ok(bert);
        } finally {
          await close();
          await app.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
