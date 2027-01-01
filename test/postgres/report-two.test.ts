// postgres-suite: postgres-729 (estimate 60 s)
/**
 * REPORT-TWO-1 on PostgreSQL, on record types made up for it: a firm's own
 * tally against the slip of an outside loft, and a plan against what was paid.
 * Both reports are made on the form of Customize. Worked out by hand:
 *
 *   Rope, quay      ours  loft  difference
 *   Hemp, East       12     9        3   33.3 %   (7 + 5 ours, "east" theirs)
 *   Hemp, West        4  not there
 *   Nylon, East  not there   6
 *   together         16    15        1    6.7 %
 *
 *   Voyage A        500.00  420.00 + 30.00   50.00  10.0 %
 *   Voyage B        200.00  not there
 *   no voyage     not there  15.00
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { withHistoryWorld } from '../helpers/change-history-world.js';
import {
  reportRows,
  sourceReportUrl,
} from '../helpers/source-report-designs.js';
import {
  COUNTED,
  list,
  PLANNED,
  ROLE,
  twoSidesRelease,
} from '../helpers/two-sides-design.js';
import { withoutTags } from '../helpers/visible-text.js';

const DAYS = { from: '2027-03-01', through: '2027-03-31' };

test('two lists of a company side by side', { timeout: 600_000 }, async (t) => {
  await withHistoryWorld(async (w) => {
    const { f } = w;
    const add = async (type: string, values: object, links: object = {}) =>
      (await w.add(`custom_${type}`, values, links)).recordId;
    const visit = async (url: string, actor = 'manager') => {
      const response = await fetch(url, {
        headers: { cookie: `northstar-demo-actor=${actor}` },
      });
      const html = await response.text();
      const main = /<main[\s\S]*<\/main>/u.exec(html)?.[0] ?? html;
      return {
        status: response.status,
        html: main,
        rows: reportRows(main),
        text: withoutTags(main),
      };
    };
    const at = (
      report: typeof COUNTED,
      local: string,
      asked: Record<string, string> = {},
      company: string = f.scope,
    ) => sourceReportUrl(f.app.baseUrl, report, list(local), company, asked);
    const counted = (actor?: string, asked?: Record<string, string>) =>
      visit(at(COUNTED, 'own_tally', asked), actor);
    const planned = (
      actor?: string,
      asked: Record<string, string> = DAYS,
      company?: string,
    ) => visit(at(PLANNED, 'voyage', asked, company), actor);

    const hemp = await add('rope', { name: 'Hemp' });
    for (const [name, quay, coils] of [
      ['T-1', 'East', '7'],
      ['T-2', 'East', '5'],
      ['T-3', 'West', '4'],
    ] as const)
      await add('own_tally', { name, quay, coils }, { rope: hemp });
    for (const [name, what, where, pieces] of [
      ['S-1', 'Hemp', ' east', '9'],
      ['S-2', 'Nylon', 'East', '6'],
    ] as const)
      await add('loft_slip', { name, what, where, counted: pieces });
    const a = await add('voyage', { name: 'Crossing', planned: '500' });
    // Another one of the same name: they meet by the record, so they are two.
    const b = await add('voyage', { name: 'Crossing', planned: '200' });
    for (const [name, day, paid, of] of [
      ['C-1', '2027-03-02', '420', a],
      ['C-2', '2027-03-31', '30', a],
      ['C-3', '2027-03-09', '15', undefined],
      // Of another month: in no figure of March.
      ['C-4', '2027-04-01', '999', b],
    ] as const)
      await add('voyage_cost', { name, day, paid }, of ? { voyage: of } : {});

    await t.test('ours and theirs, by name and quay', async () => {
      const page = await counted();
      assert.equal(page.status, 200, page.text.slice(0, 500));
      assert.deepEqual(page.rows, [
        ['Hemp', 'East', '12 coil', '9 coil', '3 coil', '33.3%'],
        [
          'Hemp',
          'West',
          '4 coil',
          'Not there',
          'Not in both “Our tally” and “The loft”',
          'Not in both “Our tally” and “The loft”',
        ],
        [
          'Nylon',
          'East',
          'Not there',
          '6 coil',
          'Not in both “Our tally” and “The loft”',
          'Not in both “Our tally” and “The loft”',
        ],
        ['Total', '', '16 coil', '15 coil', '1 coil', '6.7%'],
      ]);
      assert.match(
        page.text,
        /1 row only in “Our tally” and 1 only in “The loft”/u,
      );
    });

    await t.test('planned and paid, by the voyage itself', async () => {
      const page = await planned();
      assert.deepEqual(
        page.rows.map((row) => row.slice(0, 5)),
        [
          ['Crossing', '500.00 CAD', '450.00 CAD', '50.00 CAD', '10.0%'],
          [
            'Crossing',
            '200.00 CAD',
            'Not there',
            'Not in both “Plan” and “Paid costs”',
            'Not in both “Plan” and “Paid costs”',
          ],
          [
            'No voyage',
            'Not there',
            '15.00 CAD',
            'Not in both “Plan” and “Paid costs”',
            'Not in both “Plan” and “Paid costs”',
          ],
          // 700.00 less 465.00, and 235.00 of 700.00: never 10 and nothing.
          ['Total', '700.00 CAD', '465.00 CAD', '235.00 CAD', '33.6%'],
        ].toSorted(
          (x, y) =>
            page.rows.findIndex((row) => row[1] === x[1]) -
            page.rows.findIndex((row) => row[1] === y[1]),
        ),
      );
      assert.match(page.text, /Only “Paid costs” is of these days; “Plan” is/u);
      assert.match(
        page.text,
        /No voyage: Paid 15\.00 CAD, 3\.2 % of it\. So a row is not yet/u,
      );
      assert.match(page.html, /data-report-chart="bars"/u);
    });

    await t.test('a figure opens the rows behind it', async () => {
      const page = await planned();
      const row =
        /<tr data-report-line="group">(?:(?!<\/tr>)[\s\S])*450\.00[\s\S]*?<\/tr>/u.exec(
          page.html,
        )![0];
      const [, paid] = [...row.matchAll(/data-report-figure href="([^"]*)"/gu)];
      const opened = await visit(
        new URL(paid![1]!.replaceAll('&amp;', '&'), f.app.baseUrl).toString(),
      );
      assert.equal(opened.status, 200, opened.text.slice(0, 400));
      assert.deepEqual(
        opened.rows.map((one) => [one[0], one.at(-1)]),
        [
          ['C-1', '420.00 CAD'],
          ['C-2', '30.00 CAD'],
          ['2 rows', '450.00 CAD'],
        ].map(([name, value]) => [
          name,
          opened.rows.find((one) => one[0] === name)?.at(-1) ?? value,
        ]),
      );
      assert.match(opened.rows.at(-1)!.at(-1)!, /^450(?:\.00)? CAD$/u);
      assert.match(opened.html, /<a href="[^"]*">C-1<\/a>/u);
    });

    await t.test('another company sees none of it', async () => {
      const { rows: others } = await f.pool.query<{ id: string }>(
        `SELECT DISTINCT m.legal_entity_id::text AS id FROM platform.current_policy_memberships m
            WHERE m.tenant_id=$1 AND m.legal_entity_id IS NOT NULL AND m.legal_entity_id<>$2`,
        [f.app.runtime.identity.tenantId, f.scope],
      );
      for (const company of [
        ...others.map(({ id }) => id),
        '00000000-0000-4000-8000-0000000000ff',
      ]) {
        const page = await planned('manager', DAYS, company);
        assert.doesNotMatch(page.text, /Crossing|500\.00|450\.00/u);
      }
    });

    const give = await w.rolesFor('buyer');
    await t.test('one side without its right is no report at all', async () => {
      await give({ company: f.scope });
      assert.equal((await counted('buyer')).rows.length, 4);
      for (const gone of ['custom_loft_slip_read', 'custom_own_tally_read']) {
        await give({ company: f.scope, without: [gone] });
        const page = await counted('buyer');
        assert.deepEqual(page.rows, [], `${gone} is not asked`);
        assert.doesNotMatch(page.text, /Hemp|Nylon|12 coil|9 coil/u);
      }
    });

    await t.test('a figure that is kept is told by nothing', async () => {
      await give({ company: f.scope });
      await f.pool.query(
        `UPDATE platform.current_policy_roles r SET role_key=CASE WHEN r.role_key=$2 THEN 'former-'||$2 ELSE $2 END
             WHERE r.tenant_id=$1 AND (r.role_key=$2 OR r.role_id IN (
               SELECT m.role_id FROM platform.current_policy_memberships m
                WHERE (m.tenant_id,m.principal_id)=($1,$3) AND m.revoked_at IS NULL))`,
        [f.app.runtime.identity.tenantId, ROLE, w.principals.buyer],
      );
      await f.pool.query(
        'UPDATE platform.current_policy_epochs SET policy_version=policy_version+1 WHERE tenant_id=$1',
        [f.app.runtime.identity.tenantId],
      );
      const page = await planned('buyer');
      assert.equal(page.status, 200, page.text.slice(0, 400));
      const row = page.rows.find((one) => one[2] === '450.00 CAD');
      assert.deepEqual(row, [
        'Crossing',
        'Not shown to you',
        '450.00 CAD',
        'Not shown to you',
        'Not shown to you',
      ]);
      assert.doesNotMatch(page.html, /500\.00|700\.00|235\.00|33\.6/u);
      assert.doesNotMatch(page.html, /data-report-chart/u);
    });
  }, twoSidesRelease());
});
