// postgres-suite: postgres-242 (estimate 90 s)
/**
 * YEAR-SLIPS-1 on PostgreSQL: 2,000 records by twelve months and two figures,
 * 48,000 groups. The page of the report may say that this is too long to show;
 * its papers have no limit of the page. A word that changes between the first
 * and the last hundred records is still of one moment. The times are written
 * out for the record.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { withHistoryWorld } from '../helpers/change-history-world.js';
import { manyRows, tableOf } from '../helpers/many-rows.js';
import {
  madeBy,
  papersOf,
  papersWith,
  PAPERS_LIST,
  ROUNDS,
  wardenDesign,
  wardenRelease,
  YEAR,
} from '../helpers/row-papers-world.js';
import {
  sourceReportPatch,
  sourceReportUrl,
} from '../helpers/source-report-designs.js';
import {
  linkedColumnId,
  recordColumnId,
  recordSourceId,
} from '../../packages/canonical-model/src/record-sources.js';
import { readSourceView } from '../helpers/source-lists.js';
import { authoredWith, NS } from '../helpers/change-history-fixture.js';

const RECORDS = 2_000;
const design = wardenDesign({});
const LINK = `${NS}:relation.custom_round_warden`;
/** The same report without one warden, as the refusal of a long paper says. */
const without = sourceReportPatch(
  authoredWith(design.all),
  ROUNDS,
  { reads: recordSourceId(ROUNDS) },
  {
    label: 'Hours without one warden',
    'by0.column': recordColumnId(`${NS}:entity.custom_round`, [LINK]),
    'by1.column': `${NS}:field.custom_round_month`,
    'figure0.column': `${NS}:field.custom_round_hours`,
    'figure0.label': 'Hours',
    day: `${NS}:field.custom_round_day`,
    papersLayout: String(design.layout.templateId),
    'keep0.column': linkedColumnId([LINK], `${NS}:field.custom_warden_name`),
    'keep0.how': 'isNot',
    'keep0.answers': 'Warden 0001',
  },
);

