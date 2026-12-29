/**
 * START-1: a workflow by the clock that asks a person first. No record stands
 * behind it: its company is the run's own, who may decide is asked as for every
 * other, and whose clock it is, is never the second person for what it asks.
 */
import assert from 'node:assert/strict';
import type { TestContext } from 'node:test';

import {
  WORKFLOW_CLOCK_PART,
  WORKFLOW_COLUMN,
  WORKFLOW_OPEN_SOURCE,
} from '../../packages/canonical-model/src/workflow-sources.js';
import { workflowSourceRows } from '../../packages/postgres-provider/src/workflow-source-reads.js';
import type { TrustedRequestContext } from '../../packages/runtime/src/request-context.js';
import { asksFirst, J, type ClockDesk } from './workflow-clock-desk.js';

type Steps = Pick<TestContext, 'test'>;
const WORKFLOW = 'asks-first';

export async function clockAskScenarios(t: Steps, desk: ClockDesk) {
  const ada = await desk.approver();
  await desk.automate(asksFirst(WORKFLOW));
  const bea = await desk.somebody('Bea', { may: [], opens: true }, {});
  await desk.give(ada, WORKFLOW, bea);
  await t.test(
    'who alone could give the yes is told so before they set the clock',
    async () => {
      const form = {
        days: 'worked',
        at: '18:30',
        late: 'start',
        overlap: 'skip',
      };
      const alone = /nobody here but you could give it/u;
      assert.match(
        (await desk.press(ada, 'setClock', WORKFLOW, form)).parts,
        alone,
      );
      // Ada could say yes to hers.
      assert.doesNotMatch(
        (await desk.press(bea, 'setClock', WORKFLOW, form)).parts,
        alone,
      );
    },
  );
  // Bea may say yes to other people's: this alone must not be hers.
  await desk.approves(bea);
  let day = 0;
  /** The clock of somebody comes due, and its run asks. */
  const asks = async (clock: string) => {
    day += 1;
    await desk.due(clock, `2026-08-${String(day).padStart(2, '0')}`);
    await desk.look();
    await desk.work();
    const run = (await desk.clockRuns(clock)).at(-1)!;
    assert.deepEqual([run.status, run.reason], ['WAITING', null], J(run));
    return `${run.run_id}.0`;
  };
  const ended = async (clock: string) =>
    (await desk.clockRuns(clock)).at(-1)!.status;
  /** What waits for somebody, as the list and as the answers have it. */
  const open = async (
    person: TrustedRequestContext,
    company: string = desk.company,
  ) => {
    const view = await desk.gateway.loadView(person);
    const listed = await workflowSourceRows(desk.answers, {
      view,
      company,
      sourceId: WORKFLOW_OPEN_SOURCE,
      partIds: [WORKFLOW_CLOCK_PART],
    });
    assert.ok(listed.kind === 'rows', J(listed));
    const { rows } = await desk.answers.open(view, { company });
    assert.deepEqual(
      listed.rows.map(({ rowId }) => rowId),
      rows.map(({ proposalId }) => proposalId),
    );
    return listed.rows;
  };
  /** The decision itself, past every list. */
  const decides = async (person: TrustedRequestContext, step: string) => {
    const { rows } = await desk.query(
      'SELECT cursor, fence::text AS fence, plan_digest FROM platform.workflow_pending_approvals WHERE (tenant_id,environment_id,run_id)=($1,$2,$3)',
      [step.split('.')[0]],
    );
    return desk.asks(person, 'workflow_decide_approval', step.split('.')[0]!, [
      rows[0]!.cursor,
      rows[0]!.fence,
      rows[0]!.plan_digest,
      'APPROVED',
    ]);
  };
  let hers = await desk.set(bea, WORKFLOW);
  let made = (await desk.made()).length;
  const fresh = async () => {
    const all = await desk.tallies();
    const since = all.slice(made);
    made = all.length;
    return since;
  };

  await t.test(
    'a clock asks for a yes: another person gives it, never whose clock it is',
    async () => {
      const step = await asks(hers);
      assert.match(
        (await desk.list(bea)).get(WORKFLOW)!.last!,
        /One of its runs waits for a yes/u,
      );
      assert.deepEqual(await open(bea), [], 'not her own');
      assert.equal(await decides(bea, step), false, 'nor past the list');
      assert.equal((await desk.press(bea, 'sayYes', step)).said, 'no button');
      const [row] = await open(ada);
      assert.equal(row!.rowId, step);
      assert.equal(
        row!.values[WORKFLOW_COLUMN.title],
        'By the clock, or by an email',
      );
      assert.equal(row!.values[WORKFLOW_COLUMN.says], 'Shall I count?');
      const yes = await desk.press(ada, 'sayYes', step);
      assert.match(yes.said, /The workflow does it now/u);
      assert.match(yes.parts, /the clock started it/u);
      assert.deepEqual(await fresh(), []);
      await desk.work();
      assert.equal(await ended(hers), 'COMPLETED');
      assert.deepEqual(await fresh(), ['asked']);
      assert.deepEqual(await open(ada), []);
      assert.doesNotMatch(
        (await desk.list(bea)).get(WORKFLOW)!.last!,
        /waits/u,
      );
      // The other way round it is the other one who is asked.
      const turned = await asks(await desk.set(ada, WORKFLOW));
      assert.deepEqual(await open(ada), []);
      assert.equal(await decides(ada, turned), false);
      assert.deepEqual(
        (await open(bea)).map(({ rowId }) => rowId),
        [turned],
      );
      assert.equal(await decides(bea, turned), true);
      await desk.work();
      assert.deepEqual(await fresh(), ['asked']);
      hers = await desk.set(bea, WORKFLOW);
    },
  );

  await t.test('a no is a no, and the next day is asked anew', async () => {
    const step = await asks(hers);
    assert.match((await desk.press(ada, 'sayNo', step)).said, /no/iu);
    await desk.work();
    assert.equal(await ended(hers), 'COMPLETED');
    assert.deepEqual(await fresh(), []);
  });

  await t.test(
    'who may not do it, or is of another company, is not asked',
    async () => {
      const there = await desk.secondCompany();
      const far = await desk.somebody('Far', { company: there });
      const reads = await desk.somebody('Reads', { may: [['tally', 'read']] });
      for (const one of [far, reads]) await desk.approves(one);
      const step = await asks(hers);
      for (const one of [far, reads]) {
        assert.deepEqual(await open(one), []);
        assert.equal(await decides(one, step), false);
      }
      assert.deepEqual(await open(far, there), []);
      assert.equal(await decides(ada, step), true);
      await desk.work();
      assert.deepEqual(await fresh(), ['asked']);
    },
  );
}
