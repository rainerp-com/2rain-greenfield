// postgres-suite: postgres-620 (estimate 100 s)
/**
 * CHARGE-FAST-1 on PostgreSQL: the use of all rows of a page comes in one
 * question. Rows of every kind stand on one page (not handed over, out, back,
 * exchanged, down for two days, drafted, issued, corrected after a draft): each
 * keeps its own figure, the answers are the ones the texts before 0336 give,
 * and each record's own rights and company are asked, whoever stands beside it.
 *
 * Agreements and fee notes are a test case only (rule 17).
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import pg from 'pg';

import { COMPANY } from '../agent/agent-world.js';
import {
  civil,
  withBillingDraftsWorld,
  type BookingStep,
} from '../helpers/billing-drafts-world.js';
import {
  cellsOf,
  chargeReads,
  chargeRentals,
  permissionGrant,
} from '../helpers/charge-so-far-reads.js';
import { AGREEMENT } from '../helpers/role-binding-fixture.js';

const BOOKINGS = 'northstar.app:query.custom_agreement_bookings';
const REFUSED = 'booking.endpointUnavailable';
const step = ({ bookingId, revision }: BookingStep, reason = 'As agreed') => ({
  bookingId,
  bookingRevision: revision,
  reason,
});

/** The texts before 0336, each under its old name with `_before` behind it. */
function textsBefore(): string[] {
  const old = {
    booking_usage_terms: '0126_booking_exact_sets',
    booking_usage_owner: '0325_several_units',
    booking_owner_pauses: '0282_booking_down_time',
    booking_owner_corrections: '0293_booking_corrections',
    booking_owner_undone: '0293_booking_corrections',
    booking_owner_corrected: '0293_booking_corrections',
    booking_owner_stock: '0304_late_hand_over_stock',
    booking_owner_usage: '0062_booking_recovery',
    booking_owner_live: '0293_booking_corrections',
  };
  const names = new RegExp(`\\b(${Object.keys(old).join('|')})\\(`, 'gu');
  return Object.entries(old).map(([name, file]) => {
    const text = readFileSync(`db/migrations/${file}.sql`, 'utf8');
    const [found] = [
      ...text.matchAll(
        new RegExp(
          `CREATE (?:OR REPLACE )?FUNCTION [a-z_]+\\.${name}\\([\\s\\S]*?\\$\\$[\\s\\S]*?\\$\\$;`,
          'gu',
        ),
      ),
    ].slice(-1);
    assert.ok(found, `${file} holds no ${name}`);
    return found[0]
      .replace(names, '$1_before(')
      .replace(/^CREATE (?:OR REPLACE )?/u, 'CREATE ');
  });
}

