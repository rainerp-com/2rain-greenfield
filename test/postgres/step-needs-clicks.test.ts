// postgres-suite: postgres-901 (estimate 150 s)
/**
 * OUTSIDE-1-A2 clicked in a real browser: the owner puts "What “Send” still
 * needs" on the page of a made-up type, with a heading of their own, and nothing
 * else of it is chosen in code. The page lists what is missing in the words of
 * the refusal, what is done, and nothing that is asked only of others; twelve
 * things stand on the action. Ben, who may read no Plonk and no Quillon, is told
 * that somebody of the company looks at it, the same for both of two records.
 */
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import test from 'node:test';

import { chromium, type Locator, type Page } from '@playwright/test';

import { startComposedApplication } from '../../apps/api/src/composition-root.js';
import { parseCustomizationPatch } from '../../packages/customization/src/index.js';
import { COMPANY, NS, worldOver } from '../agent/agent-world.js';
import {
  asks,
  NOTE,
  option,
  TOTAL_ABOVE,
  ZIBBET_DESIGN,
} from '../helpers/asked-when-design.js';
import { installableRelease } from '../helpers/combined-business.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { roleReadsWorldOf } from '../helpers/role-reads-world.js';
import { MORE, PLAIN, PLAIN_KINDS } from '../helpers/step-needs-design.js';
import type { World } from '../helpers/time-clock-world.js';

const Z = 'custom_zibbet';
const TITLE = 'Before it may go';
/** One of each kind; the reason only above 1,000. */
const TWELVE = [
  asks(NOTE),
  asks(PLAIN.textGiven![1]![0], TOTAL_ABOVE('1000')),
  // The two of later batches are compared in step-needs-random.
  ...PLAIN_KINDS.filter(
    (kind) =>
      !['textGiven', 'unchangedFor', 'linkedHas', 'wordsAgreed'].includes(kind),
  ).map((kind) => asks(PLAIN[kind]![0]![0])),
].slice(0, 12);

