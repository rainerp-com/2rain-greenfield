// postgres-suite: postgres-905 (estimate 90 s)
/**
 * FIRST-GUESS-1 clicked in a real browser. The form of a new record shows a
 * guess that says it is one and why; nothing is saved before the person has
 * seen it. What they keep is remembered, what they empty is not guessed again
 * for the same case. The lines of a paper get theirs in one question.
 *
 * Plantings are made in this test; no code names them.
 */
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import test from 'node:test';

import { chromium } from '@playwright/test';

import { startComposedApplication } from '../../apps/api/src/composition-root.js';
import type { ReleaseRoutingOperationGateway } from '../../packages/postgres-provider/src/serving-gateways.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import { installableRelease } from '../helpers/combined-business.js';
import { guessModel } from '../helpers/guess-model.js';
import { entity, field } from '../helpers/link-start-fixture.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { composeSteps } from '../helpers/three-in-one-setup.js';

const N = 'northstar.app:';
const PLANTINGS = 'custom_plantings';
const LOADS = 'custom_loads';
const PACKER = 'packer';
const DOCK = field(`${LOADS}_dock`);
const of = (local: string) => field(`${PLANTINGS}_${local}`);
const option = (label: string) => `${N}option.${PLANTINGS}_bed_${label}`;

test(
  'the form shows a guess, the person decides, and it is not asked twice',
  { timeout: 600_000 },
  async (t) => {
    await withEphemeralPostgres(
      'first-guess-clicks',
      async ({ connection: c, pool }) => {
        const app = await startComposedApplication({
          compiledApplication: installableRelease(
            composeSteps(
              [
                {
                  kind: 'addRecordType',
                  label: 'Plantings',
                  companyOwnership: 'entityOwned',
                  fields: [
                    { label: 'Name', type: 'text', required: true },
                    { label: 'Kind', type: 'text' },
                    {
                      label: 'Bed',
                      type: 'choice',
                      options: ['Sunny', 'Shade'],
                    },
                    {
                      label: 'Shelter',
                      type: 'choice',
                      options: ['Fence', 'Hedge'],
                    },
                  ],
                },
                ...['bed', 'shelter'].map((local) => ({
                  kind: 'declareStartingValue',
                  entity: entity(PLANTINGS),
                  fieldId: of(local),
                  from: 'chosenBefore',
                  same: [of('kind')],
                  guess: 'yes',
                })),
                // A paper with lines, in the editor of such papers.
                {
                  kind: 'addRecordType',
                  label: 'Loads',
                  companyOwnership: 'entityOwned',
                  fields: [
                    { label: 'Name', type: 'text', required: true },
                    { label: 'Dock', type: 'text' },
                  ],
                },
                {
                  kind: 'addLineTable',
                  entity: entity(LOADS),
                  label: 'On it',
                  fields: [
                    { label: 'What', type: 'text' },
                    { label: 'Code', type: 'text' },
                    {
                      label: 'Rack',
                      type: 'choice',
                      options: ['Low', 'High'],
                    },
                  ],
                },
                ...['code', 'rack'].map((local) => ({
                  kind: 'declareStartingValue',
                  entity: entity(`${LOADS}_lines`),
                  fieldId: field(`${LOADS}_lines_${local}`),
                  from: 'chosenBefore',
                  same: [field(`${LOADS}_lines_what`)],
                  guess: 'yes',
                })),
                {
                  kind: 'saveStaffRole',
                  role: {
                    roleKey: PACKER,
                    label: 'Packer',
                    applicationPermissions: [`${N}permission.${LOADS}_read`],
                  },
                },
                {
                  kind: 'declareRoleReads',
                  roleKey: PACKER,
                  entity: entity(LOADS),
                  hiddenFields: [DOCK],
                },
              ].map((change, at) => ({
                name: `Step ${String(at + 1)}`,
                draft: () => change as Record<string, unknown>,
              })),
            ).changes.map(({ patch }) => patch),
          ),
          databaseUrl: `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`,
          port: 0,
          tenantSlug: 'first-guess-clicks',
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
          const { model, asked } = guessModel(() => 'Shade');
          const gateway = app.runtime
            .operationGateway as ReleaseRoutingOperationGateway;
          let lines = guessModel(() => null);
          const box = (local: string) =>
            page.locator(`[name="value:${of(local)}"]`);
          /** What a screen reader says of a control beside its name. */
          const heard = (control: ReturnType<typeof box>) =>
            control.evaluate((one) =>
              (one.getAttribute('aria-describedby') ?? '')
                .split(' ')
                .map((id) => document.getElementById(id)?.textContent ?? '')
                .join(' '),
            );
          const fill = async (
            name: string,
            kind: string,
            shelter = 'fence',
          ) => {
            await page.goto(
              `${app.baseUrl}/?surface=${N}surface.${PLANTINGS}_form&${N}parameter.${PLANTINGS}_get_legal_entity_scope=${COMPANY}&${N}parameter.${PLANTINGS}_list_legal_entity_scope=${COMPANY}`,
            );
            await box('name').fill(name);
            await box('kind').fill(kind);
            if (shelter)
              await box('shelter').selectOption(
                `${N}option.${PLANTINGS}_shelter_${shelter}`,
              );
          };
          const save = async () => {
            await page
              .getByRole('button', { name: /^(?:Save|Create)/u })
              .first()
              .click();
            await page.waitForLoadState('load');
          };
          const bedOf = async (name: string) => {
            const found = (
              await world.list(`${N}query.${PLANTINGS}_list`)
            ).find((one) => one.values[of('name')] === name);
            return found && (found.values[of('bed')] ?? null);
          };

          const wordsOf = async (name: string) =>
            (await world.list(`${N}query.${PLANTINGS}_list`)).find(
              (one) => one.values[of('name')] === name,
            )?.values[of('bed_comes_from')];

          await t.test('without a model the form saves as before', async () => {
            await fill('First', 'Fern');
            await save();
            assert.equal(await bedOf('First'), null);
          });

          gateway.guessWith(model);
          await t.test('a guess says that it is one, and why', async () => {
            // Of two blank fields the model has a guess for one.
            await fill('Second', 'Moss', '');
            await save();
            assert.match(
              await said(),
              /Nothing was saved yet\..*A guess: it says Shade\. Save to keep it, or choose another one\./u,
            );
            assert.equal(await box('bed').inputValue(), option('shade'));
            assert.match(await heard(box('bed')), /A guess: it says Shade/u);
            assert.equal(await bedOf('Second'), undefined);
            assert.equal(asked[0]!.cases[0]!.wants.length, 2);
            await save();
            assert.equal(await bedOf('Second'), option('shade'));
            assert.equal(await wordsOf('Second'), 'Checked by a person');
            assert.equal(asked.length, 1, 'the second press asked again');
          });

          await t.test('with other words it is asked once more', async () => {
            await fill('Other', 'Ivy', '');
            await save();
            assert.equal(asked.length, 2);
            await box('name').fill('Other name');
            await save();
            assert.equal(asked.length, 3);
            assert.equal(asked[2]!.cases[0]!.wants.length, 1);
            assert.equal(await bedOf('Other name'), option('shade'));
          });

          await t.test(
            'a yes is remembered, and no model is asked',
            async () => {
              await fill('Third', 'moss');
              await save();
              assert.match(await said(), /Proposed: chosen once before/u);
              assert.equal(asked.length, 3);
            },
          );

          await t.test('emptied, it is not guessed again', async () => {
            await fill('Fourth', 'Heather');
            await save();
            assert.match(await said(), /A guess: /u);
            await box('bed').selectOption('');
            await save();
            assert.equal(await bedOf('Fourth'), null);
            const before = asked.length;
            await fill('Fifth', 'heather');
            await save();
            assert.equal(await bedOf('Fifth'), null);
            assert.equal(asked.length, before);
          });

          await t.test('the lines of a paper are one question', async () => {
            const { recordId } = await world.create(LOADS, { name: 'Old' });
            for (const [at, code] of ['T-1', 'S-1'].entries())
              await world.create(
                `${LOADS}_lines`,
                { line_number: String(at + 1), what: `Old ${code}`, code },
                { parent: recordId },
              );
            lines = guessModel(({ words }, list) =>
              list !== 'Code'
                ? null
                : words.What === 'Peat'
                  ? 'S-1'
                  : words.What === 'Rake'
                    ? 'T-1'
                    : null,
            );
            gateway.guessWith(lines.model);
            await page.goto(
              `${app.baseUrl}/?surface=${N}surface.${LOADS}_form&${N}parameter.${LOADS}_get_legal_entity_scope=${COMPANY}`,
            );
            await page.getByLabel(/^Name/u).fill('Spring load');
            const add = page.getByRole('button', {
              name: /^Add (?:a )?line/iu,
            });
            const count = page.locator('tr[data-draft-line]');
            for (const [at, what] of ['Peat', 'Rake', 'Gnome'].entries()) {
              if ((await count.count()) <= at) await add.first().click();
              await count.nth(at).waitFor();
              await page.getByLabel(`Line ${String(at + 1)} what`).fill(what);
            }
            const keep = async () => {
              await page
                .getByRole('button', { name: 'Save draft', exact: true })
                .click();
              await page.waitForLoadState('load');
            };
            await keep();
            await page.getByText('A guess: it says S-1.').first().waitFor();
            const codes = () =>
              Promise.all(
                [1, 2, 3].map((n) =>
                  page.getByLabel(`Line ${String(n)} code`).inputValue(),
                ),
              );
            assert.deepEqual(await codes(), ['S-1', 'T-1', '']);
            assert.match(
              await heard(page.getByLabel('Line 1 code')),
              /A guess: it says S-1/u,
            );
            assert.equal(lines.asked.length, 1);
            assert.equal(lines.asked[0]!.cases.length, 3);
            assert.match(
              JSON.stringify(lines.asked[0]!.cases[0]!.words),
              /Spring load/u,
            );
            await page.getByLabel('Line 2 code').fill('');
            await keep();
            await page.waitForURL(/_detail/u);
            const stored = await world.list(`${N}query.${LOADS}_lines_list`, {
              parentScope: {
                relationId: `${N}relation.${LOADS}_lines_parent`,
                recordId: new URL(page.url()).searchParams.get('record')!,
              },
            });
            assert.deepEqual(
              stored
                .map(({ values }) => [
                  values[field(`${LOADS}_lines_what`)],
                  values[field(`${LOADS}_lines_code`)] ?? null,
                ])
                .sort(),
              [
                ['Gnome', null],
                ['Peat', 'S-1'],
                ['Rake', null],
              ],
            );
            assert.equal(
              lines.asked.length,
              1,
              'asked again for the same words',
            );
          });

          await t.test(
            'what is hidden on the paper above is given to nobody',
            async () => {
              const { recordId } = await world.create(LOADS, {
                name: 'Autumn load',
                dock: 'Quay 7',
              });
              const given: string[] = [];
              const starts = gateway.guessStarts.bind(gateway);
              gateway.guessStarts = (view, cases, company) => {
                given.push(JSON.stringify(cases));
                return starts(view, cases, company);
              };
              const line = async (
                what: string,
                before?: () => Promise<void>,
              ) => {
                await page.goto(
                  `${app.baseUrl}/?surface=${N}surface.${LOADS}_form&record=${recordId}&${N}parameter.${LOADS}_get_legal_entity_scope=${COMPANY}`,
                );
                const count = page.locator('tr[data-draft-line]');
                const at = await count.count();
                await page
                  .getByRole('button', { name: /^Add (?:a )?line/iu })
                  .first()
                  .click();
                await count.nth(at).waitFor();
                await page.getByLabel(`Line ${String(at + 1)} what`).fill(what);
                await before?.();
                await page
                  .getByRole('button', { name: 'Save draft', exact: true })
                  .click();
                await page.waitForLoadState('load');
                return given.at(-1) ?? '';
              };
              const headers = { cookie: 'northstar-demo-actor=manager' };
              const who = await app.runtime.entry.run({ headers }, (view) =>
                Promise.resolve([
                  view.tenantId,
                  view.environmentId,
                  view.principalId,
                ]),
              );
              const packer = async () => {
                await pool.query(
                  `UPDATE platform.current_policy_roles r SET role_key = $4 || r.role_id::text
                     FROM platform.current_policy_memberships m
                    WHERE (m.tenant_id, m.environment_id, m.role_id) = (r.tenant_id, r.environment_id, r.role_id)
                      AND (r.tenant_id, r.environment_id) = ($1, $2) AND m.principal_id = $3`,
                  [...who, `staff-business:${PACKER}:`],
                );
              };
              assert.match(await line('Gravel'), /Autumn load.*Quay 7/u);
              // From here on this person is not shown the dock. What a page
              // that was open before still holds of it goes to no model.
              await line('Sand', packer);
              const opened = await line('Clay');
              assert.match(opened, /Autumn load/u);
              assert.doesNotMatch(opened, /Quay 7/u);
              const asked = JSON.stringify(lines.asked);
              for (const word of ['Gravel', 'Sand', 'Clay', 'Autumn load'])
                assert.ok(asked.includes(word), word);
              assert.doesNotMatch(asked, /Quay 7/u);
            },
          );
        } finally {
          await browser.close();
          await app.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
