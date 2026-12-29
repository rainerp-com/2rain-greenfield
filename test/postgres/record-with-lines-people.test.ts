// postgres-suite: postgres-753 (estimate 120 s)
/**
 * LINES-AT-ONCE-1: whose record it is. A second company finds nothing of it, a
 * person makes only what their role may, a source whose record was archived may
 * come again, and five hundred lines go in at once.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import type { RecordWithLinesReady } from '../../packages/runtime/src/record-with-lines.js';
import {
  FESTIVAL,
  KITES,
  kites,
  of,
  STALLS,
  stalls,
  withFestival,
} from '../helpers/given-record-world.js';
import { rolesOf } from '../helpers/item-cost-people.js';

test('a record with its lines: companies, rights, again, and five hundred', async (t) => {
  await withFestival(async (w) => {
    const second = await w.secondCompany();
    const buyer = await rolesOf(
      w.f.pool,
      w.f.app.runtime.identity,
      w.principals.buyer,
    );
    await w.add('custom_kite_maker', { name: 'Breeze Works', code: 'BW' });
    await w.counts();
    const source = { kind: 'basket', id: 'B-17' };
    const small = {
      source,
      lines: [
        { entityId: KITES, rows: kites(2) },
        { entityId: STALLS, rows: stalls(1) },
      ],
    };
    const press = async (request: ReturnType<typeof w.ask>) => {
      const seen = await w.look(request);
      assert.equal(seen.status, 'ready', JSON.stringify(seen));
      const made = await w.make(request, (seen as RecordWithLinesReady).seen);
      assert.ok(made.status === 'made', JSON.stringify(made));
      return made;
    };

    await t.test('a second company finds nothing of it', async () => {
      const mine = await press(w.ask(small));
      // The same source there is another record: it is told of none.
      const there = w.ask({ ...small, company: second });
      const theirs = await w.look(there);
      assert.equal(theirs.status, 'ready', JSON.stringify(theirs));
      // Our key in their company is not our record either.
      const key = w.ask(small).key;
      await press(w.ask({ ...small, key, source: { kind: 'x', id: '1' } }));
      assert.equal(
        (await w.look(w.ask({ company: second, key }))).status,
        'ready',
      );
      // Their line cannot name our maker, by name, by code or by ID.
      const { recordId } = await w.add('custom_kite_maker', { name: 'Ours' });
      for (const name of ['Breeze Works', 'BW', recordId]) {
        const rows = kites(1);
        rows[0]!.links[of(KITES, 'relation', 'maker')] = name;
        const refused = await w.look(
          w.ask({ company: second, lines: [{ entityId: KITES, rows }] }),
        );
        assert.equal(refused.status, 'doubts', name);
        assert.doesNotMatch(JSON.stringify(refused), /11\.50|Harbour/u);
      }
      // And a press of theirs makes theirs, beside ours.
      const made = await w.make(there, (theirs as RecordWithLinesReady).seen);
      assert.equal(made.status, 'made');
      assert.notEqual(made.status === 'made' && made.recordId, mine.recordId);
      const rows = await w.live(FESTIVAL);
      const companyOf = (id: unknown) =>
        rows.find((row) => row.record_id === id)?.legal_entity_id;
      assert.equal(companyOf(made.status === 'made' && made.recordId), second);
      assert.equal(companyOf(mine.recordId), w.f.scope);
    });

    await t.test('a person makes only what their role may', async () => {
      const before = await w.counts();
      const request = w.ask({ ...small, source: { kind: 'x', id: '2' } });
      const seen = (await w.look(request)) as RecordWithLinesReady;
      try {
        for (const [change, words] of [
          [
            { company: w.f.scope, without: ['custom_kite_festival_create'] },
            /^You may not add Kite festival/u,
          ],
          [
            {
              company: w.f.scope,
              without: ['custom_kite_festival_stalls_create'],
            },
            /^You may not add .*stalls/iu,
          ],
          [{ company: second }, /^You may not add Kite festival/u],
        ] as const) {
          await buyer(change as Parameters<typeof buyer>[0]);
          for (const answer of [
            await w.look(request, 'buyer'),
            await w.make(request, seen.seen, 'buyer'),
            // Not even that this source has its record is told to them.
            await w.look(w.ask(small), 'buyer'),
          ]) {
            assert.equal(answer.status, 'refused', JSON.stringify(answer));
            assert.match((answer as { reason: string }).reason, words);
          }
        }
        assert.deepEqual(await w.counts(), before, 'made without the right');
      } finally {
        await buyer({ company: w.f.scope });
      }
      assert.equal((await w.look(request, 'buyer')).status, 'ready');
    });

    await t.test('an archived record lets its source come again', async () => {
      const again = w.ask({ ...small, source: { kind: 'x', id: '3' } });
      const first = await press(again);
      const other = w.ask({ ...small, source: { kind: 'x', id: '3' } });
      assert.equal((await w.look(other)).status, 'there');
      for (const { entityId, recordIds } of [
        ...first.lines,
        { entityId: FESTIVAL, recordIds: [first.recordId] },
      ])
        for (const recordId of recordIds) {
          const local = entityId.split(':entity.')[1]!;
          const row = (await w.live(entityId)).find(
            (one) => one.record_id === recordId,
          )!;
          await w.f.invoke(`${local}_archive`, {
            recordId,
            expectedRevision: Number(row.revision),
          });
        }
      const next = await press(other);
      assert.notEqual(next.recordId, first.recordId);
      // The first form, sent once more, is still the first.
      const late = await w.look(again);
      assert.ok(late.status === 'there' && late.by === 'key');
      assert.equal(late.record?.recordId, first.recordId);
    });

    await t.test('a document that ships is made the same way', async () => {
      const id = (kind: string, name: string) =>
        `northstar.app:${kind}.inventory_transaction${name}`;
      const { rows } = await w.f.pool.query<{ item: string; place: string }>(
        `SELECT ${physicalNameFor('column', 'northstar.app:field.item_name')} AS item,
                (SELECT ${physicalNameFor('column', 'northstar.app:field.location_name')}
                   FROM north_star_module.${physicalNameFor('table', 'northstar.app:entity.location')} LIMIT 1) AS place
           FROM north_star_module.${physicalNameFor('table', 'northstar.app:entity.item')}
          WHERE record_id = $1`,
        [w.f.item],
      );
      const { item, place } = rows[0]!;
      assert.ok(place, 'the company has a place');
      const moment = '2026-12-01T09:00:00.000Z';
      const document = (product: string, at = moment) =>
        w.ask({
          entityId: id('entity', ''),
          values: {
            [id('field', '_type')]: id('option', '_type_adjustment'),
            [id('field', '_state')]: id('option', '_state_draft'),
            [id('field', '_source_type')]: 'inventoryTransaction',
            [id('field', '_source_id')]: 'KITE-1',
            [id('field', '_actor_id')]: 'fixture',
            [id('field', '_effective_at')]: at,
            [id('field', '_recorded_at')]: moment,
          },
          lines: [
            {
              entityId: id('entity', '_line'),
              rows: [1, 2].map((n) => ({
                values: {
                  [id('field', '_line_item_id')]: product,
                  [id('field', '_line_to_location_id')]: place,
                  [id('field', '_line_unit_id')]: 'EA',
                  [id('field', '_line_quantity')]: String(n),
                },
              })),
            },
          ],
        });
      const nobody = await w.look(document('Nobody & Sons'));
      assert.ok(nobody.status === 'doubts', JSON.stringify(nobody));
      assert.match(nobody.doubts[0]!.reason, /called "Nobody & Sons"/u);
      // A moment kept in UTC is never guessed from a clock without a zone.
      const zoneless = await w.look(document(item, '2026-12-01T09:00'));
      assert.ok(zoneless.status === 'doubts', JSON.stringify(zoneless));
      assert.equal(zoneless.doubts.length, 1);
      assert.match(zoneless.doubts[0]!.reason, /in UTC, such as 2026-12-10T/u);
      const made = await press(document(item));
      const line = (await w.live(id('entity', '_line'))).find(
        (one) => one.record_id === made.lines[0]!.recordIds[0],
      )!;
      assert.equal(
        line[physicalNameFor('column', id('field', '_line_item_id'))],
        w.f.item,
      );
      assert.equal(made.lines[0]!.recordIds.length, 2);
      // Its number is the next of the series, whoever looked at it before.
      assert.match(made.label, /\d/u);
    });

    await t.test(
      'the rights of all its lines stand still until it is kept',
      async () => {
        const maker = await w.add('custom_kite_maker', { name: 'Slow Winds' });
        const rows = kites(1);
        rows[0]!.links[of(KITES, 'relation', 'maker')] = maker.recordId;
        const request = w.ask({
          lines: [
            { entityId: STALLS, rows: stalls(3) },
            { entityId: KITES, rows },
          ],
        });
        const seen = await w.look(request, 'buyer');
        assert.ok(seen.status === 'ready', JSON.stringify(seen));
        const before = await w.counts();
        // Somebody holds the maker, so the press stops at its last line.
        const hold = await w.f.pool.connect();
        const change = await w.f.pool.connect();
        let press: ReturnType<typeof w.make> | undefined;
        let over = false;
        try {
          await hold.query('BEGIN');
          await hold.query(
            `SELECT 1 FROM north_star_module.${physicalNameFor('table', 'northstar.app:entity.custom_kite_maker')}
              WHERE record_id = $1 FOR UPDATE`,
            [maker.recordId],
          );
          press = w.make(request, seen.seen, 'buyer');
          const ended = () => void (over = true);
          press.then(ended, ended);
          for (let waits = false; !waits;) {
            assert.ok(!over, 'the press never came to the line that is held');
            const { rows: found } = await change.query<{ waits: boolean }>(
              `SELECT count(*) > 0 AS waits FROM pg_catalog.pg_stat_activity
                WHERE datname = current_database() AND wait_event_type = 'Lock'`,
            );
            waits = found[0]!.waits;
          }
          // A right is taken away meanwhile: that waits for the press, whose
          // lines are all made by the rights it began with, or not at all.
          await change.query("BEGIN; SET LOCAL lock_timeout = '300ms'");
          await assert.rejects(
            change.query(
              `UPDATE platform.current_policy_memberships SET revoked_at = now()
                WHERE principal_id = $1 AND revoked_at IS NULL`,
              [w.principals.buyer],
            ),
            { code: '55P03' },
            'the rights were changed under a press that had read them',
          );
          await change.query('ROLLBACK');
          await hold.query('ROLLBACK');
          const made = await press;
          assert.equal(made.status, 'made', JSON.stringify(made));
          assert.deepEqual(
            await w.counts(),
            before.map((n, i) => n + [1, 1, 3][i]!),
          );
        } finally {
          await hold.query('ROLLBACK');
          await change.query('ROLLBACK');
          hold.release();
          change.release();
          // Whatever went wrong here, the next test finds nothing under way.
          await press?.catch(() => undefined);
        }
      },
    );

    await t.test('five hundred lines at once, and not one more', async () => {
      const before = await w.counts();
      const lines = [
        { entityId: KITES, rows: kites(300) },
        { entityId: STALLS, rows: stalls(200) },
      ];
      const request = w.ask({ lines });
      let at = performance.now();
      const seen = await w.look(request);
      const looked = performance.now() - at;
      assert.equal(seen.status, 'ready', JSON.stringify(seen).slice(0, 900));
      at = performance.now();
      const made = await w.make(request, (seen as RecordWithLinesReady).seen);
      t.diagnostic(
        `500 lines: look ${String(Math.round(looked))} ms, press ${String(Math.round(performance.now() - at))} ms`,
      );
      assert.equal(made.status, 'made', JSON.stringify(made).slice(0, 900));
      assert.deepEqual(
        await w.counts(),
        before.map((n, i) => n + [1, 300, 200][i]!),
      );
      const more = await w.look(
        w.ask({ lines: [lines[0]!, { entityId: STALLS, rows: stalls(201) }] }),
      );
      assert.deepEqual(more, {
        status: 'refused',
        reason: 'At most 500 lines can be made at once; these are 501.',
      });
    });
  });
});