test(
  'what a step still needs, by clicking',
  { timeout: 900_000 },
  async (t) => {
    await withEphemeralPostgres(
      'step-needs-clicks',
      async ({ connection: c }) => {
        assert.equal(TWELVE.length, 12);
        const databaseUrl = `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`;
        const app = await startComposedApplication({
          compiledApplication: installableRelease(
            [...ZIBBET_DESIGN, ...MORE, ...TWELVE].map((patch) => {
              const read = parseCustomizationPatch(patch);
              assert.ok(read.status === 'parsed', JSON.stringify(read));
              return read.patch;
            }),
          ),
          databaseUrl,
          port: 0,
          tenantSlug: 'step-needs-clicks',
        });
        const world = worldOver(app.runtime, String(c.database), databaseUrl);
        const w = await roleReadsWorldOf(
          'step-needs-clicks',
          undefined,
          Object.assign(world, { close: () => Promise.resolve() }) as World,
        );
        const browser = await chromium.launch({
          ...(existsSync('/usr/bin/google-chrome')
            ? { channel: 'chrome' }
            : {}),
        });
        try {
          const as = async (actor: 'manager' | 'buyer') => {
            const context = await browser.newContext();
            await context.addCookies([
              { name: 'northstar-demo-actor', value: actor, url: app.baseUrl },
            ]);
            const page = await context.newPage();
            page.setDefaultTimeout(20_000);
            return page;
          };
          const page = await as('manager');
          const said = async (of = page) =>
            (await of.locator('main').innerText()).replace(/\s+/gu, ' ');
          const part = (of = page) =>
            of.getByRole('region', { name: TITLE, exact: true });
          const told = async (of = page) =>
            (await part(of).innerText()).replace(/\s+/gu, ' ');
          const at = (id: string) =>
            `${app.baseUrl}/?surface=${NS}:surface.${Z}_detail&record=${id}&${NS}:parameter.${Z}_get_legal_entity_scope=${COMPANY}`;
          const plonks = [
            await w.made('custom_plonk', { name: 'Slow one' }),
            await w.made('custom_plonk', { name: 'Quick one' }),
          ];
          await w.act(w.ana, 'custom_plonk', 'action_agree', plonks[1]!);
          const zibbet = async (plonk: string, amount: string) => {
            const id = await w.made(
              Z,
              { name: `Z ${amount}`, note: 'Agreed' },
              { plonk },
            );
            await w.made(
              'custom_zibbet_lines',
              {
                line_number: '1',
                amount,
                way: option('custom_zibbet_lines_way_hired'),
              },
              { parent: id },
            );
            return id;
          };
          const slow = await zibbet(plonks[0]!, '1000');
          const quick = await zibbet(plonks[1]!, '1000.01');
          /** The page as it comes over the line, the middle one of nine. */
          const middle = async (id: string) => {
            const took: number[] = [];
            for (let k = 0; k < 9; k += 1) {
              const from = performance.now();
              const got = await fetch(at(id), {
                headers: { cookie: 'northstar-demo-actor=manager' },
              });
              await got.text();
              assert.equal(got.status, 200);
              took.push(performance.now() - from);
            }
            return Math.round(took.sort((a, b) => a - b)[4]!);
          };
          const before = await middle(slow);

          await t.test('the owner chooses the step, by its name', async () => {
            await page.goto(at(slow));
            assert.doesNotMatch(await said(), /still needs|Still needed/u);
            await page.goto(`${app.baseUrl}/?customize`);
            const choose = page.locator('#customize-layout-page');
            await choose.evaluate((element) => {
              for (let up: Element | null = element; up; up = up.parentElement)
                if (up instanceof HTMLDetailsElement) up.open = true;
            });
            await choose.selectOption(`${NS}:surface.${Z}_detail/detail`);
            await page.getByRole('button', { name: 'Choose page' }).click();
            await page.waitForLoadState('load');
            const offers = page.locator('[data-part-add] > details');
            assert.equal(
              await offers
                .locator('> summary', { hasText: 'still needs' })
                .count(),
              1,
              'only the action that asks something is offered',
            );
            const offer = offers.filter({
              has: page.locator('> summary', {
                hasText: /^What “Send” still needs$/u,
              }),
            });
            await offer.locator('> summary').click();
            await offer.locator('input[name="label"]').fill(TITLE);
            await publish(
              page,
              offer.getByRole('button', { name: 'Add to this page' }),
            );
          });

          await t.test(
            'what is missing, what is done, and no more',
            async () => {
              await page.goto(at(slow));
              const words = await told();
              assert.match(words, /“Note” is filled in Done/u);
              assert.match(
                words,
                /“Plonk” is Agreed Still needed .*Slow one is Asked, not Agreed/u,
              );
              assert.match(words, /“Photo” holds a file Still needed/u);
              assert.doesNotMatch(
                words,
                /Reason/u,
                'it is asked of others only',
              );
              assert.doesNotMatch(words, /northstar|custom_/u);
              await page.goto(at(quick));
              const other = await told();
              assert.match(other, /“Reason” is filled in Still needed/u);
              assert.match(other, /“Plonk” is Agreed Done/u);
            },
          );

          await t.test(
            'who may not see it is told that, and no more',
            async () => {
              await w.holdsOnly(w.ben, {
                key: 'technician',
                may: (id) => !/custom_(?:plonk|quillon)/u.test(id),
              });
              const his = await as('buyer');
              const lines: string[] = [];
              for (const id of [slow, quick]) {
                await his.goto(at(id));
                const words = await told(his);
                assert.match(words, /Somebody of the company looks at this\./u);
                assert.doesNotMatch(
                  words,
                  /“Plonk” is Agreed|Slow one|Quick one/u,
                );
                assert.doesNotMatch(words, /Nothing is missing/u);
                lines.push(
                  words.replace(/“Reason” is[^.]*\.(?: [^.]*\.)?/u, ''),
                );
              }
              assert.match(lines[0]!, /“Note” is filled in Done/u);
            },
          );

          await t.test('the time of the page', async () => {
            const after = await middle(slow);
            t.diagnostic(
              `page of a record: ${String(before)} ms before, ${String(after)} ms with twelve things on the step`,
            );
            assert.ok(
              after < before + 1_000,
              `${String(before)} ${String(after)}`,
            );
          });
        } finally {
          await browser.close();
          await w.close();
          await app.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);

async function publish(page: Page, press: Locator) {
  await press.click({ timeout: 180_000 });
  await page.waitForLoadState('load', { timeout: 180_000 });
  for (const step of ['Approve', 'Activate now'] as const) {
    const button = page
      .getByRole('button', { name: step, exact: true })
      .first();
    await button.waitFor().catch(async () => {
      assert.fail(
        `no ${step}: ${(await page.locator('main').innerText()).slice(0, 1500)}`,
      );
    });
    await button.click({ timeout: 180_000 });
    await page.waitForLoadState('load', { timeout: 180_000 });
  }
}
