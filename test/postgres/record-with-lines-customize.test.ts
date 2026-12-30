// postgres-suite: postgres-760 (estimate 300 s)
/**
 * LINES-AT-ONCE-1: a type a company makes this morning in Customize, with a
 * program of its own on every line. A change of that design between the look
 * and the press is said, and nothing is made.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  openCustomizeService,
  startComposedApplication,
} from '../../apps/api/src/composition-root.js';
import {
  type RecordWithLinesLook,
  type RecordWithLinesReady,
} from '../../packages/runtime/src/record-with-lines.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import {
  bagsProgram,
  festivalOf,
  festivalTypes,
  KITES,
  kites,
  of,
} from '../helpers/given-record-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

const ready = (found: RecordWithLinesLook): RecordWithLinesReady => {
  assert.equal(found.status, 'ready', JSON.stringify(found).slice(0, 2000));
  return found as RecordWithLinesReady;
};

test('a type made in Customize, with a program on every line', async (t) => {
  await withEphemeralPostgres(
    'record-with-lines-customize',
    async ({ connection: c, pool }) => {
      const options = {
        databaseUrl: `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`,
        tenantSlug: 'record-with-lines-customize',
      };
      const app = await startComposedApplication({ ...options, port: 0 });
      const opened = await openCustomizeService(options);
      const live = async (patches: readonly object[]) => {
        const draft = await opened.service.draft(
          (patches.length === 1
            ? patches[0]
            : { kind: 'changeSet', patches }) as never,
          'visualBuilder',
        );
        assert.ok(draft.status === 'drafted', JSON.stringify(draft));
        await opened.service.approve(draft.patchId);
        await opened.service.activate(draft.patchId);
      };
      try {
        await live(festivalTypes());
        const world = worldOver(app.runtime, String(c.database));
        const w = festivalOf({
          f: { app, scope: COMPANY, pool, invoke: undefined as never } as never,
        });
        await world.create('custom_kite_maker', {
          name: 'Breeze Works',
          code: 'BW',
          usual_price: '11.5',
          most_pieces: '1000',
        });
        const lines = (count: number) => [
          {
            entityId: KITES,
            rows: kites(count).map((row) => ({
              ...row,
              links: { [of(KITES, 'relation', 'maker')]: 'BW' },
            })),
          },
        ];
        const bags = (seen: RecordWithLinesReady, line: number) =>
          seen.lines[0]!.rows[line - 1]!.cells.find(
            ({ column }) => column === 'Bags',
          )?.value;

        await t.test('a design that changes is read again first', async () => {
          const request = w.ask({ lines: lines(20) });
          const first = ready(await w.look(request));
          assert.equal(bags(first, 20), undefined);
          // The company puts a program on its lines; what it writes is read first.
          await live([bagsProgram()]);
          const before = await w.counts();
          const press = await w.make(request, first.seen);
          assert.ok(press.status === 'changed', JSON.stringify(press));
          assert.equal(bags(press.now, 20), '2');
          assert.equal('rules' in press, false);
          assert.deepEqual(await w.counts(), before);
        });

        await t.test('a program on every line: fifty at once', async () => {
          const request = w.ask({ lines: lines(50) });
          let at = performance.now();
          const seen = ready(await w.look(request));
          const looked = performance.now() - at;
          at = performance.now();
          const made = await w.make(request, seen.seen);
          t.diagnostic(
            `50 lines with a program each: look ${String(Math.round(looked))} ms, press ${String(Math.round(performance.now() - at))} ms`,
          );
          assert.equal(made.status, 'made', JSON.stringify(made).slice(0, 900));
          assert.deepEqual(await w.look(w.ask({ lines: lines(51) })), {
            status: 'refused',
            reason:
              'At most 50 lines on which a program of your company runs can be made at once; these are 51.',
          });
        });
      } finally {
        await opened.close();
        await app.close();
      }
    },
    LINEAGE_INSTALL_VOLUME,
  );
});
