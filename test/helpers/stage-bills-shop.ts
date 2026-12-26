/**
 * STAGE-BILLS-1: the days of the repair shop of `stage-bills-steps.ts`, over
 * the workshop of PROOF-2. A press is reviewed first, as the page does it, and
 * exactly what was read is confirmed. Every figure is worked out by hand.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

import { plainRefusalSentence } from '../../apps/web/src/plain-refusals.js';
import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { BILL, JOB } from './proof-jobs.js';
import { field, N } from './proof-names.js';
import type { Workshop } from './proof2-repair-shop.js';
import { COST } from './proof2-repair-stock-steps.js';
import { kind } from './stage-bills-steps.js';

type Actor = 'manager' | 'buyer';
const as = (actor: Actor) => ({
  headers: { cookie: `northstar-demo-actor=${actor}` },
});
export const COSTS = `${JOB}_job_invoice_from_jobs_other_costs_generate`;

export function billing(w: Workshop) {
  const { runtime } = w.app;
  const review = (
    type: string,
    id: string,
    action: string,
    actor: Actor = 'manager',
  ) =>
    runtime.entry.run(as(actor), (view) =>
      runtime.operationGateway.prepareMoveReview(
        view,
        runtime.operationMediation.issueInvocation(view, 'UI'),
        `${N}operation.${type}_action_${action}`,
        id,
        w.company,
      ),
    );
  type Reviewed = Awaited<ReturnType<typeof review>>;
  /** Every word of a review, its refusals included. */
  const words = (reviewed: Reviewed): string =>
    [
      ...(reviewed.review.actionLines ?? []).flatMap((line) => [
        ...(line.notes ?? []),
        line.outcome === 'run'
          ? ''
          : `${line.outcome}: ${plainRefusalSentence(line.refusal) ?? String((line.refusal as Error | undefined)?.message)}`,
      ]),
      String((reviewed.review as { stopped?: Error }).stopped?.message ?? ''),
    ]
      .filter(Boolean)
      .join('\n');
  const confirm = (
    type: string,
    action: string,
    reviewed: Reviewed,
    key: string = randomUUID(),
    actor: Actor = 'manager',
  ) =>
    runtime.entry.run(as(actor), (view) =>
      runtime.operationGateway.invoke(
        view,
        {
          schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
          operationId: `${N}operation.${type}_action_${action}`,
          input: reviewed.input ?? null,
          idempotencyKey: key,
          confirmationGrant: reviewed.grant ?? null,
        },
        runtime.operationMediation.issueInvocation(view, 'UI'),
      ),
    );
  /** Read, then confirmed: what the review said. */
  const press = async (type: string, id: string, action: string) => {
    const reviewed = await review(type, id, action);
    assert.ok(reviewed.grant, words(reviewed));
    const done = await confirm(type, action, reviewed);
    assert.equal(done.outcome, 'succeeded', JSON.stringify(done).slice(0, 600));
    return words(reviewed);
  };
  const complete = (id: string) => press(JOB, id, 'complete');
  const undone = (id: string) => press(JOB, id, 'undo_complete');
  const reopen = (id: string) => w.move(JOB, id, 'reopen');
  let lines = 0;
  /** A line of the other costs: its price, and what it is. */
  const cost = (
    job: string,
    name: string,
    price: string | null,
    is?: string,
    more: Record<string, string> = {},
  ) =>
    w.create(
      COST,
      {
        line_number: String((lines += 1)),
        cost: name,
        paid: '0',
        ...(price !== null && { sold_at: price }),
        ...(is && { kind: kind(is) }),
        ...more,
      },
      { parent: job },
    );
  /** The live bills of the shop, each with its lines, those known left out. */
  const known = new Set<string>();
  const bills = async () => {
    const found: {
      id: string;
      state: string | undefined;
      lines: { amount: string; text: string[] }[];
    }[] = [];
    for (const { recordId, values } of await w.all(BILL)) {
      if (known.has(recordId)) continue;
      const of = await w.linesOf(`${BILL}_lines`, recordId);
      found.push({
        id: recordId,
        state: String(values[`${N}derived_state_field.machine.${BILL}`]).split(
          `state.${BILL}_`,
        )[1],
        lines: of
          .map(({ values: line }) => ({
            amount: Number(line[field(`${BILL}_lines_amount`)]).toFixed(2),
            text: Object.values(line).filter(
              (one): one is string =>
                typeof one === 'string' && /[a-z],? /iu.test(one),
            ),
          }))
          .sort((a, b) => Number(b.amount) - Number(a.amount)),
      });
    }
    // The largest first: a list has no order of its own.
    const sum = (bill: (typeof found)[number]) =>
      bill.lines.reduce((all, { amount }) => all + Number(amount), 0);
    return found.sort((a, b) => sum(b) - sum(a));
  };
  /** The amounts on the bills made since `fresh`, one list for each bill. */
  const amounts = async () =>
    (await bills()).map(({ lines: of }) => of.map(({ amount }) => amount));
  const fresh = async () => {
    for (const { recordId } of await w.all(BILL)) known.add(recordId);
  };
  /** 3 filters at 18.00 taken and two hours at 64.00: 54.00 + 128.00. */
  const pump = async (name: string) => {
    await fresh();
    const filter = await w.item(`Filter ${name}`);
    await w.buy(filter, '20', '7.5');
    const { id } = await w.job(
      name,
      [{ item: filter, needed: '3', price: '18' }],
      { values: { typed_rate: '64' } },
    );
    await w.take(id);
    await w.clocked(id, 120);
    return id;
  };
  return {
    review,
    words,
    confirm,
    press,
    complete,
    undone,
    reopen,
    cost,
    bills,
    amounts,
    fresh,
    pump,
  };
}
export type Billing = ReturnType<typeof billing>;
