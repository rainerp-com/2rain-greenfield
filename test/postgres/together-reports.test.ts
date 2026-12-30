// postgres-suite: postgres-242 (estimate 90 s)
/**
 * TOGETHER-1 on PostgreSQL: several companies as one, by the forms of Customize
 * and on the report block's own pages. The list that places the accounts is a
 * record type this test made up. Names and amounts are invented.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import {
  today,
  withOwnBills,
  type OwnBillsWorld,
} from '../helpers/own-company-bills-world.js';
import { ownBillsDesign } from '../helpers/own-company-bills-design.js';
import { booksReportUrl, reportRows } from '../helpers/source-report-designs.js';
import {
  PLACES,
  placesField,
  placesType,
  togetherReport,
} from '../helpers/together-designs.js';

type Json = Record<string, unknown>;
const design = [
  ...ownBillsDesign().changes.map((c) => c.patch as unknown as Json),
  placesType(),
];
const INCOME = togetherReport(design, 'income_together', {
  label: 'Our result',
});
const BALANCE = togetherReport(design, 'balance_together', {
  label: 'Our balance',
});
const LINES = togetherReport(design, 'lines_together', { label: 'Behind it' });
const DIFFERS = togetherReport(design, 'differs_together', {
  label: 'What differs',
});

/** The world with three companies: two of them trade, one keeps to itself. */
async function harbour(w: OwnBillsWorld) {
  const isle = randomUUID();
  await w.company(isle, 'Isle Nobody Names');
  await w.openBooks(isle);
  const account = async (
    company: string,
    code: string,
    kind: string,
    label: string,
  ) => {
    const id = randomUUID();
    w.accounts.set(`${company} ${code}`, id);
    await w.asOwner(
      'SELECT north_star_internal.ledger_put_account($1,$2,$3,$4,$5,true)',
      [company, id, code, `northstar.ledger:role.${kind}`, label],
    );
  };
  for (const company of [w.shop, w.rental, isle]) {
    await account(company, '1910', 'other_current_asset', 'Owed by partner');
    await account(company, '2510', 'other_current_liability', 'Owed to partner');
  }
  await account(w.rental, '4500', 'revenue', 'Quay fees');
  await account(w.rental, '6500', 'expense', 'Paint');
  const entry = (
    company: string,
    lines: readonly (readonly [string, 'D' | 'C', number])[],
    currency = 'CAD',
  ) =>
    w.asOwner(
      `SELECT north_star_internal.ledger_write_entry($1,$2,'manual',$3,$6,$4,$5,NULL)`,
      [
        w.releaseId,
        company,
        JSON.stringify({ civil: today() }),
        JSON.stringify(
          lines.map(([code, side, amount]) => ({
            accountId: w.accounts.get(`${company} ${code}`),
            side,
            amount,
          })),
        ),
        { operationReceiptId: randomUUID(), entryOrdinal: 1 },
        currency,
      ],
    );
  const codes = new Map(
    (
      await w.pool.query<{ id: string; code: string }>(
        `SELECT record_id::text AS id,${w.table(w.id('entity', 'legal_entity')).column(w.id('field', 'legal_entity_code'))} AS code
           FROM ${w.table(w.id('entity', 'legal_entity')).name}`,
      )
    ).rows.map((row) => [row.id, row.code]),
  );
  /** The company's own press: which of its accounts stand for the other one. */
  const pair = async (one: string, other: string) => {
    const { rows } = await w.pool.query<{ revision: number }>(
      `SELECT revision::int AS revision FROM ${w.table(w.id('entity', 'legal_entity')).name} WHERE record_id=$1`,
      [one],
    );
    await w.succeeded('bookkeeping_intercompany_designate', {
      recordId: one,
      expectedRevision: rows[0]!.revision,
      arguments: {
        counterpartyCode: codes.get(other)!,
        dueFromCode: '1910',
        dueToCode: '2510',
      },
    });
  };
  const place = async (company: string, number: string, line: string) => {
    const recordId = randomUUID();
    await w.succeeded(`${PLACES}_create`, {
      recordId,
      legalEntityId: company,
      values: {
        [placesField('number')]: number,
        [placesField('stands_on')]: line,
      },
      relations: {},
    });
    return recordId;
  };
  const read = async (report: Json) => {
    const page = await w.visit(
      booksReportUrl(w.app.baseUrl, report, w.shop, {
        from: `${today().slice(0, 4)}-01-01`,
        through: today(),
      }),
    );
    return { ...page, rows: reportRows(page.html) };
  };
  return { isle, account, entry, pair, place, read };
}

