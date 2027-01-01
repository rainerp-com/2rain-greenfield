/**
 * GOING-OUT-1: the company of `going-out-design.ts` on PostgreSQL, over the
 * world of MONEY-ASKS-1: its actions pressed as a page presses them, money
 * used on a bill and taken back again, and a tent booked and handed over.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

import { FIGURES_SEEN } from '../../packages/canonical-model/src/credit-limit.js';
import { COMPANY } from '../agent/agent-world.js';
import { alsoLetsGo, GOING_STEPS } from './going-out-design.js';
import { JOB, PAYMENT } from './money-asks-design.js';
import {
  formsOf,
  MANAGER,
  said,
  withMoneyWorld,
  type MoneyWorld,
} from './money-asks-world.js';
import { N, type Json } from './proof-names.js';
import type { Step } from './three-in-one-setup.js';

const USES = 'custom_payment_uses';

export function goingOver(w: MoneyWorld) {
  const { runtime } = w;
  const op = (local: string) => `${N}operation.${local}`;
  /** Why the action would be refused, as its page says before the yes. */
  const stops = (type: string, action: string, id: string) =>
    runtime.entry.run(MANAGER, (view) =>
      runtime.operationGateway.previewMoveStop(
        view,
        op(`${type}_action_${action}`),
        id,
        COMPANY,
      ),
    );
  /** What the page shows before the yes to let one go. */
  const figures = (type: string, action: string, id: string) =>
    runtime.entry.run(MANAGER, (view) =>
      runtime.operationGateway.previewCreditFigures(
        view,
        op(`${type}_action_${action}`),
        id,
        COMPANY,
      ),
    );
  const move = async (type: string, action: string, id: string, more?: Json) =>
    said(
      w
        .onRecord(type, id)
        .then((input) =>
          w.press(`${type}_action_${action}`, { ...input, ...more }),
        ),
    );
  /** One that lets a record go: the figures read, then the yes to them. */
  const letGo = async (type: string, action: string, id: string) => {
    const read = await figures(type, action, id);
    return {
      sentence: read?.sentence ?? null,
      confirm: () => move(type, action, id, { [FIGURES_SEEN]: read?.seen }),
    };
  };
  /** So much of a payment used on a bill; `back` takes it off again. */
  const pay = async (bill: string, amount: string, paymentId?: string) => {
    const payment = await w.receive(amount, undefined, paymentId);
    const use = async () => {
      const applicationId = randomUUID();
      await w.press(
        `${USES}_create`,
        await w.onRecord(PAYMENT, payment, {
          lines: [{ applicationId, target: bill, amount }],
        }),
      );
      return applicationId;
    };
    let used = await use();
    return {
      payment,
      get applicationId() {
        return used;
      },
      back: async () =>
        w.press(
          `${USES}_archive`,
          await w.onRecord(PAYMENT, payment, { applicationIds: [used] }),
        ),
      again: async () => {
        used = await use();
      },
    };
  };
  let tents = 0;
  /** A tent of its own booked for a record, agreed and not out yet. */
  const booked = async (type: string, id: string, slot = 'unit') => {
    tents += 1;
    const tent = await w.create('custom_tents', { name: `T-${String(tents)}` });
    const wall = (days: number) =>
      new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 16);
    let at = (
      await w.press(`${type}_${slot}_hold`, {
        ...(await w.onRecord(type, id)),
        arguments: {
          resourceId: tent,
          quantity: '1',
          interval: { kind: 'now', end: wall(3) },
        },
      })
    ).capabilityResult as unknown as { bookingId: string; revision: number };
    const step = async (verb: string, more: Json = {}) => {
      const done = await w.press(
        `${type}_${slot}_${verb}`,
        await w.onRecord(type, id, {
          bookingId: at.bookingId,
          bookingRevision: at.revision,
          ...more,
        }),
      );
      at = done.capabilityResult as unknown as typeof at;
    };
    await step('confirm');
    const why = (run: Promise<unknown>) =>
      run.then(
        () => 'done',
        (error: Error & { why?: string }) =>
          `${error.message} ${error.why ?? ''}`.trim(),
      );
    return {
      tent,
      /** What the hand-over's own page says before the yes. */
      stops: () =>
        runtime.entry.run(MANAGER, (view) =>
          runtime.operationGateway.previewGoingOut(
            view,
            op(`${type}_${slot}_start`),
            id,
            COMPANY,
          ),
        ),
      out: () => why(step('start', { reason: null })),
      /** What the exchange's own page says before the yes. */
      swapStops: () =>
        runtime.entry.run(MANAGER, (view) =>
          runtime.operationGateway.previewGoingOut(
            view,
            op(`${type}_${slot}_exchange`),
            id,
            COMPANY,
          ),
        ),
      /** Another tent in its place, as its own button does it. */
      swap: async () => {
        tents += 1;
        const other = await w.create('custom_tents', {
          name: `T-${String(tents)}`,
        });
        return why(
          step('exchange', { replacementResourceId: other, reason: null }),
        );
      },
      /** The same press, by the same key, as often as it is called. */
      outByKey: async () => {
        const input = await w.onRecord(type, id, {
          bookingId: at.bookingId,
          bookingRevision: at.revision,
          reason: null,
        });
        const idempotencyKey = randomUUID();
        return () =>
          why(
            w.world.invoke(`${type}_${slot}_start`, input as never, {
              idempotencyKey,
            }),
          );
      },
      /** Which one it has. */
      unit: async () =>
        (
          await w.pool.query<{ unit: string }>(
            'SELECT resource_key::text AS unit FROM platform.booking_commitments WHERE booking_id=$1',
            [at.bookingId],
          )
        ).rows[0]!.unit,
      back: () => step('return', { reason: null }),
      state: async () =>
        (
          await w.pool.query<{ state: string }>(
            'SELECT state FROM platform.booking_commitments WHERE booking_id=$1',
            [at.bookingId],
          )
        ).rows[0]!.state,
    };
  };
  const stage = async (type: string, id: string) =>
    String(
      Object.values((await w.read(type, id)).values as Json).find(
        (value) => typeof value === 'string' && value.includes(':state.'),
      ),
    )
      .split('_')
      .at(-1);
  /** A button of a booking on the record's own page: what stands before the
   * yes, and the yes. */
  const task = async (
    type: string,
    id: string,
    action: string,
    inputs: Readonly<Record<string, string>> = {},
  ) => {
    const url = w.urlOf(type, id);
    const at = { compositionAction: `${N}action.${type}_${action}` };
    const opened = await w.visit(url, at);
    const token = (html: string, name: string) =>
      new RegExp(`name="${name}" value="([^"]+)"`, 'u').exec(html)?.[1];
    const taskToken = token(opened.html, 'taskToken');
    assert.ok(taskToken, opened.text.slice(-900));
    const review = await w.visit(url, {
      ...at,
      taskToken,
      taskStage: 'prepare',
      ...inputs,
    });
    const preparedId = token(review.html, 'preparedId');
    return {
      opened,
      review,
      /** Whether there is a yes at all. */
      offered: preparedId !== undefined,
      yes: async () =>
        (
          await w.visit(url, {
            ...at,
            taskToken,
            preparedId: preparedId!,
            taskStage: 'confirm',
          })
        ).text,
    };
  };
  /** An action's button on the record's own page: the page before the yes. */
  const pressed = async (type: string, id: string, action: string) => {
    const page = await w.visit(w.urlOf(type, id));
    const form = formsOf(page.html).find((one) =>
      one.operationId?.endsWith(`${type}_action_${action}`),
    );
    assert.ok(form, `no ${action} on the page`);
    return w.visit(w.urlOf(type, id), form);
  };
  return {
    ...w,
    stops,
    figures,
    move,
    letGo,
    pay,
    booked,
    stage,
    task,
    pressed,
  };
}
export type GoingWorld = ReturnType<typeof goingOver>;

export const withGoingWorld = (
  slug: string,
  run: (world: GoingWorld) => Promise<void>,
  steps: readonly Step[] = GOING_STEPS,
) =>
  withMoneyWorld(
    slug,
    (w) => run(goingOver(w)),
    steps,
    alsoLetsGo(JOB, 'Send unpaid'),
  );
