// postgres-suite: postgres-592 (estimate 70 s)
/**
 * TAX-BOXES-1 on PostgreSQL, a tax the company owes itself on what it buys: the
 * mark set on the sales tax page, both sides in the entry of a bill, the boxes,
 * the tax report and the return. Tax S is 5 % and claimed by 40 %; every
 * figure is invented.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { documentTaxRefusal } from '../../apps/web/src/document-tax-refusals.js';
import { today } from '../helpers/monthly-books-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { taxBoxesWorld } from '../helpers/tax-boxes-world.js';
import { decodeEntities } from '../helpers/visible-text.js';

const Q2 = ['2026-04-01', '2026-06-30'] as const;
const OWED = 'Owed; with a minus, to get back';
const OWES = 'Tax the company owes itself';
const COLUMN = 'Tax the company owes itself on purchases';

test('TAX-BOXES-1: a code with two sides', { timeout: 900_000 }, async (t) => {
  const slug = 'tax-boxes-sides';
  await withEphemeralPostgres(
    slug,
    async ({ pool, connection: c }) => {
      const databaseUrl = `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`;
      const w = await taxBoxesWorld(pool, databaseUrl, slug);
      try {
        /** One step on the sales tax page: what is hidden there, and what is typed. */
        const press = async (
          company: string,
          values: Readonly<Record<string, string>>,
          from?: string,
        ) => {
          const form = /<form method="post"[\s\S]*<\/form>/u.exec(from ?? '');
          const hidden = [
            ...(form?.[0] ?? '').matchAll(
              /<input type="hidden" name="([^"]+)" value="([^"]*)">/gu,
            ),
          ].map(([, name, value]) => [name!, decodeEntities(value!)] as const);
          const answer = await fetch(`${w.base}/?salesTax`, {
            method: 'POST',
            headers: { ...w.headers('manager'), origin: w.base },
            body: new URLSearchParams({
              company,
              ...Object.fromEntries(hidden),
              ...values,
            }),
          });
          return w.answered({
            status: answer.status,
            html: await answer.text(),
          });
        };
        /** A code with these taxes, entered and confirmed on the page. */
        const enter = async (
          company: string,
          code: string,
          rows: readonly Readonly<Record<string, string>>[],
        ) => {
          const review = await press(company, {
            taxForm: 'code',
            taxStep: 'review',
            code,
            label: `${code} (invented)`,
            from: '2020-01-01',
            ...Object.fromEntries(
              rows.flatMap((row, at) =>
                Object.entries(row).map(([name, value]) => [
                  `${name}${String(at)}`,
                  value,
                ]),
              ),
            ),
          });
          assert.equal(review.status, 200, review.text.slice(0, 900));
          const done = await press(
            company,
            { taxStep: 'confirm' },
            review.html,
          );
          assert.equal(done.status, 200, done.text.slice(0, 900));
          return review;
        };
        const tax = async (label: string) =>
          (
            await pool.query<{ id: string }>(
              'SELECT component_id AS id FROM platform.tax_components WHERE label = $1',
              [label],
            )
          ).rows[0]!.id;
        const shop = await w.company('Two sides');
        const at = { company: shop.id };
        await w.owedAccount(shop.id);
        const report = async (company: string) => {
          const page = await w.get(
            `${w.base}/?${new URLSearchParams({ taxReport: '', company, from: Q2[0], through: Q2[1] }).toString()}`,
          );
          assert.equal(page.status, 200, page.text.slice(0, 600));
          return page;
        };
        const refused = async (work: Promise<unknown>) => {
          const error = await work.then(
            () => assert.fail('it was accepted'),
            (reason: unknown) => reason as Error,
          );
          return documentTaxRefusal(error) ?? error.message;
        };

        await t.test(
          'the mark is set on the sales tax page and read there again',
          async () => {
            const own = { place: 'place-1', rate: '5', owed: 'yes' };
            const review = await enter(shop.id, 'OWED', [
              { ...own, name: 'Tax S', back: '40' },
            ]);
            assert.match(
              review.text,
              /5 %, owed by the company itself on what it buys, 40 % of it claimed back/u,
            );
            assert.match(review.text, /is on no supplier’s bill/u);
            // Tax A, which a seller charges on other codes, owed here.
            await enter(shop.id, 'A-OWED', [
              { tax: await tax('Tax A'), rate: '10', back: '100', owed: 'yes' },
            ]);
            // A tax of a place where this company has no number.
            await pool.query(
              "INSERT INTO platform.tax_places(tenant_id,environment_id,jurisdiction_id,label) VALUES ($1,$2,'place-2','Place 2')",
              [...w.scope],
            );
            await enter(shop.id, 'NO-NUMBER', [
              { ...own, place: 'place-2', name: 'Tax N', back: '40' },
            ]);
            const page = await w.get(
              `${w.base}/?${new URLSearchParams({ salesTax: '', company: shop.id }).toString()}`,
            );
            assert.match(
              page.text,
              /Tax S \(Place 1\) 5 %, owed by the company itself/u,
            );
            assert.match(page.text, /Tax A \(Place 1\) 10 %, all of it/u);
          },
        );
        await t.test(
          'without an account for what it owes, the bill is refused in words',
          async () => {
            await w.choose(
              'tax_recoverable',
              await tax('Tax S'),
              shop.at['1300']!,
              shop.id,
            );
            assert.match(
              await refused(
                w.issue(
                  'supplier_bill',
                  '2026-04-10',
                  [{ amount: '100', code: 'OWED' }],
                  at,
                ),
              ),
              /No account is set up for a tax on this document|unmappedRole/u,
            );
            await w.choose(
              'tax_payable',
              await tax('Tax S'),
              shop.at['2100']!,
              shop.id,
            );
          },
        );
        await t.test(
          '100.00 at 5 %, claimed by 40 %: cost 103.00, to get back 2.00, to pay 5.00, supplier 100.00',
          async () => {
            await w.issue(
              'supplier_bill',
              '2026-04-10',
              [{ amount: '100', code: 'OWED' }],
              { ...at, total: '100.00' },
            );
            assert.deepEqual(await w.books(shop.id), {
              1300: '200',
              2000: '-10000',
              2100: '-500',
              6000: '10300',
            });
            const boxes = await w.boxes(shop.id, ...Q2);
            assert.equal(boxes[OWES], '5.00');
            assert.equal(
              boxes['Claimed back of the tax it owes itself'],
              '2.00',
            );
            assert.equal(
              boxes['Purchases on which the company owes the tax itself'],
              '100.00',
            );
            assert.equal(boxes['Tax not claimed back'], '3.00');
            assert.equal(boxes['Tax on sales'], '0.00');
            assert.equal(boxes[OWED], '3.00');
          },
        );
        await t.test(
          'the tax report ties, and never calls it tax on sales',
          async () => {
            await w.issue('fee_note', '2026-04-12', [{ amount: '200' }], at);
            const page = await report(shop.id);
            assert.match(page.html, new RegExp(COLUMN, 'u'));
            assert.doesNotMatch(page.text, /Do not use these figures/u);
            const rows = w.cellsOf(page.html);
            const row = (name: string) =>
              rows.find(([first]) => first === name);
            // With, without, on sales, owes itself, claimed, by hand, difference, not claimed.
            assert.deepEqual(row('Tax S')?.slice(2), [
              '0.00',
              '200.00',
              '0.00',
              '5.00',
              '2.00',
              '0.00',
              '3.00',
              '3.00',
            ]);
            assert.deepEqual(row('Tax A')?.slice(2, 6), [
              '200.00',
              '0.00',
              '20.00',
              '0.00',
            ]);
            const behind = async (figure: string) =>
              (
                await w.get(
                  `${w.base}/?${new URLSearchParams({ taxReport: '', company: shop.id, from: Q2[0], through: Q2[1], figure, currency: 'CAD', tax: await tax('Tax S') }).toString()}`,
                )
              ).text;
            assert.match(await behind('owed'), /Total of all 1 ?5\.00/u);
            assert.match(
              await behind('collected'),
              /Nothing is behind this figure/u,
            );
          },
        );
        await t.test(
          'a company without such a tax reads the report it always had',
          async () => {
            const plain = await w.company('One side');
            await w.issue('supplier_bill', '2026-04-10', [{ amount: '50' }], {
              company: plain.id,
            });
            const page = await report(plain.id);
            assert.match(page.html, /Tax on sales/u);
            assert.doesNotMatch(page.html, new RegExp(COLUMN, 'u'));
          },
        );
        await t.test(
          'without a tax number there nothing is claimed: owed 5.00, cost 105.00',
          async () => {
            const none = await w.company('No number');
            await w.choose(
              'tax_payable',
              await tax('Tax N'),
              none.at['2100']!,
              none.id,
            );
            const bill = await w.issue(
              'supplier_bill',
              '2026-04-11',
              [{ amount: '100', code: 'NO-NUMBER' }],
              { company: none.id, total: '100.00' },
            );
            assert.deepEqual(await w.books(none.id), {
              2000: '-10000',
              2100: '-500',
              6000: '10500',
            });
            await w.voided('supplier_bill', bill);
            assert.deepEqual(await w.books(none.id), {});
          },
        );
        await t.test(
          'refused in words: on a sale, and one tax both charged and owed',
          async () => {
            assert.match(
              await refused(
                w.issue(
                  'fee_note',
                  '2026-04-13',
                  [{ amount: '100', code: 'OWED' }],
                  at,
                ),
              ),
              /No customer is charged that tax/u,
            );
            assert.match(
              await refused(
                w.issue(
                  'supplier_bill',
                  '2026-04-13',
                  [
                    { amount: '100', code: 'ONLY-A' },
                    { amount: '100', code: 'A-OWED' },
                  ],
                  at,
                ),
              ),
              /Enter them as two bills/u,
            );
          },
        );
        await t.test(
          'filed with both sides; a void after it counts in the next return',
          async () => {
            const late = await w.issue(
              'supplier_bill',
              '2026-05-10',
              [
                { amount: '60', code: 'OWED' },
                { amount: '10', code: 'ONLY-A' },
              ],
              { ...at, total: '71.00' },
            );
            const asked = {
              company: shop.id,
              form: w.form,
              box: 'owed',
              office: 'place-1',
              from: Q2[0],
              through: Q2[1],
              account: '2300',
              day: '',
            };
            // Sales 28.00; owed itself 5.00 and 3.00, of it claimed 2.00 and 1.20; tax A 1.00.
            const live = await w.boxes(shop.id, ...Q2);
            assert.equal(live[OWED], '31.80');
            const review = await w.filing().review(asked);
            const done = await w.filing().yes(review);
            assert.match(done.text, /is filed and kept/u, done.text);
            const books = await w.books(shop.id);
            assert.equal(books['2300'], '-3180');
            assert.equal(books['2100'], undefined);
            assert.equal(books['1300'], undefined);
            await w.voided('supplier_bill', late);
            assert.deepEqual(await w.boxes(shop.id, ...Q2), live);
            const next = await w.boxes(shop.id, '2026-07-01', today());
            assert.equal(next[OWES], '-3.00');
            assert.equal(
              next['Claimed back of the tax it owes itself'],
              '-1.20',
            );
            assert.equal(next[OWED], '-0.80');
          },
        );
      } finally {
        await w.app.close();
      }
    },
    LINEAGE_INSTALL_VOLUME,
  );
});
