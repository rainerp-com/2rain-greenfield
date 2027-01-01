/**
 * KIND-2: what a line of a bill is booked for (`config-marks.ts`), pressed. With
 * everything there Issue goes, and each way of the check; what is put away, or may
 * bear no name, is refused by the code that the statement gives. By hand.
 */
import assert from 'node:assert/strict';
import test, { describe } from 'node:test';

import {
  accountFor,
  BOOKS_BEGUN,
  BOOKS_SETTING,
  CURRENCY_NONE,
  CURRENCY_SETTING,
} from '../../packages/canonical-model/src/config-blocks-papers.js';
import {
  checkConfig,
  together,
} from '../../packages/canonical-model/src/config-check.js';
import { CALENDAR } from '../../packages/canonical-model/src/config-contract.js';
import { hireRelease } from '../helpers/company-rule-fixture.js';
import { field, operation, relation } from '../helpers/config-made-up.js';
import { marked } from '../helpers/config-marks.js';
import { booksOf, papersOf } from '../helpers/config-papers-world.js';
import { kindOfAccount } from '../helpers/config-papers.js';
import { pressWay, sayWay } from '../helpers/config-ways.js';
import {
  ConfigDriver,
  withConfigWorld,
  type ConfigWorld,
} from '../helpers/config-world.js';

const DAY = { document_date: '2026-06-01' };
const ISSUE = operation('oil_bills_action_issue');
const told: Readonly<Record<string, RegExp>> = {
  'ledger.costObjectUnavailable': /names a record that is archived/u,
  'openItemPost.costObjectRole': /Only a line of income or cost can name/u,
  'ledger.dimensionUnavailable': /place that is archived/u,
  'openItemPost.dimensionRole': /its amount is neither income nor cost/u,
};
const at = (
  name: string,
  more: Parameters<typeof marked>[0],
  work: (desk: {
    books: ReturnType<typeof booksOf>;
    thing: (type: string) => Promise<string>;
    away: (type: string, id: string) => Promise<void>;
    issue: (
      what: string,
      names: Readonly<Record<string, string>>,
      code: string | null,
      more?: {
        /** What the line is booked as, and the pier of the bill itself. */
        readonly kind?: string;
        readonly bears?: string;
        readonly before?: () => Promise<void>;
      },
    ) => Promise<void>;
    ways: (begun: string, ...kinds: readonly string[][]) => Promise<void>;
  }) => Promise<void>,
) =>
  test(name, { timeout: 500_000 }, async (t) => {
    const design = marked(more);
    const { acts } = together(design);
    const no: string[] = [];
    await withConfigWorld(
      `marks-${name.replaceAll(/\W+/gu, '-').toLowerCase()}`,
      design,
      hireRelease(design),
      async (world: ConfigWorld) => {
        const driver = new ConfigDriver(
          world,
          design,
          checkConfig(design),
          true,
        );
        const papers = papersOf(world, driver);
        const make = async (
          type: string,
          values: Record<string, string>,
          links: Record<string, string> = {},
        ) => {
          const { recordId, said } = await papers.create(
            operation(`${type}_create`),
            values,
            links,
          );
          assert.equal(said, 'succeeded', type);
          return recordId;
        };
        const seller = await make('oil_seller', {
          [field('oil_seller_name')]: 'Oil & Co',
        });
        await work({
          books: booksOf(world),
          thing: (type) => make(type, { [field(`${type}_name`)]: 'One' }),
          away: async (type, recordId) => {
            const { revision } = await world.world.read(
              `custom_${type}`,
              recordId,
            );
            assert.equal(
              await driver.invoke(
                driver.owner(),
                operation(`${type}_archive`),
                { recordId, expectedRevision: revision },
                false,
              ),
              'succeeded',
            );
          },
          issue: async (what, names, code, { kind, bears, before } = {}) => {
            const bill = await make(
              'oil_bills',
              {
                [field('oil_bills_name')]: 'A bill',
                [field('oil_bills_currency')]: 'CAD',
                [field('oil_bills_document_date')]: DAY.document_date,
              },
              {
                [relation('oil_bills_supplier')]: seller,
                ...(bears ? { [relation('oil_bills_pier')]: bears } : {}),
              },
            );
            await make(
              'oil_bills_lines',
              {
                [field('oil_bills_lines_line_number')]: '1',
                [field('oil_bills_lines_amount')]: '5',
                ...(kind
                  ? {
                      [field('oil_bills_lines_posting_role')]:
                        kindOfAccount(kind),
                    }
                  : {}),
              },
              {
                [relation('oil_bills_lines_parent')]: bill,
                ...Object.fromEntries(
                  Object.entries(names).map(([key, id]) => [
                    relation(`oil_bills_lines_${key}`),
                    id,
                  ]),
                ),
              },
            );
            await before?.();
            const said = await papers.press('oil_bills', 'issue', bill);
            t.diagnostic(`${what}: ${said}`);
            if (code === null ? said !== 'succeeded' : !told[code]!.test(said))
              no.push(`${what}: ${said}`);
            else if (
              code !== null &&
              !acts.get(ISSUE)!.needs.some(({ refusal }) => refusal === code)
            )
              no.push(`${what}: ${code} is stated by nobody`);
          },
          ways: async (begun, ...kinds) => {
            const report = checkConfig(design, {
              companies: [
                {
                  name: 'north',
                  settings: {
                    [BOOKS_SETTING]: begun,
                    [CURRENCY_SETTING]: CURRENCY_NONE,
                  },
                  setUp: [
                    CALENDAR.id,
                    ...kinds.map((one) =>
                      accountFor(...one.map(kindOfAccount)),
                    ),
                  ],
                },
              ],
            });
            const own = [...report.ways].flatMap(([id, all]) =>
              id.includes('custom_') ? all : [],
            );
            assert.ok(own.length >= 7, String(own.length));
            for (const way of own) {
              const said = await pressWay(world, driver, way);
              if (said) no.push(`${sayWay(way)}: ${said}`);
            }
            t.diagnostic(`${String(own.length)} ways, books ${begun}`);
          },
        });
      },
    );
    assert.deepEqual(no, []);
  });
