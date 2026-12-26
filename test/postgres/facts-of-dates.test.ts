// postgres-suite: postgres-618 (estimate 200 s)
/**
 * FACTS-OF-DATES-1 on PostgreSQL: a generator is out from 3 June to 20 July.
 * 1 month, 2 weeks and 3 days allow 264 hours; 280 used are 16 over. A
 * corrected return moves the figures at the next read, and the issued invoice
 * keeps its amount. The second trade counts from dates people type, of the
 * visit, its contract and its lines. Test cases only (rule 17).
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { put } from '../helpers/hire-corrections.js';
import {
  CONTRACT,
  DATE_STEPS,
  HIRE,
  HIRE_SLOT,
  VISIT,
  VISIT_LINES,
} from '../helpers/facts-of-dates-steps.js';
import { hires, INVOICE, STANDARD } from '../helpers/proof-hire-price.js';
import {
  entity,
  field,
  N,
  withProofWorld,
  type ProofWorld,
} from '../helpers/proof-world.js';
import { COMPANY } from '../agent/agent-world.js';

const FIGURES = [
  'months_out',
  'weeks_out',
  'days_out',
  'hours_allowed',
  'hours_over',
];
const figures = async (w: ProofWorld, id: string) => {
  const { values } = await w.world.read(HIRE.local, id);
  return FIGURES.map((name) => {
    const value = values[field(`${HIRE.local}_${name}`)];
    return value === null || value === undefined ? null : Number(value);
  });
};

test('the time between two dates', { timeout: 900_000 }, async (t) => {
  await withProofWorld('facts-of-dates', DATE_STEPS, async (w) => {
    await w.books();
    const h = hires(w);
    const alder = await w.party('Alder');
    await h.priced(HIRE, alder, STANDARD);
    /** "Correct return" on the hire's own page, read and pressed. */
    const correctBack = async (id: string, civil: string) => {
      const url = w.urlOf(HIRE.local, id);
      const review = await put(
        {
          post: async (values: Record<string, string>) => {
            const answer = await fetch(url, {
              method: 'POST',
              redirect: 'manual',
              headers: {
                cookie: 'northstar-demo-actor=manager',
                origin: url.origin,
              },
              body: new URLSearchParams(values),
            });
            return { status: answer.status, html: await answer.text() };
          },
        } as never,
        'back',
        civil,
        `${HIRE.local}_pumps`,
      );
      assert.match(await review.press(), /data-task-result|: done/u);
    };

    await t.test(
      '264 allowed, 280 used, 16 over; a correction moves them, an issued invoice stays',
      async () => {
        const one = await h.hire(
          HIRE,
          alder,
          '2027-06-03T09:00',
          '2027-07-20T09:00',
        );
        await one.book();
        assert.deepEqual(await figures(w, one.id), [
          null,
          null,
          null,
          null,
          null,
        ]);
        assert.match(
          await one.page(),
          /Not known yet: nothing was handed over/u,
        );
        await one.out();
        assert.deepEqual(await figures(w, one.id), [
          null,
          null,
          null,
          null,
          null,
        ]);
        assert.match(await one.page(), /Not known yet: it is still out/u);
        await one.back('2027-07-20T09:00');
        await w.edit(HIRE.local, one.id, { hours_used: '280' });
        assert.deepEqual(await figures(w, one.id), [1, 2, 3, 264, 16]);

        assert.equal(await one.generate(), 'succeeded');
        const billed = await one.amounts();
        const invoice = await one.issue('2027-07-20');
        // Really back a day and an hour earlier: a started day is a day.
        await correctBack(one.id, '2027-07-19T08:00');
        assert.deepEqual(await figures(w, one.id), [1, 2, 2, 256, 24]);
        await correctBack(one.id, '2027-07-19T09:05');
        assert.deepEqual(await figures(w, one.id), [1, 2, 3, 264, 16]);
        await correctBack(one.id, '2027-07-03T09:00');
        assert.deepEqual(await figures(w, one.id), [1, 0, 0, 160, 120]);
        assert.deepEqual(await one.amounts(), billed);
        assert.equal(await w.state(INVOICE, invoice), 'open');
      },
    );

    await t.test(
      'an exchange is one time; who may not see bookings reads Hidden',
      async () => {
        const [first, second] = [await h.pump('G-1'), await h.pump('G-2')];
        const one = await h.hire(
          HIRE,
          alder,
          '2027-08-03T09:00',
          '2027-08-20T09:00',
          first,
        );
        await one.book();
        await one.out();
        await one.exchange('2027-08-05T12:00', second);
        // The first one is back, the second still out: no time yet.
        assert.deepEqual(
          (await figures(w, one.id)).slice(0, 4),
          [null, null, null, null],
          'a time of a booking that is still out',
        );
        await one.back('2027-08-20T09:00');
        assert.deepEqual(
          (await figures(w, one.id)).slice(0, 4),
          [0, 2, 3, 104],
        );
        // The database decides once more, for itself, by the bookings' own right.
        const asked = async (permission: string, company: string = COMPANY) => {
          const client = await w.pool.connect();
          try {
            await client.query('BEGIN');
            const { rows: who } = await client.query<{
              t: string;
              e: string;
              p: string;
            }>(
              `SELECT m.tenant_id::text AS t, m.environment_id::text AS e, m.principal_id::text AS p
               FROM platform.current_policy_memberships m
               JOIN platform.current_policy_permission_grants g USING (tenant_id,environment_id,role_id)
              WHERE g.permission_id=$1 AND g.resource_id=$2 AND m.revoked_at IS NULL LIMIT 1`,
              [READ, entity(HIRE.local)],
            );
            await client.query(
              `SELECT set_config('north_star.tenant_id',$1,true), set_config('north_star.environment_id',$2,true), set_config('north_star.principal_id',$3,true)`,
              [who[0]!.t, who[0]!.e, who[0]!.p],
            );
            const { rows } = await client.query(
              'SELECT * FROM platform.booking_moments_for_records($1,$2,$3,$4,$5)',
              [permission, entity(HIRE.local), HIRE_SLOT, [one.id], [company]],
            );
            return rows as { whole: boolean; out_at: Date | null }[];
          } finally {
            await client.query('ROLLBACK');
            client.release();
          }
        };
        const { rows: grants } = await w.pool.query<{ id: string }>(
          `SELECT DISTINCT permission_id AS id FROM platform.current_policy_permission_grants WHERE resource_id=$1 AND permission_id LIKE '%booking%'`,
          [entity(HIRE.local)],
        );
        const READ = grants.find(({ id }) => /bookings/u.test(id))!.id;
        const [mine] = await asked(READ);
        assert.equal(mine!.whole, true);
        assert.deepEqual(
          await asked(`${N}permission.nobody_has_this`),
          [],
          'somebody without the right read the bookings',
        );
        // Another company's name on it finds nothing of it.
        const other = '00000000-0000-4000-8000-00000000abcd';
        for (const row of await asked(READ, other))
          assert.equal(row.out_at, null, 'read under another company');
      },
    );

    await t.test(
      'dates people type: of the record, of its contract, of its header',
      async () => {
        const contract = await w.create(CONTRACT, {
          name: 'Yearly',
          began: '2026-01-31',
        });
        const visit = await w.create(
          VISIT,
          { name: 'Press', out: '2026-06-03', back: '2026-07-20' },
          { contract },
        );
        const read = async () => {
          const { values } = await w.world.read(VISIT, visit);
          return ['hours_allowed', 'contract_months'].map((name) =>
            values[field(`${VISIT}_${name}`)] == null
              ? null
              : Number(values[field(`${VISIT}_${name}`)]),
          );
        };
        assert.deepEqual(await read(), [264, 5]);
        const line = await w.create(
          VISIT_LINES,
          { line_number: '1', machine: 'Press', checked: '2026-06-24' },
          { parent: visit },
        );
        const weeks = async () => {
          const { values } = await w.world.read(VISIT_LINES, line);
          const value = values[field(`${VISIT_LINES}_weeks_before_the_check`)];
          return value == null ? null : Number(value);
        };
        assert.equal(await weeks(), 3);
        // Corrected: the record's own at once, and its lines with it.
        await w.edit(VISIT, visit, { out: '2026-06-10' });
        assert.deepEqual(await read(), [160 + 40 + 24, 5]);
        assert.equal(await weeks(), 2);
        await w.edit(VISIT, visit, { back: '2026-06-09' });
        assert.deepEqual(await read(), [null, 4]);
        // A contract corrected by itself is read at the next save of the visit.
        await w.edit(CONTRACT, contract, { began: '2026-03-31' });
        assert.deepEqual(await read(), [null, 4]);
        await w.edit(VISIT, visit, { back: '2026-07-20' });
        assert.deepEqual(await read(), [224, 3]);
      },
    );
  });
});
