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
import {
  field,
  operation,
  permission,
  relation,
} from '../helpers/config-made-up.js';
import { marked, markedClerks } from '../helpers/config-marks.js';
import { booksOf, papersOf } from '../helpers/config-papers-world.js';
import { kindOfAccount, withRole } from '../helpers/config-papers.js';
import { pressWay, sayWay } from '../helpers/config-ways.js';
import {
  ConfigDriver,
  withConfigWorld,
  type ConfigWorld,
} from '../helpers/config-world.js';

const DAY = { document_date: '2026-06-01' };
const ISSUE = operation('oil_bills_action_issue');
const told: Readonly<Record<string, RegExp>> = {
  'ledger.costObjectUnavailable': /names a record that is archived, that you/u,
  'openItemPost.costObjectRole': /Only a line of income or cost can name/u,
  'openItemPost.dimensionRole': /its amount is neither income nor cost/u,
};
const at = (
  name: string,
  of: Parameters<typeof marked>[0] | (() => ReturnType<typeof marked>),
  work: (desk: {
    books: ReturnType<typeof booksOf>;
    thing: (type: string) => Promise<string>;
    away: (type: string, id: string) => Promise<string>;
    issue: (
      what: string,
      names: Readonly<Record<string, string>>,
      code: string | null,
      more?: {
        /** What the line is booked as, and the pier of the bill itself. */
        readonly kind?: string;
        readonly amount?: string;
        readonly bears?: string;
        readonly before?: () => Promise<void>;
        /** Who presses it, by their role; the owner makes it. */
        readonly by?: string;
      },
    ) => Promise<void>;
    ways: (begun: string, ...kinds: readonly string[][]) => Promise<void>;
  }) => Promise<void>,
) =>
  test(name, { timeout: 500_000 }, async (t) => {
    const design = typeof of === 'function' ? of() : marked(of);
    const invoice = typeof of !== 'function' && of?.invoice;
    const paper = invoice ? 'wick_bills' : 'oil_bills';
    const party = invoice ? 'wick_buyer' : 'oil_seller';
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
        const partner = await make(party, {
          [field(`${party}_name`)]: 'Oil & Co',
        });
        await work({
          books: booksOf(world),
          thing: (type) => make(type, { [field(`${type}_name`)]: 'One' }),
          away: async (type, recordId) => {
            const { revision } = await world.world.read(
              `custom_${type}`,
              recordId,
            );
            return driver.invoke(
              driver.owner(),
              operation(`${type}_archive`),
              { recordId, expectedRevision: revision },
              false,
            );
          },
          issue: async (
            what,
            names,
            code,
            { kind, amount = '5', bears, before, by } = {},
          ) => {
            const bill = await make(
              paper,
              {
                [field(`${paper}_name`)]: 'A bill',
                [field(`${paper}_currency`)]: 'CAD',
                [field(`${paper}_document_date`)]: DAY.document_date,
              },
              {
                [relation(`${paper}_${invoice ? 'customer' : 'supplier'}`)]:
                  partner,
                ...(bears ? { [relation(`${paper}_pier`)]: bears } : {}),
              },
            );
            await make(
              `${paper}_lines`,
              {
                [field(`${paper}_lines_line_number`)]: '1',
                [field(`${paper}_lines_amount`)]: amount,
                ...(kind
                  ? {
                      [field(`${paper}_lines_posting_role`)]:
                        kindOfAccount(kind),
                    }
                  : {}),
              },
              {
                [relation(`${paper}_lines_parent`)]: bill,
                ...Object.fromEntries(
                  Object.entries(names).map(([key, id]) => [
                    relation(`${paper}_lines_${key}`),
                    id,
                  ]),
                ),
              },
            );
            await before?.();
            if (by) papers.be(withRole(by));
            const said = await papers.press(paper, 'issue', bill);
            papers.be();
            t.diagnostic(`${what}: ${said}`);
            if (
              code === null
                ? said !== 'succeeded'
                : !said.includes(code) && !told[code]!.test(said)
            )
              no.push(`${what}: ${said}`);
            else if (
              code !== null &&
              !acts
                .get(operation(`${paper}_action_issue`))!
                .needs.some(({ refusal }) => refusal === code)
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
void describe('what a line is booked for', { concurrency: 2 }, () => {
  at('Bills of costs', {}, async ({ books, thing, away, issue, ways }) => {
    const [house, pier] = [await thing('lighthouse'), await thing('pier')];
    const both = { lighthouse: house, pier };
    await ways('notBegun');
    await issue('named, no books', both, null);
    await books.start('2026-01-01');
    for (const one of ['expense', 'payable', 'cash']) await books.account(one);
    await ways(BOOKS_BEGUN, ['expense'], ['payable'], ['cash']);
    await issue('named', both, null);
    await issue('nothing named', {}, null);
    await issue('named by the bill alone', {}, null, { bears: pier });
    // What a line, or the bill, names is not put away: so nobody gets there.
    for (const [type, byBill] of [
      ['lighthouse', false],
      ['pier', false],
      ['pier', true],
    ] as const) {
      const one = await thing(type);
      await issue(
        `its ${type} cannot be put away`,
        byBill ? {} : { [type]: one },
        null,
        {
          ...(byBill ? { bears: one } : {}),
          before: async () =>
            assert.match(await away(type, one), /MODULE_ARCHIVE_RESTRICTED/u),
        },
      );
    }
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
  for (const [invoice, kinds] of [
    [false, ['other_expense', 'bank_fees']],
    [true, ['discounts_given', 'other_income']],
  ] as const)
    at(
      `Every line names a lighthouse for ${kinds.join(' or ')}`,
      { sure: true, invoice, kinds },
      async ({ books, thing, issue }) => {
        const house = await thing('lighthouse');
        await books.start('2026-01-01');
        for (const role of [...kinds, invoice ? 'receivable' : 'payable'])
          await books.account(role);
        for (const kind of kinds)
          await issue(kind, { lighthouse: house }, null, { kind });
      },
    );
  at(
    'Clerks',
    () => {
      const { by } = together(marked({ sure: true })).acts.get(ISSUE)!;
      assert.ok(by.kind === 'person');
      const rights = by.rights.map(({ permissionId }) => permissionId);
      assert.ok(!rights.some((one) => one.endsWith('lighthouse_read')));
      return markedClerks([...rights, permission('lighthouse_read')]);
    },
    async ({ books, thing, issue }) => {
      const [house, pier] = [await thing('lighthouse'), await thing('pier')];
      await issue('before books, no read', { lighthouse: house }, null, {
        by: 'no house',
      });
      await books.start('2026-01-01');
      for (const one of ['expense', 'payable']) await books.account(one);
      await issue('zero total, no read', { lighthouse: house }, null, {
        by: 'no house',
        amount: '0',
      });
      await issue('with these rights alone', { lighthouse: house }, null, {
        by: 'clerk',
      });
      await issue(
        'without that of the lighthouse',
        { lighthouse: house },
        'ledger.costObjectUnavailable',
        { by: 'no house' },
      );
      await issue(
        'a pier that they may not read',
        { lighthouse: house, pier },
        null,
        { by: 'clerk' },
      );
    },
  );
});