/** Both are put away after a line has named them. */
void describe('what a line is booked for', { concurrency: 2 }, () => {
  at('Bills of costs', {}, async ({ books, thing, away, issue, ways }) => {
    const [house, pier] = [await thing('lighthouse'), await thing('pier')];
    const both = { lighthouse: house, pier };
    await ways('notBegun');
    await issue('named, no books', both, null);
    const early = await thing('lighthouse');
    await issue('put away, no books', { lighthouse: early }, null, {
      before: () => away('lighthouse', early),
    });
    await books.start('2026-01-01');
    for (const one of ['expense', 'payable', 'cash']) await books.account(one);
    await ways(BOOKS_BEGUN, ['expense'], ['payable'], ['cash']);
    await issue('named', both, null);
    await issue('nothing named', {}, null);
    await issue('named by the bill alone', {}, null, { bears: pier });
    const gone = await thing('lighthouse');
    await issue(
      'its lighthouse put away',
      { lighthouse: gone },
      'ledger.costObjectUnavailable',
      { before: () => away('lighthouse', gone) },
    );
    const lost = await thing('pier');
    await issue(
      'its pier put away',
      { pier: lost },
      'ledger.dimensionUnavailable',
      { before: () => away('pier', lost) },
    );
    const last = await thing('pier');
    await issue(
      'the pier of the bill put away',
      {},
      'ledger.dimensionUnavailable',
      {
        bears: last,
        before: () => away('pier', last),
      },
    );
  });
  at(
    'Bills that say what a line is',
    { kinds: ['expense', 'fixed_asset'] },
    async ({ books, thing, issue, ways }) => {
      const [house, pier] = [await thing('lighthouse'), await thing('pier')];
      await ways('notBegun');
      await issue(
        'a machine for a lighthouse, no books',
        { lighthouse: house },
        'openItemPost.costObjectRole',
        { kind: 'fixed_asset' },
      );
      await books.start('2026-01-01');
      for (const one of ['expense', 'fixed_asset', 'payable', 'cash'])
        await books.account(one);
      await ways(
        BOOKS_BEGUN,
        ...[['expense', 'fixed_asset'], ['payable'], ['cash']],
      );
      await issue('a cost for both', { lighthouse: house, pier }, null, {
        kind: 'expense',
      });
      await issue('a machine for nobody', {}, null, { kind: 'fixed_asset' });
      await issue('a machine on the pier of the bill', {}, null, {
        ...{ kind: 'fixed_asset', bears: pier },
      });
      await issue(
        'a machine for a lighthouse',
        { lighthouse: house },
        'openItemPost.costObjectRole',
        { kind: 'fixed_asset' },
      );
      await issue(
        'a machine on a pier',
        { pier },
        'openItemPost.dimensionRole',
        { kind: 'fixed_asset' },
      );
    },
  );
  at(
    'Every line names a lighthouse, and none is a cost',
    { sure: true, kinds: ['fixed_asset', 'prepaid_expense'] },
    async ({ books, thing, issue }) => {
      const house = await thing('lighthouse');
      await books.start('2026-01-01');
      for (const one of ['fixed_asset', 'prepaid_expense', 'payable'])
        await books.account(one);
      for (const kind of ['fixed_asset', 'prepaid_expense'])
        await issue(
          kind,
          { lighthouse: house },
          'openItemPost.costObjectRole',
          {
            kind,
          },
        );
    },
  );
});
