// postgres-suite: postgres-891 (estimate 200 s)
/**
 * LOT-TRACE-1, by hand. Pigment lot BAD (10) and lot GOOD (10) come from one
 * supplier. Three jobs take 2 of BAD each and make paint C-1, C-2 and C-3; the
 * third takes 1 of GOOD as well, and 1 of glue, which has no number. C-1 and
 * C-2 go to Kay, C-3 to Lou. BAD is 4 on the shelf.
 *
 * From BAD: three paints, two partners. From C-3: BAD, GOOD, the glue that is
 * not followed, and who delivered them. One press holds all of it; nothing of it
 * leaves; released, it does. All record types here are the company's own.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { STOCK_COLUMNS as C } from '../../packages/canonical-model/src/stock-sources.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import {
  STOCK,
  holdWorld,
  HOLDS_LIST,
  TRACE_LIST,
  tickHolds,
} from '../helpers/stock-hold-world.js';
import { COMPANY } from '../agent/agent-world.js';

const HELD = /is held since \d{4}-\d{2}-\d{2}: “Cracked seals”/u;

test('LOT-TRACE-1', { timeout: 900_000 }, async (t) => {
  await withEphemeralPostgres(
    'stock-trace-hold',
    async ({ connection, pool }) => {
      const w = await holdWorld('stock-trace-hold', connection, pool);
      try {
        const pigment = await w.followed('PIGMENT', 'batch');
        const paint = await w.followed('PAINT', 'batch');
        const glue = await w.item('GLUE');
        const { orderLines, recordId: truck } = await w.bought([
          { item: pigment, quantity: '10', cost: '10', number: 'BAD' },
          { item: pigment, quantity: '10', cost: '10', number: 'GOOD' },
          { item: glue, quantity: '10', cost: '1' },
        ]);
        const kay = await w.partner('C-11', 'Kay');
        const lou = await w.partner('C-12', 'Lou');
        const inHouse = w.customer;
        let traced = '';
        for (const [k, parts] of [
          [1, [[0, '2', 'BAD']]],
          [2, [[0, '2', 'BAD']]],
          [
            3,
            [
              [0, '2', 'BAD'],
              [0, '1', 'GOOD'],
              [1, '1'],
            ],
          ],
        ] as const) {
          const job = await w.wanted(
            `Mix ${String(k)}`,
            inHouse,
            k === 3
              ? [
                  [pigment, '3'],
                  [glue, '1'],
                ]
              : [[pigment, '2']],
            [paint, '2'],
          );
          await w.confirmTake(await w.slipOf(job, ...parts));
          await w.putIn(
            await w.several(job.recordId, paint, [[`C-${String(k)}`, '2']]),
          );
        }
        const sold = async (
          name: string,
          to: string,
          ...numbers: readonly string[]
        ) => {
          const job = await w.wanted(name, to, [
            [paint, String(numbers.length)],
          ]);
          await w.confirmTake(
            await w.slipOf(
              job,
              ...numbers.map((number) => [0, '1', number] as const),
            ),
          );
        };
        await sold('For Kay', kay, 'C-1', 'C-2');
        await sold('For Lou', lou, 'C-3');

        await t.test(
          'from the bad lot: what it went into, and who got it',
          async () => {
            const { said, rows, partly } = await w.follow('bad');
            assert.equal(partly, false);
            const forward = said.filter((one) => one.startsWith('forward'));
            assert.deepEqual(forward.toSorted(), [
              'forward | 1 | taken | 2 | Sample PIGMENT (PIGMENT) | BAD | Mix 1 | Customer A (C-10)',
              'forward | 1 | taken | 2 | Sample PIGMENT (PIGMENT) | BAD | Mix 2 | Customer A (C-10)',
              'forward | 1 | taken | 2 | Sample PIGMENT (PIGMENT) | BAD | Mix 3 | Customer A (C-10)',
              'forward | 2 | for_partner | 1 | Sample PAINT (PAINT) | C-1 | For Kay | Kay (C-11)',
              'forward | 2 | for_partner | 1 | Sample PAINT (PAINT) | C-2 | For Kay | Kay (C-11)',
              'forward | 2 | for_partner | 1 | Sample PAINT (PAINT) | C-3 | For Lou | Lou (C-12)',
              'forward | 2 | made | 2 | Sample PAINT (PAINT) | C-1 | Mix 1 | -',
              'forward | 2 | made | 2 | Sample PAINT (PAINT) | C-2 | Mix 2 | -',
              'forward | 2 | made | 2 | Sample PAINT (PAINT) | C-3 | Mix 3 | -',
            ]);
            assert.equal(rows[0]!.values[C.there], '4');
          },
        );
        await t.test(
          'from a finished one: every lot in it, and who delivered it',
          async () => {
            const { said } = await w.follow('C-3');
            assert.deepEqual(
              said.filter((one) => one.startsWith('back')).toSorted(),
              [
                'back | 1 | made_on | 2 | Sample PAINT (PAINT) | C-3 | Mix 3 | Customer A (C-10)',
                'back | 2 | came | 10 | Sample PIGMENT (PIGMENT) | BAD | Shelf | Supplier A (S-10)',
                'back | 2 | came | 10 | Sample PIGMENT (PIGMENT) | GOOD | Shelf | Supplier A (S-10)',
                'back | 2 | part | 1 | Sample GLUE (GLUE) | - | Mix 3 | -',
                'back | 2 | part | 1 | Sample PIGMENT (PIGMENT) | GOOD | Mix 3 | -',
                'back | 2 | part | 2 | Sample PIGMENT (PIGMENT) | BAD | Mix 3 | -',
              ],
            );
          },
        );
        await t.test(
          'the page has the number box and its button; the file holds the same rows',
          async () => {
            const page = async (more: Record<string, string>) => {
              const at = new URL(w.app.baseUrl);
              for (const [name, value] of Object.entries({
                surface: TRACE_LIST,
                [`${TRACE_LIST.replace(':surface.', ':parameter.')}_legal_entity_scope`]:
                  COMPANY,
                q: 'C-3',
                ...more,
              }))
                at.searchParams.set(name, value);
              const answer = await fetch(at, w.as('manager'));
              assert.equal(answer.status, 200);
              return answer.text();
            };
            const html = await page({});
            assert.match(html, /name="q"[^>]*value="C-3"/u);
            assert.match(html, /Sample GLUE \(GLUE\)/u);
            assert.match(html, /Not followed by number/u);
            assert.match(html, /data-list-untold>[^<]*ways? ends? without/u);
            const file = await page({ export: 'csv' });
            for (const part of ['BAD', 'GOOD', 'Went into it', 'Mix 3'])
              assert.ok(file.includes(part), `${part}\n${file}`);
            assert.match(file, /ways? ends? without being followed further/u);
          },
        );
        await t.test('a number that is not there finds nothing', async () => {
          assert.deepEqual((await w.follow('NEVER')).rows, []);
          assert.deepEqual((await w.follow('')).rows, []);
        });

        await t.test(
          'a customer who gave all of it back is named, after those who still have some',
          async () => {
            const own = await w.followed('VARNISH', 'batch');
            await w.bought([
              { item: own, quantity: '20', cost: '10', number: 'V-1' },
            ]);
            const mia = await w.partner('C-13', 'Mia');
            const give = async (name: string, to: string, quantity: string) => {
              const slip = await w.slipOf(
                await w.wanted(name, to, [[own, quantity]]),
                [0, quantity, 'V-1'],
              );
              await w.confirmTake(slip);
              return slip;
            };
            await w.putBack(await give('For Kay', kay, '4'));
            await give('For Mia', mia, '5');
            await give('For Lou', lou, '1');
            const { said, rows, untold } = await w.follow('V-1');
            assert.deepEqual(
              said.filter((one) => one.startsWith('forward')).toSorted(),
              [
                'forward | 1 | all_back | 4 | Sample VARNISH (VARNISH) | V-1 | For Kay | Kay (C-11)',
                'forward | 1 | for_partner | 1 | Sample VARNISH (VARNISH) | V-1 | For Lou | Lou (C-12)',
                'forward | 1 | for_partner | 5 | Sample VARNISH (VARNISH) | V-1 | For Mia | Mia (C-13)',
              ],
            );
            const forward = rows.filter(
              ({ values }) => values[C.way] === 'forward',
            );
            assert.equal(forward.at(-1)!.values[C.happened], 'all_back');
            assert.deepEqual(
              forward
                .map(({ values }) => [
                  values[C.quantity],
                  values[C.back],
                  /^\d{4}-\d\d-\d\d$/u.test(String(values[C.backOn] ?? '')),
                ])
                .toSorted(),
              [
                ['1', null, false],
                ['4', '4', true],
                ['5', null, false],
              ],
            );
            assert.match(
              untold ?? '',
              /Of 1 row all goods came back\. Whoever had them is named/u,
            );
          },
        );
        await t.test(
          'a part that was put back whole is told, not followed and not held with what was made',
          async () => {
            const own = await w.followed('RESIN', 'batch');
            await w.bought([
              { item: own, quantity: '5', cost: '10', number: 'R-1' },
              { item: own, quantity: '5', cost: '10', number: 'R-2' },
            ]);
            const job = await w.wanted(
              'Cast',
              inHouse,
              [[own, '2']],
              [paint, '1'],
            );
            const wrong = await w.slipOf(job, [0, '1', 'R-1']);
            await w.confirmTake(wrong);
            await w.putBack(wrong);
            await w.confirmTake(await w.slipOf(job, [0, '1', 'R-2']));
            await w.putIn(await w.several(job.recordId, paint, [['C-9', '1']]));
            const { said, rows } = await w.follow('C-9');
            assert.deepEqual(
              said.filter((one) => one.startsWith('back')).toSorted(),
              [
                'back | 1 | made_on | 1 | Sample PAINT (PAINT) | C-9 | Cast | Customer A (C-10)',
                'back | 2 | came | 5 | Sample RESIN (RESIN) | R-2 | Shelf | Supplier A (S-10)',
                'back | 2 | part | 1 | Sample RESIN (RESIN) | R-2 | Cast | -',
                'back | 2 | part_back | 1 | Sample RESIN (RESIN) | R-1 | Cast | -',
              ],
            );
            traced = rows[0]!.rowId;
          },
        );

        const manager = await w.principalOf('manager');
        const start = (await w.follow('BAD')).rows[0]!.rowId;
        const everything = { which: 'all', reason: 'Cracked seals' };
        const holds = async () =>
          (await w.list(HOLDS_LIST, 'Held now')).rows.map(
            ({ values }) => values[C.number] ?? values[C.whatName],
          );

        await t.test('closed, and without the tick, nobody holds', async () => {
          const role = await tickHolds(pool, w.scope, manager, COMPANY, 'hold');
          const closed = await w.pressing(
            w.onRow('holdTraced', start),
            everything,
          );
          assert.equal(closed.seen?.kind, 'refused');
          await w.openHolds();
          await pool.query(
            'UPDATE platform.current_policy_memberships SET revoked_at=clock_timestamp() WHERE role_id=$1',
            [role],
          );
          const without = await w.pressing(
            w.onRow('holdTraced', start),
            everything,
          );
          assert.equal(without.seen?.kind, 'refused');
          assert.deepEqual(await holds(), []);
        });

        await tickHolds(pool, w.scope, manager, COMPANY, 'hold');
        const good = await w.slipOf(
          await w.wanted('Mix 5', inHouse, [[pigment, '1']], [paint, '1']),
          [0, '1', 'GOOD'],
        );
        const next = await w.wanted(
          'Mix 4',
          inHouse,
          [[pigment, '2']],
          [paint, '2'],
        );
        const ready = await w.slipOf(next, [0, '2', 'BAD']);
        const late = await w.wanted('Late', kay, [[paint, '1']]);
        const lateSlip = await w.slipOf(late, [0, '1', 'C-2']);

        await t.test(
          'one press holds every number that was found',
          async () => {
            const { yes } = await w.pressing(
              w.onRow('holdTraced', start),
              everything,
            );
            const both = await Promise.all([yes(), yes()]);
            assert.ok(
              both.some((one) => one?.kind === 'done'),
              JSON.stringify(both),
            );
            assert.deepEqual((await holds()).toSorted(), [
              'BAD',
              'C-1',
              'C-2',
              'C-3',
            ]);
            assert.match(
              JSON.stringify(await yes()),
              /was done already by this very form/u,
            );
            assert.equal((await holds()).length, 4);
            const seen = await w.follow('BAD');
            assert.ok(
              seen.rows
                .filter(({ values }) => values[C.number])
                .every(({ values }) => values[C.isHeld] === 'yes'),
            );
          },
        );

        await t.test(
          'nothing of it leaves: not used, not sold, not sent back',
          async () => {
            const before = await w.held(pigment);
            await assert.rejects(w.confirmTake(ready), HELD);
            await assert.rejects(w.confirmTake(lateSlip), HELD);
            await assert.rejects(
              w
                .sendBack(truck, orderLines, ['4'], w.instant())
                .then(w.confirmSent),
              HELD,
            );
            assert.deepEqual(await w.held(pigment), before);
            // Another lot of the same goods goes out as ever.
            await w.confirmTake(good);
          },
        );

        await t.test(
          'who may hold may not release; released, it leaves',
          async () => {
            const { rows } = await w.list(HOLDS_LIST, 'Held now');
            const bad = rows.find(({ values }) => values[C.number] === 'BAD')!;
            assert.equal(bad.values[C.reason], 'Cracked seals');
            assert.equal(bad.values[C.there], '4');
            const release = w.onRow('releaseStock', bad.rowId);
            const answers = { which: 'all', reason: 'Tested, it is good' };
            assert.equal(
              (await w.pressing(release, answers)).seen?.kind,
              'refused',
            );
            await tickHolds(pool, w.scope, manager, COMPANY, 'release');
            await w.done(release, answers);
            assert.deepEqual(await holds(), []);
            await w.confirmTake(ready);
            await w.confirmTake(lateSlip);
            const all = await w.list(HOLDS_LIST, 'All, with those released');
            assert.ok(
              all.rows.length === 4 &&
                all.rows.every(
                  ({ values }) =>
                    values[C.reason] === 'Cracked seals' &&
                    values[C.endReason] === 'Tested, it is good',
                ),
            );
          },
        );

        const read = (local: string, on: boolean) =>
          pool.query(
            `UPDATE platform.current_policy_permission_grants SET revoked_at=${on ? 'NULL' : 'clock_timestamp()'} WHERE permission_id=$1`,
            [`northstar.app:permission.${local}_read`],
          );
        const asked = (lot: string) => ({
          company: COMPANY,
          item: pigment,
          number: lot,
          reason: 'Cracked seals',
        });
        await t.test(
          'who may not open a partner is told that one is hidden, and how many, never who',
          async () => {
            const open = await w.follow('BAD');
            assert.equal(open.untold, undefined);
            await read('party', false);
            const { rows, untold } = await w.follow('BAD');
            assert.equal(rows.length, open.rows.length);
            const partners = rows.map(({ values }) => [
              values[C.partner],
              values[C.partnerName],
            ]);
            assert.doesNotMatch(
              JSON.stringify(partners),
              /Kay|Lou|Customer|Supplier|entity\.party/u,
            );
            assert.match(
              untold ?? '',
              /\d+ records? named here (?:is|are) hidden/u,
            );
            const { seen } = await w.pressing(
              w.onRow('holdTraced', start),
              everything,
            );
            assert.match(
              JSON.stringify(seen),
              /\d+ of the rows name a record you may not open/u,
            );
            await read('party', true);
          },
        );
        await t.test(
          'a record answer that could not have been offered is refused',
          async () => {
            const before = await holds();
            const forged = async (answers: Record<string, string>) => {
              const { seen, yes } = await w.pressing(
                w.onRecord('item', pigment),
                { company: COMPANY, reason: 'Cracked seals', ...answers },
              );
              assert.equal(
                seen?.kind === 'refused' && seen.reason,
                'changed',
                JSON.stringify(answers),
              );
              await yes();
            };
            // Nothing there, a record of another type, and one kept from them.
            await forged({ item: randomUUID(), number: 'BAD' });
            await forged({ item: kay, number: 'BAD' });
            await forged({ place: randomUUID() });
            await forged({ place: pigment });
            await read('item', false);
            await forged({ item: pigment, number: 'BAD' });
            await read('item', true);
            await read('location', false);
            await forged({ place: w.main });
            await read('location', true);
            assert.deepEqual(await holds(), before);
          },
        );
        await t.test(
          'who may not see the stock can hold, and is told nothing of it',
          async () => {
            const tells = async (lot: string) =>
              JSON.stringify(
                (await w.pressing(w.onRecord('item', pigment), asked(lot)))
                  .seen,
              );
            assert.match(await tells('BAD'), /\d+ at /u);
            assert.match(await tells('NEVER'), /was never in stock here/u);
            await read('inventory_movement', false);
            for (const lot of ['BAD', 'NEVER']) {
              const told = await tells(lot);
              assert.match(told, /not shown to you/u);
              assert.doesNotMatch(told, /\d+ at |never in stock/u);
            }
            const { seen } = await w.pressing(
              w.onRow('holdTraced', start),
              everything,
            );
            assert.equal(seen?.kind === 'refused' && seen.reason, 'notFound');
            await read('inventory_movement', true);
          },
        );

        await t.test(
          'a place holds all in it, also goods without a number',
          async () => {
            await w.done(w.onRecord('location', w.main), {
              company: COMPANY,
              place: w.main,
              reason: 'Water came in',
            });
            const wet = await w.slipOf(
              await w.wanted('Wet', kay, [[glue, '1']]),
              [0, '1'],
            );
            await assert.rejects(
              w.confirmTake(wet),
              /Everything at this place is held since .*Water came in/u,
            );
          },
        );

        await t.test(
          'a slip from a place that is only marked: the review says it stops nothing, and nothing does',
          async () => {
            await w.done(
              w.onRow(
                'releaseStock',
                (await w.list(HOLDS_LIST, 'Held now')).rows[0]!.rowId,
              ),
              { which: 'this', reason: 'It is dry again' },
            );
            const slip = await w.slipOf(
              await w.wanted('Dry', w.customer, [[glue, '1']]),
              [0, '1'],
            );
            const issue = STOCK.issueOperationId;
            const said = /That alone does not stop anything from leaving/u;
            assert.doesNotMatch((await w.review(issue, slip)).summary, said);
            const places = w.table('northstar.app:entity.location');
            const status = places.column('northstar.app:field.location_status');
            await pool.query(
              `UPDATE ${places.name} SET "${status}"='northstar.app:option.location_status_quarantine' WHERE record_id=$1`,
              [w.main],
            );
            assert.match((await w.review(issue, slip)).summary, said);
            await w.confirmTake(slip);
            const marked = (
              await w.list(HOLDS_LIST, 'All, with those released')
            ).rows.map(({ text }) => text[C.hold]);
            assert.ok(marked.includes('Marked on its place, not held'));
          },
        );

        await t.test(
          'the trace changes between the review and the yes: nothing is held, it is read again',
          async () => {
            // The part that was put back is not of what was made.
            const seen = JSON.stringify(
              (await w.pressing(w.onRow('holdTraced', traced), everything))
                .seen,
            );
            assert.match(seen, /"R-2"/u);
            assert.doesNotMatch(seen, /"R-1"/u);
            assert.match(seen, /Of 1 row all goods came back/u);

            const before = await holds();
            const made = async (number: string) => {
              const job = await w.wanted(
                `More ${number}`,
                inHouse,
                [[pigment, '1']],
                [paint, '1'],
              );
              await w.confirmTake(await w.slipOf(job, [0, '1', 'GOOD']));
              const finish = await w.several(job.recordId, paint, [
                [number, '1'],
              ]);
              return () => w.putIn(finish);
            };
            const good = (await w.follow('GOOD')).rows[0]!.rowId;
            const refusedAs = (answer: unknown) =>
              (answer as { kind: string; reason?: string }).reason;
            // Before the press is read again.
            const [first, second] = [await made('C-21'), await made('C-22')];
            const early = await w.pressing(
              w.onRow('holdTraced', good),
              everything,
            );
            assert.equal(early.seen?.kind, 'review');
            await first();
            assert.notEqual((await early.yes())?.kind, 'done');
            assert.deepEqual(await holds(), before);

            // While the press waits for a posting that is still open: it was
            // read before that posting ended, and is compared again behind it.
            const late = await w.pressing(
              w.onRow('holdTraced', good),
              everything,
            );
            const db = await pool.connect();
            try {
              await db.query('BEGIN');
              await db.query(
                "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true)",
                [w.scope[0], w.scope[1]],
              );
              await db.query(
                'SELECT north_star_internal.stock_hold_lock($1,false)',
                [COMPANY],
              );
              const answer = late.yes();
              // Until it stands behind that lock.
              for (;;) {
                const { rows } = await db.query<{ waits: boolean }>(
                  "SELECT EXISTS (SELECT FROM pg_locks WHERE locktype='advisory' AND NOT granted) AS waits",
                );
                if (rows[0]!.waits) break;
                await new Promise((done) => setTimeout(done, 10));
              }
              const posting = second();
              // A finish takes nothing away, so it asks for no hold and ends.
              await posting;
              await db.query('COMMIT');
              const said = await answer;
              assert.equal(
                refusedAs(said),
                'changed',
                `what was made meanwhile was left out: ${JSON.stringify(said)}`,
              );
            } finally {
              await db.query('ROLLBACK');
              db.release();
            }
            assert.deepEqual(await holds(), before);
          },
        );
      } finally {
        await w.close();
      }
    },
    LINEAGE_INSTALL_VOLUME,
  );
});
