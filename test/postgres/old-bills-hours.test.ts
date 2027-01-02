// postgres-suite: postgres-796 (estimate 80 s)
/** ADOPT-JOIN-1, by the reader of ADOPT-4: hours on an older bill that is made void after the books began can be billed again, once. */
import assert from 'node:assert/strict';
import test from 'node:test';
import { REPAIR, STANDS_STEPS } from '../helpers/billed-stands-fixture.js';
import { standsWorld } from '../helpers/billed-stands-world.js';
import { setClosedThroughAsOwner } from '../helpers/ledger-closed-through-fixture.js';
import { COMPANY } from '../agent/agent-world.js';
import { withMakeWorld } from '../helpers/proof2-make-open.js';

test('ADOPT-JOIN-1, old bills hours', { timeout: 560_000 }, (t) =>
  withMakeWorld('read-adopt-4-hours', STANDS_STEPS, async (made) => {
    // The helper's own press of the first day is retired in this design, on the base too: set by the owner of the tables.
    const books = async () => {
      const {
        rows: [s],
      } = await made.pool.query<{ t: string; e: string }>(
        'SELECT tenant_id AS t, environment_id AS e FROM platform.active_release_pointers LIMIT 1',
      );
      const scope = [s!.t, s!.e, COMPANY];
      await made.pool.query(
        'INSERT INTO platform.ledger_companies(tenant_id,environment_id,company_id,books_start) VALUES ($1,$2,$3,NULL) ON CONFLICT DO NOTHING',
        scope,
      );
      await made.pool.query(
        'INSERT INTO platform.ledger_entry_counters(tenant_id,environment_id,company_id) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING',
        scope,
      );
      for (const [code, role] of [
        ['1100', 'receivable'],
        ['4000', 'revenue'],
      ])
        await made.pool.query(
          'INSERT INTO platform.ledger_accounts(tenant_id,environment_id,company_id,account_id,account_code,kind_role_id,active,label) SELECT $1,$2,$3,gen_random_uuid(),$4,$5,true,$4 WHERE NOT EXISTS (SELECT FROM platform.ledger_accounts WHERE (tenant_id,environment_id,company_id,kind_role_id)=($1,$2,$3,$5))',
          [...scope, code, 'northstar.ledger:role.' + role],
        );
    };
    const w = Object.assign(
      Object.create(Object.getPrototypeOf(made) as object) as object,
      made,
      { books },
    ) as typeof made;
    const o = await standsWorld(w);
    const start = (day: string | null) =>
      setClosedThroughAsOwner(
        w.pool,
        'UPDATE platform.ledger_companies SET books_start=$1 WHERE company_id=$2',
        [day, COMPANY],
      );
    const notes = async (id: string) =>
      (
        await w.pool.query<{ n: string }>(
          "SELECT reason_code||' '||coalesce(not_posted,'entry') AS n FROM platform.open_item_post_dispositions WHERE record_id=$1 ORDER BY 1",
          [id],
        )
      ).rows.map((r) => r.n);
    const live = async (id: string) =>
      (
        await w.pool.query(
          'SELECT 1 FROM platform.open_item_supplied_lines WHERE released_at IS NULL AND sources @> $1::jsonb',
          [JSON.stringify([{ recordId: id }])],
        )
      ).rowCount;
    for (const before of [null, '2999-01-01'])
      await t.test(`first day ${String(before)}`, async () => {
        await start(before);
        const job = await o.repair('Hours ' + String(before), []);
        await o.move(REPAIR, job.id, 'open');
        await o.clocked(job.id, 120);
        const first = await o.issue((await o.billTime(job.id)).documentId);
        assert.equal(await o.draftTotal(first), '128.00');
        assert.deepEqual(await notes(first), [
          'openItem.issue booksNotStarted',
        ]);
        await start('2020-01-01');
        assert.equal(await o.voidSaid(first), 'done');
        assert.deepEqual(await notes(first), [
          'openItem.issue booksNotStarted',
          'openItem.void booksNotStarted',
        ]);
        assert.equal(
          await live(job.id),
          0,
          'the hours are kept by a void bill',
        );
        const again = await o.issue((await o.billTime(job.id)).documentId);
        assert.equal(await o.draftTotal(again), '128.00');
        assert.deepEqual(await notes(again), ['openItem.issue entry']);
        assert.equal(await live(job.id), 1);
      });
  }),
);
