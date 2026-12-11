// postgres-suite: postgres-80 (estimate 380 s)
/**
 * LINKED-STEP S2 (docs/design-notes/LINKED-STEP.md §11 S2, §12 T19, rulings
 * Q8, R1-R4): completing a Pickup, confirmed by a person, also does Return on
 * the booking of the Visit it links to -- one confirmation, one transaction,
 * the existing issuer attest and the existing booking_apply match. Return is
 * the second linkable operation on the same member; no quantity is sent, so
 * the engine returns what is out, at the confirmation moment.
 *
 * The last case proves billing reads a Return made through the linked step
 * exactly as it reads the booking's own Return (BILLING-BINDINGS-1B2): the
 * bill stops at that time.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test, { after } from 'node:test';
import pg from 'pg';

import type { ImmutableJsonValue } from '../../packages/runtime/src/request-runtime-view.js';
import {
  SEMANTIC_OPERATION_REQUEST_VERSION,
  SemanticOperationPolicyDeniedError,
  type LinkedStepPreview,
} from '../../packages/runtime/src/semantic-operation-gateway.js';
import { COMPANY, NS } from '../agent/agent-world.js';
import {
  interval,
  manager,
  visitWorld,
} from '../helpers/booking-slot-ui-world.js';
import {
  linkedReturnRelease,
  pickupCompleteOp,
  returnOp,
  returnStepId,
} from '../helpers/linked-step-fixture.js';
import { visitId } from '../helpers/booking-rule-fixture.js';
import { auditFieldId } from '../../packages/postgres-provider/src/module-runtime-interpreter.js';
import { linkedStepRunsSection } from '../../apps/web/src/surface-runtime.js';
import { readCompiledSurfaceManifest } from '../../apps/web/src/surface-contract.js';
import {
  PICKUP_COMPLETE,
  possessionOperation,
} from '../helpers/billing-drafts-fixture.js';
import {
  civil,
  withBillingDraftsWorld,
  type BillingDraftsWorld,
} from '../helpers/billing-drafts-world.js';

type Args = Readonly<Record<string, ImmutableJsonValue>>;
type Prepared = {
  readonly review: LinkedStepPreview;
  readonly input?: Record<string, ImmutableJsonValue>;
  readonly grant?: string;
};
const key = (n: number) =>
  `76000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

// A world costs over a minute, so the scenes share one; each scene has its
// own unit, visit and pickup. The permission case revokes a grant, so it runs
// last.
type Shared = Awaited<ReturnType<typeof openWorld>>;
async function openWorld(name: string) {
  const opened = await visitWorld(name, linkedReturnRelease());
  const admin = new pg.Pool({ connectionString: opened.world.databaseUrl });
  admin.on('error', () => undefined);
  // The booking engine's clock (booking_now), moved by each scene.
  await admin.query(
    'CREATE TABLE public.booking_test_clock(instant timestamptz NOT NULL)',
  );
  await admin.query(
    "INSERT INTO public.booking_test_clock VALUES ('2031-03-04T00:00:00Z')",
  );
  await admin.query(
    'CREATE OR REPLACE FUNCTION north_star_internal.booking_now() RETURNS timestamptz LANGUAGE sql VOLATILE SET search_path=pg_catalog,pg_temp AS $$ SELECT instant FROM public.booking_test_clock $$',
  );
  return { ...opened, admin };
}
let shared: Promise<Shared> | undefined;
after(async () => {
  if (!shared) return;
  const w = await shared;
  await w.admin.end();
  await w.world.close().catch(() => undefined);
});
let scenes = 0;

/** A visit whose unit is held, confirmed and (unless `out` is false) handed
 * over by hand; a pickup linked to it. */
