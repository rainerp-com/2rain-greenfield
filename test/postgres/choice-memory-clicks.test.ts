// postgres-suite: postgres-600 (estimate 114 s)
/**
 * CHOICE-MEMORY-1 clicked in a real browser. The owner says in Customize that a
 * field starts from what was chosen before, reads what it does and puts it
 * live. On the form the earlier choice is shown first, with how often and when;
 * what the person saves is theirs, and what they empty stays empty. Taken off,
 * the form is as before and the saved values stay.
 *
 * Slips are made in this test; no code names them.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import test from 'node:test';

import { chromium } from '@playwright/test';

import { startComposedApplication } from '../../apps/api/src/composition-root.js';
import { CHECKED } from '../../packages/canonical-model/src/starting-value.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import { installableRelease } from '../helpers/combined-business.js';
import { entity, field, relation } from '../helpers/link-start-fixture.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { composeSteps } from '../helpers/three-in-one-setup.js';

const N = 'northstar.app:';
const SLIPS = 'custom_slips';
/** A second type, with lines, so that its form is the document editor. */
const SHEETS = 'custom_sheets';
const ROWS = `${SHEETS}_lines`;
const remembers = (of: string, what: string, by: string) => ({
  kind: 'declareStartingValue',
  entity: entity(of),
  fieldId: field(`${of}_${what}`),
  from: 'chosenBefore',
  same: [field(`${of}_${by}`)],
});

