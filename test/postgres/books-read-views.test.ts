// postgres-suite: postgres-244 (estimate 46 s)
/**
 * BOOKS-READ-1: a view of a list gives the assistant the rows its page shows, also
 * where it goes by what is open, by a day before today or by a figure. Never more
 * records than the view, and what a filter would overrule is refused.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { person, type Bag, withoutRight } from '../helpers/books-ask-world.js';
import {
  PIER_LIST,
  PUNT_LIST,
  withViews,
} from '../helpers/books-read-views.js';
import { listAsker } from '../helpers/figure-lists-world.js';
import { LINEAGE_INSTALL_VOLUME } from '../helpers/postgres.js';
import { withResultMarks } from '../helpers/result-marks-world.js';

const NS = 'northstar.app';
const field = (local: string) => `${NS}:field.custom_${local}`;
const relation = (local: string) => `${NS}:relation.custom_${local}`;

test(
  'a view gives the rows its page shows',
  { timeout: 600_000 },
  async (t) => {
    await withResultMarks(
      'books-read-views',
      'bill',
      async (w) => {
        const company = await w.company();
        const make = async (
          local: string,
          values: Bag,
          relations: Bag = {},
        ) => {
          const recordId = randomUUID();
          const made = await w.world.invoke(`custom_${local}_create`, {
            recordId,
            legalEntityId: company,
            values: Object.fromEntries(
              Object.entries(values).map(([key, value]) => [
                field(`${local}_${key}`),
                value,
              ]),
            ),
            relations: Object.fromEntries(
              Object.entries(relations).map(([key, value]) => [
                relation(`${local}_${key}`),
                value,
              ]),
            ),
          });
          assert.equal(made.outcome, 'succeeded', JSON.stringify(made));
          return recordId;
        };
        const [near, far] = [
          await make('pier', { name: 'Near' }),
          await make('pier', { name: 'Far' }),
        ];
        // Landed whole, landed in part, not at all; late, on time, no day.
        for (const [name, due, weight, kind, landed, pier] of [
          ['Alder', '2020-01-01', '7', 'flat', '5', near],
          ['Birch', '2020-01-02', '4', 'deep', '2', near],
          ['Cedar', '2999-01-01', '6', 'flat', null, far],
          ['Damson', null, '1', 'deep', '5', far],
        ] as const) {
          const punt = await make(
            'punt',
            {
              name,
              weight,
              kind: `${NS}:option.custom_punt_kind_${kind}`,
              ...(due && { due }),
            },
            { pier },
          );
          const load = await make(
            'punt_lines',
            { line_number: '1', what: 'Slate', amount: '5' },
            { parent: punt },
          );
          if (landed)
            await make('landing', { name: 'Ashore', landed }, { load });
        }
        const { session, query } = person(w, company);
        const names = (records: readonly Bag[], local: string) =>
          records.map(({ values }) => values[field(`${local}_name`)]).sort();
        const onThePage = (surface: string, view: string) =>
          w.app.entry.run(
            { headers: { cookie: 'northstar-demo-actor=manager' } },
            async (pinned) =>
              (
                await listAsker(
                  w.app.queryGateway,
                  pinned as never,
                  company,
                )({ surface, view })
              ).records as unknown as readonly Bag[],
          );
        const idOf = async (local: string, label: string) => {
          const { content } = await session.call('erp_discover', {
            mode: 'contracts',
            canonicalIds: [`custom_${local}_list`],
          });
          const [contract] = (content as Bag).contracts as Bag[];
          return contract!.views.find((one: Bag) => one.label === label)
            .viewId as string;
        };
        for (const [surface, local, view, shown] of [
          [PUNT_LIST, 'punt', 'To land', ['Birch', 'Cedar']],
          [PUNT_LIST, 'punt', 'Overdue', ['Alder', 'Birch']],
          [PUNT_LIST, 'punt', 'Flat ones', ['Alder', 'Cedar']],
          [PIER_LIST, 'pier', 'Full piers', ['Near']],
        ] as const)
          await t.test(view, async () => {
            assert.deepEqual(
              names(await onThePage(surface, view), local),
              shown,
            );
            const answer = await query(`${NS}:query.custom_${local}_list`, {
              view: await idOf(local, view),
            });
            assert.deepEqual(names(answer.records, local), shown);
            // One at a time it is the same.
            const seen: Bag[] = [];
            let cursor: string | undefined;
            do {
              const part = await query(
                `${NS}:query.custom_${local}_list`,
                { view: await idOf(local, view) },
                { limit: 1, ...(cursor && { cursor }) },
              );
              seen.push(...part.records);
              cursor = part.nextCursor;
            } while (cursor);
            assert.deepEqual(names(seen, local), shown);
          });

        await t.test('a filter that the view overrules', async () => {
          const { content, isError } = await session.call('erp_query', {
            queryId: 'custom_punt_list',
            arguments: {
              view: await idOf('punt', 'Flat ones'),
              filters: [
                {
                  fieldId: 'kind',
                  value: `${NS}:option.custom_punt_kind_deep`,
                },
              ],
            },
          });
          assert.equal(isError, true, JSON.stringify(content));
          assert.match(JSON.stringify(content), /The view Flat ones fixes/u);
        });

        await t.test(
          'a view by what is kept from them is refused',
          async () => {
            const view = await idOf('pier', 'Full piers');
            await withoutRight(w)(
              `${NS}:permission.custom_punt_read`,
              async () => {
                const { content, isError } = await session.call('erp_query', {
                  queryId: 'custom_pier_list',
                  arguments: { view },
                });
                assert.equal(isError, true, JSON.stringify(content));
                assert.match(
                  JSON.stringify(content),
                  /goes by what this person may not see/u,
                );
              },
            );
          },
        );
      },
      false,
      LINEAGE_INSTALL_VOLUME,
      withViews,
    );
  },
);