async function scene(name: string, out: 'out' | 'confirmed' | 'none') {
  const { world, unit, admin } = await (shared ??= openWorld('linked-return'));
  scenes += 1;
  await admin.query('UPDATE public.booking_test_clock SET instant=$1', [
    '2031-03-04T00:00:00Z',
  ]);
  const u = await unit(`R-${String(scenes)}`);
  const visit = await world.create('custom_visit', { name: `Order ${name}` });
  const invoke = async (verb: string, args: Args) =>
    (
      await world.invoke(`custom_visit_rental_${verb}`, {
        recordId: visit.recordId,
        expectedRevision: (await world.read('custom_visit', visit.recordId))
          .revision,
        arguments: args,
      })
    ).capabilityResult as {
      bookingId: string;
      revision: number;
      state: string;
    };
  let held: { bookingId: string; revision: number; state: string } | null =
    null;
  if (out !== 'none') {
    held = await invoke('hold', {
      resourceId: u.recordId,
      quantity: '1',
      interval: interval('09:00', '17:00'),
    });
    held = await invoke('confirm', {
      bookingId: held.bookingId,
      bookingRevision: held.revision,
    });
  }
  const agreed = held
    ? (
        await admin.query<{ lower: Date }>(
          'SELECT lower(agreed_interval) FROM platform.booking_commitments WHERE booking_id=$1',
          [held.bookingId],
        )
      ).rows[0]!.lower
    : new Date('2031-03-04T09:00:00Z');
  const clock = (minutesFromStart: number) =>
    admin.query('UPDATE public.booking_test_clock SET instant=$1', [
      new Date(agreed.getTime() + minutesFromStart * 60_000),
    ]);
  const bookingRow = async () =>
    held
      ? (
          await admin.query<{
            state: string;
            revision: number;
            out_quantity: string | null;
            start: Date;
          }>(
            'SELECT state, revision, out_quantity::text, lower(agreed_interval) AS start FROM platform.booking_commitments WHERE booking_id=$1',
            [held.bookingId],
          )
        ).rows[0]!
      : null;
  await clock(30);
  if (out === 'out')
    held = await invoke('start', {
      bookingId: held!.bookingId,
      bookingRevision: held!.revision,
      effectiveAt: null,
      reason: null,
    });
  await clock(240);
  const pickup = await world.create(
    'custom_pickup',
    { name: 'P-1' },
    { visit: visit.recordId },
  );
  const review = (channel: 'UI' | 'AGENT' = 'UI'): Promise<Prepared> =>
    world.runtime.entry.run(manager, (view) =>
      world.runtime.operationGateway.prepareMoveReview(
        view,
        world.runtime.operationMediation.issueInvocation(view, channel),
        pickupCompleteOp,
        pickup.recordId,
        COMPANY,
      ),
    );
  const confirm = (prepared: Prepared, idempotencyKey: string = randomUUID()) =>
    world.runtime.entry.run(manager, (view) =>
      world.runtime.operationGateway.invoke(
        view,
        {
          schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
          operationId: pickupCompleteOp,
          input: prepared.input ?? null,
          idempotencyKey,
          confirmationGrant: prepared.grant ?? null,
        },
        world.runtime.operationMediation.issueInvocation(view, 'UI'),
      ),
    );
  const pickupRevision = async () =>
    (await world.read('custom_pickup', pickup.recordId)).revision;
  const runs = async () =>
    (
      await admin.query<{
        outcome: string;
        booking_request_key: string | null;
        handed_over_by: string;
        handed_over_at: Date;
        human_id: string;
      }>(
        'SELECT outcome, booking_request_key, handed_over_by, handed_over_at, human_id FROM platform.linked_step_runs WHERE b_record=$1 ORDER BY created_at',
        [visit.recordId],
      )
    ).rows;
  const returns = async () =>
    held
      ? Number(
          (
            await admin.query<{ n: string }>(
              "SELECT count(*)::text AS n FROM platform.booking_history WHERE booking_id=$1 AND after_fact->>'state'='returned' AND before_fact->>'state'='inUse'",
              [held.bookingId],
            )
          ).rows[0]!.n,
        )
      : 0;
  const manualReturn = async () => {
    const row = (await bookingRow())!;
    return invoke('return', {
      bookingId: held!.bookingId,
      bookingRevision: row.revision,
      reason: null,
    });
  };
  const now = async () =>
    (
      await admin.query<{ instant: Date }>(
        'SELECT instant FROM public.booking_test_clock',
      )
    ).rows[0]!.instant;
  return {
    world,
    admin,
    unit: u,
    held: () => held,
    visit,
    pickup,
    invoke,
    review,
    confirm,
    clock,
    bookingRow,
    pickupRevision,
    runs,
    returns,
    manualReturn,
    now,
  };
}
type Scene = Awaited<ReturnType<typeof scene>>;
async function within(
  name: string,
  out: 'out' | 'confirmed' | 'none',
  body: (s: Scene) => Promise<void>,
) {
  const s = await scene(name, out);
  try {
    await body(s);
  } catch (error) {
    console.log(`LINKED-RETURN-FAIL ${name}`, error);
    throw error;
  }
}
const refusedWith = (reason: string) => (error: unknown) => {
  assert.equal(
    (error as { code?: string }).code,
    'MODULE_LINKED_STEP_REFUSED',
    String(error),
  );
  assert.equal(
    (error as { details?: { reason?: string } }).details?.reason,
    reason,
    String(error),
  );
  return true;
};

