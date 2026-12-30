// postgres-suite: postgres-859 (estimate 90 s)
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
const of = (local: string) => field(`${PLANTINGS}_${local}`);
const option = (label: string) => `${N}option.${PLANTINGS}_bed_${label}`;

test(
  'the form shows a guess, the person decides, and it is not asked twice',
  { timeout: 600_000 },
  async (t) => {
    await withEphemeralPostgres(
      'first-guess-clicks',
      async ({ connection: c }) => {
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
                  ],
                },
                {
                  kind: 'declareStartingValue',
                  entity: entity(PLANTINGS),
                  fieldId: of('bed'),
                  from: 'chosenBefore',
                  same: [of('kind')],
                  guess: 'yes',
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
          const box = (local: string) =>
            page.locator(`[name="value:${of(local)}"]`);
          const fill = async (name: string, kind: string) => {
            await page.goto(
              `${app.baseUrl}/?surface=${N}surface.${PLANTINGS}_form&${N}parameter.${PLANTINGS}_get_legal_entity_scope=${COMPANY}&${N}parameter.${PLANTINGS}_list_legal_entity_scope=${COMPANY}`,
            );
            await box('name').fill(name);
            await box('kind').fill(kind);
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

          await t.test('without a model the form saves as before', async () => {
            await fill('First', 'Fern');
            await save();
            assert.equal(await bedOf('First'), null);
          });

          gateway.guessWith(model);
          await t.test('a guess says that it is one, and why', async () => {
            await fill('Second', 'Moss');
            await save();
            assert.match(
              await said(),
              /Nothing was saved yet\..*A guess: it says Shade\. Save to keep it, or choose another one\./u,
            );
            assert.equal(await box('bed').inputValue(), option('shade'));
            assert.equal(await bedOf('Second'), undefined);
            await save();
            assert.equal(await bedOf('Second'), option('shade'));
            assert.equal(asked.length, 1, 'the second press asked again');
          });

          await t.test(
            'a yes is remembered, and no model is asked',
            async () => {
              await fill('Third', 'moss');
              await save();
              assert.match(await said(), /Proposed: chosen once before/u);
              assert.equal(asked.length, 1);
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
        } finally {
          await browser.close();
          await app.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