test(
  'a company adds the memory by clicking, sees a proposal, and takes it off',
  { timeout: 600_000 },
  async (t) => {
    await withEphemeralPostgres(
      'choice-memory-clicks',
      async ({ connection: c }) => {
        const app = await startComposedApplication({
          compiledApplication: installableRelease(
            composeSteps(
              [
                {
                  kind: 'addRecordType',
                  label: 'Slips',
                  companyOwnership: 'entityOwned',
                  fields: [
                    { label: 'Name', type: 'text', required: true },
                    { label: 'Place', type: 'text' },
                    { label: 'Reason', type: 'text' },
                    { label: 'Bay', type: 'text' },
                    { label: 'Urgent', type: 'yesNo' },
                  ],
                },
                remembers(SLIPS, 'urgent', 'bay'),
                {
                  kind: 'addRecordType',
                  label: 'Sheets',
                  companyOwnership: 'entityOwned',
                  fields: [
                    { label: 'Name', type: 'text', required: true },
                    { label: 'Place', type: 'text' },
                    { label: 'Reason', type: 'text' },
                  ],
                },
                {
                  kind: 'addLineTable',
                  entity: entity(SHEETS),
                  label: 'Rows',
                  fields: [
                    { label: 'What', type: 'text' },
                    { label: 'Code', type: 'text' },
                  ],
                },
                remembers(SHEETS, 'reason', 'place'),
                remembers(ROWS, 'code', 'what'),
              ].map((change, at) => ({
                name: `Step ${String(at + 1)}`,
                draft: () => change as Record<string, unknown>,
              })),
            ).changes.map(({ patch }) => patch),
          ),
          databaseUrl: `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`,
          port: 0,
          tenantSlug: 'choice-memory-clicks',
        });
        const browser = await chromium.launch({
          ...(existsSync('/usr/bin/google-chrome')
            ? { channel: 'chrome' }
            : {}),
        });
        try {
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
          const world = worldOver(app.runtime, String(c.database));
          const add = async (
            type: string,
            values: Record<string, unknown>,
            relations: Record<string, string> = {},
          ) => {
            const recordId = randomUUID();
            const done = await world.invoke(`${type}_create`, {
              recordId,
              legalEntityId: COMPANY,
              values: Object.fromEntries(
                Object.entries(values).map(([key, value]) => [
                  field(`${type}_${key}`),
                  value,
                ]),
              ),
              relations,
            } as never);
            assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
            return recordId;
          };
          const made = (place: string, reason: string) =>
            add(SLIPS, { name: 'Before', place, reason });
          const box = (local: string) =>
            page.locator(`[name="value:${field(`${SLIPS}_${local}`)}"]`);
          const open = async () => {
            await page.goto(
              `${app.baseUrl}/?surface=${N}surface.${SLIPS}_form&${N}parameter.${SLIPS}_get_legal_entity_scope=${COMPANY}&${N}parameter.${SLIPS}_list_legal_entity_scope=${COMPANY}`,
            );
          };
          /** The form as it is drawn, without what differs on every page. */
          const drawn = async () => {
            await open();
            return (await page.locator('main form').first().innerHTML())
              .replaceAll(/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}/gu, 'id')
              .replaceAll(/value="[^"]{24,}"/gu, 'value=""');
          };
          const save = async () => {
            await page
              .getByRole('button', { name: /^(?:Save|Create)/u })
              .first()
              .click();
            await page.waitForLoadState('load');
          };
          const change = async (fill: () => Promise<unknown>) => {
            await page.goto(`${app.baseUrl}/?customize`);
            await page
              .locator('form', {
                has: page.locator('input[name="changeKind"]'),
                hasText: 'What a field starts as',
              })
              .locator('select[name="offer"]')
              .selectOption({ value: /./u as never })
              .catch(() => undefined);
            const form = page.locator('form', {
              has: page.locator('input[name="changeKind"]'),
              hasText: 'What a field starts as',
            });
            const option = await form
              .locator('select[name="offer"] option')
              .filter({ hasText: /^Reason of Slips/u })
              .getAttribute('value');
            await form.locator('select[name="offer"]').selectOption(option!);
            await form.getByRole('button', { name: 'Continue' }).click();
            await fill();
            await page.getByRole('button', { name: 'Draft change' }).click();
            const words = await said();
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
            return words;
          };
          const newest = async (name: string) => {
            const found = (await world.list(`${N}query.${SLIPS}_list`)).find(
              (one) => one.values[field(`${SLIPS}_name`)] === name,
            );
            return found && (found.values[field(`${SLIPS}_reason`)] ?? null);
          };

          await made('Yard', 'Repair');
          await made('Yard', 'Repair');
          const before = await drawn();

          await t.test('the owner says what has to be the same', async () => {
            const words = await change(async () => {
              await page
                .locator('select[name="from"]')
                .selectOption('chosenBefore');
              await page
                .locator(`input[name="same:${field(`${SLIPS}_place`)}"]`)
                .check();
            });
            assert.match(
              words,
              /“Reason” on Slips starts as what a person chose last when “Place” was the same\. The newest choice counts/u,
            );
            assert.match(words, /is not told that there would be one/u);
          });

          await t.test('the third is proposed the first two', async () => {
            await open();
            assert.match(
              await said(),
              /Leave it blank and what was chosen before is proposed when you save, if “Place” is the same\./u,
            );
            await box('name').fill('Third');
            await box('place').fill('yard');
            await save();
            assert.match(
              await said(),
              /Nothing was saved yet\..*Proposed: chosen 2 times before, last on \d{4}-\d\d-\d\d.*Save to keep it, or choose another one\./u,
            );
            assert.equal(await box('reason').inputValue(), 'Repair');
            assert.equal(await newest('Third'), undefined);
            await save();
            assert.equal(await newest('Third'), 'Repair');
          });

          await t.test('one correction is followed', async () => {
            await open();
            await box('name').fill('Fourth');
            await box('place').fill('Yard');
            await save();
            await box('reason').fill('Service');
            await save();
            assert.equal(await newest('Fourth'), 'Service');
            await open();
            await box('name').fill('Fifth');
            await box('place').fill('Yard');
            await save();
            assert.equal(await box('reason').inputValue(), 'Service');
            // Emptied after it was seen, it stays empty.
            await box('reason').fill('');
            await save();
            assert.equal(await newest('Fifth'), null);
          });

          await t.test('corrected while the form is open', async () => {
            await open();
            await box('name').fill('Sixth');
            await box('place').fill('Yard');
            await save();
            assert.equal(await box('reason').inputValue(), 'Service');
            await made('Yard', 'Warranty');
            await save();
            assert.equal(await newest('Sixth'), 'Service');
            // Its yes was to the older one: the correction is still proposed.
            await open();
            await box('name').fill('Seventh');
            await box('place').fill('Yard');
            await save();
            assert.equal(await box('reason').inputValue(), 'Warranty');
          });

          await t.test(
            'a yes/no corrected while the form is open',
            async () => {
              const slip = (urgent: boolean) =>
                add(SLIPS, { name: 'Before', bay: 'East', urgent });
              const proposed = async (name: string) => {
                await open();
                await box('name').fill(name);
                await box('bay').fill('East');
                await save();
                return box('urgent').inputValue();
              };
              await slip(true);
              assert.equal(await proposed('Eighth'), 'true');
              await slip(false);
              await save();
              const saved = (await world.list(`${N}query.${SLIPS}_list`)).find(
                ({ values }) => values[field(`${SLIPS}_name`)] === 'Eighth',
              )!;
              assert.equal(saved.values[field(`${SLIPS}_urgent`)], true);
              assert.equal(
                saved.values[field(`${SLIPS}_urgent_comes_from`)],
                CHECKED,
              );
              assert.equal(await proposed('Ninth'), 'false');
            },
          );

          await t.test(
            'the document editor says what it proposed',
            async () => {
              const sheet = async (reason: string, code: string) =>
                add(
                  ROWS,
                  { line_number: '1', what: 'Hose', code },
                  {
                    [relation(`${ROWS}_parent`)]: await add(SHEETS, {
                      name: 'Before',
                      place: 'Yard',
                      reason,
                    }),
                  },
                );
              const control = (id: string) =>
                page.locator(`[name^="draft:"][name$=":${field(id)}"]`);
              const press = async (name: RegExp) => {
                await page.getByRole('button', { name }).first().click();
                await page.waitForLoadState('load');
              };
              const proposed = async (name: string) => {
                await page.goto(
                  `${app.baseUrl}/?surface=${N}surface.${SHEETS}_form&${N}parameter.${SHEETS}_get_legal_entity_scope=${COMPANY}&${N}parameter.${SHEETS}_list_legal_entity_scope=${COMPANY}`,
                );
                assert.equal(
                  await page.locator('#draft-editor-form').count(),
                  1,
                );
                if (!(await control(`${ROWS}_what`).count()))
                  await press(/^Add/u);
                await control(`${SHEETS}_name`).fill(name);
                await control(`${SHEETS}_place`).fill('Yard');
                await control(`${ROWS}_what`).fill('Hose');
                await press(/^Save/u);
                return [
                  await control(`${SHEETS}_reason`).inputValue(),
                  await control(`${ROWS}_code`).inputValue(),
                ];
              };
              await sheet('Repair', 'A1');
              assert.deepEqual(await proposed('Editor'), ['Repair', 'A1']);
              await sheet('Service', 'B2');
              await press(/^Save/u);
              const saved = (await world.list(`${N}query.${SHEETS}_list`)).find(
                ({ values }) => values[field(`${SHEETS}_name`)] === 'Editor',
              );
              assert.ok(saved, (await said()).slice(0, 1500));
              assert.deepEqual(
                ['reason', 'reason_comes_from'].map(
                  (key) => saved.values[field(`${SHEETS}_${key}`)],
                ),
                ['Repair', CHECKED],
              );
              const [row] = await world.list(`${N}query.${ROWS}_list`, {
                parentScope: {
                  recordId: saved.recordId,
                  relationId: relation(`${ROWS}_parent`),
                },
              } as never);
              assert.deepEqual(
                ['code', 'code_comes_from'].map(
                  (key) => row!.values[field(`${ROWS}_${key}`)],
                ),
                ['A1', CHECKED],
              );
              // Its yes was to the older ones: the corrections are proposed.
              assert.deepEqual(await proposed('Next'), ['Service', 'B2']);
            },
          );

          await t.test('taken off, the form is as it was', async () => {
            await change(() =>
              page.locator('select[name="remove"]').selectOption('yes'),
            );
            assert.equal(await drawn(), before);
            assert.equal(await newest('Fourth'), 'Service');
          });
          assert.ok(entity(SLIPS));
        } finally {
          await browser.close();
          await app.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