test(
  'CHARGE-FAST-1: one question for the use of all rows of a page',
  { timeout: 1_200_000 },
  async (t) => {
    const asked: string[] = [];
    const query = pg.Client.prototype.query;
    pg.Client.prototype.query = function (this: pg.Client, ...args: unknown[]) {
      const [first] = args as [string | { text?: string }];
      asked.push(typeof first === 'string' ? first : (first.text ?? ''));
      return (query as (...all: unknown[]) => unknown).apply(this, args);
    } as typeof query;
    t.after(() => {
      pg.Client.prototype.query = query;
    });
    await withBillingDraftsWorld(
      'charge-fast',
      {
        possession: { maxBackdateDays: 14, pause: true, exchange: true },
        chargeColumn: true,
      },
      { daily: '30' },
      async (w) => {
        const { read } = chargeReads(w);
        const rental = await chargeRentals(w);
        const clock = async (days: number) => {
          const at = civil(days, true) as { civil: string; zone: string };
          await w.pool.query(
            'UPDATE public.booking_test_clock SET instant = $1::timestamp AT TIME ZONE $2',
            [at.civil, at.zone],
          );
        };
        const back = async (name: string, held: number) => {
          const one = await rental(name, held);
          await one.back(await one.start());
          return one.s;
        };
        const issue = async (of: Awaited<ReturnType<typeof back>>) => {
          assert.equal(await w.generate(of.hire.recordId), 'succeeded');
          const [line] = await of.lines();
          assert.equal(await w.issue(line!.note, line!.amount), 'succeeded');
        };

        const waiting = (await rental('Waiting', 6)).s;
        const returned = await back('Back', 6);
        const outside = await rental('Out', 0);
        await outside.start();
        const swapped = await rental('Exchanged', 6);
        {
          const gone = await swapped.start();
          const other = await swapped.s.equipment();
          await clock(-17);
          await swapped.back(
            await swapped.s.book('exchange', {
              ...step(gone),
              replacementResourceId: other,
            }),
          );
        }
        const paused = await rental('Down', 6);
        {
          const gone = await paused.start();
          await clock(-18);
          const down = await paused.s.book('down', {
            ...step(gone),
            pauseReason: 'serviceInterrupted',
          });
          await clock(-16);
          await paused.back(await paused.s.book('works_again', step(down)));
        }
        const drafted = await back('Drafted', 5);
        assert.equal(await w.generate(drafted.hire.recordId), 'succeeded');
        const issued = await back('Issued', 3);
        await issue(issued);
        const stale = await rental('Longer', 8);
        {
          const gone = await stale.start();
          assert.equal(await w.generate(stale.s.hire.recordId), 'succeeded');
          await stale.back(gone);
        }
        /** Billed and not billed yet, by hand at 30.00 a day. */
        const expected = new Map([
          [returned.hire.recordId, ['0.00', '180.00']],
          [outside.s.hire.recordId, ['0.00', '420.00']],
          [swapped.s.hire.recordId, ['0.00', '180.00']],
          [paused.s.hire.recordId, ['0.00', '120.00']],
          [drafted.hire.recordId, ['150.00', '0.00']],
          [issued.hire.recordId, ['90.00', '0.00']],
          [stale.s.hire.recordId, ['0.00', '240.00']],
        ]);
        const ids = [...expected.keys(), waiting.hire.recordId];
        const figure = (
          cell: ReturnType<typeof cellsOf>[string] | undefined,
        ) => (cell?.status === 'charge' ? [cell.billed, cell.unbilled] : cell);

        await t.test(
          'eight rows of every kind: each its own figure, and one question for their use',
          async () => {
            asked.length = 0;
            const cells = cellsOf(await read(ids));
            const of = (name: string) =>
              asked.filter((sql) => sql.includes(`platform.${name}(`)).length;
            assert.deepEqual(
              [of('booking_owner_page'), of('booking_owner_usage')],
              [1, 0],
              'the use of a page must be asked once, not for each row',
            );
            for (const [id, amounts] of expected)
              assert.deepEqual(
                figure(cells[id]),
                amounts,
                'a row shows what another one is charged',
              );
            const none = cells[waiting.hire.recordId]!;
            assert.ok(none.status === 'refused', JSON.stringify(none));
            assert.match(none.reason, /No hand-over is recorded/u);
          },
        );

        await t.test('a row by itself shows the same', async () => {
          for (const [id, amounts] of expected)
            assert.deepEqual(figure(cellsOf(await read([id]))[id]), amounts);
        });

        const { release, fence } = (
          await w.pool.query<{ release: string; fence: string }>(
            'SELECT release_id::text AS release, fence::text AS fence FROM platform.active_release_pointers WHERE (tenant_id, environment_id) = ($1, $2)',
            [w.tenant, w.environment],
          )
        ).rows[0]!;
        const person = (
          await w.pool.query<{ id: string }>(
            `SELECT m.principal_id::text AS id FROM platform.current_policy_memberships m
               JOIN platform.current_policy_roles r USING (tenant_id, environment_id, role_id)
              WHERE (m.tenant_id, m.environment_id) = ($1, $2) AND r.role_key = 'local-demo-full-release'
              ORDER BY m.principal_id LIMIT 1`,
            [w.tenant, w.environment],
          )
        ).rows[0]!.id;
        /** Work of one person in a transaction that leaves nothing behind. */
        const undone = async <T>(run: (db: pg.PoolClient) => Promise<T>) => {
          const db = await w.pool.connect();
          try {
            await db.query('BEGIN');
            await db.query(
              "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true),set_config('north_star.principal_id',$3,true)",
              [w.tenant, w.environment, person],
            );
            return await run(db);
          } finally {
            await db.query('ROLLBACK');
            db.release();
          }
        };
        const window = ['0001-01-01T00:00:00Z', '2100-01-01T00:00:00Z'];
        const page = async (
          db: pg.PoolClient,
          records: readonly string[],
          period: readonly (string | null)[] = window,
          at = fence,
        ) =>
          (
            await db.query<{
              record: string;
              answer: Record<string, unknown> | null;
              refused: string | null;
            }>(
              'SELECT record::text, answer, refused FROM platform.booking_owner_page($1,$2,$3,$4,$5,$6)',
              [release, at, BOOKINGS, records, ...period],
            )
          ).rows;

        await t.test(
          'the page, and each single read, answer to the byte as the texts before',
          () =>
            undone(async (db) => {
              await db.query('SET LOCAL check_function_bodies = off');
              for (const text of textsBefore()) await db.query(text);
              const uses = await page(db, ids);
              const lives = await page(db, ids, [null, null]);
              assert.deepEqual([uses.length, lives.length], [8, 8]);
              const strip = 'asOf';
              for (const id of ids) {
                const { rows } = await db.query<Record<string, unknown>>(
                  `SELECT platform.booking_owner_usage_before($1,$2,$3,$4,$5,$6,NULL,NULL,64)-'${strip}' AS use,
                          platform.booking_owner_usage($1,$2,$3,$4,$5,$6,NULL,NULL,64)-'${strip}' AS use_now,
                          platform.booking_owner_live_before($1,$2,$3,$4)-'${strip}' AS live,
                          platform.booking_owner_live($1,$2,$3,$4)-'${strip}' AS live_now,
                          platform.booking_owner_usage_before($1,$2,$3,$4,$5,$6,0,NULL,2)-'${strip}' AS changes,
                          platform.booking_owner_usage($1,$2,$3,$4,$5,$6,0,NULL,2)-'${strip}' AS changes_now`,
                  [release, fence, BOOKINGS, id, ...window],
                );
                const was = rows[0]!;
                const own = (of: typeof uses) => {
                  const { asOf, ...rest } = of.find(
                    (r) => r.record === id,
                  )!.answer!;
                  assert.equal(typeof asOf, 'string');
                  return rest;
                };
                assert.deepEqual(own(uses), was.use);
                assert.deepEqual(own(lives), was.live);
                assert.deepEqual(was.use_now, was.use);
                assert.deepEqual(was.live_now, was.live);
                assert.deepEqual(was.changes_now, was.changes);
              }
            }),
        );

        await t.test(
          'a record of another company, an archived one, and one that is not there, are refused alone; the others are answered',
          async () => {
            const elsewhere = (await w.service('Elsewhere')).hire.recordId;
            const archived = (await w.service('Archived')).hire.recordId;
            const nowhere = '00000000-0000-4000-8000-00000000dead';
            await undone(async (db) => {
              const { table, company } = w.physical(AGREEMENT);
              await db.query(`ALTER TABLE ${table} DISABLE TRIGGER ALL`);
              await db.query(
                `UPDATE ${table} SET ${company} = $1 WHERE record_id = $2`,
                ['74000000-0000-4000-8000-0000000000bb', elsewhere],
              );
              await db.query(
                `UPDATE ${table} SET archived_at = statement_timestamp() WHERE record_id = $1`,
                [archived],
              );
              const { rowCount } = await db.query(
                'UPDATE platform.current_policy_memberships SET legal_entity_id = $1 WHERE principal_id = $2 AND revoked_at IS NULL',
                [COMPANY, person],
              );
              assert.ok(rowCount);
              await db.query('SET LOCAL ROLE north_star_runtime');
              const records = [
                returned.hire.recordId,
                elsewhere,
                archived,
                nowhere,
              ];
              for (const period of [window, [null, null]]) {
                const rows = await page(db, records, period);
                assert.deepEqual(
                  records.map((id) => {
                    const row = rows.find((one) => one.record === id)!;
                    return [row.answer !== null, row.refused];
                  }),
                  [
                    [true, null],
                    [false, REFUSED],
                    [false, REFUSED],
                    [false, REFUSED],
                  ],
                  'a page told of a record of another company',
                );
              }
            });
          },
        );

        await t.test(
          'without the right to see bookings no row is answered, and an older release or a page too long is refused whole',
          async () => {
            await permissionGrant(w, 'custom_agreement_bookings', true);
            try {
              await undone(async (db) => {
                await db.query('SET LOCAL ROLE north_star_runtime');
                for (const period of [window, [null, null]])
                  assert.deepEqual(
                    (await page(db, ids, period)).map((row) => [
                      row.answer,
                      row.refused,
                    ]),
                    ids.map(() => [null, REFUSED]),
                    'a page was answered without the bookings permission',
                  );
              });
            } finally {
              await permissionGrant(w, 'custom_agreement_bookings', false);
            }
            const whole = async (
              message: string,
              ...rest: [string[], (string | null)[]?, string?]
            ) =>
              undone(async (db) => {
                await db.query('SET LOCAL ROLE north_star_runtime');
                await assert.rejects(page(db, ...rest), { message });
              });
            await whole('booking.staleRelease', ids, window, '999999');
            await whole(
              'booking.invalidUsagePage',
              Array.from(
                { length: 51 },
                (_, k) => `00000000-0000-4000-8000-0000000000${String(k + 10)}`,
              ),
            );
          },
        );
      },
    );
  },
);
