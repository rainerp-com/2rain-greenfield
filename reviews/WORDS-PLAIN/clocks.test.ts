// READ-WORDS-PLAIN: the reader's presses that hold. Copy to test/postgres/. Green on 8f7ef28ede.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import { COMPANY, NS } from '../agent/agent-world.js';
import { saidOf } from '../helpers/page-says.js';
import { correctionsRelease } from '../helpers/time-corrections-fixture.js';
import { CALL, VISIT } from '../helpers/time-billing-fixture.js';
import { timeBillingWorld } from '../helpers/time-billing-world.js';
import { memberships } from '../helpers/time-clock-world.js';

test('a clock and the archive', async (t) => {
  const s = await timeBillingWorld('reader-clock', correctionsRelease());
  const { w } = s;
  const { ana, ben } = w;
  let at = Date.parse('2031-03-04T06:00:00Z');
  const tick = (m = 1) => w.clock(new Date((at += m * 60_000)).toISOString());
  const record = async (l: string, label: string, company: string = COMPANY, recordId: string = randomUUID()) => {
    await w.world.invoke(`${l}_create`, {
      recordId, legalEntityId: company,
      values: { [`${NS}:field.${l}_name`]: label, [`${NS}:field.${l}_currency`]: 'CAD' },
      relations: { [`${NS}:relation.${l}_customer`]: s.customer },
    } as never);
    return recordId;
  };
  const gone = async (l: string, id: string) =>
    (await w.admin.query(`SELECT archived_at IS NOT NULL g, revision::int r FROM north_star_module.${physicalNameFor('table', `${NS}:entity.${l}`)} WHERE record_id=$1`, [id])).rows[0];
  const archive = (l: string, id: string, key: string = randomUUID()) =>
    saidOf(w.invoke('manager', `${l}_archive`, { recordId: id, expectedRevision: 1 }, key));
  const BEN = /^Ben Okafor is still clocked in on this record\./u;

  await t.test('refused with nothing written; the same press goes afterwards', async () => {
    const [id, key] = [await record(VISIT, 'A'), randomUUID()];
    await tick();
    const e = await w.clockIn(ben, VISIT, id);
    await tick(21 * 24 * 60);
    assert.match(await archive(VISIT, id, key), BEN);
    assert.deepEqual(await gone(VISIT, id), { g: false, r: 1 });
    await w.clockOut(ben, VISIT, id, String(e.entryId), 1);
    assert.equal(await archive(VISIT, id, key), 'It went.');
  });
  await t.test('another type with the same id; another own company', async () => {
    const id = randomUUID();
    await record(CALL, 'same', COMPANY, id);
    await record(VISIT, 'same', COMPANY, id);
    const inB = await record(CALL, 'in B', w.companyB);
    await tick();
    await w.clockIn(ben, CALL, id);
    assert.equal(await archive(VISIT, id), 'It went.');
    await tick(); await w.settle();
    await w.clockIn(ben, CALL, inB);
    assert.match(await archive(CALL, inB), BEN);
    await memberships(w, ana, [COMPANY]);
    assert.doesNotMatch(await archive(CALL, inB), /Ben|clocked/u);
    await memberships(w, ana, [null]);
    await tick(); await w.settle();
  });
  await t.test('at the same moment', async () => {
    for (let i = 0; i < 12; i += 1) {
      const id = await record(CALL, `race ${String(i)}`);
      await tick();
      const [, said] = await Promise.all([
        w.clockIn(ben, CALL, id).catch(() => null),
        new Promise((r) => setTimeout(r, i * 6)).then(() => archive(CALL, id)),
      ]);
      const open = (await w.heads()).some((h) => h.record_id === id && h.state === 'open');
      assert.equal((await gone(CALL, id)).g, !open, said);
      await tick(); await w.settle();
    }
  });
  await t.test('200 of a list with one clock', async () => {
    const ids: string[] = [];
    for (let i = 0; i < 200; i += 1) ids.push(await record(CALL, `Bulk ${String(i)}`));
    await tick();
    await w.clockIn(ben, CALL, ids[77]!);
    const jobs = w.world.runtime.bulkJobs!;
    const { job } = await w.run('manager', (v) => jobs.prepare(v, COMPANY, {
      operationId: `${NS}:operation.${CALL}_archive`, queryId: `${NS}:query.${CALL}_list`, change: {},
      list: { [`${NS}:parameter.${CALL}_list_legal_entity_scope`]: COMPANY, list: { search: 'Bulk ' } },
    }));
    await w.run('manager', (v) => jobs.begin(v, COMPANY, job.jobId, randomUUID(), null));
    const end = await w.run('manager', (v) => jobs.advance(v, COMPANY, job.jobId, 90_000));
    assert.deepEqual([end.done, end.failed], [199, 1]);
    assert.match((await w.run('manager', (v) => jobs.reasons(v, COMPANY, job.jobId)))[0]!.why!, BEN);
    await tick(); await w.settle();
  });
  await w.close();
});
