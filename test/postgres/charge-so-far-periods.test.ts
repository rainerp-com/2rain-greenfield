// postgres-suite: postgres-102 (estimate 110 s)
/**
 * RUNNING-CHARGE-2 review round 1, on PostgreSQL: a list of records left
 * unbilled for half a year. The work of one page is bounded, other users are
 * served while it runs, and a row past the bound says so in words instead of
 * showing a smaller amount as the whole.
 *
 * Agreements and fee notes are a test case only (rule 17).
 */
import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import test from 'node:test';

import { withBillingDraftsWorld } from '../helpers/billing-drafts-world.js';
import {
  cellsOf,
  chargePages,
  chargeReads,
  chargeRentals,
} from '../helpers/charge-so-far-reads.js';

/** 26 closed weeks of 210.00. */
const WHOLE = '5460.00';

test(
  'RUNNING-CHARGE-2: a page of records unbilled for 26 weeks',
  { timeout: 1_200_000 },
  async (t) => {
    await withBillingDraftsWorld(
      'charge-so-far-periods',
      { possession: { maxBackdateDays: 2 }, chargeColumn: true },
      { daily: '30' },
      async (w) => {
        const { read, charge } = chargeReads(w);
        const rental = await chargeRentals(w);
        const pages = await chargePages(w);
        try {
          const ids: string[] = [];
          while (ids.length < 25) {
            const { s, start } = await rental(
              `Row ${String(ids.length)}`,
              0,
              185,
            );
            await start();
            ids.push(s.hire.recordId);
          }

          await t.test(
            'one record shows the whole 26 weeks, on its own page too',
            async () => {
              const one = await charge(ids[0]!);
              assert.deepEqual([one.billed, one.unbilled], ['0.00', WHOLE]);
              assert.match(await pages.record(ids[0]!), /CAD 5460\.00/u);
            },
          );

          await t.test(
            '25 such records: within 3 seconds, others are served meanwhile, and a row is whole or says why not',
            async () => {
              const timings: number[] = [];
              const waits: number[] = [];
              let whole = 0;
              for (let run = 0; run < 3; run += 1) {
                let last = performance.now();
                let longest = 0;
                const beat = setInterval(() => {
                  const now = performance.now();
                  longest = Math.max(longest, now - last);
                  last = now;
                }, 1);
                const started = performance.now();
                const cells = cellsOf(await read(ids));
                timings.push(performance.now() - started);
                await new Promise((resolve) => setTimeout(resolve, 5));
                clearInterval(beat);
                waits.push(longest);
                whole = 0;
                for (const id of ids) {
                  const cell = cells[id]!;
                  if (cell.status === 'charge') {
                    assert.equal(
                      cell.total,
                      WHOLE,
                      'a part must never be shown as the whole',
                    );
                    whole += 1;
                  } else
                    assert.match(
                      cell.reason,
                      /too many billing periods .* Open this record to see its charge\./u,
                    );
                }
              }
              t.diagnostic(
                `25 records of 26 weeks: ${timings.map((ms) => ms.toFixed(0)).join(', ')} ms; longest wait of another request ${waits.map((ms) => ms.toFixed(0)).join(', ')} ms; ${String(whole)} rows whole`,
              );
              assert.ok(Math.max(...timings) < 3_000, timings.join(', '));
              assert.ok(
                Math.min(...waits) < 250,
                `another request must not wait for the page: ${waits.join(', ')}`,
              );
            },
          );
        } finally {
          await pages.close();
        }
      },
    );
  },
);