test('T19: one confirmation completes the pickup and returns the unit, at the confirmation moment, all of it; both records are audited; the start stays put', async () => {
  await within('return-t19', 'out', async (s) => {
    const prepared = await s.review();
    const line = prepared.review.lines[0]!;
    assert.equal(line.outcome, 'return');
    assert.equal(line.operation, 'return');
    assert.ok(prepared.grant, 'a reviewed Return had no grant');
    assert.ok(prepared.grant.length < 4096);
    const before = await s.pickupRevision();
    const result = await s.confirm(prepared, key(1));
    assert.equal(result.outcome, 'succeeded');
    assert.equal(await s.pickupRevision(), before + 1);
    // "Test it yourself": the unit shows Returned, nothing is left out.
    const row = (await s.bookingRow())!;
    assert.equal(row.state, 'returned');
    assert.equal(row.out_quantity, null, 'a part of the unit was left out');
    assert.equal(await s.returns(), 1);
    // Q8 / P5: no quantity and no time were sent; the engine recorded its own
    // confirmation instant, so possession (and the bill) ends then.
    const hist = (
      await s.admin.query<{ effective_at: Date }>(
        "SELECT effective_at FROM platform.booking_history WHERE booking_id=$1 AND after_fact->>'state'='returned'",
        [s.held()!.bookingId],
      )
    ).rows[0]!;
    assert.equal(
      hist.effective_at.getTime(),
      (await s.now()).getTime(),
      'the return was not recorded at the confirmation moment',
    );
    const legs = (
      await s.admin.query<{ end: Date | null }>(
        "SELECT DISTINCT ON (evidence_id) effective_end AS end FROM platform.booking_use_revisions WHERE booking_id=$1 AND evidence_kind='use' AND NOT voided ORDER BY evidence_id, revision DESC",
        [s.held()!.bookingId],
      )
    ).rows;
    assert.ok(legs.length > 0);
    for (const leg of legs)
      assert.equal(
        leg.end?.getTime(),
        (await s.now()).getTime(),
        'the use leg did not close at the confirmation moment',
      );
    const runs = await s.runs();
    assert.equal(runs.length, 1, 'the linked step wrote no audit join row');
    assert.equal(runs[0]!.outcome, 'returned');
    assert.ok(runs[0]!.booking_request_key);
    assert.equal(runs[0]!.handed_over_by, runs[0]!.human_id);
    // LINKED-STEP-TESTS-1: the join's time is the return row's, on the
    // returned branch too (T19b pins the already-returned branch).
    assert.equal(
      runs[0]!.handed_over_at.getTime(),
      hist.effective_at.getTime(),
      'the returned join recorded another history row than the return',
    );
    // A's change document carries the step.
    const changes = (
      await s.admin.query<{
        changes: {
          fieldId: string;
          newState: { value?: Record<string, unknown> };
        }[];
      }>(
        'SELECT changes FROM platform.trust_business_change_documents WHERE change_document_id=$1',
        [result.trust!.changeDocumentId],
      )
    ).rows[0]!.changes;
    const entry = changes.find((c) => c.fieldId === auditFieldId(returnStepId));
    assert.ok(entry, "A's change document does not carry the Return step");
    assert.equal(entry.newState.value?.outcome, 'returned');
    // B shows the run, under B's own read; the Hand over role shows nothing.
    const shown = await s.world.runtime.entry.run(manager, async (view) => ({
      runs: await s.world.runtime.operationGateway.readLinkedStepRuns(
        view,
        returnOp,
        s.visit.recordId,
      ),
      html: await linkedStepRunsSection(
        view,
        readCompiledSurfaceManifest(view).surfaces,
        visitId,
        s.visit.recordId,
        COMPANY,
        {
          queryGateway: s.world.runtime.queryGateway,
          operationGateway: s.world.runtime.operationGateway,
        } as never,
      ),
    }));
    assert.equal(shown.runs.length, 1);
    assert.equal(shown.runs[0]!.outcome, 'returned');
    assert.match(shown.html, /Returned by [^<]+ at [^<]*, from Pickup P-1\./u);
    assert.doesNotMatch(shown.html, /Handed over by/u);
    // A replay of the same key returns the receipt; nothing runs twice.
    const replay = await s.confirm(prepared, key(1));
    assert.equal(replay.outcome, 'succeeded');
    assert.equal(await s.returns(), 1);
    assert.equal((await s.runs()).length, 1);
    // BOOKING-START-GUARD: the start of a booking handed over and returned
    // through the step still cannot move (a returned booking is closed to
    // Change hours, and the guard's trigger stands behind it).
    const start = (await s.bookingRow())!.start.getTime();
    const moved = await s
      .invoke('change_interval', {
        bookingId: s.held()!.bookingId,
        bookingRevision: (await s.bookingRow())!.revision,
        interval: interval('10:00', '17:00'),
      })
      .then(
        () => null,
        (error: unknown) => error as { message: string },
      );
    assert.ok(
      moved &&
        ['booking.closed', 'booking.startHandedOver'].includes(moved.message),
      `the start of a returned booking was offered a move: ${String(moved?.message)}`,
    );
    assert.equal((await s.bookingRow())!.start.getTime(), start);
    // The guard itself, below every writer: a direct update is refused too.
    await assert.rejects(
      s.admin.query(
        "UPDATE platform.booking_commitments SET agreed_interval=tstzrange(lower(agreed_interval)+interval '1 hour',upper(agreed_interval),'[)') WHERE booking_id=$1",
        [s.held()!.bookingId],
      ),
      /booking\.startHandedOver/u,
    );
  });
});

test('T19b: returned by hand and reviewed so -> the pickup completes, nothing is returned again, both records say who and when', async () => {
  await within('return-t19b', 'out', async (s) => {
    await s.manualReturn();
    const returnedAt = await s.now();
    await s.clock(300);
    const prepared = await s.review();
    const line = prepared.review.lines[0]!;
    assert.equal(line.outcome, 'alreadyReturned');
    assert.equal(new Date(line.returnedAt!).getTime(), returnedAt.getTime());
    assert.ok(line.returnedBy);
    const result = await s.confirm(prepared);
    assert.equal(result.outcome, 'succeeded');
    assert.equal(await s.returns(), 1, 'the unit was returned twice');
    const runs = await s.runs();
    assert.equal(runs.length, 1);
    assert.equal(runs[0]!.outcome, 'alreadyReturned');
    assert.equal(runs[0]!.booking_request_key, null);
    assert.equal(
      runs[0]!.handed_over_at.getTime(),
      returnedAt.getTime(),
      'the join recorded another history row than the return',
    );
  });
});

test('T19c: returned by hand after a review that showed "will return" -> stale, the pickup is unchanged, nothing recorded', async () => {
  await within('return-t19c', 'out', async (s) => {
    const prepared = await s.review();
    assert.equal(prepared.review.lines[0]!.outcome, 'return');
    await s.manualReturn();
    const before = await s.pickupRevision();
    await assert.rejects(s.confirm(prepared), refusedWith('stale'));
    assert.equal(await s.pickupRevision(), before);
    assert.equal(await s.returns(), 1);
    assert.equal((await s.runs()).length, 0);
  });
});

