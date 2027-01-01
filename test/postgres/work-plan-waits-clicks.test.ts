// postgres-suite: postgres-894 (estimate 365 s)
/**
 * SHOP-PLAN-3 by clicking: in a workshop and in a bakery the owner makes a
 * plain work plan, then opens “More: waiting and places” and chooses what
 * their work waits for: several others, time, and a place to stand. The
 * approver's sentences are read, the change goes live, the date on the page is
 * another; everything is taken off again, and the page is as it was.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { startComposedApplication } from '../../apps/api/src/composition-root.js';
import { workDayAfter } from '../../packages/canonical-model/src/index.js';
import { worldOver } from '../agent/agent-world.js';
import { installableRelease } from '../helpers/combined-business.js';
import { clicksOn } from '../helpers/happened-world.js';
import { base } from '../helpers/line-stock-fixture.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import type { SeveralShop } from '../helpers/several-shop.js';
import { BAKED, PAINTED, waitingChain } from '../helpers/waiting-shop.js';
import { id, local, NS, type Row } from '../helpers/work-plan-shop.js';

const MONDAY = (() => {
  const today = new Date().toISOString().slice(0, 10);
  const weekday = (new Date(today + 'T00:00:00Z').getUTCDay() + 6) % 7;
  return workDayAfter(today, 14 - weekday);
})();
const day = (n: number) => workDayAfter(MONDAY, n);
/** What is left of today grows less while the test clicks: that one figure,
 * on the first day of each station, is not compared. */
const sameHour = (all: string) => {
  const today = /Day Work Planned \w{3} (\d{4}-\d\d-\d\d)/u.exec(all)?.[1];
  assert.ok(today, all);
  return all.replaceAll(
    new RegExp(`(${today} Free [\\dhmin ]+ of )[\\dhmin ]+`, 'gu'),
    '$1what is left ',
  );
};

