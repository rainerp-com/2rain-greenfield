// postgres-suite: postgres-681 (estimate 240 s)
/**
 * RENT-STOPS-1 on PostgreSQL: two people at once, the rights, another company,
 * and the choice taken off while one is on the truck. A driver's "Collected"
 * beside the office's stop, a correction and a bill, in both orders: whoever is
 * second is refused in words or finds it done, the database ends nobody, and
 * the bill counts what stands. 30.00 a day; day n is n days after the hand-over
 * on 4 May 2026, 09:00.
 *
 * Hires and machines are a test case only (rule 17).
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import pg from 'pg';

import { slotMomentsMember } from '../../packages/customization/src/booking-slot-moments.js';
import { readPlaces } from '../../packages/postgres-provider/src/booking-places.js';
import { withTrustedRequestRead } from '../../packages/postgres-provider/src/request-context.js';
import { AuthenticatedRequestEntryAdapter } from '../../packages/runtime/src/request-context.js';
import { parsePinnedOperationCatalog } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { COMPANY } from '../agent/agent-world.js';
import { hireInvoices, publishedEarlier } from '../helpers/hire-invoices.js';
import { pauseSteps } from '../helpers/pause-steps.js';
import { pressedTogether } from '../helpers/pool-of-one.js';
import {
  controls,
  DAY,
  HOUR,
  withHires,
  words,
  type HireRule,
} from '../helpers/rate-hires.js';
import { readyPages } from '../helpers/ready-to-bill.js';

const TYPE = {
  local: 'custom_hires',
  label: 'Hires',
  tools: 'Pumps',
  schedule: 'days7',
  rule: 'Daily',
  units: ['day'],
  prices: ['30'],
  downTime: true,
  chargeStop: true,
  moments: true,
} as const satisfies HireRule;
const NS = 'northstar.app:';
const SLOT = `${NS}slot.custom_hires_pumps`;
const START = '2026-05-04T09:00';
const at = (days: number) =>
  new Date(Date.parse('2026-05-04T15:00:00.000Z') + days * DAY).toISOString();
const STOP = 'operatorRequested';
const manager = { headers: { cookie: 'northstar-demo-actor=manager' } };
/** What a person may read who came second; never the database's own words. */
const SECOND = /booking\.|changed|stale|revision|review/iu;

