/**
 * STANDING-YES-1: whether the act of an engine is whole, as the catalogue says of
 * one that a workflow may prepare (`nature.whole`). It is run as the yes to a
 * prepared act runs it: read by a person, and done inside a transaction that did
 * something before it. Once that transaction is thrown away, and once it is kept.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mock } from 'node:test';

import pg from 'pg';

import { canonicalizeAndHash } from '../../packages/canonical-model/src/index.js';
import { STEP_CATALOG } from '../../packages/canonical-model/src/step-catalog.js';
import type { ComposedApplicationRuntime } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import {
  commitConfirmedSteps,
  withRecordWrite,
} from '../../packages/postgres-provider/src/record-writer-transaction.js';
import type {
  StepAnswers,
  StepThing,
} from '../../packages/postgres-provider/src/step-engines.js';
import {
  trustedContextForRequestRuntimeView,
  type RequestRuntimeView,
} from '../../packages/runtime/src/request-runtime-view.js';

const { connect } = pg.Pool.prototype;
/** The pool the application itself writes with. */
export async function writingPool(
  use: () => Promise<unknown>,
): Promise<pg.Pool> {
  const found = new Set<pg.Pool>();
  const spy = mock.method(pg.Pool.prototype, 'connect', function (
    this: pg.Pool,
    ...args: unknown[]
  ): unknown {
    if (
      this.options.max === 6 &&
      String(this.options.connectionString).includes('north_star_runtime@')
    )
      found.add(this);
    return Reflect.apply(connect, this, args);
  } as never);
  try {
    await use();
  } finally {
    spy.mock.restore();
  }
  const [pool, ...more] = found;
  assert.ok(pool && !more.length, `not one pool but ${String(found.size)}`);
  return pool;
}

class ThrownAway extends Error {}

type Act = keyof typeof STEP_CATALOG;
interface Joined {
  readonly runtime: Pick<ComposedApplicationRuntime, 'engines' | 'entry'>;
  readonly kind: Act;
  readonly thing: Omit<StepThing, 'rowId'>;
  readonly answers: StepAnswers;
}
async function pressing({ runtime, kind, thing, answers }: Joined) {
  assert.equal(
    (STEP_CATALOG[kind] as { readonly workflowMayPrepare?: boolean })
      .workflowMayPrepare,
    true,
    `${kind} is not one that a workflow may prepare`,
  );
  const engine = runtime.engines.of(kind)!;
  const on: StepThing = { ...thing, rowId: null };
  const as = <T>(act: (view: RequestRuntimeView) => Promise<T>) =>
    runtime.entry.run(
      { headers: { cookie: 'northstar-demo-actor=manager' } },
      (view) => act(view),
    );
  const requestKey = randomUUID();
  const read = (view: RequestRuntimeView) =>
    engine.read(view, on, answers, { filled: true, search: {}, requestKey });
  const pool = await writingPool(() => as(read));
  return (keep: boolean) =>
    as(async (view) => {
      const context = trustedContextForRequestRuntimeView(view);
      const seen = await read(view);
      assert.ok(seen.kind === 'review', JSON.stringify(seen).slice(0, 900));
      const shown = JSON.stringify(canonicalizeAndHash(seen.agreed));
      return commitConfirmedSteps(pool, context, randomUUID(), async () => {
        const done = await seen.run({
          requestKey,
          proof: seen.proof?.() ?? null,
          stillAgreed: (again) =>
            JSON.stringify(canonicalizeAndHash(again)) === shown,
          carry: null,
        });
        assert.equal(done.kind, 'done', JSON.stringify(done).slice(0, 900));
        if (keep) return;
        // What the commit would ask is asked, and then all of it goes.
        await withRecordWrite(pool, context, (client) =>
          client.query('SET CONSTRAINTS ALL IMMEDIATE'),
        );
        throw new ThrownAway();
      });
    });
}

/** Done with all that its commit asks, and thrown away: nothing stays. */
export async function thrownAway(
  act: Joined,
  count: () => Promise<unknown>,
): Promise<void> {
  const before = await count();
  await assert.rejects((await pressing(act))(false), ThrownAway);
  assert.deepEqual(await count(), before, `${act.kind} left something behind`);
}

/** `count`: what there is of what the act writes. It grows by one, once. */
export async function joinedOnce(
  runtime: Joined['runtime'],
  kind: Act,
  thing: Joined['thing'],
  answers: StepAnswers,
  count: () => Promise<number>,
): Promise<void> {
  const before = await count();
  const press = await pressing({ runtime, kind, thing, answers });
  await assert.rejects(press(false), ThrownAway);
  assert.equal(await count(), before, `${kind} left something behind`);
  await press(true);
  assert.equal(await count(), before + 1, `${kind} was not done once`);
}

/** What the form of an act starts with, for who presses it as it opens. */
export const startsOf = (
  runtime: Joined['runtime'],
  kind: Act,
  thing: Joined['thing'],
): Promise<StepAnswers> =>
  runtime.entry.run(
    { headers: { cookie: 'northstar-demo-actor=manager' } },
    async (view) => {
      const form = await runtime.engines
        .of(kind)!
        .read(
          view,
          { ...thing, rowId: null },
          {},
          { filled: false, search: {} },
        );
      assert.ok(form.kind === 'ask', JSON.stringify(form).slice(0, 900));
      return form.starts;
    },
  );