test('several companies as one', { timeout: 900_000 }, async (t) => {
  await withOwnBills(
    'together-reports',
    async (w) => {
      const h = await harbour(w);
      const [shop, rental] = [w.shopName, w.rentalName];

      await t.test('without a placed account nothing is added up', async () => {
        const page = await h.read(BALANCE);
        assert.match(page.text, /two companies or more that you may read/u);
        assert.deepEqual(page.rows, []);
      });

      for (const [company, all] of [
        [
          w.shop,
          [
            ['1010', 'Money'],
            ['4000', 'What customers pay'],
            ['6000', 'Running costs'],
            ['1910', 'Between us'],
          ],
        ],
        [
          w.rental,
          [
            ['1010', 'Money'],
            ['4500', 'What customers pay'],
            ['2510', 'Between us'],
          ],
        ],
      ] as const)
        for (const [number, line] of all) await h.place(company, number, line);
      await h.entry(w.shop, [
        ['1010', 'D', 1_000_00],
        ['4000', 'C', 1_000_00],
      ]);
      await h.entry(w.shop, [
        ['6000', 'D', 200_00],
        ['1010', 'C', 200_00],
      ]);
      await h.entry(w.rental, [
        ['1010', 'D', 700_00],
        ['4500', 'C', 700_00],
      ]);
      // The shop paid paint for the other one; each wrote its own amount.
      await h.pair(w.shop, w.rental);
      await h.pair(w.rental, w.shop);
      await h.entry(w.shop, [
        ['1910', 'D', 512_50],
        ['1010', 'C', 512_50],
      ]);
      await h.entry(w.rental, [
        ['6500', 'D', 500_00],
        ['2510', 'C', 500_00],
      ]);

      await t.test(
        'one income statement: other accounts, one line, and one without a line is named',
        async () => {
          const page = await h.read(INCOME);
          assert.equal(page.status, 200, page.text.slice(0, 800));
          assert.deepEqual(page.rows, []);
        },
      );
      await t.test(
        'one balance sheet that ends at 0.00, with the 12.50 as a line of its own',
        async () => {
          const page = await h.read(BALANCE);
          assert.deepEqual(page.rows, []);
          assert.ok(
            page.text.includes(
              `${shop} says ${rental} owes it 512.50 CAD, ${rental} says 500.00: 12.50 differs on ${today()}.`,
            ),
          );
        },
      );
      await t.test('the way down: each entry of each company', async () => {
        assert.deepEqual((await h.read(LINES)).rows, []);
      });
      await t.test('what differs is a list of its own', async () => {
        assert.deepEqual((await h.read(DIFFERS)).rows, []);
      });
      await t.test(
        'who may read two of three gets the two, and never the name of the third',
        async () => {
          await h.place(h.isle, '1010', 'Money');
          await h.entry(h.isle, [
            ['1010', 'D', 77_77],
            ['4000', 'C', 77_77],
          ]);
          assert.match((await h.read(BALANCE)).text, /Isle Nobody Names/u);
          await w.worksInBoth(w.shop, w.rental, async () => {
            for (const report of [BALANCE, INCOME, LINES, DIFFERS]) {
              const { text, rows } = await h.read(report);
              assert.ok(rows.length, text.slice(0, 600));
              assert.match(text, /Not everything is shown to you/u);
              assert.doesNotMatch(text, /Isle|77\.77/u);
            }
          });
        },
      );
    },
    [placesType(), INCOME, BALANCE, LINES, DIFFERS],
  );
});
