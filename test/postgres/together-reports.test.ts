// postgres-suite: postgres-898 (estimate 110 s)
/**
 * TOGETHER-1 on PostgreSQL: several companies as one, by the forms of Customize
 * and on the report block's own pages. The list that places the accounts is a
 * record type this test made up. Names and amounts are invented.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { listsTold } from '../../packages/canonical-model/src/engine-sources.js';
import { TOGETHER_COLUMNS } from '../../packages/canonical-model/src/together-sources.js';
import { today, withOwnBills } from '../helpers/own-company-bills-world.js';
import { ownBillsDesign } from '../helpers/own-company-bills-design.js';
import { wholeListRows } from '../../packages/runtime/src/whole-list-rows.js';
import {
  PLACES,
  placesField,
  placesType,
  togetherReport,
} from '../helpers/together-designs.js';
import { harbour } from '../helpers/together-world.js';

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
/** One of the company's own, that keeps one line and drops all the rest. */
const FILTERED = togetherReport(design, 'balance_together', {
  label: 'Money alone',
  'keep0.column': TOGETHER_COLUMNS.line,
  'keep0.answers': 'Money',
});

/** The engine whose every list is taken away in turn below. */
const ALL_OF_THEM = ['northstar.together'];
/** What the shipped application calls its first company. */
const HOME = 'Default legal entity';
const ASSETS = 'Current assets';
const OWED = 'Current liabilities';
const EARNED = 'Earnings not yet closed';
const of = (
  group: string,
  line: string,
  company: string,
  own: string,
  out: string,
  together = own,
) => [
  group,
  line,
  company,
  ...[own, out, together].map((amount) => `${amount} CAD`),
];

