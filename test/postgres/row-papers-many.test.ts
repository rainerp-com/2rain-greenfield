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
import { sourceReportUrl } from '../helpers/source-report-designs.js';
import { readSourceView } from '../helpers/source-lists.js';
import { NS } from '../helpers/change-history-fixture.js';

const RECORDS = 2_000;
const design = wardenDesign({});

test(
  '2,000 records by twelve months and two figures, without a limit of the page',
  { timeout: 900_000 },
  async (t) => {
    await withHistoryWorld(async (w) => {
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
          madeBy(w).print(view, scope, parts[0]!.paperIds, documentDeadline()),
        ),
      );
      said.files = `${String(parts.length)} files, the first of ${String(parts[0]!.paperIds.length)} papers and ${String(Math.round(bytes.length / 1024))} KB`;
      t.diagnostic(JSON.stringify(said));
    }, wardenRelease(design));
  },
);
