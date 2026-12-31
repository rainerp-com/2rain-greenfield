// postgres-suite: postgres-704 (estimate 108 s)
/**
 * LINK-START-1 clicked in a real browser, for two trades. A hire contract gets
 * the salesperson of its customer: the owner says so in Customize, reads what
 * the approver reads and puts it live; a contract made on its form shows who it
 * is and where it came from; "leave empty" is kept, and so is another choice.
 * On a repair job the lead is only suggested: nothing is saved before the
 * person has seen it, and what they save is their own choice.
 *
 * Contracts and jobs are a test case only (rule 17).
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import test from 'node:test';

import { chromium } from '@playwright/test';

import { startComposedApplication } from '../../apps/api/src/composition-root.js';
import type { SemanticRecordDto } from '../../packages/runtime/src/semantic-query-gateway.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import { installableRelease } from '../helpers/combined-business.js';
import {
  CONTRACTS,
  CUSTOMER_FIELD,
  field,
  JOBS,
  leadRule,
  LINK_START_TYPES,
  PEOPLE,
  relation,
} from '../helpers/link-start-fixture.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { composeSteps } from '../helpers/three-in-one-setup.js';

const N = 'northstar.app:';

test(
  'a contract gets its salesperson, a job is suggested its lead, by clicking',
  { timeout: 900_000 },
  async (t) => {
    await withEphemeralPostgres(
      'link-start-clicks',
      async ({ connection: c }) => {
        const app = await startComposedApplication({
          compiledApplication: installableRelease(
            composeSteps(
              [
                CUSTOMER_FIELD,
                LINK_START_TYPES,
                { ...leadRule, suggest: 'yes' },
              ].map((change, at) => ({
                name: `Step ${String(at + 1)}`,
                draft: () => change as Record<string, unknown>,
              })),
            ).changes.map(({ patch }) => patch),
          ),
          databaseUrl: `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`,
          port: 0,
          tenantSlug: 'link-start-clicks',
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
          await t.test(
            'the owner says where the salesperson comes from',
            async () => {
              await page.goto(`${app.baseUrl}/?customize`);
              const form = page.locator('form', {
                has: page.locator('input[name="changeKind"]'),
                hasText: 'What a field starts as',
              });
              await form
                .locator('select[name="offer"]')
                .selectOption({ label: 'Salesperson of Contracts' });
              await form.getByRole('button', { name: 'Continue' }).click();
              await page
                .locator('select[name="from"]')
                .selectOption({ label: 'Salesperson of the Customer' });
              await page.getByRole('button', { name: 'Draft change' }).click();
              assert.match(
                await said(),
                /“Salesperson” on Contracts starts as “Salesperson of Customer”\. .*what they chose stays\..*without naming the record.*it cannot be made to decide what somebody sees/u,
              );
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
            },
          );

          const world = worldOver(app.runtime, String(c.database));
          const made = async (
            type: string,
            values: Record<string, unknown>,
            relations: Record<string, string> = {},
          ) => {
            const recordId = randomUUID();
            const done = await world.invoke(`${type}_create`, {
              recordId,
              values: Object.fromEntries(
                Object.entries(values).map(([k, v]) => [
                  `${N}field.${type}_${k}`,
                  v,
                ]),
              ),
              relations,
            } as never);
            assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
            return recordId;
          };
          const ida = await made(PEOPLE, { name: 'Ida North' });
          await made(PEOPLE, { name: 'Kim Vale' });
          await made(
            'party',
            { number: 'C-1', name: 'Agreed' },
            { [relation('custom_party_salesperson')]: ida },
          );
          const start = (type: string) =>
            page.goto(
              `${app.baseUrl}/?surface=${N}surface.${type}_form&${N}parameter.${type}_get_legal_entity_scope=${COMPANY}&${N}parameter.${type}_list_legal_entity_scope=${COMPANY}`,
            );
          const pick = (type: string, link: string) =>
            page.locator(
              `select[name="relation:${relation(`${type}_${link}`)}"]`,
            );
          const save = async () => {
            await page
              .getByRole('button', { name: /^(?:Save|Create)/u })
              .first()
              .click();
            await page.waitForLoadState('load');
          };
          const newest = async (type: string, name: string) => {
            const found = (await world.list(`${N}query.${type}_list`)).find(
              (one) => one.values[field(`${type}_name`)] === name,
            );
            assert.ok(
              found,
              `${name} was not saved: ${(await said()).slice(0, 900)}`,
            );
            await page.goto(
              `${app.baseUrl}/?surface=${N}surface.${type}_detail&record=${found.recordId}&${N}parameter.${type}_get_legal_entity_scope=${COMPANY}`,
            );
            await page
              .locator('main details')
              .evaluateAll((all) =>
                all.forEach((one) => one.setAttribute('open', '')),
              );
            return said();
          };
          const contract = async (
            name: string,
            fill: () => Promise<unknown> = async () => undefined,
          ) => {
            await start(CONTRACTS);
            await page
              .locator(`[name="value:${field(`${CONTRACTS}_name`)}"]`)
              .fill(name);
            await pick(CONTRACTS, 'customer').selectOption({ label: 'Agreed' });
            await fill();
            await save();
            return newest(CONTRACTS, name);
          };

          await t.test(
            'left blank, the contract gets Ida and says why',
            async () => {
              await start(CONTRACTS);
              assert.match(
                await said(),
                /Leave it blank and it is filled in when you save, from “Salesperson of Customer”\. What you choose stays\./u,
              );
              const words = await contract('Blank');
              assert.match(words, /Ida North/u);
              assert.match(
                words,
                /Salesperson comes from Salesperson of Customer/u,
              );
            },
          );
          await t.test(
            'left empty on purpose, or chosen, it stays so',
            async () => {
              const none = await contract('None', () =>
                page.getByLabel('Leave “Salesperson” empty').check(),
              );
              assert.doesNotMatch(none, /Ida North/u);
              assert.match(none, /Left empty by a person/u);
              const other = await contract('Other', () =>
                pick(CONTRACTS, 'salesperson').selectOption({
                  label: 'Kim Vale',
                }),
              );
              assert.match(other, /Kim Vale/u);
              assert.match(
                other,
                /Chosen by a person, not “Salesperson of Customer”/u,
              );
            },
          );
          await t.test(
            'a suggestion is shown first, and saved by the person',
            async () => {
              await start(JOBS);
              await page
                .locator(`[name="value:${field(`${JOBS}_name`)}"]`)
                .fill('Pump');
              await pick(JOBS, 'customer').selectOption({ label: 'Agreed' });
              await save();
              const words = await said();
              assert.match(words, /Nothing was saved yet\./u);
              assert.match(words, /Suggested from “Salesperson of Customer”/u);
              assert.equal(await pick(JOBS, 'lead').inputValue(), ida);
              // The line is tied to its box: a screen reader says both.
              assert.match(
                await pick(JOBS, 'lead').evaluate((one) =>
                  (one.getAttribute('aria-describedby') ?? '')
                    .split(' ')
                    .map((id) => document.getElementById(id)?.textContent ?? '')
                    .join(' '),
                ),
                /Suggested from “Salesperson of Customer”/u,
              );
              assert.equal(
                (await world.list(`${N}query.${JOBS}_list`)).length,
                0,
                'the suggestion was saved without a person',
              );
              await save();
              const shown = await newest(JOBS, 'Pump');
              assert.match(shown, /Ida North/u);
              assert.match(shown, /Lead comes from Chosen by a person/u);
            },
          );

          // Ida is read, but not in the list the form offers.
          const { queryGateway } = app.runtime;
          const asked = queryGateway.invoke.bind(queryGateway);
          /** Lists leave Ida out; a read of her own record gives `one`. */
          const without = (
            one: (record: SemanticRecordDto) => SemanticRecordDto,
          ) => {
            queryGateway.invoke = (async (
              ...args: Parameters<typeof asked>
            ) => {
              const result = await asked(...args);
              const { queryId } = args[1] as { readonly queryId: string };
              if (!result.records.some(({ recordId }) => recordId === ida))
                return result;
              const { listCoverage } = result;
              return queryId.endsWith('_list')
                ? {
                    ...result,
                    records: result.records.filter(
                      ({ recordId }) => recordId !== ida,
                    ),
                    ...(listCoverage && {
                      listCoverage: {
                        ...listCoverage,
                        returnedCount: listCoverage.returnedCount - 1,
                        totalCount: listCoverage.totalCount - 1,
                      },
                    }),
                  }
                : { ...result, records: result.records.map(one) };
            }) as typeof queryGateway.invoke;
          };
          const job = async (name: string) => {
            await start(JOBS);
            await page
              .locator(`[name="value:${field(`${JOBS}_name`)}"]`)
              .fill(name);
            await pick(JOBS, 'customer').selectOption({ label: 'Agreed' });
            assert.doesNotMatch(
              await pick(JOBS, 'lead').innerText(),
              /Ida/u,
              'the list offers Ida all the same',
            );
            await save();
          };
          await t.test(
            'a suggested person the list lacks is added to it, chosen',
            async () => {
              without((one) => one);
              await job('Outside');
              assert.match(await said(), /Nothing was saved yet\./u);
              const lead = pick(JOBS, 'lead');
              assert.equal(await lead.inputValue(), ida);
              assert.match(await lead.innerText(), /Ida North/u);
              await save();
              queryGateway.invoke = asked;
              const shown = await newest(JOBS, 'Outside');
              assert.match(shown, /Ida North/u);
              assert.match(shown, /Lead comes from Chosen by a person/u);
            },
          );
          await t.test(
            'one whose name this person may not see is not suggested',
            async () => {
              without((one) => ({
                ...one,
                values: {},
                displayValues: {},
                namesOnly: true,
              }));
              await job('Nameless');
              const answer = await said();
              queryGateway.invoke = asked;
              assert.doesNotMatch(answer, /Nothing was saved yet|Suggested/u);
              assert.ok(
                !(await page.content()).includes(ida),
                'told by its ID',
              );
              const shown = await newest(JOBS, 'Nameless');
              assert.doesNotMatch(shown, /Ida/u);
              assert.match(shown, /a person chooses this on the form/u);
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