test('T19d: not out yet, or no booking -> the review says so and gives no token; the assistant cannot review', async () => {
  await within('return-t19d', 'confirmed', async (s) => {
    const prepared = await s.review();
    assert.equal(prepared.review.lines[0]!.outcome, 'notOut');
    assert.equal(prepared.grant, undefined);
    assert.equal(prepared.review.linkedSteps, undefined);
    assert.equal((await s.bookingRow())!.state, 'confirmed');
    // LINKED-STEP-TESTS-1: refused by the review's channel allow-list (Q10),
    // not by any other error on the way.
    await assert.rejects(s.review('AGENT'), (error: unknown) => {
      assert.ok(
        error instanceof SemanticOperationPolicyDeniedError,
        `the assistant's review failed for another reason: ${String(error)}`,
      );
      assert.equal(error.operationId, pickupCompleteOp);
      return true;
    });
  });
  await within('return-t19e', 'none', async (s) => {
    const prepared = await s.review();
    assert.equal(prepared.review.lines[0]!.outcome, 'noBooking');
    assert.equal(prepared.grant, undefined);
  });
});

// Fix round 1: the booking a Return role reads when none is live is chosen by
// state before start, so a booking that never went out (cancelled) never hides
// a real return, whichever of the two starts later.
const onDay = (date: string) => ({
  kind: 'time',
  start: `${date}T09:00`,
  end: `${date}T17:00`,
});
test('T19h: a cancelled booking never hides a hand return, whether it starts after it or before the rebooking', async () => {
  const cancel = (s: Scene, b: { bookingId: string; revision: number }) =>
    s.invoke('cancel', {
      bookingId: b.bookingId,
      bookingRevision: b.revision,
      reason: null,
    });
  const reviewedReturned = async (s: Scene, bookingId: string) => {
    const prepared = await s.review();
    const line = prepared.review.lines[0]!;
    assert.equal(
      line.outcome,
      'alreadyReturned',
      'a cancelled booking hid the return',
    );
    const reviewed = prepared.review.linkedSteps?.[0];
    assert.ok(reviewed && 'bookingId' in reviewed);
    assert.equal(reviewed.bookingId, bookingId);
    assert.ok(prepared.grant);
    const result = await s.confirm(prepared);
    assert.equal(result.outcome, 'succeeded');
    const runs = await s.runs();
    assert.equal(runs.length, 1);
    assert.equal(runs[0]!.outcome, 'alreadyReturned');
    assert.equal(runs[0]!.booking_request_key, null);
  };
  // Returned by hand on the 4th; a later hold for the 10th, then cancelled.
  await within('return-t19h-later', 'out', async (s) => {
    const returned = s.held()!.bookingId;
    await s.manualReturn();
    await cancel(
      s,
      await s.invoke('hold', {
        resourceId: s.unit.recordId,
        quantity: '1',
        interval: onDay('2031-03-10'),
      }),
    );
    await reviewedReturned(s, returned);
    assert.equal(await s.returns(), 1, 'the unit was returned twice');
  });
  // A hold for the 10th, cancelled; rebooked for the 4th, handed over and
  // returned by hand.
  await within('return-t19h-rebooked', 'none', async (s) => {
    await cancel(
      s,
      await s.invoke('hold', {
        resourceId: s.unit.recordId,
        quantity: '1',
        interval: onDay('2031-03-10'),
      }),
    );
    let b = await s.invoke('hold', {
      resourceId: s.unit.recordId,
      quantity: '1',
      interval: interval('09:00', '17:00'),
    });
    b = await s.invoke('confirm', {
      bookingId: b.bookingId,
      bookingRevision: b.revision,
    });
    const start = (
      await s.admin.query<{ lower: Date }>(
        'SELECT lower(agreed_interval) FROM platform.booking_commitments WHERE booking_id=$1',
        [b.bookingId],
      )
    ).rows[0]!.lower;
    const at = (minutes: number) =>
      s.admin.query('UPDATE public.booking_test_clock SET instant=$1', [
        new Date(start.getTime() + minutes * 60_000),
      ]);
    await at(30);
    b = await s.invoke('start', {
      bookingId: b.bookingId,
      bookingRevision: b.revision,
      effectiveAt: null,
      reason: null,
    });
    await at(240);
    await s.invoke('return', {
      bookingId: b.bookingId,
      bookingRevision: b.revision,
      reason: null,
    });
    await at(300);
    await reviewedReturned(s, b.bookingId);
  });
});

// ------------------------------------------------ LINKED-STEP-TESTS-1 (S2)
// The S2 review's follow-ups and the owner's trade-off ruling (2026-12-10).

/** A second booking in the role, on `date`, confirmed; `out` hands it over
 * by hand at its start + 30 minutes and `returned` returns it at + 240. */
async function bookAgain(
  s: Scene,
  date: string,
  until: 'confirmed' | 'out' | 'returned',
) {
  let b = await s.invoke('hold', {
    resourceId: s.unit.recordId,
    quantity: '1',
    interval: onDay(date),
  });
  b = await s.invoke('confirm', {
    bookingId: b.bookingId,
    bookingRevision: b.revision,
  });
  if (until === 'confirmed') return b;
  const start = (
    await s.admin.query<{ lower: Date }>(
      'SELECT lower(agreed_interval) FROM platform.booking_commitments WHERE booking_id=$1',
      [b.bookingId],
    )
  ).rows[0]!.lower;
  const at = (minutes: number) =>
    s.admin.query('UPDATE public.booking_test_clock SET instant=$1', [
      new Date(start.getTime() + minutes * 60_000),
    ]);
  await at(30);
  b = await s.invoke('start', {
    bookingId: b.bookingId,
    bookingRevision: b.revision,
    effectiveAt: null,
    reason: null,
  });
  if (until === 'returned') {
    await at(240);
    b = await s.invoke('return', {
      bookingId: b.bookingId,
      bookingRevision: b.revision,
      reason: null,
    });
    await at(300);
  }
  return b;
}
const returnsOf = async (s: Scene, bookingId: string) =>
  Number(
    (
      await s.admin.query<{ n: string }>(
        "SELECT count(*)::text AS n FROM platform.booking_history WHERE booking_id=$1 AND after_fact->>'state'='returned' AND before_fact->>'state'='inUse'",
        [bookingId],
      )
    ).rows[0]!.n,
  );