test(
  '2,000 records by twelve months and two figures, without a limit of the page',
  { timeout: 900_000 },
  async (t) => {
    await withHistoryWorld(
      async (w) => {
        const { pool, scope, app } = w.f;
        const first = await w.add('custom_warden', { name: 'W', hut: 'H' });
        const round = await w.add(
          'custom_round',
          {
            name: 'R',
            day: '2026-01-15',
            month: 'MM',
            hours: '7.25',
            steps: '3.5',
          },
          { warden: first.recordId },
        );
        const wardens = await tableOf(pool, first.recordId);
        const rounds = await tableOf(pool, round.recordId);
        const at = (row: typeof wardens, value: unknown) =>
          Object.entries(row.row).find(([, one]) => one === value)![0];
        // One ID for each number, so that a round finds its warden.
        const id = (n: string) =>
          `('00000000-0000-4000-8000-'||lpad((${n})::text,12,'0'))::uuid`;
        await manyRows(pool, wardens, RECORDS, {
          record_id: id('n'),
          [at(wardens, 'W')]: "'Warden '||lpad(n::text,4,'0')",
          [at(wardens, 'H')]: "'Hut '||n",
        });
        await manyRows(pool, rounds, RECORDS * 12, {
          [at(rounds, first.recordId)]: id('(n-1)/12+1'),
          [at(rounds, 'MM')]: "lpad(((n-1)%12+1)::text,2,'0')",
        });
        const said: Record<string, string> = {};
        const timed = async <T>(name: string, work: () => Promise<T>) => {
          const started = performance.now();
          const done = await work();
          said[name] = `${((performance.now() - started) / 1000).toFixed(1)} s`;
          return done;
        };

        const page = await (
          await fetch(
            sourceReportUrl(app.baseUrl, design.report, ROUNDS, scope, YEAR),
            { headers: { cookie: 'northstar-demo-actor=manager' } },
          )
        ).text();
        assert.match(page, /There is too much to show at once/u);

        const papers = papersOf(w, design.report);
        const look = await timed('look', () => papers.look());
        // One more: the round the others were copied from.
        assert.deepEqual([look.papers, look.fresh], [RECORDS + 1, RECORDS + 1]);
        assert.deepEqual(
          look.total.map(({ value }) => value),
          ['174007.25', '84003.5'],
        );

        // Somebody writes into the last hundred while the first are read.
        let reads = 0;
        const late = papersOf(
          w,
          design.report,
          YEAR,
          scope,
          papersWith(madeBy(w), {
            invoke: async (queryId, read) => {
              if (
                queryId === `${NS}:query.custom_warden_list` &&
                (reads += 1) === 2
              ) {
                const client = await pool.connect();
                await client.query("SET session_replication_role='replica'");
                await client.query(
                  `UPDATE north_star_module."${wardens.name}" SET "${at(wardens, 'H')}"='Changed'`,
                );
                await client.query('RESET session_replication_role');
                client.release();
              }
              return read();
            },
          }),
        );
        assert.equal(
          (await late.look()).digest,
          look.digest,
          'some words were read before a change and some after it',
        );
        assert.ok(reads >= 20);
        await assert.rejects(papers.make(look), /Something changed/u);

        const now = await papers.look();
        assert.deepEqual(await timed('yes', () => papers.make(now)), {
          kind: 'made',
        });
        const { rows } = await pool.query<{ size: string; n: string }>(
          'SELECT sum(length(content::text)+length(figures::text))::text AS size,count(*)::text AS n FROM platform.report_papers',
        );
        said.kept = `${(Number(rows[0]!.size) / 1024 / 1024).toFixed(1)} MB in ${rows[0]!.n!} papers`;
        const listed = await timed('list', () =>
          w.as('manager', (view) =>
            readSourceView(
              app.runtime.queryGateway,
              view,
              PAPERS_LIST,
              'Newest',
              scope,
            ),
          ),
        );
        assert.equal(listed.total, 2 * (RECORDS + 1));
        const still = await timed('look again', () => papers.look());
        assert.equal(still.nothing, true);
        const { parts } = await papers.standing();
        assert.equal(parts.at(-1)!.last, RECORDS + 1);
        const { documentDeadline } =
          await import('../../packages/runtime/src/document-gateway.js');
        const bytes = await timed('one file', () =>
          w.as('manager', (view) =>
            madeBy(w).print(
              view,
              scope,
              parts[0]!.paperIds,
              documentDeadline(),
            ),
          ),
        );
        said.files = `${String(parts.length)} files, the first of ${String(parts[0]!.paperIds.length)} papers and ${String(Math.round(bytes.length / 1024))} KB`;

        // ---- papers of many lines: a line for each month nobody else has
        const { rows: days } = await pool.query<{ name: string }>(
          `SELECT column_name AS name FROM information_schema.columns
          WHERE table_schema='north_star_module' AND table_name=$1 AND data_type='date'`,
          [rounds.name],
        );
        assert.equal(days.length, 1);
        const dayColumn = days[0]!.name;
        const lines = (year: number, papersOfIt: number, each: number) =>
          manyRows(pool, rounds, papersOfIt * each, {
            [at(rounds, first.recordId)]: id(`(n-1)/${String(each)}+1`),
            [at(rounds, 'MM')]:
              `'BILL-'||lpad(((n-1)%${String(each)}+1)::text,4,'0')`,
            [dayColumn]: `'${String(year)}-03-01'::date`,
          });
        const of = (year: number) =>
          papersOf(w, design.report, {
            from: `${String(year)}-01-01`,
            through: `${String(year)}-12-31`,
          });
        await t.test(
          'a paper longer than any PDF is refused at the look, by name and lines',
          async () => {
            await lines(2024, 1, 800);
            await assert.rejects(
              of(2024).look(),
              /The paper of “Warden 0001” is longer than one that can be printed, which has at most 20 pages; it has 800 lines\. .*Nothing was made\./u,
              'a paper was offered that nobody can ever open',
            );
            // The way on that the refusal names: the others get theirs.
            await assert.rejects(of(2024).look(), /“Which rows count”/u);
            await manyRows(pool, rounds, 3, {
              [at(rounds, first.recordId)]: id('n+1'),
              [dayColumn]: "'2024-03-01'::date",
            });
            const others = await papersOf(w, without, {
              from: '2024-01-01',
              through: '2024-12-31',
            }).look();
            assert.equal(others.papers, 3);
          },
        );
        await t.test(
          'every file of 25 papers of 120 lines each opens',
          async () => {
            await lines(2025, 25, 120);
            const long = of(2025);
            const seen = await long.look();
            assert.equal(seen.papers, 25);
            assert.deepEqual(await long.make(seen), { kind: 'made' });
            const { parts: files, count } = await long.standing();
            assert.equal(count, 25);
            assert.equal(files.at(-1)!.last, 25);
            for (const { paperIds, first: from, last } of files) {
              const file = await w
                .as('manager', (view) =>
                  madeBy(w).print(view, scope, paperIds, documentDeadline()),
                )
                .catch((error: unknown) => {
                  assert.fail(
                    `the file of papers ${String(from)} to ${String(last)} does not open: ${String(error)}`,
                  );
                });
              assert.ok(file.length > 0);
            }
            said.long = `${String(files.length)} files for 25 papers of 120 lines`;
          },
        );
        t.diagnostic(JSON.stringify(said));
      },
      wardenRelease({ ...design, all: [...design.all, without] }),
    );
  },
);
