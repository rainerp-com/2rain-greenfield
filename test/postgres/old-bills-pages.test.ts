// postgres-suite: postgres-643 (estimate 140 s)
/** ADOPT-JOIN-1, by the reader of ADOPT-4: what the page of old bills says without books, before the first day, on the last day before it, and after. */
import assert from 'node:assert/strict';
import test from 'node:test';
import { COMPANY } from '../agent/agent-world.js';
import { INVOICE, moveInWorld } from '../helpers/move-in-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

const BOOKS = /\b(?:books?|accounts?|journal|ledger|entry|entries)\b/iu;
const CONFIGURE = 'northstar.ledger:permission.books_configure';
const READS = 'northstar.ledger:permission.journal_read';
test('ADOPT-JOIN-1, old bills pages', { timeout: 560_000 }, (t) =>
  withEphemeralPostgres(
    'read-adopt-4-pages',
    async ({ connection, pool }) => {
      const w = await moveInWorld(
        connection as never,
        pool,
        'read-adopt-4-pages',
      );
      try {
        await w.party('C-01', 'Aspen');
        const day = async (n: number) =>
          (
            await pool.query<{ d: string }>(
              'SELECT (north_star_internal.business_day(tenant_id,environment_id,$1,clock_timestamp())+$2::int)::text AS d FROM platform.active_release_pointers LIMIT 1',
              [COMPANY, n],
            )
          ).rows[0]!.d;
        const start = (d: string) =>
          pool.query(
            'UPDATE platform.ledger_companies SET books_start=$1 WHERE company_id=$2',
            [d, COMPANY],
          );
        const HEAD = ['Customer', 'Number', 'Date', 'Due date', 'Amount left'];
        const bring = async (number: string, amount: string) => {
          const review = await w.read(
            INVOICE,
            [HEAD, ['Aspen', number, '2025-11-20', '2025-12-20', amount]],
            amount,
          );
          const done = await w.confirm(INVOICE, review);
          return [review.text, done.text, (await w.open(INVOICE)).text];
        };
        const clean = (s: string) =>
          s.replaceAll('Bring in as open when the books start', '');
        const quiet = (what: string, texts: readonly string[]) => {
          for (const s of texts) {
            const at = BOOKS.exec(clean(s));
            assert.equal(
              at && clean(s).slice(Math.max(0, at.index - 120), at.index + 80),
              null,
              what,
            );
          }
        };
        const soFar = (s: string) =>
          t.diagnostic(
            /Brought in so far.{0,420}/u.exec(s.replace(/\s+/gu, ' '))?.[0] ??
              s.slice(0, 500),
          );
        await t.test('without books', async () => {
          const s = await bring('R-1', '100.00');
          quiet('no books', s);
          assert.match(
            (await w.open(INVOICE)).text,
            /for bills of another program only/u,
            'a bill of today could come in as an old one',
          );
          soFar(s[2]!);
        });
        await t.test(
          'a first day months away, also for who does not set up',
          async () => {
            await w.books(COMPANY, await day(60));
            quiet('to come', await bring('R-2', '20.00'));
            await w.without(CONFIGURE, async () => {
              quiet('to come, others', await bring('R-3', '3.00'));
              quiet('owed', [(await w.owed()).text]);
            });
          },
        );
        await t.test('the last day before', async () => {
          await start(await day(1));
          const s = await bring('R-4', '4.00');
          soFar(s[2]!);
          // Of four old bills one has an entry; the three from before have none.
          const page = s[2]!.replace(/\s+/gu, ' ');
          assert.doesNotMatch(page, /needs the right to read the books/u);
          assert.match(
            page,
            /CAD 127\.00 is owed by customers in all, but the receivable account holds 4\.00/u,
          );
          const owed = (await w.owed()).text.replace(/\s+/gu, ' ');
          t.diagnostic(`owed: ${owed.slice(0, 500)}`);
          assert.match(owed, /Compared with the ledger/u);
          // Who may not read the journal is told nothing more than before.
          await w.without(READS, async () => {
            assert.match(
              (await w.open(INVOICE)).text,
              /needs the right to read the books/u,
            );
            quiet('owed, without the journal', [(await w.owed()).text]);
          });
          t.diagnostic(JSON.stringify(await w.net()));
        });
        await t.test('the first day has come', async () => {
          await start(await day(0));
          const s = await w.open(INVOICE);
          soFar(s.text);
          t.diagnostic(
            'owed: ' +
              (await w.owed()).text.replace(/\s+/gu, ' ').slice(0, 300),
          );
        });
      } finally {
        await w.close();
      }
    },
    LINEAGE_INSTALL_VOLUME,
  ),
);