const reviewedBookingId = (prepared: Prepared) => {
  const reviewed = prepared.review.linkedSteps?.[0];
  assert.ok(reviewed && 'bookingId' in reviewed, 'no booking was reviewed');
  return reviewed.bookingId;
};
/** Admin-only fixture writes, with the row triggers off. */
async function plant(s: Scene, sql: string, values: unknown[]) {
  const c = await s.admin.connect();
  try {
    await c.query('BEGIN');
    await c.query('SET LOCAL session_replication_role = replica');
    await c.query(sql, values);
    await c.query('COMMIT');
  } catch (error) {
    await c.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    c.release();
  }
}

test('T19i: kept trade-off (owner, 2026-12-10) -- with no booking live, the pickup completes against the latest real return, also when a later booking was marked no-show', async () => {
  await within('return-t19i', 'out', async (s) => {
    const returned = s.held()!.bookingId;
    await s.manualReturn();
    const returnedAt = await s.now();
    // A later booking for the 10th, confirmed, then marked no-show. The
    // release declares no No-show task, so the fixture sets the state the
    // engine's noShow command leaves (admin only).
    const later = await bookAgain(s, '2031-03-10', 'confirmed');
    await plant(
      s,
      "UPDATE platform.booking_commitments SET state='noShow' WHERE booking_id=$1",
      [later.bookingId],
    );
    const prepared = await s.review();
    const line = prepared.review.lines[0]!;
    assert.equal(
      line.outcome,
      'alreadyReturned',
      'a no-show booking hid the return',
    );
    assert.equal(reviewedBookingId(prepared), returned);
    assert.equal(new Date(line.returnedAt!).getTime(), returnedAt.getTime());
    assert.ok(prepared.grant);
    const result = await s.confirm(prepared);
    assert.equal(result.outcome, 'succeeded');
    const runs = await s.runs();
    assert.equal(runs.length, 1);
    assert.equal(runs[0]!.outcome, 'alreadyReturned');
    assert.equal(runs[0]!.booking_request_key, null);
    assert.equal(runs[0]!.handed_over_at.getTime(), returnedAt.getTime());
    assert.equal(await s.returns(), 1, 'the unit was returned twice');
    // Nothing is written to the no-show booking.
    const after = (
      await s.admin.query<{ state: string; revision: number }>(
        'SELECT state, revision FROM platform.booking_commitments WHERE booking_id=$1',
        [later.bookingId],
      )
    ).rows[0]!;
    assert.deepEqual(after, { state: 'noShow', revision: later.revision });
  });
});

test('T19j: an earlier returned booking and a live later one -> the review offers Return on the live one, and only it is returned', async () => {
  await within('return-t19j', 'out', async (s) => {
    const first = s.held()!.bookingId;
    await s.manualReturn();
    const later = await bookAgain(s, '2031-03-10', 'out');
    const prepared = await s.review();
    assert.equal(
      prepared.review.lines[0]!.outcome,
      'return',
      'an earlier return shadowed the live booking',
    );
    assert.equal(reviewedBookingId(prepared), later.bookingId);
    const result = await s.confirm(prepared);
    assert.equal(result.outcome, 'succeeded');
    assert.equal(await returnsOf(s, later.bookingId), 1);
    assert.equal(await returnsOf(s, first), 1);
    const runs = await s.runs();
    assert.equal(runs.length, 1);
    assert.equal(runs[0]!.outcome, 'returned');
  });
});

test('T19k: on the already-returned branch the confirm compares the booking id and revision with the review -> stale, nothing recorded', async () => {
  // Revision: the returned booking changes after the review (the revision a
  // correctActuals bump leaves; the release declares no such task, so the
  // fixture bumps it, admin only).
  await within('return-t19k-revision', 'out', async (s) => {
    await s.manualReturn();
    await s.clock(300);
    const prepared = await s.review();
    assert.equal(prepared.review.lines[0]!.outcome, 'alreadyReturned');
    await plant(
      s,
      'UPDATE platform.booking_commitments SET revision=revision+1 WHERE booking_id=$1',
      [s.held()!.bookingId],
    );
    const before = await s.pickupRevision();
    await assert.rejects(s.confirm(prepared), refusedWith('stale'));
    assert.equal(await s.pickupRevision(), before);
    assert.equal((await s.runs()).length, 0);
  });
  // Id: another booking in the role is handed over and returned after the
  // review; it is now the latest return, so the outcome is still "already
  // returned" but on another booking.
  await within('return-t19k-id', 'out', async (s) => {
    const first = s.held()!.bookingId;
    await s.manualReturn();
    await s.clock(300);
    const prepared = await s.review();
    assert.equal(prepared.review.lines[0]!.outcome, 'alreadyReturned');
    assert.equal(reviewedBookingId(prepared), first);
    const later = await bookAgain(s, '2031-03-10', 'returned');
    assert.equal(reviewedBookingId(await s.review()), later.bookingId);
    const before = await s.pickupRevision();
    await assert.rejects(s.confirm(prepared), refusedWith('stale'));
    assert.equal(await s.pickupRevision(), before);
    assert.equal((await s.runs()).length, 0);
  });
});

