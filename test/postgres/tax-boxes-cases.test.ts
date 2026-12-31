// postgres-suite: postgres-908 (estimate 120 s)
/**
 * TAX-BOXES-1 on PostgreSQL, the cases a return must not lose or count twice:
 * two tax offices, money paid by hand, papers older than the first return, two
 * companies, two people at once, and an entry that nobody else may turn back.
 * Every figure is invented.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { today } from '../helpers/monthly-books-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { COMPANY } from '../agent/agent-world.js';
import { oneListAway } from '../helpers/one-list-away.js';
import {
  useOtherCurrencies,
  withoutHomeCurrency,
} from '../helpers/other-currency.js';
import {
  moneyIssued,
  moneyParts,
  OTHER_WAYS,
} from '../helpers/tax-boxes-money.js';
import { taxBoxesWorld, WEAR_LIST } from '../helpers/tax-boxes-world.js';

const Q2 = ['2026-04-01', '2026-06-30'] as const;
const OWED = 'Owed; with a minus, to get back';

test('TAX-BOXES-1: what a return holds', { timeout: 900_000 }, async (t) => {
  const slug = 'tax-boxes-cases';
  await withEphemeralPostgres(
    slug,
    async ({ pool, connection: c }) => {
      const databaseUrl = `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`;
      const w = await taxBoxesWorld(pool, databaseUrl, slug, moneyParts);
      try {
        /** Books of before CURRENCY-1 that held several currencies: they know no
         * money of their own, and only there can tax stand in two. */
        const older = async (name: string) => {
          const made = await w.company(name);
          await withoutHomeCurrency(pool, made.id);
          return made;
        };
        const asked = (
          company: string,
          days: readonly [string, string],
          more = {},
        ) => ({
          company,
          form: w.form,
          box: 'owed',
          office: 'place-1',
          from: days[0],
          through: days[1],
          account: '2300',
          day: '',
          ...more,
        });
        const file = async (
          company: string,
          days: readonly [string, string],
          more = {},
        ) => {
          const review = await w.filing().review(asked(company, days, more));
          assert.equal(review.status, 200, review.text.slice(0, 900));
          const done = await w.filing().yes(review);
          assert.match(
            done.text,
            /is filed and kept/u,
            done.text.slice(0, 500),
          );
          return review;
        };

        await t.test(
          'money paid by hand stays where it is, unless the box counts it',
          async () => {
            const shop = await w.company('By hand');
            await w.owedAccount(shop.id);
            const at = { company: shop.id };
            await w.issue('fee_note', '2026-04-10', [{ amount: '100' }], at);
            // Last year's tax, paid by hand in these days: 3.00.
            await w.byHand(
              '2026-04-15',
              [
                [shop.at['2100']!, 'D', 300],
                [shop.at['1000']!, 'C', 300],
              ],
              'manual',
              shop.id,
            );
            const review = await file(shop.id, Q2);
            assert.match(review.text, /it stays on the tax account: 1/u);
            assert.match(review.text, /2026-04-15/u);
            const books = await w.books(shop.id);
            assert.equal(books['2300'], '-1400');
            assert.equal(books['2100'], '300');
            // The next return neither meets it again nor calls it late.
            await w.issue('fee_note', '2026-07-10', [{ amount: '50' }], at);
            const next = await file(shop.id, ['2026-07-01', '2026-09-30']);
            assert.doesNotMatch(next.text, /Paid by hand/u);
            assert.doesNotMatch(next.text, /Late, of days/u);
            assert.equal((await w.books(shop.id))['2300'], '-2100');
          },
        );
        await t.test(
          'a bill older than the first return is named and stands in none',
          async () => {
            const shop = await w.company('Older');
            await w.owedAccount(shop.id);
            const at = { company: shop.id };
            await w.issue('fee_note', '2026-03-28', [{ amount: '100' }], at);
            await w.issue('fee_note', '2026-04-02', [{ amount: '10' }], at);
            const review = await file(shop.id, Q2);
            assert.match(
              review.text,
              /Older than the first return kept here.*: 1/u,
            );
            assert.match(review.text, /2026-03-28/u);
            assert.equal((await w.books(shop.id))['2300'], '-140');
            // One that comes later is said at the next return as well.
            await w.issue('fee_note', '2026-03-29', [{ amount: '20' }], at);
            const next = await file(shop.id, ['2026-07-01', '2026-09-30']);
            assert.match(
              next.text,
              /Older than the first return kept here.*: 2/u,
            );
          },
        );
        await t.test(
          'one paper with the taxes of two offices stands in a return of each',
          async () => {
            await pool.query(
              "INSERT INTO platform.tax_places(tenant_id,environment_id,jurisdiction_id,label) VALUES ($1,$2,'place-2','Place 2')",
              [...w.scope],
            );
            const shop = await w.company('Two offices');
            await w.owedAccount(shop.id);
            await w.twoOffices(shop.id);
            const at = { company: shop.id };
            await w.issue(
              'fee_note',
              '2026-04-10',
              [{ amount: '100', code: 'TWO' }],
              at,
            );
            // Tax C of the second office is not on this one: 100.00 without it.
            await w.issue(
              'fee_note',
              '2026-04-11',
              [{ amount: '100', code: 'ONLY-A' }],
              at,
            );
            // The ready form shows every office; what is filed is of the one.
            const live = await w.boxes(shop.id, ...Q2);
            assert.equal(live['Sales with this tax'], '300.00');
            assert.equal(live['Sales without this tax'], '300.00');
            const one = await w.filing().review(asked(shop.id, Q2));
            const kept = Object.fromEntries(
              w.cellsOf(one.html).map(([name, amount]) => [name!, amount!]),
            );
            assert.equal(kept['Sales with this tax'], '200.00');
            assert.equal(kept['Sales without this tax'], '200.00', 'tax B');
            assert.equal(kept['Tax on sales'], '20.00');
            // A form of the other office shows nothing of this one: refused.
            const none = await w
              .filing()
              .review(asked(shop.id, Q2, { form: w.forms['Office two'] }));
            assert.match(none.text, /shows nothing of “Place 1”/u);
            const rows = async (office: string) =>
              (
                await pool.query<{ entry: string }>(
                  `SELECT m.entry_id AS entry FROM platform.tax_return_entries m WHERE m.company_id = $1 AND m.jurisdiction_id = $2 AND m.live`,
                  [shop.id, office],
                )
              ).rows.length;
            // With one box of that office alone it is filed, office by office.
            for (const [office, label] of [
              ['place-1', 'Office one'],
              ['place-2', 'Office two'],
            ] as const) {
              const form = w.forms[label]!;
              await file(shop.id, Q2, { office, form });
              assert.equal(await rows(office), 2);
            }
            assert.equal((await w.books(shop.id))['2300'], '-2300');
          },
        );
        await t.test(
          'another company sees and gets nothing of it',
          async () => {
            const mine = await w.company('Mine');
            const theirs = await w.company('Theirs');
            await w.owedAccount(mine.id);
            await w.issue('fee_note', '2026-04-10', [{ amount: '100' }], {
              company: mine.id,
            });
            await file(mine.id, Q2);
            assert.deepEqual(await w.returns(theirs.id), []);
            const list = await w.get(w.base + w.listUrl(theirs.id));
            assert.doesNotMatch(list.text, /14\.00/u);
            assert.equal((await w.boxes(theirs.id, ...Q2))[OWED], '0');
            const held = await w
              .undoing(theirs.id, await w.lastReturn(mine.id))
              .review('2026-07-02');
            assert.doesNotMatch(held.text, /14\.00/u);
            assert.equal((await w.returns(mine.id)).length, 1);
          },
        );
        await t.test('two people at once: one return, one entry', async () => {
          const shop = await w.company('At once');
          await w.owedAccount(shop.id);
          await w.issue('fee_note', '2026-04-10', [{ amount: '100' }], {
            company: shop.id,
          });
          const [one, two] = await Promise.all([
            w.filing().review(asked(shop.id, Q2)),
            w.filing().review(asked(shop.id, Q2)),
          ]);
          const answers = await Promise.all([
            w.filing().yes(one, randomUUID()),
            w.filing().yes(two, randomUUID()),
          ]);
          assert.equal(
            answers.filter(({ text }) => /is filed and kept/u.test(text))
              .length,
            1,
            answers.map(({ text }) => text.slice(0, 400)).join('\n'),
          );
          assert.equal((await w.returns(shop.id)).length, 1);
          assert.equal((await w.books(shop.id))['2300'], '-1400');
          // What was filed never changes, and no other door turns its entry back.
          await assert.rejects(
            pool.query(
              'UPDATE platform.tax_returns SET owed_minor = 1 WHERE company_id = $1',
              [shop.id],
            ),
            /tax\.appendOnly/u,
          );
          await assert.rejects(
            pool.query('DELETE FROM platform.tax_return_entries'),
            /tax\.appendOnly/u,
          );
        });
        const entryOf = async (record: string, reason = 'openItem.issue') =>
          (
            await pool.query<{ n: string }>(
              'SELECT entry_number::text AS n FROM platform.ledger_entries WHERE record_id = $1 AND reason_code = $2',
              [record, reason],
            )
          ).rows[0]!.n;
        await t.test(
          'a sale in another currency without tax stops nothing: named, and in no box',
          async () => {
            const shop = await older('Sells abroad');
            await w.owedAccount(shop.id);
            const at = { company: shop.id };
            await w.issue(
              'fee_note',
              '2026-04-10',
              [{ amount: '1000', code: 'ONLY-A' }],
              at,
            );
            const abroad = { ...at, currency: 'USD' };
            await w.issue(
              'fee_note',
              '2026-04-11',
              [{ amount: '200', code: 'NONE' }],
              abroad,
            );
            await w.issue(
              'fee_note',
              '2026-04-12',
              [{ amount: '30', code: 'ZERO' }],
              abroad,
            );
            const review = await file(shop.id, Q2);
            assert.match(
              review.text,
              /In another currency, and in no box.*yourself: 2/u,
            );
            assert.match(review.text, /200\.00 USD/u);
            assert.match(review.text, /30\.00 USD/u);
            const kept = Object.fromEntries(
              w.cellsOf(review.html).map(([name, amount]) => [name!, amount!]),
            );
            assert.equal(kept[OWED], '100.00');
            assert.match(kept['Sales with this tax']!, /^1,?000\.00$/u);
            // Tax B is not on the 1,000.00; no dollar of the others is here.
            assert.match(kept['Sales without this tax']!, /^1,?000\.00$/u);
            assert.equal((await w.books(shop.id))['2300'], '-10000');
            // The next quarter has sales abroad alone: still filed in CAD, at nothing.
            await w.issue(
              'fee_note',
              '2026-07-11',
              [{ amount: '70', code: 'NONE' }],
              abroad,
            );
            const next = await file(shop.id, ['2026-07-01', '2026-09-30']);
            assert.match(next.text, /Owed CAD\s*0\.00/u);
            assert.match(
              next.text,
              /In another currency, and in no box.*yourself: 1/u,
            );
            assert.doesNotMatch(next.text, /Late, of days/u);
            assert.equal((await w.returns(shop.id)).length, 2);
          },
        );
        await t.test(
          'tax in another currency is refused by name, and stops nothing once it is taken back',
          async () => {
            const shop = await older('Tax abroad');
            await w.owedAccount(shop.id);
            const at = { company: shop.id };
            await w.issue('fee_note', '2026-04-10', [{ amount: '100' }], at);
            const abroad = await w.issue(
              'fee_note',
              '2026-04-11',
              [{ amount: '50' }],
              { ...at, currency: 'USD' },
            );
            // Neither has a return yet: which one it is, is asked, never taken.
            const open = await w.filing().review(asked(shop.id, Q2));
            assert.match(open.text, /stands in CAD and in USD\. Choose/u);
            assert.match(open.html, /name="ask:currency"/u);
            const cad = { currency: 'CAD' };
            const held = await w.filing().review(asked(shop.id, Q2, cad));
            assert.match(
              held.text,
              new RegExp(
                `This return is in CAD, .*: entry ${await entryOf(abroad)} of 2026-04-11 in USD\\.`,
                'u',
              ),
              'tax in another currency is left out and nobody is told',
            );
            assert.match(held.text, /Void each of these papers/u);
            assert.match(held.text, /choose that one on the form/u);
            const dollars = await w
              .filing()
              .review(asked(shop.id, Q2, { currency: 'USD' }));
            assert.match(
              dollars.text,
              /This return is in USD, .* of 2026-04-10 in CAD\./u,
            );
            const euros = await w
              .filing()
              .review(asked(shop.id, Q2, { currency: 'EUR' }));
            assert.doesNotMatch(euros.text, /What is kept, box by box/u);
            assert.deepEqual(await w.returns(shop.id), []);
            await w.voided('fee_note', abroad);
            const review = await file(shop.id, Q2);
            assert.match(
              review.text,
              /In another currency, and in no box.*yourself: 1/u,
            );
            assert.equal((await w.books(shop.id))['2300'], '-1400');
            // The void, on a day of a later return, stops that one no more than this.
            await w.planted(
              "UPDATE platform.ledger_entries SET accounting_date = '2026-07-05' WHERE record_id = $1 AND reason_code = 'openItem.void'",
              [abroad],
            );
            const next = await file(shop.id, ['2026-07-01', '2026-09-30']);
            assert.match(next.text, /-7\.00 USD/u);
            assert.match(next.text, /Owed CAD\s*0\.00/u);
          },
        );
        await t.test(
          'an invoice in another currency and its credit are named together, and the way out is the return before',
          async () => {
            const shop = await older('Credited abroad');
            await w.owedAccount(shop.id);
            const at = { company: shop.id };
            const abroad = { ...at, currency: 'USD' };
            await w.issue('fee_note', '2026-04-10', [{ amount: '100' }], at);
            // One currency so far: no question, and it is said which.
            const one = await w.filing().review({ company: shop.id });
            assert.doesNotMatch(one.html, /name="ask:currency"/u);
            await file(shop.id, Q2);
            const bill = await w.issue(
              'fee_note',
              '2026-07-11',
              [{ amount: '50' }],
              abroad,
            );
            const credit = await w.issue(
              'credit_note',
              '2026-07-12',
              [{ amount: '50' }],
              abroad,
            );
            await w.planted(
              `UPDATE platform.document_tax_assessments c SET credited_assessment_id = b.assessment_id, tax_point_source = 'creditedDocument'
                 FROM platform.document_tax_assessments b WHERE c.record_id = $1 AND b.record_id = $2`,
              [credit, bill],
            );
            const Q3 = ['2026-07-01', '2026-09-30'] as const;
            const held = await w.filing().review(asked(shop.id, Q3));
            assert.match(
              held.text,
              new RegExp(
                `boxes: entry ${await entryOf(bill)} of 2026-07-11 in USD with its credit, entry ${await entryOf(credit)} of 2026-07-12\\.`,
                'u',
              ),
            );
            assert.match(held.text, /a credit before the paper it credits/u);
            assert.match(
              held.text,
              /take the return of 2026-04-01 to 2026-06-30 back first\./u,
            );
            // The return before says the currency; the form cannot say another.
            const other = await w
              .filing()
              .review(asked(shop.id, Q3, { currency: 'USD' }));
            assert.match(other.text, /follows the currency of the last one/u);
            await w.voided('credit_note', credit);
            await w.voided('fee_note', bill);
            await file(shop.id, Q3);
          },
        );
        await t.test(
          'the return takes the currency its form says, where more papers of another come to nothing',
          async () => {
            // The code knows neither: one bears tax, the other comes to nothing.
            const [bears, nothing] = ['EUR', 'USD'];
            const shop = await older('Offered one');
            await w.owedAccount(shop.id);
            const at = { company: shop.id };
            await w.issue('fee_note', '2026-04-10', [{ amount: '100' }], {
              ...at,
              currency: bears,
            });
            const abroad = { ...at, currency: nothing };
            const lines = [{ amount: '50' }];
            const bill = await w.issue('fee_note', '2026-04-11', lines, abroad);
            const credit = await w.issue(
              'credit_note',
              '2026-04-12',
              lines,
              abroad,
            );
            await w.planted(
              `UPDATE platform.document_tax_assessments c SET credited_assessment_id = b.assessment_id, tax_point_source = 'creditedDocument'
                 FROM platform.document_tax_assessments b WHERE c.record_id = $1 AND b.record_id = $2`,
              [credit, bill],
            );
            const form = await w
              .filing()
              .review({ company: shop.id, form: w.form, office: 'place-1' });
            assert.doesNotMatch(form.html, /name="ask:currency"/u);
            assert.match(form.text, new RegExp(`return[^.]*${bears}`, 'u'));
            const held = await w.filing().review(asked(shop.id, Q2));
            assert.match(
              held.text,
              new RegExp(
                `This return is in ${bears}, .*: entry ${await entryOf(bill)} of 2026-04-11 in ${nothing} with its credit, entry ${await entryOf(credit)} of 2026-04-12\\.`,
                'u',
              ),
              'the return takes another currency than its form says',
            );
            await w.voided('credit_note', credit);
            await w.voided('fee_note', bill);
            await file(shop.id, Q2);
            assert.equal((await w.books(shop.id))['2300'], '-1400');
          },
        );
        await t.test(
          'books that know their currency file in it, also where nothing was sold in it',
          async () => {
            const shop = await w.company('Knows its money');
            await w.owedAccount(shop.id);
            await useOtherCurrencies(pool, shop.id, {
              USD: [['2026-04-11', '1.35']],
            });
            await w.issue(
              'fee_note',
              '2026-04-11',
              [{ amount: '200', code: 'NONE' }],
              { company: shop.id, currency: 'USD' },
            );
            const review = await file(shop.id, Q2);
            assert.match(
              review.text,
              /Owed CAD\s*0\.00/u,
              'the return is not in the currency of the books',
            );
            assert.match(
              review.text,
              /In another currency, and in no box.*yourself: 1/u,
            );
          },
        );
        await t.test(
          'to pay a supplier is no purchase, whatever account the money goes by; a credit lowers the box',
          async () => {
            const shop = await older('Pays suppliers');
            await w.owedAccount(shop.id);
            const at = { company: shop.id };
            const money = moneyIssued(w, shop.at['1000']!);
            const mapped = async (kind: string, code: string) =>
              pool.query(
                `INSERT INTO platform.ledger_account_bindings(tenant_id,environment_id,company_id,role_id,account_id) VALUES ($1,$2,$3,$4,$5)
                 ON CONFLICT DO NOTHING`,
                [
                  ...w.scope,
                  shop.id,
                  `northstar.ledger:role.${kind}`,
                  await w.account(code, kind, shop.id),
                ],
              );
            for (const [kind, code] of Object.values(OTHER_WAYS))
              await mapped(kind, code);
            const bought = async (days: readonly [string, string] = Q2) =>
              (await w.boxes(shop.id, ...days))[
                'Purchases without this tax'
              ]?.replace(',', '');
            // Each figure stands once for each of the two taxes it does not bear.
            await w.issue('rent_note', '2026-04-01', [{ amount: '1000' }], at);
            await money('toll_slip', '2026-04-02', '10', at);
            assert.equal(await bought(), '2020.00');
            const paid = await money('quay_payment', '2026-04-03', '1000', at);
            assert.equal(await bought(), '2020.00');
            for (const [at_, local] of Object.keys(OTHER_WAYS).entries()) {
              await money(local, '2026-04-04', String(101 + at_), at);
              assert.equal(await bought(), '2020.00', local);
            }
            // Money ahead of a bill, and money that comes back.
            const early = await money('quay_payment', '2026-04-05', '500', at);
            await money('early_money', '2026-04-05', '500', {
              ...at,
              from: early,
            });
            const more = await money('quay_payment', '2026-04-06', '70', at);
            await money('returned_money', '2026-04-07', '70', {
              ...at,
              from: more,
            });
            assert.equal(await bought(), '2020.00', 'money ahead or back');
            // It is there: 500.00 ahead, less the 104.00 paid from that account.
            assert.equal((await w.books(shop.id))['1410'], '39600');
            // One in another currency, and one from before the first return.
            await money('quay_payment', '2026-04-08', '33', {
              ...at,
              currency: 'USD',
            });
            await money('quay_payment', '2026-03-20', '44', at);
            await w.issue('rent_note', '2026-03-21', [{ amount: '7' }], at);
            await w.issue('quay_credit', '2026-04-09', [{ amount: '100' }], at);
            assert.equal(await bought(), '1820.00');
            const review = await w.filing().review(asked(shop.id, Q2));
            assert.doesNotMatch(review.text, /In another currency/u);
            // The older rent note alone; the older payment is no question.
            assert.match(
              review.text,
              /reported before\? Ask your accountant: 1 ?Paper/u,
            );
            await file(shop.id, Q2);
            const {
              rows: [held],
            } = await pool.query<{ n: string }>(
              'SELECT count(*)::text AS n FROM platform.tax_return_entries WHERE company_id = $1',
              [shop.id],
            );
            assert.equal(held!.n, '3', 'the note, the slip and the credit');
            // A void of a payment, and one that comes late, change nothing.
            await w.ok('custom_quay_payment_action_void', {
              recordId: paid,
              expectedRevision: 2,
              arguments: {},
            });
            await money('quay_payment', '2026-05-05', '12', at);
            const later = ['2026-07-01', today()] as const;
            assert.match((await bought(later)) ?? '0', /^0(\.00)?$/u);
            const next = await w
              .filing()
              .review(asked(shop.id, ['2026-07-01', '2026-09-30']));
            assert.doesNotMatch(next.text, /Late, of days/u);
            // A design that knows none of these types: read from the one they
            // were issued under.
            const { rows } = await w.inScope((client) =>
              client.query<{ known: string[]; unknown: string[] }>(
                `SELECT ARRAY(SELECT unnest(north_star_internal.tax_money_types($1,p.release_id)) ORDER BY 1) AS known,
                        ARRAY(SELECT unnest(north_star_internal.tax_money_types($1,gen_random_uuid())) ORDER BY 1) AS unknown
                   FROM platform.active_release_pointers p WHERE (p.tenant_id,p.environment_id) = ($2,$3)`,
                [shop.id, ...w.scope],
              ),
            );
            assert.equal(rows[0]!.known.length, 7);
            assert.deepEqual(rows[0]!.unknown, rows[0]!.known);
          },
        );
        await t.test(
          'a purchase on a paper without tax settings is counted, and late as any other',
          async () => {
            const shop = await w.company('Rents');
            await w.owedAccount(shop.id);
            const at = { company: shop.id };
            await w.issue('rent_note', '2026-04-01', [{ amount: '1000' }], at);
            // Once for each of the two taxes it does not bear.
            assert.match(
              (await w.boxes(shop.id, ...Q2))['Purchases without this tax']!,
              /^2,?000\.00$/u,
            );
            await file(shop.id, Q2);
            const late = await w.issue(
              'rent_note',
              '2026-05-01',
              [{ amount: '10' }],
              at,
            );
            const next = ['2026-07-01', '2026-09-30'] as const;
            assert.equal(
              (await w.boxes(shop.id, ...next))['Purchases without this tax'],
              '20.00',
            );
            const review = await w.filing().review(asked(shop.id, next));
            assert.match(review.text, /Late, of days that were filed: 1/u);
            await w.voided('rent_note', late);
            const all = await w.boxes(shop.id, '2026-07-01', today());
            assert.equal(all['Purchases without this tax'], '0.00');
          },
        );
        await t.test(
          'a paper whose tax is not what its entry holds: refused by its entry, with the page that shows it',
          async () => {
            const shop = await w.company('Not tied');
            await w.owedAccount(shop.id);
            const record = await w.issue(
              'fee_note',
              '2026-04-10',
              [{ amount: '100' }],
              { company: shop.id },
            );
            const by = (cents: string) =>
              w.planted(
                `UPDATE platform.document_tax_component_totals k SET tax = k.tax + ${cents} FROM platform.document_tax_assessments a
                  WHERE a.assessment_id = k.assessment_id AND a.record_id = $1 AND k.component_id = 'tax-a'`,
                [record],
              );
            await by('0.01');
            const held = await w.filing().review(asked(shop.id, Q2));
            assert.match(
              held.text,
              new RegExp(
                `The tax of entry ${await entryOf(record)} is not what the books hold`,
                'u',
              ),
            );
            assert.match(held.text, /Open “Trial balance”/u);
            assert.doesNotMatch(held.text, /Tax report/u);
            await by('-0.01');
            await file(shop.id, Q2);
          },
        );
        await t.test(
          'sent again after the first answer was lost: the same answer; taken back by two at once: once; by another door: never',
          async () => {
            const shop = await w.company('Again');
            await w.owedAccount(shop.id);
            await w.issue('fee_note', '2026-04-10', [{ amount: '100' }], {
              company: shop.id,
            });
            const review = await w.filing().review(asked(shop.id, Q2));
            const key = randomUUID();
            for (const time of ['first', 'again']) {
              const done = await w.filing().yes(review, key);
              assert.match(done.text, /is filed and kept/u, time);
            }
            assert.equal((await w.returns(shop.id)).length, 1);
            assert.equal((await w.books(shop.id))['2300'], '-1400');
            const client = await pool.connect();
            try {
              await client.query('BEGIN');
              await client.query(
                "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true)",
                [...w.scope],
              );
              await client.query(
                `INSERT INTO platform.ledger_scheduled_reversals (tenant_id,environment_id,company_id,original_entry_id,currency_code,reverse_on,state)
                 SELECT tenant_id,environment_id,company_id,entry_id,currency_code,'2026-07-01','due' FROM platform.tax_returns WHERE company_id = $1`,
                [shop.id],
              );
              await client.query(
                `SELECT north_star_internal.ledger_write_entry(p.release_id,r.company_id,'reversal','{"civil":"2026-07-01"}',r.currency_code,NULL,
                     jsonb_build_object('reversesEntryId',r.entry_id),r.entry_id)
                   FROM platform.tax_returns r JOIN platform.active_release_pointers p USING (tenant_id,environment_id) WHERE r.company_id = $1`,
                [shop.id],
              );
              await assert.rejects(
                client.query('SET CONSTRAINTS ALL IMMEDIATE'),
                /taxReturn\.filedEntry/u,
              );
            } finally {
              await client.query('ROLLBACK');
              client.release();
            }
            const last = await w.lastReturn(shop.id);
            const [one, two] = await Promise.all([
              w.undoing(shop.id, last).review('2026-07-02'),
              w.undoing(shop.id, last).review('2026-07-02'),
            ]);
            const answers = await Promise.all([
              w.undoing(shop.id, last).yes(one, randomUUID()),
              w.undoing(shop.id, last).yes(two, randomUUID()),
            ]);
            assert.equal(
              answers.filter(({ text }) => /is taken back\./u.test(text))
                .length,
              1,
              answers.map(({ text }) => text.slice(0, 400)).join('\n'),
            );
            assert.deepEqual(await w.returns(shop.id), [
              '2026-04-01 2026-06-30 1400 undone 0',
            ]);
            const books = await w.books(shop.id);
            assert.equal(books['2300'], undefined);
            assert.equal(books['2100'], '-1000');
          },
        );
        await t.test(
          'under the lock the rows are worked out again: another answer files nothing',
          async () => {
            const shop = await w.company('Under the lock');
            await w.owedAccount(shop.id);
            await w.issue('fee_note', '2026-04-10', [{ amount: '100' }], {
              company: shop.id,
            });
            // Past the page, which compares too: what a person read is not this.
            const client = await pool.connect();
            try {
              await client.query('BEGIN');
              await client.query(
                "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true)",
                [...w.scope],
              );
              await assert.rejects(
                client.query(
                  `SELECT north_star_internal.tax_return_file($1,p.release_id,gen_random_uuid(),gen_random_uuid(),gen_random_uuid(),$2)
                     FROM platform.active_release_pointers p WHERE (p.tenant_id,p.environment_id)=($3,$4)`,
                  [
                    shop.id,
                    JSON.stringify({
                      act: 'file',
                      office: 'place-1',
                      hand: false,
                      since: Q2[0],
                      through: Q2[1],
                      account: '2300',
                      entryDay: Q2[1],
                      digest: 'what was read before',
                      formId: w.form,
                      formLabel: 'Tax form',
                      form: {},
                      boxes: [{ id: 'owed', label: OWED, amount: '14.00' }],
                      owedBox: 'owed',
                    }),
                    ...w.scope,
                  ],
                ),
                /taxReturn\.changed/u,
                'it files what nobody read',
              );
            } finally {
              await client.query('ROLLBACK');
              client.release();
            }
          },
        );
        await t.test(
          'a return without any tax is filed with its zeros, and books nothing',
          async () => {
            const shop = await w.company('Quiet');
            await w.owedAccount(shop.id);
            await w.issue(
              'fee_note',
              '2026-04-10',
              [{ amount: '100', code: 'NONE' }],
              { company: shop.id },
            );
            await file(shop.id, Q2);
            assert.deepEqual(await w.returns(shop.id), [
              '2026-04-01 2026-06-30 0 filed 0',
            ]);
            assert.equal((await w.books(shop.id))['2300'], undefined);
          },
        );
        await t.test(
          'without one list, each in turn, no other return and no other value',
          async () => {
            const away = await w.company('One list away');
            await w.owedAccount(away.id);
            await w.issue('fee_note', '2026-04-10', [{ amount: '100' }], {
              company: away.id,
            });
            await file(away.id, Q2);
            const { runtime } = w.app;
            const { asked: read } = await oneListAway({
              admin: pool,
              gateway: runtime.queryGateway,
              run: (work) =>
                runtime.entry.run({ headers: w.headers('manager') }, (view) =>
                  work(view as never),
                ),
              company: away.id,
            });
            assert.deepEqual([...read].sort(), [
              'northstar.taxbooks:source.returns',
              'northstar.taxbooks:source.wear_table',
            ]);
          },
        );
        await t.test(
          'the wear table is a page a person opens, with the proposal marked as one',
          async () => {
            const page = await w.get(w.base + w.listUrl(COMPANY, WEAR_LIST));
            assert.equal(page.status, 200, page.text.slice(0, 600));
            // Class 8 at 20 %: 20 % of the cost by the version in use, 30 % by the proposal.
            assert.match(page.text, /2, a proposal/u);
            assert.match(page.text, /confirm with your accountant/u);
          },
        );
      } finally {
        await w.app.close();
      }
    },
    LINEAGE_INSTALL_VOLUME,
  );
});