test(
  'RENT-STOPS-1: two at once, rights, another company, the choice taken off',
  { timeout: 900_000 },
  async (t) => {
    await withHires(
      'rent-stops-together',
      [TYPE],
      false,
      async ({ app, pool, world, hire, customer, review, change }) => {
        const priced = await hire(TYPE, START, 60);
        const done = await priced.post(
          controls(
            (await review(priced, TYPE.prices)).html,
            'confirmationGrant',
          ),
        );
        assert.equal(done.status, 303, words(done.html));
        await publishedEarlier({ pool });
        const books = await hireInvoices({ app, pool, world });
        const ready = readyPages({ app, pool }, TYPE.local);
        const { step, stop, collect, correctMoment, moment } = pauseSteps(
          { pool, world },
          TYPE,
        );
        type Hire = Awaited<ReturnType<typeof hire>>;
        const out = async (party?: string) => {
          const on = await hire(TYPE, START, 60, party);
          await on.out(null);
          return on;
        };
        const back = async (on: Hire, day: number) => {
          await on.elapsed(day * DAY);
          await step(on, 'return');
          await on.elapsed(day * DAY + HOUR);
        };
        const total = async (on: Hire) =>
          (await ready.standing(on)).reduce((sum, l) => sum + +l.cents, 0) /
          100;
        const generated = async (on: Hire) => {
          for (let k = 0; k < 6; k++)
            if (/Nothing new to charge\./u.test(await on.generate())) break;
          return total(on);
        };
        const ended = async () =>
          (
            await pool.query<{ n: string }>(
              'SELECT deadlocks::text AS n FROM pg_stat_database WHERE datname=current_database()',
            )
          ).rows[0]!.n;
        /** Both pressed at one moment, the first a little ahead or behind. */
        const together = async (
          what: string,
          first: () => Promise<unknown>,
          second: () => Promise<unknown>,
        ) => {
          const settled = (press: () => Promise<unknown>) =>
            press().then(
              () => null,
              (error: unknown) => String((error as Error).message),
            );
          const said = await pressedTogether(what, () => [
            settled(first),
            settled(second),
          ]);
          for (const words of said)
            if (words !== null) {
              assert.match(words, SECOND, what);
              assert.doesNotMatch(words, /deadlock|40P01|could not serialize/u);
            }
          assert.ok(said.includes(null), `${what}: neither was done`);
          return said.map((one) => one === null);
        };

        await t.test(
          '“Collected” beside the stop, beside a correction, beside a bill and its issue',
          async () => {
            const before = await ended();
            for (const swapped of [false, true]) {
              const pair = (
                what: string,
                a: () => Promise<unknown>,
                b: () => Promise<unknown>,
              ) =>
                swapped
                  ? together(what, b, a).then(([x, y]) => [y, x])
                  : together(what, a, b);
              // The stop of day 6 and the collection of day 7.
              const one = await out();
              await one.elapsed(7 * DAY);
              const [collected, stopped] = await pair(
                'collected and stop',
                () => collect(one),
                () => stop(one, at(6)),
              );
              if (!collected) await collect(one);
              if (!stopped) await stop(one, at(6));
              await back(one, 8);
              assert.equal(await generated(one), 180);

              // The stop is put right to day 5 meanwhile.
              const two = await out();
              await two.elapsed(6 * DAY);
              await stop(two);
              await two.elapsed(7 * DAY);
              const [fetched, corrected] = await pair(
                'collected and a correction',
                () => collect(two),
                () => correctMoment(two, STOP, at(5)),
              );
              if (!fetched) await collect(two);
              if (!corrected) await correctMoment(two, STOP, at(5));
              await back(two, 8);
              assert.equal(await generated(two), 150);

              // A bill of the first week is drafted meanwhile, then issued.
              const three = await out(
                await customer(swapped ? 'Third B' : 'Third A'),
              );
              await three.elapsed(7 * DAY + HOUR);
              const { press } = await three.prepare();
              await pair(
                'collected and a bill',
                () => collect(three, at(6)),
                press,
              );
              if (!(await moment(three, 'collected')))
                await collect(three, at(6));
              await back(three, 8);
              assert.equal(await generated(three), 180);
              const [line] = await ready.standing(three);
              const wrong = (await moment(three, 'collected'))!;
              await pair(
                'issue and a correction',
                () => books.issue(line!, '2026-05-12', '180'),
                () => correctMoment(three, 'collected', at(7)),
              );
              const now = (await moment(three, 'collected'))!;
              if (now.revision === wrong.revision)
                await correctMoment(three, 'collected', at(7));
              // 180.00 stands issued and 30.00 follows, or one bill has both.
              assert.equal(await generated(three), 210);
            }
            assert.equal(await ended(), before, 'the database ended somebody');
          },
        );

        await t.test(
          'who may not record a return records no collection; who may not correct puts nothing right',
          async () => {
            const on = await out();
            await on.elapsed(8 * DAY);
            const operations = await app.runtime.entry.run(manager, (view) =>
              Promise.resolve(
                parsePinnedOperationCatalog(view.projections.operation.payload),
              ),
            );
            const rightOf = (verb: string) =>
              operations.find(
                ({ operationId }) =>
                  operationId === `${NS}operation.custom_hires_pumps_${verb}`,
              )!.permissionId;
            assert.equal(rightOf('collected'), rightOf('return'));
            const without = async (
              right: string,
              work: () => Promise<unknown>,
            ) => {
              const set = (on: boolean) =>
                pool.query(
                  `UPDATE platform.current_policy_permission_grants SET revoked_at=${on ? 'NULL' : 'statement_timestamp()'} WHERE permission_id=$1`,
                  [right],
                );
              await set(false);
              try {
                await work();
              } finally {
                await set(true);
              }
            };
            await without(rightOf('return'), () => assert.rejects(collect(on)));
            assert.equal(await moment(on, 'collected'), undefined);
            await stop(on, at(7));
            await collect(on);
            await without(rightOf('correct_moment'), async () => {
              await assert.rejects(correctMoment(on, STOP, at(6)));
              await assert.rejects(correctMoment(on, 'collected'));
            });
            assert.equal(
              (await moment(on, STOP))!.start.toISOString(),
              at(7),
              'nothing changed',
            );
            // The database asks again, whatever door it comes from.
            const { rows } = await pool.query<{ public: boolean }>(
              `SELECT bool_or(has_function_privilege('north_star_runtime', p.oid, 'EXECUTE') OR has_function_privilege('public', p.oid, 'EXECUTE')) AS public
                 FROM pg_proc p WHERE p.pronamespace='north_star_internal'::regnamespace
                  AND p.proname IN ('booking_correct_moment','booking_late_moment')`,
            );
            assert.equal(rows[0]!.public, false);
          },
        );

        await t.test(
          'another company, and who may not read the bookings, learn nothing of it',
          async () => {
            const on = await out();
            await on.elapsed(5 * DAY);
            await collect(on);
            const [unit] = on.booked;
            const entity = `${NS}entity.custom_pumps`;
            const place = (company = COMPANY) =>
              app.runtime.entry.run(manager, async (view) =>
                (
                  await app.runtime.bookingPlaces(view, company, entity, [
                    unit!,
                  ])
                )?.get(unit!),
              );
            assert.equal(await place(), 'On its way back');
            // The hire is of another company, whose bookings this person may not
            // read; what is booked may be shared by both.
            const elsewhere = async (company: string, own: string | null) => {
              const client = await pool.connect();
              try {
                await client.query("SET session_replication_role = 'replica'");
                await client.query(
                  'UPDATE platform.booking_owner_cursors SET company_id=$2 WHERE record_id=$1',
                  [on.recordId, company],
                );
                await client.query(
                  `UPDATE platform.current_policy_memberships m SET legal_entity_id=$1
                    WHERE m.revoked_at IS NULL AND (m.legal_entity_id IS NULL OR m.legal_entity_id=$2)`,
                  [own, COMPANY],
                );
              } finally {
                await client.query("SET session_replication_role = 'origin'");
                client.release();
              }
            };
            const { rows: whole } = await pool.query(
              'SELECT 1 FROM platform.current_policy_memberships WHERE legal_entity_id=$1',
              [COMPANY],
            );
            assert.equal(
              whole.length,
              0,
              'every membership is for all companies',
            );
            await elsewhere(randomUUID(), COMPANY);
            try {
              assert.equal(await place(), 'With the customer');
            } finally {
              await elsewhere(COMPANY, null);
            }
            assert.equal(await place(), 'On its way back');
            const { host, port, database } = pool.options;
            const runtime = new pg.Pool({
              host,
              port,
              database,
              user: 'north_star_runtime',
            });
            try {
              const read = (tenantId?: string) =>
                app.runtime.entry.run(manager, async (view) =>
                  withTrustedRequestRead(
                    runtime,
                    await new AuthenticatedRequestEntryAdapter(() =>
                      Promise.resolve({
                        tenantId: tenantId ?? view.tenantId,
                        environmentId: view.environmentId,
                        principalId: view.principalId,
                      }),
                    ).enter({}),
                    (client) => readPlaces(client, entity, [unit!]),
                  ),
                );
              assert.equal((await read()).length, 1);
              assert.deepEqual(await read(randomUUID()), []);
            } finally {
              await runtime.end();
            }
            // Without the bookings of the hire it is out, and no more is said.
            const { rows } = await pool.query<{ id: string }>(
              `UPDATE platform.current_policy_permission_grants SET revoked_at=statement_timestamp()
                WHERE permission_id LIKE '%custom_hires%bookings%' AND revoked_at IS NULL RETURNING permission_id AS id`,
            );
            assert.ok(rows.length);
            try {
              assert.equal(await place(), 'With the customer');
            } finally {
              await pool.query(
                'UPDATE platform.current_policy_permission_grants SET revoked_at=NULL WHERE permission_id=ANY($1)',
                [rows.map(({ id }) => id)],
              );
            }
          },
        );

        await t.test(
          'the choice is taken off while one is on the truck: still not charged, still held, and its return works',
          async () => {
            const on = await out();
            await on.elapsed(5 * DAY);
            await collect(on);
            const [unit] = on.booked;
            await change([slotMomentsMember(SLOT, false) as never]);
            await assert.rejects(correctMoment(on, 'collected', at(4)));
            assert.doesNotMatch(
              words(await on.get()),
              /Correct when it was collected/u,
            );
            const other = await hire(TYPE, START, 60);
            await assert.rejects(
              other.step('hold', {
                resourceId: unit,
                quantity: '1',
                interval: {
                  kind: 'time',
                  start: '2026-05-11T09:00',
                  end: '2026-05-13T09:00',
                },
              }),
              /booking\./u,
            );
            await back(on, 8);
            assert.equal(await generated(on), 150);
            // One that went out after it goes by its return.
            const plain = await out();
            await back(plain, 8);
            assert.equal(await generated(plain), 240);
            assert.equal(
              await app.runtime.entry.run(manager, (view) =>
                app.runtime.bookingPlaces(
                  view,
                  COMPANY,
                  `${NS}entity.custom_pumps`,
                  [unit!],
                ),
              ),
              null,
              'no place is named without the choice',
            );
          },
        );
      },
      { onTestClock: true, credits: true },
    );
  },
);