/** Holds the visit's booking owner cursor (the lock booking_apply takes
 * first), runs `racers` in order, each queued behind the lock before the
 * next starts, then lets them go. */
async function race(
  s: Scene,
  racers: readonly (() => Promise<unknown>)[],
): Promise<PromiseSettledResult<unknown>[]> {
  const c = await s.admin.connect();
  const waiting = async () =>
    Number(
      (
        await s.admin.query<{ n: string }>(
          "SELECT count(*)::text AS n FROM pg_stat_activity WHERE datname=current_database() AND wait_event_type='Lock'",
        )
      ).rows[0]!.n,
    );
  try {
    await c.query('BEGIN');
    const held = await c.query(
      'SELECT 1 FROM platform.booking_owner_cursors WHERE record_id=$1 FOR UPDATE',
      [s.visit.recordId],
    );
    assert.equal(held.rowCount, 1);
    const running: Promise<unknown>[] = [];
    for (const racer of racers) {
      running.push(racer());
      let polls = 0;
      while ((await waiting()) < running.length) {
        polls += 1;
        assert.ok(polls < 400, 'a racer never queued on the owner lock');
        await new Promise((resolve) => setTimeout(resolve, 25));
      }
    }
    await c.query('COMMIT');
    return await Promise.allSettled(running);
  } finally {
    c.release();
  }
}
const reasonOf = (result: PromiseSettledResult<unknown>) =>
  result.status === 'fulfilled'
    ? 'succeeded'
    : ((result.reason as { details?: { reason?: string } }).details?.reason ??
      String((result.reason as { message?: string }).message ?? result.reason));

test('T19l: two pickups of one visit confirmed at once, and a pickup racing a Return by hand -> the unit is returned once and one of them completes', async () => {
  // Two pickups, each reviewed "will return", confirmed together.
  await within('return-t19l-two', 'out', async (s) => {
    const other = await s.world.create(
      'custom_pickup',
      { name: 'P-2' },
      { visit: s.visit.recordId },
    );
    const otherReview = (): Promise<Prepared> =>
      s.world.runtime.entry.run(manager, (view) =>
        s.world.runtime.operationGateway.prepareMoveReview(
          view,
          s.world.runtime.operationMediation.issueInvocation(view, 'UI'),
          pickupCompleteOp,
          other.recordId,
          COMPANY,
        ),
      );
    const otherConfirm = (prepared: Prepared) =>
      s.world.runtime.entry.run(manager, (view) =>
        s.world.runtime.operationGateway.invoke(
          view,
          {
            schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
            operationId: pickupCompleteOp,
            input: prepared.input ?? null,
            idempotencyKey: randomUUID(),
            confirmationGrant: prepared.grant ?? null,
          },
          s.world.runtime.operationMediation.issueInvocation(view, 'UI'),
        ),
      );
    const one = await s.review();
    const two = await otherReview();
    assert.equal(one.review.lines[0]!.outcome, 'return');
    assert.equal(two.review.lines[0]!.outcome, 'return');
    const otherBefore = (await s.world.read('custom_pickup', other.recordId))
      .revision;
    const [first, second] = await race(s, [
      () => s.confirm(one),
      () => otherConfirm(two),
    ]);
    assert.equal(reasonOf(first!), 'succeeded');
    assert.notEqual(
      reasonOf(second!),
      'succeeded',
      'both pickups completed on one return',
    );
    assert.equal(
      (second as PromiseRejectedResult).reason.code,
      'MODULE_LINKED_STEP_REFUSED',
      String((second as PromiseRejectedResult).reason),
    );
    assert.equal(await s.returns(), 1, 'the unit was returned twice');
    const runs = await s.runs();
    assert.equal(runs.length, 1);
    assert.equal(runs[0]!.outcome, 'returned');
    assert.equal(
      (await s.world.read('custom_pickup', other.recordId)).revision,
      otherBefore,
      'the losing pickup moved',
    );
  });
  // The step first, a Return by hand queued behind it: the step returns it.
  await within('return-t19l-step-first', 'out', async (s) => {
    const prepared = await s.review();
    const row = (await s.bookingRow())!;
    const [step, byHand] = await race(s, [
      () => s.confirm(prepared),
      () =>
        s.invoke('return', {
          bookingId: s.held()!.bookingId,
          bookingRevision: row.revision,
          reason: null,
        }),
    ]);
    assert.equal(reasonOf(step!), 'succeeded');
    assert.equal(byHand!.status, 'rejected', 'the unit was returned twice');
    assert.equal(await s.returns(), 1, 'the unit was returned twice');
    assert.equal((await s.runs()).length, 1);
  });
  // A Return by hand first, the step queued behind it: the step is refused
  // and the pickup does not move.
  await within('return-t19l-hand-first', 'out', async (s) => {
    const prepared = await s.review();
    const row = (await s.bookingRow())!;
    const before = await s.pickupRevision();
    const [byHand, step] = await race(s, [
      () =>
        s.invoke('return', {
          bookingId: s.held()!.bookingId,
          bookingRevision: row.revision,
          reason: null,
        }),
      () => s.confirm(prepared),
    ]);
    assert.equal(reasonOf(byHand!), 'succeeded');
    assert.equal(
      step!.status,
      'rejected',
      'the pickup completed on a return it did not make',
    );
    assert.equal(
      (step as PromiseRejectedResult).reason.code,
      'MODULE_LINKED_STEP_REFUSED',
      String((step as PromiseRejectedResult).reason),
    );
    assert.equal(await s.pickupRevision(), before);
    assert.equal(await s.returns(), 1, 'the unit was returned twice');
    assert.equal((await s.runs()).length, 0);
  });
});

