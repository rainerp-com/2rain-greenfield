// postgres-suite: postgres-539 (estimate 36 s)
/**
 * BOOKS-READ-1: a row that came or went between two parts of an answer moves the
 * rest, so one would be left out or given twice; one that changed was told as it
 * is no more. Every read that goes on by a mark
 * holds the rows before it and begins again; a change behind them stops nothing.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { person, type Bag } from '../helpers/books-ask-world.js';
import {
  barge,
  BARGES,
  fillHarbour,
  withBargeReport,
} from '../helpers/books-read-world.js';
import { LINEAGE_INSTALL_VOLUME } from '../helpers/postgres.js';
import { withResultMarks } from '../helpers/result-marks-world.js';

test(
  'rows that came or went between two parts are never lost',
  { timeout: 600_000 },
  async (t) => {
    await withResultMarks(
      'books-read-moved',
      'bill',
      async (w) => {
        const company = await w.company();
        const { ids } = await fillHarbour(w, company, {
          barges: 90,
          crates: 0,
        });
        const { session, query } = person(w, company);
        const report = /- (\S+) "Barges by berth"/u.exec(
          await session.businessMap(),
        )?.[1];
        assert.ok(report, 'the report is not on the map');
        const LIMIT = 20;
        const reads: readonly (readonly [
          name: string,
          queryId: string,
          words: Bag,
        ])[] = [
          ['a list', BARGES, {}],
          ['the rows of a source', BARGES, { rows: true }],
          ['a source, added up', BARGES, { by: ['name'] }],
          ['a report over a list', report, {}],
          [
            'a search',
            'northstar.app:query.custom_barge_search',
            { text: 'Barge' },
          ],
        ];
        const rowsOf = ({ records, rows }: Bag): readonly Bag[] =>
          records ?? rows;
        const revisions = new Map<string, number>();
        const change = async (operation: string, name: string, patch?: Bag) => {
          const recordId = ids.get(name)!;
          assert.ok(recordId, `no barge ${name}`);
          const done = await w.world.invoke(`custom_barge_${operation}`, {
            recordId,
            expectedRevision: revisions.get(name) ?? 1,
            ...(patch && { patch }),
          });
          revisions.set(name, (revisions.get(name) ?? 1) + 1);
          assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
        };
        /** Which barge a row is of; a row of the report is of a berth. */
        const bargeOf = (row: Bag): string => {
          const name = String(
            row.values?.[barge('name')] ?? row.Name ?? row.row,
          );
          return name.replace(
            /^berth (\d+)$/iu,
            (_, n) => `Barge ${String(Number(n) || 60)}`,
          );
        };
        for (const [name, queryId, words] of reads)
          await t.test(name, async () => {
            const first = await query(queryId, words, { limit: LIMIT });
            const given = rowsOf(first);
            assert.ok(given?.length, JSON.stringify(first));
            const behind = await query(queryId, words, {
              limit: LIMIT,
              cursor: first.nextCursor,
            });
            const goesOn = async () => {
              const { content } = await session.call('erp_query', {
                queryId,
                arguments: words,
                limit: LIMIT,
                cursor: first.nextCursor,
              });
              return content as Bag;
            };
            // Behind the mark: what is read is the list as it is now.
            const later = bargeOf(rowsOf(behind).at(-1)!);
            await change('archive', later);
            const after = await goesOn();
            assert.equal(after.outcome, 'exact', JSON.stringify(after));
            await change('restore', later);
            // Before it: one that went, and one that came.
            const before = bargeOf(given[0]!);
            await change('archive', before);
            assert.match(
              JSON.stringify(await goesOn()),
              /Begin again without a cursor/u,
            );
            const short = await query(queryId, words, { limit: LIMIT });
            await change('restore', before);
            const { content } = await session.call('erp_query', {
              queryId,
              arguments: words,
              limit: LIMIT,
              cursor: short.nextCursor,
            });
            assert.match(
              JSON.stringify(content),
              /Begin again without a cursor/u,
            );
            // And one that is still there, but is another now.
            const still = await query(queryId, words, { limit: LIMIT });
            const goesOnFrom = async () =>
              (
                await session.call('erp_query', {
                  queryId,
                  arguments: words,
                  limit: LIMIT,
                  cursor: still.nextCursor,
                })
              ).content as Bag;
            assert.equal((await goesOnFrom()).outcome, 'exact');
            const at = before.replace('Barge ', '');
            await change('update', before, {
              [barge('name')]: `Barge ${at} again`,
              [barge('berth')]: `Berth ${at} again`,
            });
            assert.match(
              JSON.stringify(await goesOnFrom()),
              /Begin again without a cursor/u,
            );
            await change('update', before, {
              [barge('name')]: before,
              [barge('berth')]: `Berth ${String(Number(at) % 60)}`,
            });
          });
      },
      false,
      LINEAGE_INSTALL_VOLUME,
      withBargeReport,
    );
  },
);
