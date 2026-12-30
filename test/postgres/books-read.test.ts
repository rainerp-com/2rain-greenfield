// postgres-suite: postgres-865 (estimate 90 s)
/**
 * BOOKS-READ-1: what the assistant reads is whole. A made-up type with 300 wide
 * records, one of them with 500 lines: read in pages of any size, each comes
 * exactly once; an answer says which part it is; what cannot be gone on with is
 * refused. The books are read in `books-read-report.test.ts`.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { person, withoutRight, type Bag } from '../helpers/books-ask-world.js';
import {
  barge,
  BARGES,
  BOUND_FOR,
  CRATES,
  fillHarbour,
  HARBOUR_LINK,
  HARBOUR_READ,
  LINE_LINK,
  toTheEnd,
  withBargeReport,
} from '../helpers/books-read-world.js';
import { LINEAGE_INSTALL_VOLUME } from '../helpers/postgres.js';
import { withResultMarks } from '../helpers/result-marks-world.js';

const NS = 'northstar.app';
const HARBOUR_NAME = `${NS}:field.custom_harbour_name`;
const LEDGER = `${NS}:query.bookkeeping_gl_detail`;

test(
  'the assistant reads all of it, or knows that it did not',
  { timeout: 600_000 },
  async (t) => {
    await withResultMarks(
      'books-read',
      'bill',
      async (w) => {
        const company = await w.company();
        const other = await w.company();
        const { harbours, ids, first } = await fillHarbour(w, company, {
          barges: 300,
          crates: 500,
        });
        const { session, query } = person(w, company);
        const refused = async (
          queryId: string,
          input: Bag,
        ): Promise<string> => {
          const { content, isError } = await session.call('erp_query', {
            queryId,
            ...input,
          });
          assert.equal(isError, true, JSON.stringify(content));
          return String((content as Bag).error);
        };

        await t.test('a list in pages of any size', async () => {
          for (const limit of [undefined, 1, 7, 13, 50, 100]) {
            const parts = await toTheEnd(
              (more) => query(BARGES, {}, more),
              limit,
            );
            const seen = parts.flatMap(({ records }) =>
              (records as Bag[]).map(({ recordId }) => String(recordId)),
            );
            assert.equal(seen.length, 300, `limit ${String(limit)}`);
            assert.deepEqual(new Set(seen), new Set(ids.values()));
            // Each says where it stands, and the next begins right behind it.
            let before = 0;
            for (const { given, records } of parts) {
              assert.equal(
                given,
                `${String(before + 1)} to ${String(before + records.length)} of 300`,
              );
              before += records.length;
            }
          }
        });

        await t.test('the lines of one record', async () => {
          const parent = { relationId: LINE_LINK, recordId: first };
          for (const limit of [undefined, 33, 100]) {
            const parts = await toTheEnd(
              (more) => query(CRATES, { parent }, more),
              limit,
            );
            const marks = parts.flatMap(({ records }) =>
              (records as Bag[]).map(
                ({ values }) =>
                  values[`${NS}:field.custom_barge_lines_mark`] as string,
              ),
            );
            assert.equal(marks.length, 500);
            assert.equal(new Set(marks).size, 500);
          }
          const [part] = await toTheEnd((more) =>
            query(CRATES, { parent }, more),
          );
          // The lines on a record show their links by name too.
          assert.deepEqual(part!.records[0].links[BOUND_FOR], {
            [HARBOUR_NAME]: 'Fernmouth',
            recordId: harbours.Fernmouth,
          });
        });

        await t.test('a row that is too wide alone is refused', async () => {
          const { session: small } = person(w, company, {
            maximumResultCharacters: 1_200,
          });
          const { content, isError } = await small.call('erp_query', {
            queryId: BARGES,
          });
          assert.equal(isError, true);
          assert.match(
            JSON.stringify(content),
            /too much for one answer, so nothing of it is given.*"selection\\".*The largest: .*remark_/u,
          );
          const parts = await toTheEnd(async (more) => {
            const answer = await small.call('erp_query', {
              queryId: BARGES,
              selection: ['name'],
              ...more,
            });
            assert.equal(answer.isError, false, JSON.stringify(answer.content));
            return answer.content as Bag;
          });
          assert.equal(
            parts.reduce((sum, { records }) => sum + records.length, 0),
            300,
          );
          assert.deepEqual(Object.keys(parts[0]!.records[0].values), [
            barge('name'),
          ]);
        });

        await t.test('a search says how far it looks', async () => {
          const search = `${NS}:query.custom_barge_search`;
          const parts = await toTheEnd((more) =>
            query(search, { text: 'Barge' }, more),
          );
          const seen = parts.flatMap(({ records }) =>
            (records as Bag[]).map(({ recordId }) => recordId as string),
          );
          assert.equal(new Set(seen).size, seen.length);
          // 300 are called so; it says that it did not look at all of them.
          assert.equal(seen.length, 100);
          assert.match(
            parts[0]!.given,
            /^1 to \d+ of at least 100, there may be more$/u,
          );
          assert.match(parts[0]!.narrow, /Use more words/u);
        });

        await t.test('a mark that is not of this question', async () => {
          const { nextCursor } = await query(BARGES);
          assert.match(
            await refused(CRATES, { cursor: nextCursor }),
            /cursor is of another question/u,
          );
          for (const queryId of [LEDGER, `${NS}:query.custom_barge_search`])
            assert.match(
              await refused(queryId, {
                cursor: 'x',
                arguments: { text: 'Barge' },
              }),
              /cursor cannot be used here/u,
            );
        });

        await t.test('a word that is not known gives nothing', async () => {
          for (const input of [
            { arguments: { from_day: '2025-05-01' } },
            { period: '2025-05' },
          ])
            assert.match(
              await refused(BARGES, input),
              /does not know .*, so nothing is given A right example: \{"queryId"/u,
            );
        });

        await t.test('a word of a row is told where it stood', async () => {
          assert.deepEqual(
            [...session.used()].filter((id) => id.includes('harbour')),
            [`${NS}:query.custom_harbour_list`],
          );
        });

        await t.test('whose it is, as far as they may see it', async () => {
          const one = await query(BARGES, { search: 'Barge 17' });
          assert.deepEqual(one.records[0].links, {
            [HARBOUR_LINK]: {
              [HARBOUR_NAME]: 'Slatequay',
              recordId: harbours.Slatequay,
            },
          });
          assert.equal(one.keptBack, undefined);
          await withoutRight(w)(HARBOUR_READ, async () => {
            const parts = await toTheEnd((more) => query(BARGES, {}, more));
            const text = JSON.stringify(parts);
            assert.doesNotMatch(text, /Slatequay|Fernmouth/u);
            for (const id of Object.values(harbours))
              assert.ok(!text.includes(id), 'the ID of a kept record is told');
            assert.equal(
              parts.reduce((sum, { records }) => sum + records.length, 0),
              300,
            );
            assert.deepEqual(parts[0]!.keptBack.what, [HARBOUR_LINK]);
          });
          // Another company finds none of them, by no name.
          const there = await person(w, other).query(BARGES);
          assert.equal(there.outcome, 'not-found');
          assert.deepEqual(there.records, []);
        });

        await t.test(
          'rows that came or went between two parts are never lost: it begins again',
          async () => {
            const found = /- (\S+) "Barges by name"/u.exec(
              await session.businessMap(),
            );
            assert.ok(found, 'the report is not on the map');
            const report = found[1]!;
            const asked: readonly (readonly [string, string, Bag])[] = [
              ['a list', BARGES, {}],
              ['the rows of a source', BARGES, { rows: true }],
              ['a source, added up', BARGES, { by: ['name'] }],
              ['a report over a list', report, {}],
              [
                'a search',
                `${NS}:query.custom_barge_search`,
                { text: 'Barge' },
              ],
            ];
            const change = async (work: () => Promise<unknown>) => {
              const marks = await Promise.all(
                asked.map(async ([, queryId, args]) => {
                  const { nextCursor } = await query(queryId, args, {
                    limit: 20,
                  });
                  // Nothing moved: it goes on.
                  const next = await query(queryId, args, {
                    limit: 20,
                    cursor: nextCursor,
                  });
                  assert.ok(next.outcome === 'exact', JSON.stringify(next));
                  return nextCursor as string;
                }),
              );
              const seen = await Promise.all(
                asked.map(async ([, queryId, args]) =>
                  JSON.stringify(await query(queryId, args, { limit: 20 })),
                ),
              );
              await work();
              for (const [i, [name, queryId, args]] of asked.entries()) {
                // A change behind what was given moves nothing before it.
                const now = JSON.stringify(
                  await query(queryId, args, { limit: 20 }),
                );
                const first = (text: string) =>
                  JSON.stringify(
                    JSON.parse(text).records ?? JSON.parse(text).rows,
                  );
                if (first(now) === first(seen[i]!)) continue;
                moved.add(name);
                const { content } = await session.call('erp_query', {
                  queryId,
                  arguments: args,
                  limit: 20,
                  cursor: marks[i],
                });
                assert.match(
                  JSON.stringify(content),
                  /Begin again without a cursor/u,
                  name,
                );
              }
            };
            const moved = new Set<string>();
            // One of the first twenty of each is taken away.
            const [listed] = (await query(BARGES)).records as Bag[];
            const gone = new Set([listed!.recordId as string]);
            for (const [, queryId, args] of asked.slice(1)) {
              const { records, rows } = await query(queryId, args);
              const name =
                records?.[0].values[barge('name')] ??
                rows?.[0].Name ??
                rows?.[0].row;
              const id = ids.get(String(name));
              assert.ok(id, `no barge ${String(name)}`);
              gone.add(id);
            }
            await change(() =>
              Promise.all(
                [...gone].map((recordId) =>
                  w.world.invoke('custom_barge_archive', {
                    recordId,
                    expectedRevision: 1,
                  }),
                ),
              ),
            );
            assert.deepEqual(
              [...moved],
              asked.map(([name]) => name),
            );
          },
        );
      },
      false,
      LINEAGE_INSTALL_VOLUME,
      withBargeReport,
    );
  },
);
