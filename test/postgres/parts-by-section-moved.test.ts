// postgres-suite: postgres-607 (estimate 200 s)
/**
 * PARTS-BY-SECTION-1 on PostgreSQL: a line goes to another section, by the yes
 * its page takes, and its cost goes along once, on that day.
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import test from 'node:test';

import { COMPANY } from '../agent/agent-world.js';
import { setClosedThroughAsOwner } from '../helpers/ledger-closed-through-fixture.js';
import { SECTION_STEPS, sectionWorld } from '../helpers/parts-by-section.js';
import { JOB, SECTION } from '../helpers/proof2-make-build.js';
import { withMakeWorld } from '../helpers/proof2-make-open.js';
import { day, refused, workshop } from '../helpers/proof2-make-world.js';

test('a line moved to another section takes its cost along once', (t) =>
  withMakeWorld('parts-by-section-moved', SECTION_STEPS, async (company) => {
    const w = await workshop(company);
    await w.enableAll();
    const s = sectionWorld(w);
    const bracket = await w.item('BRACKET');
    const bought = await (await w.buy([[bracket, '10', '7.25']])).receive();
    const p = await s.project('Stairs');
    const frame = await s.section('Frame', p);
    const gate = await s.section('Gate', p);
    const job = await w.job('W-1', [], {}, { project: p }, false);
    const first = await s.line(job.id, 1, bracket, '3', frame);
    await s.line(job.id, 2, bracket, '1', gate);
    await w.move(JOB, job.id, 'open');
    const slip = await w.take(job.id);
    const month = (ahead = 0) => {
      const [year, at] = day().split('-').map(Number);
      return new Date(Date.UTC(year!, at! - 1 + ahead, 15))
        .toISOString()
        .slice(0, 7);
    };
    const entries = async () =>
      Number(
        (
          await w.pool.query<{ n: string }>(
            'SELECT count(*)::text AS n FROM platform.ledger_entries',
          )
        ).rows[0]!.n,
      );
    const books = await w.ledger();
    const booked = await entries();

    await t.test(
      'next month: 21.75 leaves the frame and comes to the gate, this month stays',
      async () => {
        await w.clock(`${month(1)}-15T17:00:00Z`);
        const seen = await s.moveLine(first, gate);
        assert.deepEqual(
          [seen.from?.label, seen.to.label, seen.day.slice(0, 7), seen.cost],
          [
            'Sections Frame',
            'Sections Gate',
            month(1),
            [{ currency: 'CAD', amount: '21.75' }],
          ],
        );
        assert.deepEqual(await s.parts(SECTION, gate), ['29.00']);
        assert.deepEqual(await s.months(frame), [
          `${month()} 21.75`,
          `${month(1)} -21.75`,
        ]);
        assert.deepEqual(await s.months(gate), [
          `${month()} 7.25`,
          `${month(1)} 21.75`,
        ]);
        assert.deepEqual(await s.parts(JOB, job.id), ['29.00']);
        assert.deepEqual(await w.ledger(), books, 'the books changed');
        assert.equal(await entries(), booked, 'something was posted');
      },
    );
    await t.test(
      'what comes back and what costs more later go to where the line is now',
      async () => {
        await w.putBack(slip, ['1', '0']);
        assert.deepEqual(await s.parts(SECTION, gate), ['21.75']);
        assert.deepEqual(await s.months(frame), [
          `${month()} 14.50`,
          `${month(1)} -14.50`,
        ]);
        const freight = await w.outside(null, '1');
        const added = await s.addCost(freight, '1', bought);
        assert.deepEqual(await s.parts(SECTION, gate), ['22.05']);
        assert.deepEqual(await s.on(JOB, job.id), ['Sections Gate 22.05']);
        await s.undoCost(freight, added);
        assert.deepEqual(await s.parts(SECTION, gate), ['21.75']);
      },
    );
    await t.test(
      'moved back in the same month it stands as before; to none it stands apart',
      async () => {
        await s.moveLine(first, frame);
        assert.deepEqual(await s.parts(SECTION, gate), ['7.25']);
        assert.deepEqual(await s.parts(SECTION, frame), ['14.50']);
        await s.set('line', first, null);
        assert.deepEqual(await s.on(JOB, job.id), [
          'Sections Gate 7.25',
          'null 14.50',
        ]);
        await s.moveLine(first, frame);
      },
    );
    await t.test(
      'books closed up to today: the move counts on the first open day',
      async () => {
        await w.clock(null);
        const end = new Date(
          Date.UTC(Number(day().slice(0, 4)), Number(day().slice(5, 7)) + 1, 0),
        );
        await setClosedThroughAsOwner(
          w.pool,
          'UPDATE platform.ledger_companies SET closed_through=$2 WHERE company_id=$1',
          [COMPANY, end.toISOString().slice(0, 10)],
        );
        const before = await s.months(frame);
        const { day: counts } = await s.moveLine(first, gate);
        assert.equal(counts, `${month(2)}-01`, 'the day the yes was given to');
        assert.deepEqual(await s.months(frame), [
          ...before,
          `${month(2)} -14.50`,
        ]);
        assert.deepEqual(await s.parts(SECTION, gate), ['21.75']);
      },
    );
    await t.test(
      'a section with lines cannot go to another job, nor a line to its section',
      async () => {
        const q = await s.project('Fence');
        assert.match(
          await refused(s.set('section', gate, q)),
          /stray \{"line":"[12]","part":"Sections","above":"Projects"\}/u,
        );
        const rail = await s.section('Rail', q);
        assert.deepEqual(await s.lookAt(first, rail), {
          kind: 'refused',
          reason: 'otherRecord',
        });
        assert.deepEqual(await s.parts(SECTION, gate), ['21.75']);
      },
    );
    await t.test(
      'who may not see what items cost reads no figure of it',
      async () => {
        const permission = 'northstar.app:permission.vendor_bill_read';
        const revoke = (at: string) =>
          w.pool.query(
            `UPDATE platform.current_policy_permission_grants SET revoked_at=${at} WHERE permission_id=$1`,
            [permission],
          );
        await revoke('now()');
        try {
          for (const [type, id] of [
            [SECTION, gate],
            [JOB, job.id],
          ] as const)
            assert.deepEqual((await w.world.read(type, id)).partsFor, {
              status: 'withheld',
            });
          const page = await w.page(SECTION, gate);
          assert.doesNotMatch(page, /21\.75/u);
          assert.match(page, /The cost of the parts is not shown to you\./u);
        } finally {
          await revoke('NULL');
        }
      },
    );
  }));
