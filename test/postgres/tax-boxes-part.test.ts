// postgres-suite: postgres-760 (estimate 150 s)
/**
 * TAX-BOXES-1 on PostgreSQL, the part itself: a credit and a void after the
 * return was filed, money paid in parts that a box counts, income when paid,
 * a person who may not open the papers, and the part taken off and added again.
 * Every figure is invented.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { openCustomizeService } from '../../apps/api/src/composition-root.js';
import { TAX_COLUMNS } from '../../packages/canonical-model/src/tax-sources.js';
import { trustedContextForRequestRuntimeView } from '../../packages/runtime/src/request-runtime-view.js';
import { setClosedThroughAsOwner } from '../helpers/ledger-closed-through-fixture.js';
import { today } from '../helpers/monthly-books-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import {
  RETURNS_LIST,
  taxBoxesWorld,
  WEAR_LIST,
} from '../helpers/tax-boxes-world.js';
import { READS_LEDGER, READS_REPORTS } from '../helpers/tax-report-world.js';
import { whenPaid } from '../helpers/when-paid-world.js';

const Q2 = ['2026-04-01', '2026-06-30'] as const;
const Q3 = ['2026-07-01', '2026-09-30'] as const;
const OWED = 'Owed; with a minus, to get back';

test('TAX-BOXES-1: the part', { timeout: 900_000 }, async (t) => {
  const slug = 'tax-boxes-part';
  await withEphemeralPostgres(
    slug,
    async ({ pool, connection: c }) => {
      const databaseUrl = `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`;
      const w = await taxBoxesWorld(pool, databaseUrl, slug);
      const { runtime } = w.app;
      try {
        const asked = (
          company: string,
          days: readonly [string, string],
          form = w.form,
        ) => ({
          company,
          form,
          box: 'owed',
          office: 'place-1',
          from: days[0],
          through: days[1],
          account: '2300',
          day: '',
        });
        const file = async (
          company: string,
          days: readonly [string, string],
          form?: string,
        ) => {
          const review = await w.filing().review(asked(company, days, form));
          assert.equal(review.status, 200, review.text.slice(0, 900));
          const done = await w.filing().yes(review);
          assert.match(done.text, /is filed and kept/u, done.text);
          return review;
        };
        const shop = await w.company('After filing');
        await w.owedAccount(shop.id);
        const at = { company: shop.id };

        await t.test(
          'a credit and a void after the return was filed count in the next, and every box is its accounts',
          async () => {
            await w.issue('fee_note', '2026-05-01', [{ amount: '300' }], at);
            await file(shop.id, Q2);
            const before = await w.boxes(shop.id, ...Q2);
            assert.equal(before[OWED], '42.00');
            // Half is credited in the next quarter; what is dated back is late.
            await w.issue('credit_note', '2026-07-15', [{ amount: '100' }], at);
            await w.issue('credit_note', '2026-06-20', [{ amount: '50' }], at);
            assert.deepEqual(await w.boxes(shop.id, ...Q2), before);
            const next = await w.boxes(shop.id, ...Q3);
            assert.equal(next['Tax on sales'], '-21.00');
            assert.equal(next['Sales with this tax'], '-300.00');
            // A void has the day it is done, long after both.
            const other = await w.issue(
              'fee_note',
              '2026-08-01',
              [{ amount: '10' }],
              at,
            );
            await w.voided('fee_note', other);
            const review = await file(shop.id, Q3);
            assert.match(review.text, /Late, of days that were filed: 1/u);
            assert.deepEqual(await w.returns(shop.id), [
              '2026-04-01 2026-06-30 4200 filed 0',
              '2026-07-01 2026-09-30 -1960 filed 1',
            ]);
            const books = await w.books(shop.id);
            assert.equal(books['2300'], '-2240');
            // What the void took off stands there for the return to come.
            assert.equal(books['2100'], '100');
            assert.equal(books['2110'], '40');
            const open = await w.boxes(shop.id, '2026-10-01', today());
            assert.equal(open[OWED], '-1.40');
          },
        );
        await t.test(
          'money paid in parts is moved where the box of the form counts it',
          async () => {
            const parts = await w.company('In parts');
            await w.owedAccount(parts.id);
            await w.issue('fee_note', '2026-04-10', [{ amount: '100' }], {
              company: parts.id,
            });
            await w.byHand(
              '2026-05-15',
              [
                [parts.at['2100']!, 'D', 500],
                [parts.at['1000']!, 'C', 500],
              ],
              'manual',
              parts.id,
            );
            const review = await file(parts.id, Q2, w.forms['With payments']);
            assert.match(review.text, /Paid by hand: 1/u);
            const books = await w.books(parts.id);
            assert.equal(books['2300'], '-900');
            assert.equal(books['2100'], undefined);
            assert.equal(books['2110'], undefined);
          },
        );
        await t.test(
          'income and costs when paid are not moved by a filing',
          async () => {
            const paid = await w.company('When paid');
            await w.owedAccount(paid.id);
            await w.issue('fee_note', '2026-04-10', [{ amount: '100' }], {
              company: paid.id,
            });
            const on = {
              pool,
              tenantId: w.scope[0],
              environmentId: w.scope[1],
              company: paid.id,
              ...(await runtime.entry.run(
                { headers: w.headers('manager') },
                (view) =>
                  Promise.resolve({
                    releaseId: view.release.releaseId,
                    principalId:
                      trustedContextForRequestRuntimeView(view).principalId,
                  }),
              )),
            } as never;
            const read = async () =>
              JSON.stringify(
                (await whenPaid(on, 'paid', '2026-01-01', '2026-12-29')).filter(
                  ({ counts }) => counts === 'yes',
                ),
              );
            const before = await read();
            await file(paid.id, Q2);
            // The office is paid from the bank.
            await w.byHand(
              '2026-07-20',
              [
                [
                  await w.account('2301', 'other_current_liability', paid.id),
                  'D',
                  1400,
                ],
                [paid.at['1000']!, 'C', 1400],
              ],
              'manual',
              paid.id,
            );
            assert.equal(await read(), before);
          },
        );
        await t.test(
          'a closed month takes no entry: the return is booked on a later day, and taken back on one',
          async () => {
            const shut = await w.company('Closed');
            await w.owedAccount(shut.id);
            // Two codes with one tax: 0.033 and 0.037 of it, one cent each or none.
            await w.issue(
              'fee_note',
              '2026-04-10',
              [
                { amount: '0.33' },
                { amount: '0.37', code: 'ONLY-A' },
                { amount: '0.35', code: 'ONLY-A' },
              ],
              { company: shut.id },
            );
            const tax = Object.entries(await w.books(shut.id))
              .filter(([code]) => code === '2100' || code === '2110')
              .reduce((sum, [, net]) => sum - Number(net), 0);
            const live = await w.boxes(shut.id, ...Q2);
            assert.equal(live['Tax on sales'], (tax / 100).toFixed(2));
            await setClosedThroughAsOwner(
              pool,
              'UPDATE platform.ledger_companies SET closed_through = $2 WHERE company_id = $1',
              [shut.id, '2026-06-30'],
            );
            const at = asked(shut.id, Q2);
            const no = await w.filing().review(at);
            assert.match(no.text, /closed through 2026-06-30/u);
            const review = await w
              .filing()
              .review({ ...at, day: '2026-07-01' });
            const done = await w.filing().yes(review);
            assert.match(done.text, /is filed and kept/u, done.text);
            const back = w.undoing(shut.id, await w.lastReturn(shut.id));
            await setClosedThroughAsOwner(
              pool,
              'UPDATE platform.ledger_companies SET closed_through = $2 WHERE company_id = $1',
              [shut.id, '2026-07-31'],
            );
            const early = await back.review('2026-07-15');
            assert.match(early.text, /closed through 2026-07-31/u);
            const taken = await back.yes(await back.review('2026-08-01'));
            assert.match(taken.text, /is taken back/u, taken.text);
            assert.equal((await w.books(shut.id))['2300'], undefined);
          },
        );
        await t.test(
          'who may not open the papers reads the amounts and no name',
          async () => {
            const { holds, everything } = await w.secondPerson();
            await holds(
              null,
              everything.filter(
                ([permission, resource]) =>
                  !/custom_fee_note|custom_credit_note/u.test(
                    permission + resource,
                  ),
              ),
            );
            await holds(null, [READS_LEDGER, READS_REPORTS]);
            await w.issue('credit_note', '2026-09-20', [{ amount: '5' }], at);
            const mine = await w.behind(shop.id, ...Q3, 'tax_sold');
            assert.match(mine.text, /Credit noteBy handHarbour Works/u);
            const theirs = await w.behind(shop.id, ...Q3, 'tax_sold', 'buyer');
            assert.equal(theirs.status, 200, theirs.text.slice(0, 600));
            assert.match(theirs.text, /-10\.00/u);
            assert.doesNotMatch(
              theirs.text,
              /By hand|Harbour Works|Credit note|Fee note/u,
            );
            const review = await w
              .filing('buyer')
              .review(asked(shop.id, ['2026-10-01', '2026-12-28']));
            assert.equal(review.status, 200, review.text.slice(0, 600));
            assert.doesNotMatch(review.text, /By hand|Harbour Works/u);
            assert.match(review.text, /Not shown to you/u);
          },
        );
        await t.test(
          'taken off, nothing of it is on a page; added again, its returns are there',
          async () => {
            const opened = await openCustomizeService({
              compiledApplication: w.compiled,
              databaseUrl,
              tenantSlug: slug,
            });
            try {
              const ship = async (change: unknown) => {
                const drafted = await opened.service.draft(
                  change,
                  'visualBuilder',
                );
                assert.ok(
                  drafted.status === 'drafted',
                  JSON.stringify(drafted),
                );
                await opened.service.approve(drafted.patchId);
                const live = await opened.service.activate(drafted.patchId);
                assert.equal(live.status, 'activated', JSON.stringify(live));
              };
              const list = w.base + w.listUrl(shop.id);
              assert.match((await w.get(list)).text, /-19\.60/u);
              const patches = w.added.listPatches!;
              const buttons = patches.filter(
                ({ kind }) => kind === 'addPopupActionRevision',
              );
              await ship({
                kind: 'changeSet',
                patches: [
                  ...buttons.map((one) => ({
                    ...one,
                    revisionId: crypto.randomUUID(),
                    predecessor: one.revisionId,
                    status: 'retired',
                  })),
                  ...[RETURNS_LIST, WEAR_LIST].map((surface) => ({
                    kind: 'saveListView',
                    surface,
                    view: `${surface.replace(':surface.', ':list_view.custom_')}_${surface === RETURNS_LIST ? 'all_returns' : 'all_classes'}`,
                    label: 'Off',
                    columns: [
                      surface === RETURNS_LIST
                        ? TAX_COLUMNS.form
                        : TAX_COLUMNS.wearClass,
                    ],
                    sort: [],
                    filters: [],
                    off: true,
                  })),
                ],
              });
              assert.notEqual((await w.get(list)).status, 200);
              assert.equal((await w.returns(shop.id)).length, 2);
              const home = await w.get(`${w.base}/`);
              assert.doesNotMatch(home.html, /Tax returns filed/u);
              await ship({
                kind: 'changeSet',
                patches: [
                  ...patches.filter(({ kind }) => kind === 'saveListView'),
                  ...w.added.wearPatches!,
                ],
              });
              assert.match((await w.get(list)).text, /-19\.60/u);
            } finally {
              await opened.close();
            }
          },
        );
      } finally {
        await w.app.close();
      }
    },
    LINEAGE_INSTALL_VOLUME,
  );
});