/** The visit's own row moves to another company (planted under the FK);
 * its link, its booking and the pickup stay where they were. */
async function moveVisitToAnotherCompany(s: Scene) {
  const other = randomUUID();
  const company = await s.world.invoke('legal_entity_create', {
    recordId: other,
    values: {
      [`${NS}:field.legal_entity_code`]: `LS-${other.slice(0, 8)}`,
      [`${NS}:field.legal_entity_name`]: `Other company ${other.slice(0, 8)}`,
      [`${NS}:field.legal_entity_is_default`]: false,
      [`${NS}:field.legal_entity_status`]: `${NS}:option.legal_entity_status_active`,
    },
  });
  assert.equal(company.outcome, 'succeeded', JSON.stringify(company));
  const tables = (
    await s.admin.query<{ table_name: string }>(
      "SELECT table_name FROM information_schema.columns WHERE table_schema='north_star_module' AND column_name='record_id'",
    )
  ).rows;
  let moved = 0;
  for (const { table_name } of tables) {
    const row = (
      await s.admin
        .query<Record<string, unknown>>(
          `SELECT * FROM north_star_module."${table_name}" WHERE record_id=$1`,
          [s.visit.recordId],
        )
        .catch(() => ({ rows: [] }))
    ).rows[0];
    if (!row) continue;
    for (const column of Object.keys(row).filter(
      (name) => row[name] === COMPANY,
    )) {
      await plant(
        s,
        `UPDATE north_star_module."${table_name}" SET "${column}"=$2 WHERE record_id=$1`,
        [s.visit.recordId, other],
      );
      moved += 1;
    }
  }
  assert.equal(moved, 1, 'the visit row has one company column');
}

test('T15r: a visit in another company than its pickup (planted under the FK) -> the confirm is refused on the return and the already-returned branch, and the review says unavailable; nothing recorded', async () => {
  // Will return: the engine's own company check stands behind the step's.
  await within('return-t15r', 'out', async (s) => {
    const prepared = await s.review();
    assert.equal(prepared.review.lines[0]!.outcome, 'return');
    await moveVisitToAnotherCompany(s);
    const before = await s.pickupRevision();
    await assert.rejects(s.confirm(prepared), refusedWith('unavailable'));
    assert.equal(await s.pickupRevision(), before);
    assert.equal(await s.returns(), 0);
    assert.equal((await s.runs()).length, 0);
    const again = await s.review().then(
      (p) => p.review.lines[0]!.outcome,
      (error: unknown) => String(error),
    );
    assert.equal(
      again,
      'unavailable',
      'the review offered a cross-company step',
    );
  });
  // Already returned: no engine call, so the step's own compare is the
  // only fence.
  await within('return-t15r-already', 'out', async (s) => {
    await s.manualReturn();
    await s.clock(300);
    const prepared = await s.review();
    assert.equal(prepared.review.lines[0]!.outcome, 'alreadyReturned');
    await moveVisitToAnotherCompany(s);
    const before = await s.pickupRevision();
    await assert.rejects(s.confirm(prepared), refusedWith('unavailable'));
    assert.equal(await s.pickupRevision(), before);
    assert.equal((await s.runs()).length, 0);
  });
});

const revoke = (admin: pg.Pool) =>
  admin.query(
    'UPDATE platform.current_policy_permission_grants SET revoked_at=now() WHERE permission_id=$1 AND revoked_at IS NULL',
    [`${NS}:permission.custom_visit_update`],
  );

test('T19f: Return permission on the visit is required on the return and the already-returned branch (R4); the review says so up front', async () => {
  // Runs last in the shared world: revoking a grant changes the whole world.
  const back = await scene('return-t19f-back', 'out');
  const out = await scene('return-t19f', 'out');
  try {
    await back.manualReturn();
    const backReview = await back.review();
    assert.equal(backReview.review.lines[0]!.outcome, 'alreadyReturned');
    const outReview = await out.review();
    assert.equal(outReview.review.lines[0]!.outcome, 'return');
    await revoke(out.admin);
    const problems: string[] = [];
    const reasonOf = (error: unknown) =>
      (error as { details?: { reason?: string } }).details?.reason ??
      String(error);
    await out.confirm(outReview).then(
      () => problems.push('return branch completed'),
      (error: unknown) => {
        if (reasonOf(error) !== 'permission')
          problems.push(`return branch refused as ${reasonOf(error)}`);
      },
    );
    const before = await back.pickupRevision();
    await back.confirm(backReview).then(
      () => problems.push('already-returned branch completed'),
      (error: unknown) => {
        if (reasonOf(error) !== 'permission')
          problems.push(
            `already-returned branch refused as ${reasonOf(error)}`,
          );
      },
    );
    if ((await back.pickupRevision()) !== before)
      problems.push('already-returned branch moved the pickup');
    assert.deepEqual(
      problems,
      [],
      `Return permission was not required: ${problems.join(' | ')}`,
    );
    assert.equal((await back.runs()).length, 0);
    assert.equal(await out.returns(), 0);
    assert.equal(
      (await out.review()).review.lines[0]!.outcome,
      'permission',
      'the review offered Return to a person without the permission',
    );
  } catch (error) {
    console.log('LINKED-RETURN-FAIL t19f', error);
    throw error;
  }
});

// ------------------------------------------------- billing reads the return

