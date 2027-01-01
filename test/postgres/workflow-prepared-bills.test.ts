// postgres-suite: postgres-897 (estimate 200 s)
/**
 * STANDING-YES-1, slice 1, on PostgreSQL: the hours and the lines of a job,
 * billed by what a company's own workflow prepared. The person reads the lines
 * that the draft would have, each with its amount, before anything is made.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { readCompiledSurfaceManifest } from '../../apps/web/src/surface-contract.js';
import { ordinaryWords } from '../../apps/web/src/surface-runtime.js';
import { canonicalizeAndHash } from '../../packages/canonical-model/src/index.js';
import type { StepThing } from '../../packages/postgres-provider/src/step-engines.js';
import { COMPANY, NS } from '../agent/agent-world.js';
import {
  BILL,
  JOB,
  releaseOf,
  timeBillingAuthored,
} from '../helpers/time-billing-fixture.js';
import { TIME, timeBillingWorld } from '../helpers/time-billing-world.js';
import { deskOver } from '../helpers/workflow-flow-desk.js';
import { J, NUDGE, nudgesFor } from '../helpers/workflow-prepared-world.js';

test('hours and lines are billed by a person’s yes to what code prepared, once', async () => {
  const designOf = (before: readonly unknown[] = []) =>
    timeBillingAuthored(
      undefined,
      [NUDGE, ...before].map((change) => () => change),
    );
  const release = releaseOf(designOf().authored);
  const s = await timeBillingWorld('workflow-prepared-bills', release);
  const { runtime, databaseUrl, tenantSlug } = s.w.world;
  const url = new URL(databaseUrl);
  const desk = await deskOver(
    runtime,
    {
      compiledApplication: release as never,
      databaseUrl,
      tenantSlug,
    },
    { database: url.pathname.slice(1) },
    s.w.admin,
    ['nudge'],
    designOf,
  );
  await desk.automate(
    nudgesFor({
      hours: { act: `${NS}:operation.${TIME(JOB)}` },
      lines: { act: `${NS}:operation.${JOB}_customer_bill_generate` },
    }),
  );
  const job = await s.job('Prepared');
  await s.clocked(s.w.ben, JOB, job, '2025-02-10T16:00:00Z', 60);
  await s.move(JOB, job, 'approve_time');
  const engine = desk.engines.of('sayYes')!;
  const bills = async () =>
    (await desk.world.list(`${NS}:query.${BILL}_list`)).length;
  const was = await bills();
  const HOURS = /1 h at CAD 80\.00 an hour[^\]]*80/u;
  const LINES = /Seal[^\]]*45/u;
  for (const [what, before, after] of [
    ['hours', null, HOURS],
    ['lines', HOURS, LINES],
  ] as const) {
    await desk.world.create('custom_nudge', { name: `${what} ${job}` });
    await desk.work();
    const [row] = (
      await desk.as('manager', (answers, view) =>
        answers.open(view, { record: job }),
      )
    ).rows;
    assert.ok(row, `${what} was not prepared`);
    const thing: StepThing = {
      entityId: `${NS}:entity.${JOB}`,
      recordId: job,
      company: COMPANY,
      rowId: row.proposalId,
    };
    const count = await bills();
    const press = () =>
      desk.as('manager', async (_, view) => {
        const seen = await engine.read(
          view,
          thing,
          {},
          { filled: true, search: {} },
        );
        if (seen.kind !== 'review') return seen;
        assert.equal(await bills(), count, 'reading made a bill');
        const text = J(seen.parts);
        assert.match(text, after);
        // What stood on the same draft before is read as well.
        if (before) assert.match(text, before);
        return seen.run({
          requestKey: randomUUID(),
          proof: null,
          stillAgreed: (again) =>
            J(canonicalizeAndHash(again)) ===
            J(canonicalizeAndHash(seen.agreed)),
          carry: null,
        });
      });
    assert.equal((await press()).kind, 'done');
    assert.notEqual((await press()).kind, 'review');
  }
  assert.equal(await bills(), was + 1, 'not one draft for one job');

  // Whoever says yes to an Issue is told what its own page tells: that what the
  // draft bills is not in a stage it is billed in any more.
  const [bill] = await desk.world.list(`${NS}:query.${BILL}_list`);
  const words = () =>
    desk.as('manager', (_, view) =>
      ordinaryWords(
        view,
        runtime as never,
        readCompiledSurfaceManifest(view).surfaces,
        {
          operationId: `${NS}:operation.${BILL}_action_issue`,
          entityId: `${NS}:entity.${BILL}`,
          recordId: bill!.recordId,
          company: COMPANY,
          revision: 1,
        },
      ),
    );
  assert.deepEqual(await words(), []);
  await s.move(JOB, job, 'withdraw_approval');
  assert.match(J(await words()), /Prepared/u);
});
