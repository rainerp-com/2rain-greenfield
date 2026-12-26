/**
 * WAITING-STOCK-1: how long a receipt takes, and the page of it, when 500 lines
 * wait for its item beside 20,000 old reservations; and the same receipt of an
 * item nobody waits for. In a throwaway database, in no suite:
 *
 *   node --import tsx test/performance/waiting-lines.ts
 *
 * The waiting lines are copies of one the product made, each with its record,
 * written with triggers off.
 */
import assert from 'node:assert/strict';
import console from 'node:console';
import { performance } from 'node:perf_hooks';
import process from 'node:process';
import { Pool } from 'pg';
import type { RequestRuntimeView } from '../../packages/runtime/src/request-runtime-view.js';
import { COMPANY } from '../agent/agent-world.js';
import {
  ARRIVAL,
  entity,
  field,
  JOB,
  relation,
  withOrderingFor,
  withWaits,
} from '../helpers/part-for-record-designs.js';
import { partForRecordWorld } from '../helpers/part-for-record-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { writableColumns } from '../helpers/unit-stock-world.js';
import { waitingSteps } from '../helpers/waiting-stock-steps.js';

const WAITING = 500;
const RESERVATIONS = 20_000;
const RUNS = 5;

const run = withEphemeralPostgres(
  'waiting-lines',
  async ({ connection, pool }) => {
    const w = await partForRecordWorld(
      withWaits(withOrderingFor()),
      'waiting-lines',
      connection,
      pool,
    );
    try {
      const { truck, bring, held } = waitingSteps(w);
      const [busy, quiet] = [await w.item('BUSY'), await w.item('QUIET')];
      const first = await w.job('First', [[busy, '3']], true);
      const old = await w.job('Old', [[quiet, '1']], true);
      await bring(quiet, '1');
      const writer = new Pool({ ...connection, max: 1 });
      await writer.query('SET session_replication_role = replica');
      const copy = async (
        type: string,
        id: string,
        changes: Record<string, string>,
        count: number,
      ) => {
        const { name } = w.table(entity(type));
        const columns = (await writableColumns(pool, name)).split(',');
        await writer.query(
          `INSERT INTO ${name} (${columns.join(', ')})
           SELECT ${columns.map((c) => changes[c.replaceAll('"', '')] ?? `r.${c}`).join(', ')}
             FROM ${name} r CROSS JOIN generate_series(1, ${String(count)}) g WHERE r.record_id = $1`,
          [id],
        );
      };
      const uuid = (seed: string) => `md5('${seed}' || g)::uuid`;
      const parent = w
        .table(entity(`${JOB}_lines`))
        .link(relation(`${JOB}_lines_parent`));
      await copy(JOB, first.recordId, { record_id: uuid('job') }, WAITING - 1);
      await copy(
        `${JOB}_lines`,
        first.lines[0]!,
        { record_id: uuid('line'), [parent]: uuid('job') },
        WAITING - 1,
      );
      const reservation = w.table(entity('reservation'));
      const at = (name: string) =>
        reservation.column(field(`reservation_${name}`));
      const { rows } = await pool.query<{ id: string }>(
        `SELECT record_id::text AS id FROM ${reservation.name} WHERE ${at('held_for_line')} = $1`,
        [old.lines[0]!],
      );
      await copy(
        'reservation',
        rows[0]!.id,
        {
          record_id: uuid('hold'),
          [at('number')]: `'H-' || g || ' from 0000abcd'`,
          [at('state')]: `'northstar.app:option.reservation_state_released'`,
        },
        RESERVATIONS,
      );
      await writer.end();
      await pool.query('ANALYZE');
      const timed = async (what: string, run: () => Promise<unknown>) => {
        const times: number[] = [];
        for (let k = 0; k < RUNS; k += 1) {
          const started = performance.now();
          await run();
          times.push(Math.round(performance.now() - started));
        }
        times.sort((a, b) => a - b);
        console.log(
          `${what}: median ${String(times[2])} ms, slowest ${String(times.at(-1))} ms`,
        );
      };
      const receipts = async (item: string) => {
        const ready: string[] = [];
        for (let k = 0; k < RUNS; k += 1) ready.push(await truck(item, '1'));
        return ready;
      };
      const [none, many] = [await receipts(quiet), await receipts(busy)];
      const last = many.at(-1)!;
      await timed('A receipt nobody waits for', () => w.receive(none.pop()!));
      await timed(`A receipt ${String(WAITING)} lines wait for`, () =>
        w.receive(many.pop()!),
      );
      assert.deepEqual(await held(first), [3]);
      await timed('What an arrival held, for its page', () =>
        w.runtime.entry.run(w.manager, (view: RequestRuntimeView) =>
          w.runtime.orderedFor.forArrival(view, COMPANY, {
            entityId: entity(ARRIVAL),
            recordId: last,
          }),
        ),
      );
    } finally {
      await w.runtime.close();
    }
  },
  LINEAGE_INSTALL_VOLUME,
);

run.catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