test(
  'a workshop and a bakery choose what their work waits for by clicking, see the date, and take it off',
  { timeout: 1_200_000 },
  async (t) => {
    await withEphemeralPostgres(
      'work-plan-waits-clicks',
      async ({ connection: c }) => {
        const databaseUrl = `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`;
        const from = base() as Row;
        const app = await startComposedApplication({
          compiledApplication: installableRelease([
            ...waitingChain(from, PAINTED),
            ...waitingChain(from, BAKED),
          ]),
          databaseUrl,
          port: 0,
          tenantSlug: 'work-plan-waits-clicks',
        });
        const { page, close } = await clicksOn(app.baseUrl);
        page.setDefaultTimeout(15_000);
        const world = worldOver(app.runtime, String(c.database), databaseUrl);
        const loaded = () =>
          page.waitForLoadState('load', { timeout: 180_000 });
        const main = async () =>
          (await page.locator('main').innerText()).replace(/\s+/gu, ' ');
        /** Drafts the form on screen, reads what it means, and puts it live. */
        const publish = async () => {
          await page
            .getByRole('button', { name: 'Draft work plan', exact: true })
            .click();
          await loaded();
          const review = await main();
          for (const step of ['Approve', 'Activate now']) {
            await page
              .getByRole('button', { name: step, exact: true })
              .first()
              .click({ timeout: 180_000 });
            await loaded();
          }
          return review;
        };
        const journey = async (trade: SeveralShop) => {
          const { shop } = trade;
          const [work, machine, place] = [
            shop.work,
            shop.resource,
            trade.links[0]!,
          ].map(local);
          const make = async (
            type: string,
            values: Record<string, string>,
            links: Record<string, string> = {},
          ) => {
            const made = await world.create(`custom_${type}`, values, links);
            return String(made.recordId);
          };
          // Machines and places are shared by all companies.
          const thing = async (type: string, name: string) => {
            const recordId = randomUUID();
            const made = await world.invoke(`custom_${type}_create`, {
              recordId,
              values: {
                [id('field', `${type}_name`)]: name,
                [id('field', `${type}_status`)]:
                  `${NS}:option.custom_${type}_status_ready`,
              },
              relations: {},
            });
            assert.equal(made.outcome, 'succeeded', JSON.stringify(made));
            return recordId;
          };
          const form = async () => {
            await page.goto(
              `${app.baseUrl}/?${new URLSearchParams({
                customize: '',
                viewType: 'workPlan',
                viewList: `${id('entity', work!).replace(':entity.', ':surface.')}_list`,
              }).toString()}`,
            );
          };
          /** The choice under these words. */
          const box = (label: string, within = page.locator('main form')) =>
            within
              .locator('label')
              .filter({
                hasText: new RegExp(
                  `^${label.replace(/[()]/gu, String.raw`\$&`)}\\s`,
                  'u',
                ),
              })
              .locator('select')
              .first();
          const more = async () => {
            await page
              .locator('summary', { hasText: 'More: waiting and places' })
              .click();
            return page.locator('main form details');
          };
          const ons: string[] = [];
          for (const name of ['One', 'Two', 'Three', 'Four'])
            ons.push(await thing(machine!, `${machine!} ${name}`));
          const rack = await thing(place!, 'Only place');
          const piece = async (
            name: string,
            on: number,
            values: Record<string, string>,
            links: Record<string, string> = {},
          ) => {
            const recordId = await make(
              work!,
              { name, not_before: MONDAY, ...values },
              { [machine!]: ons[on]!, ...links },
            );
            return recordId;
          };
          const accept = async (recordId: string) => {
            const done = await world.invoke(`custom_${work!}_action_accept`, {
              recordId,
              expectedRevision: 1,
            });
            assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
          };
          // Pieces of 1, 2 and 3 days. The whole names the first by the link
          // it always had, the second in its list; the third says that it
          // goes into the whole. 20 hours pass after that; and what is done
          // stands two days in the only place.
          const first = await piece('First', 0, { hours_needed: '8' });
          const second = await piece('Second', 1, { hours_needed: '16' });
          const whole = await piece(
            'Whole',
            3,
            { hours_needed: '2', hours_it_stands: '48' },
            { waits_for: first, [place!]: rack },
          );
          await make(
            `${work!}_lines`,
            { line_number: '1' },
            { parent: whole, piece: second },
          );
          const third = await piece(
            'Third',
            2,
            { hours_needed: '23', hours_after_it: '20' },
            { goes_into: whole },
          );
          // This one stands there from the second day at 10:00, for 56 hours.
          const next = await piece(
            'Next',
            3,
            { hours_needed: '2', hours_it_stands: '56', priority: '9' },
            { waits_for: first, [place!]: rack },
          );
          for (const one of [first, second, whole, third, next])
            await accept(one);
          const label = `${shop.work} work plan`;
          /** The page of the plan, reached from the list of the work. */
          const planned = async () => {
            await page.goto(
              `${app.baseUrl}/?${new URLSearchParams({
                surface: `${id('entity', work!).replace(':entity.', ':surface.')}_list`,
              }).toString()}`,
            );
            await page.getByRole('link', { name: label, exact: true }).click();
            await loaded();
            await page.locator(`tr[data-record="${whole}"]`).waitFor();
            const start = await page
              .locator(`tr[data-record="${whole}"] td[data-label="Start"]`)
              .innerText();
            return { all: await main(), start: start.replace(/\s+/gu, ' ') };
          };

          await form();
          for (const [name, value] of [
            [
              'Which machine or person does it',
              `${shop.resource} (${shop.resource})`,
            ],
            ['How many hours it needs', 'Hours needed'],
            ['What it waits for', 'Waits for'],
            ['Not before', 'Not before'],
            ['Priority (1 goes first)', 'Priority'],
            [shop.stages.quoted, 'Quoted: not agreed yet'],
            [shop.stages.agreed, 'Agreed: to be done'],
            [shop.stages.started, 'Started'],
            [shop.stages.done, 'Done'],
          ] as const)
            await box(name).selectOption({ label: value });
          const plain = await publish();
          assert.doesNotMatch(plain, /stands|must pass|names it in/u);
          const before = await planned();
          // It knows of the first piece alone, and counts in days.
          assert.match(before.start, new RegExp(`^${day(1)} Decided`, 'u'));

          await form();
          const place1 = `${trade.links[0]!} (${trade.links[0]!})`;
          await page
            .locator('main form select[name="also0:relationId"]')
            .selectOption({ label: place1 });
          const folded = await more();
          await box('A list of what it waits for', folded).selectOption({
            label: 'Pieces: Piece',
          });
          await box('What it goes into', folded).selectOption({
            label: 'Goes into',
          });
          await box('Hours that must pass after it', folded).selectOption({
            label: 'Hours after it',
          });
          const after = folded.locator('fieldset', {
            hasText: 'After the work, at the other one (1)',
          });
          await box('The work is there', after).selectOption({
            label: 'Only after it',
          });
          await box('For how many hours after it', after).selectOption({
            label: 'Hours it stands',
          });
          const review = await publish();
          for (const said of [
            `A ${shop.work} waits for every ${shop.work} that its list “Pieces” names in “Piece”`,
            `A ${shop.work} waits for every ${shop.work} that names it in “Goes into”`,
            'only when the hours in “Hours after it” have passed after its end',
            `After its end a ${shop.work} stands at the ${trade.links[0]!} in “${trade.links[0]!}” for the hours in “Hours it stands”`,
            'shows the time of day of each piece of work',
          ])
            assert.ok(review.includes(said), said + '\n' + review);
          const now = await planned();
          // The third piece ends on the third day at 15:00, 20 hours pass, and
          // the only place is free from 18:00 on the fourth day.
          assert.match(now.start, new RegExp(`^${day(3)} 14:15 `, 'u'));
          assert.match(now.start, /It starts so that a place is free for it/u);
          assert.match(now.all, /The last of 3 it waits for/u);
          assert.match(now.all, /Then 20 h must pass, until/u);
          assert.match(now.all, /Afterwards at Only place, until/u);

          await form();
          const chosen = await more();
          for (const name of [
            'A list of what it waits for',
            'What it goes into',
            'Hours that must pass after it',
          ])
            await box(name, chosen).selectOption({ label: 'None' });
          await page
            .locator('main form select[name="also0:relationId"]')
            .selectOption({ label: 'None' });
          await publish();
          const then = await planned();
          assert.equal(then.start, before.start);
          assert.equal(sameHour(then.all), sameHour(before.all), 'as it was');
        };
        try {
          for (const trade of [PAINTED, BAKED])
            await t.test(trade.shop.work, () => journey(trade));
        } finally {
          await close();
          await app.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