const HOUR = 3_600_000;
test(
  "T19g: possession billing reads a Return made through the pickup exactly as the booking's own Return; the bill stops then",
  { timeout: 1_800_000 },
  async () => {
    await withBillingDraftsWorld(
      'linked-return-billing',
      { possession: { maxBackdateDays: 2, pickup: true } },
      { daily: '30' },
      async (w: BillingDraftsWorld) => {
        await w.pool.query(
          'CREATE TABLE public.booking_test_clock(instant timestamptz NOT NULL)',
        );
        await w.pool.query(
          'INSERT INTO public.booking_test_clock VALUES (now())',
        );
        await w.pool.query(
          'CREATE OR REPLACE FUNCTION north_star_internal.booking_now() RETURNS timestamptz LANGUAGE sql VOLATILE SET search_path=pg_catalog,pg_temp AS $$ SELECT instant FROM public.booking_test_clock $$',
        );
        const clock = (at: number) =>
          w.pool.query('UPDATE public.booking_test_clock SET instant=$1', [
            new Date(at).toISOString(),
          ]);
        const midnight = async (days: number) => {
          const value = civil(days, true) as { civil: string; zone: string };
          return (
            await w.pool.query<{ at: Date }>(
              'SELECT ($1::timestamp AT TIME ZONE $2) AS at',
              [value.civil, value.zone],
            )
          ).rows[0]!.at.getTime();
        };
        // Agreed 5 days, from 60 days ago; both units out at its start and
        // back 2 days later, at the same instant: one by the booking's own
        // Return, one by completing its pickup. Sixty days back keeps the
        // dates before America/Edmonton's November 2026 rule change, where
        // Node's and PostgreSQL's zone data can disagree (BILLING-BINDINGS-1B2
        // zone-data agreement), so the agreement and the booking name the
        // same midnights on any runner.
        const start = await midnight(-60);
        const end = await midnight(-55);
        const back = await midnight(-58);
        const rental = async (name: string) => {
          const s = await w.service(name, undefined, {
            starts: -60,
            ends: -55,
            midnight: true,
          });
          const unit = await s.equipment();
          await clock(start - HOUR);
          const held = await s.book('hold', {
            resourceId: unit,
            quantity: '1',
            interval: {
              kind: 'time',
              start: (civil(-60, true) as { civil: string }).civil,
              end: (civil(-55, true) as { civil: string }).civil,
            },
          });
          const confirmed = await s.book('confirm', {
            bookingId: held.bookingId,
            bookingRevision: held.revision,
          });
          await clock(start);
          const out = await s.book('start', {
            bookingId: confirmed.bookingId,
            bookingRevision: confirmed.revision,
            reason: null,
          });
          return { s, out };
        };
        const byHand = await rental('Return by hand');
        const byPickup = await rental('Return by pickup');
        assert.ok(end > back);
        await clock(back);
        await byHand.s.book('return', {
          bookingId: byHand.out.bookingId,
          bookingRevision: byHand.out.revision,
          reason: null,
        });
        const pickup = await w.world.create(
          'custom_pickup',
          { name: 'P-9' },
          { agreement: byPickup.s.hire.recordId },
        );
        const runtime = w.world.runtime;
        const prepared = (await runtime.entry.run(manager, (view) =>
          runtime.operationGateway.prepareMoveReview(
            view,
            runtime.operationMediation.issueInvocation(view, 'UI'),
            PICKUP_COMPLETE,
            pickup.recordId,
            COMPANY,
          ),
        )) as Prepared;
        assert.equal(prepared.review.lines[0]!.outcome, 'return');
        assert.equal(
          prepared.review.lines[0]!.operationId,
          possessionOperation('return'),
        );
        const done = await runtime.entry.run(manager, (view) =>
          runtime.operationGateway.invoke(
            view,
            {
              schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
              operationId: PICKUP_COMPLETE,
              input: prepared.input ?? null,
              idempotencyKey: randomUUID(),
              confirmationGrant: prepared.grant ?? null,
            },
            runtime.operationMediation.issueInvocation(view, 'UI'),
          ),
        );
        assert.equal(done.outcome, 'succeeded');
        // Possession: the same legs, ending at the same instant.
        const legsByHand = await byHand.s.possession(byHand.out.bookingId);
        const legsByPickup = await byPickup.s.possession(
          byPickup.out.bookingId,
        );
        assert.deepEqual(
          legsByPickup,
          legsByHand,
          'the pickup Return left possession other than the booking Return',
        );
        assert.equal(
          new Date(legsByPickup.at(-1)!.end!).getTime(),
          back,
          'possession did not end when the pickup was completed',
        );
        // The bill: the same quote lines, then the same drafted charges.
        // Ids and the two names aside, the quotes are the same bytes.
        const quoteOf = async (recordId: string) =>
          JSON.stringify((await w.readQuote(recordId)).quote.lines)
            .replace(
              /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gu,
              '<id>',
            )
            .replace(/Return by (?:hand|pickup)/gu, '<name>');
        const quoted = await quoteOf(byHand.s.hire.recordId);
        assert.notEqual(quoted, '[]');
        assert.equal(
          await quoteOf(byPickup.s.hire.recordId),
          quoted,
          'the bill read the pickup Return differently from the booking Return',
        );
        await w.generate(byHand.s.hire.recordId);
        await w.generate(byPickup.s.hire.recordId);
        const amounts = async (s: typeof byHand.s) =>
          (await s.lines()).map((line) => line.amount);
        const billedByHand = await amounts(byHand.s);
        assert.deepEqual(billedByHand, ['60.00'], 'two days held bill 60.00');
        assert.deepEqual(await amounts(byPickup.s), billedByHand);
      },
    );
  },
);
