// postgres-suite: postgres-899 (estimate 90 s)
/**
 * EXPLAIN-1 on PostgreSQL, on record types made up for it and without money: a
 * cider house, litres by cellar in June beside May. Made on the form of
 * Customize, which proposes by itself what a line is taken apart by.
 *
 *   North   May 1200.00   June 1960.74   +760.74   63.4 %
 *     Weir +650.50, Moss +210.25, the rest (Tarn, Fell) -100.01
 *   South   May  500.00   June  540.00    +40.00   within the limit
 *   Hill    nothing in May, June 150.00, brought by nobody that is named
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { reportQueryId } from '../../packages/canonical-model/src/declared-report.js';
import { OperationsAgentSession } from '../../packages/operations-agent/src/index.js';
import { withHistoryWorld } from '../helpers/change-history-world.js';
import {
  reportRows,
  sourceReportUrl,
} from '../helpers/source-report-designs.js';
import { withoutTags } from '../helpers/visible-text.js';
import {
  CARRIED,
  list,
  PRESSED,
  ROLE,
  whatChangedRelease,
} from '../helpers/what-changed-design.js';

const JUNE = { from: '2027-06-01', through: '2027-06-30' };

test('what changed, on a page', { timeout: 600_000 }, async (t) => {
  await withHistoryWorld(async (w) => {
    const { f } = w;
    const add = async (type: string, values: object, links: object = {}) =>
      (await w.add(`custom_${type}`, values, links)).recordId;
    const visit = async (
      report: typeof PRESSED,
      actor = 'manager',
      company: string = f.scope,
      more: Record<string, string> = {},
    ) => {
      const url = sourceReportUrl(
        f.app.baseUrl,
        report,
        list('pressing'),
        company,
        { ...JUNE, ...more },
      );
      const response = await fetch(url, {
        headers: { cookie: `northstar-demo-actor=${actor}` },
      });
      const html = await response.text();
      const main = /<main[\s\S]*<\/main>/u.exec(html)?.[0] ?? html;
      const said =
        /<section data-what-changed>[\s\S]*?<\/section>/u.exec(main)?.[0] ?? '';
      return {
        status: response.status,
        html: main,
        rows: reportRows(main),
        text: withoutTags(main),
        said,
        /** Each line over its limit, with what stands under it. */
        lines: [
          ...said.matchAll(
            /<h4>([\s\S]*?)<\/h4>([\s\S]*?)(?=<li id=|<\/section>)/gu,
          ),
        ].map(([, name, why]) => [
          withoutTags(name!),
          ...[...why!.matchAll(/<(?:p|li)>([\s\S]*?)<\/(?:p|li)>/gu)].map(
            ([, one]) => withoutTags(one!),
          ),
        ]),
      };
    };
    const orchards = new Map<string, string>();
    for (const name of ['Weir', 'Moss', 'Tarn', 'Fell'])
      orchards.set(name, await add('orchard', { name }));
    let n = 0;
    const press = async (
      cellar: string,
      day: string,
      litres: string,
      by: string | null,
      apple: string,
    ) =>
      add(
        'pressing',
        { name: `P-${String((n += 1))}`, cellar, day, litres, apple },
        by ? { orchard: orchards.get(by)! } : {},
      );
    await press('North', '2027-05-04', '1100', 'Weir', 'Russet');
    await press('North', '2027-06-04', '1700.5', 'Weir', 'Russet');
    await press('North', '2027-06-20', '50', 'Weir', 'Foxwhelp');
    await press('North', '2027-06-07', '210.25', 'Moss', 'Russet');
    await press('North', '2027-05-09', '60', 'Tarn', 'Foxwhelp');
    await press('North', '2027-05-10', '40', 'Fell', 'Foxwhelp');
    await press('North', '2027-06-30', '-0.01', 'Fell', 'Foxwhelp');
    await press('South', '2027-05-04', '500', 'Weir', 'Russet');
    await press('South', '2027-06-04', '540', 'Weir', 'Russet');
    await press('Hill', '2027-06-04', '150', null, 'Quince');
    // Of neither month.
    await press('North', '2027-07-01', '9000', 'Moss', 'Russet');
    for (const [where, fruit, litres] of [
      ['North', 'RUSSET', '1710.75'],
      ['North', 'Foxwhelp', '49.99'],
      ['Hill', 'Quince', '148'],
      ['South', 'Russet', '540'],
    ] as const)
      await add('carrier_slip', {
        name: `S-${where}-${fruit}`,
        where,
        day: '2027-06-15',
        fruit,
        litres,
      });

    await t.test('each line over the limit, to the last drop', async () => {
      const page = await visit(PRESSED);
      assert.equal(page.status, 200, page.text.slice(0, 500));
      assert.deepEqual(page.rows, [
        ['Hill Over the limit', '150 l', ''],
        ['North Over the limit', '1,960.74 l', '1,200 l'],
        ['South', '540 l', '500 l'],
        ['Total', '2,650.74 l', '1,700 l'],
      ]);
      assert.deepEqual(page.lines, [
        [
          // One pressing, of no orchard: nothing it could be taken apart by.
          'Hill, Pressed: 150 l more, no percent, because the other column comes to 0',
          'Nothing here says why.',
        ],
        [
          'North, Pressed: 760.74 l more, 63.4 %',
          'By Orchard, the record:',
          'Weir: 650.50 more (1,100.00 to 1,750.50)',
          'Moss: 210.25 more (0.00 to 210.25)',
          'The rest, 2 of them: 100.01 less',
        ],
      ]);
      // The mark in the table leads to it, and an orchard to its page.
      const [, to] = /data-over-limit href="#([^"]+)"/u.exec(page.html)!;
      assert.ok(page.html.includes(`<li id="${to!}"`));
      assert.match(page.said, /<a href="[^"]+">Weir<\/a>/u);
    });

    await t.test('the changes on a page of their own', async () => {
      const whole = await visit(PRESSED);
      const alone = await visit(PRESSED, 'manager', f.scope, {
        changed: 'alone',
      });
      assert.equal(alone.status, 200, alone.text.slice(0, 400));
      assert.deepEqual(alone.lines, whole.lines);
      assert.deepEqual(alone.rows, [], 'the report stands on its own page');
      assert.match(alone.html, /Back to the report/u);
      // Of two lists nothing is won by it, so it is no question there.
      assert.equal(
        (await visit(CARRIED, 'manager', f.scope, { changed: 'alone' })).rows
          .length > 0,
        true,
      );
    });

    await t.test('the file holds the figures alone', async () => {
      const page = await visit(PRESSED);
      const href = /href="([^"]*export=csv[^"]*)"/u.exec(page.html)![1]!;
      const response = await fetch(
        new URL(href.replaceAll('&amp;', '&'), f.app.baseUrl),
        { headers: { cookie: 'northstar-demo-actor=manager' } },
      );
      const csv = await response.text();
      assert.equal(response.status, 200, csv.slice(0, 300));
      assert.match(csv, /"North","1960\.74","l"/u);
      assert.doesNotMatch(csv, /Weir|limit/u);
    });

    await t.test('two lists beside each other', async () => {
      const page = await visit(CARRIED);
      assert.equal(page.status, 200, page.text.slice(0, 500));
      // 1960.74 less 1760.74: 200.00, over 100 and over 10 percent.
      assert.deepEqual(page.lines, [
        [
          'North, Pressed: 200.00 l more, 11.4 %',
          'By Apple:',
          'Russet: 200.00 more (1,710.75 to 1,910.75)',
        ],
      ]);
    });

    await t.test('the assistant tells the same figures', async () => {
      const session = (actor: string) =>
        new OperationsAgentSession({
          runtime: f.app.runtime,
          personHeaders: { cookie: `northstar-demo-actor=${actor}` },
          companyId: f.scope,
          approve: () => Promise.resolve(false),
          immediateEdits: [],
        });
      const ask = async (
        report: typeof PRESSED,
        more: Record<string, unknown> = {},
      ) =>
        JSON.parse(
          JSON.stringify(
            (
              await session('manager').call('erp_query', {
                queryId: reportQueryId(String(report.reportId)),
                arguments: { ...JUNE, ...more },
              } as never)
            ).content,
          ),
        ) as {
          readonly outcome: string;
          readonly reason: string;
          readonly rows: readonly unknown[];
          readonly whatChanged: {
            readonly lines: readonly {
              readonly change: string;
              readonly causes: readonly { readonly cause: string }[];
            }[];
          };
        };
      const told = await ask(PRESSED);
      assert.equal(told.outcome, 'exact', JSON.stringify(told, null, 1));
      assert.deepEqual(told.whatChanged.lines[1], {
        row: 'North',
        figure: 'Pressed',
        change: '760.74 l',
        percent: '63.4 %',
        by: ['Orchard, the record'],
        causes: [
          {
            cause: 'Weir',
            change: '650.50 l',
            before: '1100.00 l',
            now: '1750.50 l',
          },
          {
            cause: 'Moss',
            change: '210.25 l',
            before: '0.00 l',
            now: '210.25 l',
          },
        ],
        theRest: { causes: 2, change: '-100.01 l' },
      });
      // Beside other days than the report's own, and not where it asks another
      // question than the report does.
      const other = await ask(PRESSED, {
        compare: { from: '2027-07-01', through: '2027-07-31' },
      });
      assert.equal(other.whatChanged.lines[1]!.change, '-7039.26 l');
      assert.equal(
        (await ask(PRESSED, { by: ['Apple'] })).whatChanged,
        undefined,
      );

      const two = await ask(CARRIED);
      assert.equal(two.outcome, 'exact', JSON.stringify(two, null, 1));
      assert.deepEqual(two.rows[1], {
        row: 'North',
        figures: {
          Pressed: '1960.74 l',
          Carried: '1760.74 l',
          Difference: '200 l',
        },
      });
      assert.equal(two.whatChanged.lines[0]!.causes[0]!.cause, 'Russet');
      // BATCH-298: in parts it goes on by the one kind of mark there is, and in the
      // end nothing is missing and nothing stands there twice.
      const parts: unknown[] = [];
      let cursor: string | undefined;
      do {
        const part = JSON.parse(
          JSON.stringify(
            (
              await session('manager').call('erp_query', {
                queryId: reportQueryId(String(CARRIED.reportId)),
                arguments: JUNE,
                limit: 1,
                ...(cursor && { cursor }),
              } as never)
            ).content,
          ),
        ) as { outcome: string; rows: unknown[]; nextCursor?: string };
        assert.equal(
          part.outcome,
          'exact',
          `two lists do not go on after the first part: ${JSON.stringify(part)}`,
        );
        parts.push(...part.rows);
        cursor = part.nextCursor;
      } while (cursor && parts.length < 100);
      assert.ok(two.rows.length > 1);
      assert.deepEqual(parts, two.rows);
      // "How do you know": what it was worked out from names both lists, so
      // whoever lost the right to one of them is not told the old figure.
      const { rows: kept } = await f.pool.query<{ body: string }>(
        `SELECT body::text FROM platform.agent_trail_contents WHERE body::text LIKE '%The carrier%'`,
      );
      assert.ok(kept.length > 0, 'the answer has no proof');
      for (const { body } of kept)
        for (const local of ['pressing', 'carrier_slip', 'orchard'])
          assert.match(
            body,
            new RegExp(`custom_${local}_list`, 'u'),
            'a list that a figure rests on is missing from its proof',
          );
      const no = await ask(CARRIED, { by: ['Apple'] });
      assert.equal(no.outcome, 'refused');
      assert.match(no.reason, /sets two lists beside each other/u);
    });

    await t.test('another company has none of it', async () => {
      const { rows: others } = await f.pool.query<{ id: string }>(
        `SELECT DISTINCT m.legal_entity_id::text AS id FROM platform.current_policy_memberships m
            WHERE m.tenant_id=$1 AND m.legal_entity_id IS NOT NULL AND m.legal_entity_id<>$2`,
        [f.app.runtime.identity.tenantId, f.scope],
      );
      for (const company of [
        ...others.map(({ id }) => id),
        '00000000-0000-4000-8000-0000000000ff',
      ]) {
        const page = await visit(PRESSED, 'manager', company);
        assert.doesNotMatch(page.text, /Weir|Moss|760\.74|1960\.74/u);
      }
    });

    const give = await w.rolesFor('buyer');
    await t.test('a cause without its right is never told', async () => {
      await give({ company: f.scope });
      const all = await visit(PRESSED, 'buyer');
      assert.match(all.said, /Weir/u);
      await give({ company: f.scope, without: ['custom_orchard_read'] });
      const page = await visit(PRESSED, 'buyer');
      assert.equal(page.status, 200, page.text.slice(0, 400));
      assert.equal(page.rows.length, 4, 'the report itself is there');
      assert.doesNotMatch(page.html, /Weir|Moss|Tarn|Fell|Orchard, the/u);
      assert.match(
        page.said,
        /Not everything it could be taken apart by is shown to you/u,
      );
      const alone = await visit(PRESSED, 'buyer', f.scope, {
        changed: 'alone',
      });
      assert.deepEqual(alone.lines, page.lines);
      assert.doesNotMatch(alone.html, /Weir|Moss|Tarn|Fell|Orchard, the/u);
      // The next column to try is taken: the apple.
      const north = page.lines.find(([name]) => name!.startsWith('North'))!;
      assert.equal(north[1], 'By Apple:');
      assert.equal(north[2], 'Russet: 810.75 more (1,100.00 to 1,910.75)');
    });

    await t.test('nor one that is kept from a role', async () => {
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
      const page = await visit(CARRIED, 'buyer');
      assert.equal(page.status, 200, page.text.slice(0, 400));
      assert.deepEqual(page.lines, [
        [
          'North, Pressed: 200.00 l more, 11.4 %',
          'What it is taken apart by is not shown to you.',
        ],
      ]);
      assert.doesNotMatch(page.html, /Russet|RUSSET|Foxwhelp|Quince/u);
    });
  }, whatChangedRelease());
});
