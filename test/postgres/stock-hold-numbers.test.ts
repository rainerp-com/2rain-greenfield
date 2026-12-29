// postgres-suite: postgres-769 (estimate 300 s)
/**
 * LOT-TRACE-1: numbered units of a made-up type, booked by a made-up record.
 * The trace leads from the number to the record it was booked for and back; a
 * hold names who still counts on the number; an exchange brings a held number
 * back and never takes one; and the choice of a unit says which one is held.
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import pg from 'pg';

import { whoCountsOn } from '../../packages/postgres-provider/src/held-needed.js';
import { heldWordsRead } from '../../packages/postgres-provider/src/held-words.js';
import { traceRows } from '../../packages/postgres-provider/src/stock-trace.js';
import {
  STOCK_COLUMNS as C,
  STOCK_HOLDS_SOURCE,
  STOCK_PROVIDER,
} from '../../packages/canonical-model/src/stock-sources.js';
import { engineSourceReader } from '../../packages/postgres-provider/src/engine-source-reads.js';
import { slotCorrectionsMember } from '../../packages/customization/src/booking-slot-corrections.js';
import { COMPANY } from '../agent/agent-world.js';
import { wallTime, withBookedNumbers } from '../helpers/booked-number-world.js';
import { MANAGER, NS } from '../helpers/line-stock-world.js';
import { holdsBy } from '../helpers/stock-hold-world.js';
import { corrector } from '../helpers/hire-correct-world.js';
import { comesIn } from '../helpers/tracked-documents.js';

const HELD = /Number D-\d is held since .*“Cracked seals”/u;

test('LOT-TRACE-1 numbered units', { timeout: 1_200_000 }, async (t) => {
  const work = async (
    w: Parameters<Parameters<typeof withBookedNumbers>[1]>[0],
  ) => {
    const { runtime } = w.line.app;
    const seen = await runtime.entry.run(MANAGER, (view) =>
      Promise.resolve({
        tenant: view.tenantId,
        environment: view.environmentId,
        principal: view.principalId,
      }),
    );
    const { hold, release } = await holdsBy(w.pool, seen);
    // As the app reads: with its own login, which may do nothing by itself.
    const pool = new pg.Pool({
      ...w.pool.options,
      max: 2,
      user: 'north_star_runtime',
    });
    const drill = await w.pages.item('unit', 'Drill');
    await comesIn(w.world, drill, w.yard, [
      ['D-1', '1'],
      ['D-2', '1'],
      ['D-3', '1'],
    ]);
    const one = await w.tool('D-1', drill);
    const two = await w.tool('D-2', drill);
    const three = await w.tool('D-3', drill);
    const follow = (number: string) =>
      runtime.entry.run(MANAGER, async (view) => {
        const found = await traceRows({
          pool,
          view,
          company: COMPANY,
          queryGateway: runtime.queryGateway,
          text: number,
        } as never);
        assert.equal(found.kind, 'rows');
        return found.rows.map(({ values: v }) =>
          [
            v[C.way],
            v[C.happened],
            v[C.quantity] ?? '-',
            v[C.forName] ?? '-',
          ].join(' | '),
        );
      });
    const counting = (lot: string) =>
      runtime.entry.run(MANAGER, async (view) =>
        [
          ...(
            await whoCountsOn(
              { pool, queryGateway: runtime.queryGateway },
              view,
              COMPANY,
              [{ itemId: drill, number: lot }],
            )
          ).values(),
        ].join(),
      );

    await t.test(
      'a unit that was out leads to the record it was booked for',
      async () => {
        const visit = await w.book(one, 'Smith');
        await visit.handOver();
        assert.deepEqual(await follow('D-1'), [
          'asked | asked | - | -',
          'forward | handed | 1 | Smith',
          'back | entered | 1 | -',
        ]);
        await hold({ item: drill, lot: 'D-1' });
        await visit.giveBack();
        assert.deepEqual(await w.held(drill), {
          'D-1': '1',
          'D-2': '1',
          'D-3': '1',
        });
        assert.deepEqual(
          (await follow('D-1')).filter((row) => row.startsWith('forward')),
          ['forward | handed | 1 | Smith', 'forward | came_back | 1 | Smith'],
        );
        const next = await w.book(one, 'Jones');
        await assert.rejects(next.handOver(), HELD);
        await release();
        await next.handOver();
        await next.giveBack();
      },
    );

    await t.test(
      'an exchange brings the held number back, and takes no held one',
      async () => {
        const visit = await w.book(two, 'Brown');
        await visit.handOver();
        await hold({ item: drill, lot: 'D-2' });
        await hold({ item: drill, lot: 'D-3' });
        await assert.rejects(visit.exchange(three), HELD);
        await visit.exchange(one);
        assert.deepEqual(await w.held(drill), {
          'D-1@out': '1',
          'D-2': '1',
          'D-3': '1',
        });
        await visit.giveBack();
        await release();
      },
    );

    await t.test(
      'a hold names the booking and the order that still count on it',
      async () => {
        await w.book(two, 'Green', {
          kind: 'time',
          start: wallTime(48),
          end: wallTime(50),
        });
        await hold({ item: drill, lot: 'D-3' });
        await assert.rejects(w.reserve(drill, 'D-3'), HELD);
        await release();
        await w.reserve(drill, 'D-3');
        assert.match(
          await counting('D-2'),
          /^it is booked for Green from \d{4}-\d\d-\d\d/u,
        );
        assert.match(await counting('D-3'), /^\S.* keeps 1$/u);
        assert.equal(await counting('D-1'), '');
        // The list “Held stock” says the same beside a hold that stands.
        const beside = await runtime.entry.run(MANAGER, (view) =>
          engineSourceReader(STOCK_PROVIDER).shown!(
            {
              pool,
              view,
              company: COMPANY,
              queryGateway: runtime.queryGateway,
            },
            STOCK_HOLDS_SOURCE,
            (
              [
                ['one', 'held', 'D-3'],
                ['two', 'released', 'D-3'],
              ] as const
            ).map(([rowId, stands, number]) => ({
              rowId,
              values: {
                [C.hold]: stands,
                [C.what]: `${NS}entity.item ${drill}`,
                [C.number]: number,
              },
            })),
          ),
        );
        assert.deepEqual([...beside.keys()], ['one']);
        assert.match(beside.get('one')![C.neededBy]!, / keeps 1$/u);
      },
    );

    await t.test(
      'a hand-over whose time was put right is told once, at the right time, and came back never',
      async () => {
        const four = await w.tool('D-4', drill);
        await comesIn(w.world, drill, w.yard, [['D-4', '1']]);
        const { last, correct } = corrector(w.world, 'custom_visit', 'tool');
        const visit = await w.book(four, 'Grey');
        await new Promise((done) => setTimeout(done, 2_500));
        await visit.handOver();
        const forward = async () =>
          (await follow('D-4')).filter((row) => row.startsWith('forward'));
        const times = async () => {
          const { rows } = await w.pool.query<{ n: string }>(
            "SELECT count(*)::text AS n FROM platform.inventory_document_grants WHERE reviewed->'custody' ? 'corrects' AND consumed_at IS NOT NULL",
          );
          return Number(rows[0]!.n);
        };
        const { handedOver } = await last(visit.visit);
        await correct(visit.visit, {
          start: new Date(Date.parse(handedOver) - 1_000).toISOString(),
        });
        assert.equal(await times(), 2, 'the correction moved no stock');
        assert.deepEqual(await forward(), ['forward | handed | 1 | Grey']);
        // And later again.
        await correct(visit.visit, {
          start: new Date(Date.parse(handedOver) - 400).toISOString(),
        });
        assert.equal(await times(), 4);
        assert.deepEqual(await forward(), ['forward | handed | 1 | Grey']);
      },
    );

    await t.test('the choice of a unit says which one is held', async () => {
      const words = () =>
        runtime.entry.run(MANAGER, (view) =>
          heldWordsRead(pool, runtime.queryGateway).heldUnits(
            view,
            COMPANY,
            `${NS}entity.custom_tool`,
            [one, two, three],
          ),
        );
      assert.deepEqual([...(await words())], []);
      await hold({ item: drill, lot: 'D-1' });
      const visit = randomUUID();
      w.line.succeeded(
        await w.world.invoke('custom_visit_create', {
          recordId: visit,
          legalEntityId: COMPANY,
          values: { [`${NS}field.custom_visit_name`]: 'White' },
          relations: {},
        }),
      );
      const form = await w.pages.page(
        w.pages.pageOf('custom_visit_detail', 'custom_visit_get', {
          record: visit,
        }),
        { compositionAction: `${NS}action.custom_visit_tool_hold` },
      );
      assert.match(
        form.html,
        new RegExp(`value="${one}"[^>]*>[^<]*\\(on hold since `, 'u'),
        'the choice does not say that it is held',
      );
      assert.doesNotMatch(
        form.html,
        new RegExp(`value="${two}"[^>]*>[^<]*on hold since`, 'u'),
      );
      const held = await words();
      assert.deepEqual([...held.keys()], [one]);
      assert.match(
        held.get(one)!,
        /^on hold since \d{4}-\d\d-\d\d: “Cracked seals”$/u,
      );
      await hold({ place: w.yard });
      assert.match(
        (await words()).get(two)!,
        /^in a place that is on hold since .*“Cracked seals”$/u,
      );
      await release();
    });
    await pool.end();
  };
  await withBookedNumbers('stock-hold-numbers', work, {
    more: [slotCorrectionsMember(`${NS}slot.custom_visit_tool`, true)],
  });
});