test('several companies as one', { timeout: 900_000 }, async (t) => {
  await withOwnBills(
    'together-reports',
    async (w) => {
      const h = await harbour(w, { paint: true });
      const [shop, rental] = [HOME, w.rentalName];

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
          assert.deepEqual(page.rows, [
            of('Income', 'What customers pay', shop, '1,000.00', '0.00'),
            of('Income', 'What customers pay', rental, '700.00', '0.00'),
            of('Income', 'What customers pay', '', '1,700.00', '0.00'),
            of('Income', '', '', '1,700.00', '0.00'),
            of(
              'Operating expenses',
              'No shared line: 6500 Paint',
              rental,
              '-500.00',
              '0.00',
            ),
            of('Operating expenses', 'Running costs', shop, '-200.00', '0.00'),
            of('Operating expenses', '', '', '-700.00', '0.00'),
            of('Result', '', '', '1,000.00', '0.00'),
          ]);
          assert.ok(
            page.text.includes(
              `On no shared line: 6500 Paint of ${rental}, -500.00 CAD from ${today().slice(0, 4)}-01-01 through ${today()}.`,
            ),
          );
        },
      );
      await t.test(
        'one balance sheet that ends at 0.00, with the 12.50 as a line of its own',
        async () => {
          const page = await h.read(BALANCE);
          assert.deepEqual(page.rows, [
            of(ASSETS, 'Between us', shop, '512.50', '-512.50', '0.00'),
            of(ASSETS, 'Money', shop, '287.50', '0.00'),
            of(ASSETS, 'Money', rental, '700.00', '0.00'),
            of(ASSETS, 'Money', '', '987.50', '0.00'),
            of(ASSETS, '', '', '1,500.00', '-512.50', '987.50'),
            of(OWED, 'Between us', rental, '-500.00', '500.00', '0.00'),
            of('Equity', EARNED, shop, '-800.00', '0.00'),
            of('Equity', EARNED, rental, '-200.00', '0.00'),
            of('Equity', EARNED, '', '-1,000.00', '0.00'),
            of('Equity', '', '', '-1,000.00', '0.00'),
            of(
              'Differs between the companies',
              `Differs between ${shop} and ${rental}`,
              'Between them',
              '0.00',
              '12.50',
              '12.50',
            ),
            of('Must be 0.00', '', '', '0.00', '0.00'),
          ]);
          assert.ok(
            page.text.includes(
              `${shop} says ${rental} owes it 512.50 CAD, ${rental} says 500.00: 12.50 differs on ${today()}.`,
            ),
          );
        },
      );
      await t.test('the way down: each entry of each company', async () => {
        const { rows } = await h.read(LINES);
        const day = today();
        assert.deepEqual(rows.slice(0, 5), [
          ['Between us', shop, '1910 Owed by partner', day, '3', '512.50 CAD'],
          [
            'Between us',
            rental,
            '2510 Owed to partner',
            day,
            '2',
            '-500.00 CAD',
          ],
          ['Between us', '', '', '', '', '12.50 CAD'],
          ['Money', shop, '1010 Bank', day, '1', '1,000.00 CAD'],
          ['Money', shop, '1010 Bank', day, '2', '-200.00 CAD'],
        ]);
        assert.equal(rows.length, 13);
      });
      await t.test(
        'a report whose own filter drops the difference still says it',
        async () => {
          const { rows, text } = await h.read(FILTERED);
          assert.ok(rows.every((row) => !row.join().includes('12.50')));
          assert.match(text, /500\.00: 12\.50 differs on/u);
          assert.match(text, /On no shared line: 6500 Paint/u);
        },
      );
      await t.test('what differs is a list of its own', async () => {
        assert.deepEqual((await h.read(DIFFERS)).rows, [
          [
            shop,
            rental,
            'They do not say the same of what one owes the other',
            'Not given',
            'Not given',
            '512.50 CAD',
            '500.00 CAD',
            '12.50 CAD',
            'Not known',
          ],
        ]);
      });
      await t.test('a list that is not whole for them: not asked for', () =>
        w.as(async (view) => {
          const { queryGateway } = w.app.runtime;
          const list = {
            queryId: `northstar.app:query.${PLACES}_list`,
            fieldIds: [placesField('number'), placesField('stands_on')],
          };
          const read = async (may: Partial<typeof queryGateway>) => {
            let asked = 0;
            const gateway = {
              previewEligibility: (...of: never[]) =>
                queryGateway.previewEligibility(
                  ...(of as unknown as [never, never, never]),
                ),
              previewOwnRecordsOnly: () => Promise.resolve(false),
              previewWithheldFields: () => Promise.resolve(new Set<string>()),
              invoke: (...of: never[]) => {
                asked += 1;
                return queryGateway.invoke(
                  ...(of as unknown as [never, never]),
                );
              },
              ...may,
            };
            const rows = await wholeListRows(
              gateway as never,
              view,
              list,
              w.shop,
            );
            return [rows === 'many' ? rows : (rows?.length ?? null), asked];
          };
          const [whole, asked] = await read({});
          assert.ok(Number(whole) > 0 && Number(asked) > 0);
          // Kept to their own records; one of the two fields hidden from them.
          assert.deepEqual(
            await read({ previewOwnRecordsOnly: () => Promise.resolve(true) }),
            [null, 0],
          );
          for (const field of list.fieldIds)
            assert.deepEqual(
              await read({
                previewWithheldFields: () => Promise.resolve(new Set([field])),
              }),
              [null, 0],
            );
          assert.deepEqual(
            await read({
              previewWithheldFields: () => Promise.resolve(new Set(['note'])),
            }),
            [whole, asked],
          );
        }),
      );
      await t.test('without any one list it rests on, no figure', async () => {
        const away = await w.as(async (view) => {
          const { queries } = view.projections.query.payload as {
            queries: { queryId: string; permissionId: string }[];
          };
          const lists = view
            .engines!.sources.filter(({ provider }) =>
              ALL_OF_THEM.includes(provider),
            )
            .flatMap(({ parts }) => parts!.flatMap((p) => listsTold(p.rests)));
          return [
            ...new Set([
              ...lists.map(
                (id) => queries.find((q) => q.queryId === id)!.permissionId,
              ),
              `northstar.app:permission.${PLACES}_read`,
            ]),
          ];
        });
        assert.ok(away.length > 1, away.join());
        for (const permission of away)
          await w.without(permission, async () => {
            for (const report of [INCOME, BALANCE, LINES, DIFFERS]) {
              const { rows, text } = await h.read(report);
              assert.deepEqual(rows, [], permission);
              assert.doesNotMatch(text, /\d\.\d\d/u, permission);
            }
          });
      });
      await t.test(
        'who may read two of three gets the two, and never the name of the third',
        async () => {
          await h.entry(h.isle, [
            ['1010', 'D', 77_77],
            ['4000', 'C', 77_77],
          ]);
          const all = [BALANCE, INCOME, LINES, DIFFERS, FILTERED];
          const told = () =>
            w.worksInBoth(w.shop, w.rental, async () => {
              for (const [at, report] of all.entries()) {
                const { text, rows } = await h.read(report);
                assert.match(text, /Not everything is shown to you/u);
                assert.doesNotMatch(text, /Isle|77\.77/u);
                assert.ok(rows.length, text.slice(0, 600));
                // The minute it was made tells nothing of a company.
                const page = text.replace(/Made \S+ \S+ \(UTC\)/u, 'Made');
                pages[at] = [...(pages[at] ?? []), { text: page, rows }];
              }
            });
          const pages: unknown[][] = [];
          // It is not in it yet, and whoever may read it is told so.
          assert.match(
            (await h.read(BALANCE)).text,
            /none of its accounts stands on a shared line: Isle Nobody Names/u,
          );
          await told();
          await h.place(h.isle, '1010', 'Money');
          assert.match((await h.read(BALANCE)).text, /77\.77/u);
          await told();
          for (const [before, after] of pages)
            assert.deepEqual(
              after,
              before,
              'whether the third company is in it was told',
            );
        },
      );
      await t.test(
        'a company whose list they may read and whose books they may not is out of it, and it is said',
        async () => {
          // In the third one this person has every right but the books'.
          const {
            rows: [lesser],
          } = await w.pool.query<{ role: string; seat: string }>(
            `WITH mine AS (SELECT m.* FROM platform.current_policy_memberships m
                 JOIN platform.current_policy_roles r USING (tenant_id, environment_id, role_id)
                WHERE m.tenant_id=$1 AND r.role_key='local-demo-manager' AND m.revoked_at IS NULL LIMIT 1),
              role AS (INSERT INTO platform.current_policy_roles (tenant_id, environment_id, role_id, role_key)
                SELECT tenant_id, environment_id, gen_random_uuid(), 'local-demo-no-books' FROM mine RETURNING *),
              may AS (INSERT INTO platform.current_policy_permission_grants (tenant_id, environment_id, role_id, permission_id, resource_id)
                SELECT g.tenant_id, g.environment_id, role.role_id, g.permission_id, g.resource_id
                  FROM platform.current_policy_permission_grants g JOIN mine USING (tenant_id, environment_id, role_id) CROSS JOIN role
                 WHERE g.revoked_at IS NULL AND g.permission_id <> 'northstar.app:permission.bookkeeping_report_read')
            SELECT role.role_id AS role, mine.principal_id AS seat FROM role, mine`,
            [w.tenantId],
          );
          await w.worksInBoth(w.shop, w.rental, async () => {
            await w.pool.query(
              `INSERT INTO platform.current_policy_memberships (tenant_id, environment_id, membership_id, principal_id, role_id, legal_entity_id)
                 SELECT tenant_id, environment_id, gen_random_uuid(), $2, role_id, $3 FROM platform.current_policy_roles WHERE role_id=$1`,
              [lesser!.role, lesser!.seat, h.isle],
            );
            try {
              for (const report of [BALANCE, INCOME, LINES]) {
                const { text, rows } = await h.read(report);
                assert.ok(rows.length, `two may be read: ${text}`);
                assert.match(text, /Not everything is shown to you/u);
                assert.doesNotMatch(text, /77\.77/u);
              }
            } finally {
              await w.pool.query(
                'DELETE FROM platform.current_policy_memberships WHERE role_id=$1',
                [lesser!.role],
              );
            }
          });
        },
      );
    },
    [placesType(), INCOME, BALANCE, LINES, DIFFERS, FILTERED],
  );
});
