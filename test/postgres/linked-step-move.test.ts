// postgres-suite: postgres-213 (estimate 229 s)
/**
 * LINKED-STEP-MOVE slice 1a (docs/design-notes/LINKED-STEP-MOVE.md, Status
 * AMENDED, §10): completing a Delivery, confirmed by a person, also does Send
 * out on the Visit it links to -- one confirmation, one transaction, the same
 * rules as pressing Send out by hand. M-T numbers are the note's.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test, { after } from 'node:test';
import pg from 'pg';

import type { ImmutableJsonValue } from '../../packages/runtime/src/request-runtime-view.js';
import {
  SEMANTIC_OPERATION_REQUEST_VERSION,
  SemanticOperationConfirmationRequiredError,
  type LinkedStepPreview,
} from '../../packages/runtime/src/semantic-operation-gateway.js';
import { COMPANY, NS } from '../agent/agent-world.js';
import { manager, visitWorld } from '../helpers/booking-slot-ui-world.js';
import { completeOp } from '../helpers/linked-step-fixture.js';
import {
  linkedMoveRelease,
  moveStepId,
  sendOutMessage,
  sendOutOp,
} from '../helpers/linked-move-fixture.js';
import { auditFieldId } from '../../packages/postgres-provider/src/module-runtime-interpreter.js';

type Prepared = {
  readonly review: LinkedStepPreview;
  readonly input?: Record<string, ImmutableJsonValue>;
  readonly grant?: string;
};
const key = (n: number) =>
  `76100000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const RESERVED = `${NS}:state.custom_visit_reserved`;
const OUT = `${NS}:state.custom_visit_out`;
const RETURNED = `${NS}:state.custom_visit_returned`;
const STATE = `${NS}:derived_state_field.machine.custom_visit`;

type Shared = Awaited<ReturnType<typeof openWorld>>;
async function openWorld(name: string) {
  const opened = await visitWorld(name, linkedMoveRelease());
  const admin = new pg.Pool({ connectionString: opened.world.databaseUrl });
  admin.on('error', () => undefined);
  return { ...opened, admin };
}
let shared: Promise<Shared> | undefined;
after(async () => {
  if (!shared) return;
  const w = await shared;
  await w.admin.end();
  await w.world.close().catch(() => undefined);
});

async function scene(name: string, note: string | null, own?: Shared) {
  const { world, admin } = own ?? (await (shared ??= openWorld('linked-move')));
  const visit = await world.create('custom_visit', {
    name: `Order ${name}`,
    ...(note === null ? {} : { driver_note: note }),
  });
  const delivery = await world.create(
    'custom_delivery',
    { name: `D-${name}` },
    { visit: visit.recordId },
  );
  const review = (
    recordId = delivery.recordId,
    channel: 'UI' | 'AGENT' | 'SYSTEM' | 'API' = 'UI',
  ): Promise<Prepared> =>
    world.runtime.entry.run(manager, (view) =>
      world.runtime.operationGateway.prepareMoveReview(
        view,
        world.runtime.operationMediation.issueInvocation(view, channel),
        completeOp,
        recordId,
        COMPANY,
      ),
    );
  const confirm = (prepared: Prepared, idempotencyKey: string = randomUUID()) =>
    world.runtime.entry.run(manager, (view) =>
      world.runtime.operationGateway.invoke(
        view,
        {
          schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
          operationId: completeOp,
          input: prepared.input ?? null,
          idempotencyKey,
          confirmationGrant: prepared.grant ?? null,
        },
        world.runtime.operationMediation.issueInvocation(view, 'UI'),
      ),
    );
  const visitRow = () => world.read('custom_visit', visit.recordId);
  const visitState = async () =>
    (await visitRow()).values[STATE] as string | undefined;
  const deliveryRevision = async () =>
    (await world.read('custom_delivery', delivery.recordId)).revision;
  /** Press a Visit move by hand (the by-hand path). */
  const byHand = async (verb: 'send_out' | 'return_order') =>
    world.invoke(`custom_visit_action_${verb}`, {
      recordId: visit.recordId,
      expectedRevision: (await visitRow()).revision,
    });
  /**
   * The move step's runs as A's change documents record them (LINKED-MOVE-
   * REDO-1: no join table; A lists the step, B keeps its own evidence).
   */
  const runs = async () =>
    (
      await admin.query<{
        a_change_document_id: string;
        outcome: string;
        b_record: string;
        b_change_document_id: string | null;
      }>(
        `SELECT d.change_document_id::text AS a_change_document_id,
                e #>> '{newState,value,outcome}' AS outcome,
                e #>> '{newState,value,targetRecordId}' AS b_record,
                e #>> '{newState,value,bChangeDocumentId}' AS b_change_document_id
           FROM platform.trust_business_change_documents d,
                jsonb_array_elements(d.changes::jsonb) e
          WHERE d.record_id=$1 AND e->>'fieldId'=$2
          ORDER BY d.recorded_at`,
        [delivery.recordId, auditFieldId(moveStepId)],
      )
    ).rows;
  const visitDocuments = async () =>
    (
      await admin.query<{
        change_document_id: string;
        invocation_id: string;
        changes: unknown;
      }>(
        'SELECT change_document_id,invocation_id,changes FROM platform.trust_business_change_documents WHERE record_id=$1 ORDER BY recorded_at',
        [visit.recordId],
      )
    ).rows;
  /** The visit's physical row (table and state column), for raw edits. */
  const raw = async () => {
    const tables = (
      await admin.query<{ table_name: string }>(
        "SELECT table_name FROM information_schema.columns WHERE table_schema='north_star_module' AND column_name='record_id'",
      )
    ).rows;
    for (const { table_name } of tables) {
      const row = (
        await admin
          .query<Record<string, unknown>>(
            `SELECT * FROM north_star_module."${table_name}" WHERE record_id=$1`,
            [visit.recordId],
          )
          .catch(() => ({ rows: [] }))
      ).rows[0];
      if (!row) continue;
      const state = Object.keys(row).find(
        (column) =>
          typeof row[column] === 'string' &&
          [RESERVED, OUT, RETURNED].includes(row[column] as string),
      );
      if (state) return { table: table_name, state };
    }
    throw new Error('the visit row was not found');
  };
  return {
    world,
    admin,
    raw,
    visit,
    delivery,
    review,
    confirm,
    visitRow,
    visitState,
    deliveryRevision,
    byHand,
    runs,
    visitDocuments,
  };
}
type Scene = Awaited<ReturnType<typeof scene>>;
async function within(
  name: string,
  note: string | null,
  body: (s: Scene) => Promise<void>,
) {
  const s = await scene(name, note);
  try {
    await body(s);
  } catch (error) {
    console.log(`LINKED-MOVE-FAIL ${name}`, error);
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

test('M-T1: one confirmation completes the delivery and sends the visit out; both records are audited', async () => {
  await within('m-t1', 'Gate 3', async (s) => {
    assert.equal(await s.visitState(), RESERVED);
    const prepared = await s.review();
    const line = prepared.review.moveLines?.[0];
    assert.equal(line?.outcome, 'move', JSON.stringify(prepared.review));
    assert.equal(line?.fromStateId, RESERVED);
    assert.equal(line?.toStateId, OUT);
    assert.ok(prepared.grant, 'a reviewed move had no grant');
    assert.ok(prepared.grant.length < 4096);
    assert.deepEqual(
      Object.keys(
        (prepared.input!.linkedSteps as Record<string, unknown>[])[0]!,
      ).sort(),
      ['expect', 'stepId', 'targetRecordId', 'targetRevision'],
    );
    const before = await s.deliveryRevision();
    const visitBefore = (await s.visitRow()).revision;
    const result = await s.confirm(prepared, key(1));
    assert.equal(result.outcome, 'succeeded');
    assert.equal(await s.deliveryRevision(), before + 1);
    assert.equal(await s.visitState(), OUT);
    assert.equal((await s.visitRow()).revision, visitBefore + 1);
    // A's change document lists the step: moved, with B's change document.
    const runs = await s.runs();
    assert.equal(runs.length, 1, "A's change document lists no move step");
    assert.equal(runs[0]!.outcome, 'moved');
    assert.equal(runs[0]!.b_record, s.visit.recordId);
    assert.equal(runs[0]!.a_change_document_id, result.trust?.changeDocumentId);
    // On B, as a manual press leaves it: its own accepted invocation and
    // change document, correlated with A's.
    const docs = await s.visitDocuments();
    const moved = docs.find(
      (d) => d.change_document_id === runs[0]!.b_change_document_id,
    );
    assert.ok(moved, "B's move wrote no change document");
    const invocation = (
      await s.admin.query<{
        action_id: string;
        outcome: string;
        correlation_id: string;
        request_id: string;
      }>(
        'SELECT action_id,outcome,correlation_id,request_id FROM platform.trust_action_invocations WHERE invocation_id=$1',
        [moved.invocation_id],
      )
    ).rows[0];
    assert.equal(invocation?.action_id, sendOutOp);
    assert.equal(invocation?.outcome, 'SUCCEEDED');
    const parent = (
      await s.admin.query<{ correlation_id: string; request_id: string }>(
        "SELECT i.correlation_id,i.request_id FROM platform.trust_action_invocations i WHERE i.action_id=$1 AND i.outcome='SUCCEEDED' AND i.correlation_id=$2",
        [completeOp, invocation?.correlation_id],
      )
    ).rows[0];
    assert.ok(parent, "B's invocation does not share A's correlation");
    assert.equal(parent.request_id, invocation?.request_id);
    // Fix round 1 item 2: B's transition occurrence is B's own -- named by
    // Send out, sealed by B's own event -- and A's by Complete, by A's.
    const occurrences = (
      await s.admin.query<{
        record_id: string;
        action_id: string;
        domain_event_id: string;
      }>(
        `SELECT o.record_id::text,o.action_id,b.domain_event_id::text FROM platform.record_creation_occurrences o
           JOIN platform.record_creation_batches b USING (tenant_id,environment_id,writer_xid,request_id,action_id)
          WHERE o.kind='transitioned' AND o.record_id = ANY($1::uuid[])`,
        [[s.visit.recordId, s.delivery.recordId]],
      )
    ).rows;
    const eventOf = async (changeDocumentId: string) =>
      (
        await s.admin.query<{ domain_event_id: string }>(
          'SELECT domain_event_id::text FROM platform.trust_business_change_documents WHERE change_document_id=$1',
          [changeDocumentId],
        )
      ).rows[0]?.domain_event_id;
    const bOccurrence = occurrences.find(
      (o) => o.record_id === s.visit.recordId,
    );
    assert.equal(
      bOccurrence?.action_id,
      sendOutOp,
      JSON.stringify(occurrences),
    );
    assert.equal(
      bOccurrence?.domain_event_id,
      await eventOf(moved.change_document_id),
      "B's event has no occurrence of its own",
    );
    const aOccurrence = occurrences.find(
      (o) => o.record_id === s.delivery.recordId,
    );
    assert.equal(aOccurrence?.action_id, completeOp);
  });
});

test('M-T9: a replay with the same key returns the receipt; the visit moves once', async () => {
  await within('m-t9', 'Gate 9', async (s) => {
    const prepared = await s.review();
    const first = await s.confirm(prepared, key(9));
    const again = await s.confirm(prepared, key(9));
    assert.equal(again.trust?.invocationId, first.trust?.invocationId);
    assert.equal((await s.runs()).length, 1);
    // The same reviewed confirmation under a fresh key is no second move.
    await assert.rejects(s.confirm(prepared, key(90)));
    assert.equal((await s.runs()).length, 1);
    assert.equal(await s.visitState(), OUT);
    assert.equal(
      (await s.visitDocuments()).filter((d) =>
        JSON.stringify(d.changes).includes(OUT),
      ).length,
      1,
    );
  });
});

test('M-T17 (LINKED-MOVE-REDO-1): the delivery fails at commit after the visit moved -> neither record moves', async () => {
  await within('m-t17', 'Gate 17', async (s) => {
    // A fault that fires only at COMMIT, after both UPDATEs ran in A's
    // transaction: a deferred constraint trigger on the delivery's own row.
    const tables = (
      await s.admin.query<{ table_name: string }>(
        "SELECT table_name FROM information_schema.columns WHERE table_schema='north_star_module' AND column_name='record_id'",
      )
    ).rows;
    let table: string | undefined;
    for (const { table_name } of tables)
      if (
        (
          await s.admin
            .query(
              `SELECT 1 FROM north_star_module."${table_name}" WHERE record_id=$1`,
              [s.delivery.recordId],
            )
            .catch(() => ({ rowCount: 0 }))
        ).rowCount
      )
        table = table_name;
    assert.ok(table, 'the delivery row was not found');
    const fault = `linked_move_commit_fault_${randomUUID().replaceAll('-', '')}`;
    await s.admin.query(
      `CREATE FUNCTION public.${fault}() RETURNS trigger LANGUAGE plpgsql AS $f$
         BEGIN RAISE EXCEPTION 'linked move commit fault'; END $f$`,
    );
    await s.admin.query(
      `CREATE CONSTRAINT TRIGGER ${fault} AFTER UPDATE ON north_star_module."${table}"
         DEFERRABLE INITIALLY DEFERRED FOR EACH ROW
         WHEN (NEW.record_id = '${s.delivery.recordId}'::uuid)
         EXECUTE FUNCTION public.${fault}()`,
    );
    try {
      const prepared = await s.review();
      assert.equal(prepared.review.moveLines?.[0]?.outcome, 'move');
      const before = await s.deliveryRevision();
      const docsBefore = (await s.visitDocuments()).length;
      await assert.rejects(s.confirm(prepared, key(17)));
      assert.equal(await s.deliveryRevision(), before);
      assert.equal(
        await s.visitState(),
        RESERVED,
        'the visit moved although the delivery rolled back',
      );
      assert.equal((await s.visitDocuments()).length, docsBefore);
      assert.equal((await s.runs()).length, 0);
    } finally {
      await s.admin.query(
        `DROP TRIGGER IF EXISTS ${fault} ON north_star_module."${table}"`,
      );
      await s.admin.query(`DROP FUNCTION IF EXISTS public.${fault}()`);
    }
  });
});

test('M-T18 (LINKED-MOVE-ATOMIC-1): the visit refuses its own move at confirm -> the delivery is not completed alone', async () => {
  await within('m-t18', null, async (s) => {
    const prepared = await s.review();
    assert.equal(prepared.review.moveLines?.[0]?.outcome, 'move');
    const before = await s.deliveryRevision();
    const visitBefore = (await s.visitRow()).revision;
    // The outcome is recorded first and judged last: the stored records are
    // what this test is about, whatever the confirm answered.
    const answered = await s.confirm(prepared, key(18)).then(
      () => 'accepted',
      (error: unknown) => error,
    );
    assert.deepEqual(
      {
        delivery: await s.deliveryRevision(),
        visit: (await s.visitRow()).revision,
        visitState: await s.visitState(),
      },
      { delivery: before, visit: visitBefore, visitState: RESERVED },
      'the delivery completed although the visit stayed',
    );
    assert.equal((await s.runs()).length, 0);
    refusedWith('rule')(answered);
  });
});

test('M-T3: already Out and reviewed so -> the delivery completes, the visit is not moved again', async () => {
  await within('m-t3', 'Gate 4', async (s) => {
    await s.byHand('send_out');
    const docsBefore = (await s.visitDocuments()).length;
    const revision = (await s.visitRow()).revision;
    const prepared = await s.review();
    assert.equal(prepared.review.moveLines?.[0]?.outcome, 'alreadyMoved');
    assert.ok(prepared.grant);
    await s.confirm(prepared, key(3));
    assert.equal(await s.visitState(), OUT);
    assert.equal((await s.visitRow()).revision, revision);
    assert.equal((await s.visitDocuments()).length, docsBefore);
    const runs = await s.runs();
    assert.equal(runs.length, 1);
    assert.equal(runs[0]!.outcome, 'alreadyMoved');
    assert.equal(runs[0]!.b_change_document_id, null);
    assert.equal(
      (await s.visitDocuments()).length,
      docsBefore,
      'an already-Out visit got a second move',
    );
  });
});

test('M-T4: the visit sent out by hand after a review that showed "will move" -> stale, nothing changed', async () => {
  await within('m-t4', 'Gate 5', async (s) => {
    const prepared = await s.review();
    assert.equal(prepared.review.moveLines?.[0]?.outcome, 'move');
    await s.byHand('send_out');
    const before = await s.deliveryRevision();
    await assert.rejects(s.confirm(prepared, key(4)), refusedWith('stale'));
    assert.equal(await s.deliveryRevision(), before);
    assert.equal((await s.runs()).length, 0);
  });
});

test('M-T5: the visit in another state reviews to wrongState and no token; an empty link stops', async () => {
  await within('m-t5', 'Gate 6', async (s) => {
    await s.byHand('send_out');
    await s.byHand('return_order');
    assert.equal(await s.visitState(), RETURNED);
    const prepared = await s.review();
    assert.equal(prepared.review.moveLines?.[0]?.outcome, 'wrongState');
    assert.equal(prepared.review.moveLines?.[0]?.currentStateId, RETURNED);
    assert.equal(prepared.grant, undefined);
    assert.equal(prepared.review.linkedSteps, undefined);
    const lonely = await s.world.create('custom_delivery', { name: 'D-x' });
    const empty = await s.review(lonely.recordId);
    assert.equal(empty.review.moveLines?.[0]?.outcome, 'linkEmpty');
    assert.equal(empty.grant, undefined);
  });
});

test('M-T6: a rule bound to Send out refuses -> its own message, the delivery is unchanged', async () => {
  await within('m-t6', null, async (s) => {
    const prepared = await s.review();
    // The rule runs at confirm only (it reads the row FOR UPDATE).
    assert.equal(prepared.review.moveLines?.[0]?.outcome, 'move');
    const before = await s.deliveryRevision();
    await assert.rejects(s.confirm(prepared, key(6)), (error: unknown) => {
      refusedWith('rule')(error);
      assert.equal(
        (error as { details?: { message?: string } }).details?.message,
        sendOutMessage,
      );
      return true;
    });
    assert.equal(await s.deliveryRevision(), before);
    assert.equal(await s.visitState(), RESERVED);
    assert.equal((await s.runs()).length, 0);
    // Fix round 1 item 4 (amendment 14): the refused Send out is findable
    // from A -- its non-accepted attempt names the step, reason and move.
    const attempts = (
      await s.admin.query<{
        metadata: Record<string, { value?: unknown }>;
        failure_code: string;
      }>(
        `SELECT metadata,failure_code FROM platform.trust_action_invocations
          WHERE action_id=$1 AND outcome='FAILED' AND metadata ? 'linkedStepId'`,
        [completeOp],
      )
    ).rows;
    const trace = attempts.find(
      (a) => a.metadata.linkedStepReason?.value === 'rule',
    );
    assert.ok(trace, 'a refused Send out left no trace on A');
    assert.equal(trace.failure_code, 'MODULE_LINKED_STEP_REFUSED');
    assert.equal(trace.metadata.linkedStepId?.value, moveStepId);
    assert.equal(trace.metadata.linkedOperationId?.value, sendOutOp);
    // By hand the same rule refuses Send out.
    await assert.rejects(s.byHand('send_out'));
  });
});

test('M-T11: no ordinary grant, no assistant or system channel can review or confirm the move', async () => {
  await within('m-t11', 'Gate 7', async (s) => {
    const input = {
      recordId: s.delivery.recordId,
      expectedRevision: await s.deliveryRevision(),
    };
    await assert.rejects(
      s.world.runtime.entry.run(manager, async (view) =>
        s.world.runtime.operationMediation.issueOrdinaryGrant(
          view,
          completeOp,
          input,
        ),
      ),
      SemanticOperationConfirmationRequiredError,
    );
    await assert.rejects(s.confirm({ review: null as never, input }, key(11)));
    await assert.rejects(s.review(s.delivery.recordId, 'AGENT'));
    await assert.rejects(s.review(s.delivery.recordId, 'SYSTEM'));
    assert.equal(await s.visitState(), RESERVED);
    assert.equal((await s.runs()).length, 0);
  });
});

test('M-T12: the release-verification witness passed at activation (a fresh delivery reviews to an empty link)', async () => {
  await within('m-t12', 'Gate 8', async (s) => {
    const lonely = await s.world.create('custom_delivery', { name: 'D-w' });
    const prepared = await s.review(lonely.recordId);
    assert.equal(prepared.review.moveLines?.[0]?.stepId, moveStepId);
    assert.equal(prepared.review.moveLines?.[0]?.outcome, 'linkEmpty');
  });
});

const revokeSendOut = (admin: pg.Pool) =>
  admin.query(
    'UPDATE platform.current_policy_permission_grants SET revoked_at=now() WHERE permission_id=$1 AND revoked_at IS NULL',
    [`${NS}:permission.custom_visit_action_send_out`],
  );

test('M-T7: Send out permission is required -- revoked after the review, the confirm is refused; the review says so up front', async () => {
  const own = await openWorld('linked-move-t7');
  try {
    const s = await scene('m-t7', 'Gate 10', own);
    const prepared = await s.review();
    assert.equal(prepared.review.moveLines?.[0]?.outcome, 'move');
    await revokeSendOut(own.admin);
    const before = await s.deliveryRevision();
    await assert.rejects(s.confirm(prepared, key(7)), (error: unknown) => {
      const reason = (error as { details?: { reason?: string } }).details
        ?.reason;
      // A moved policy epoch is "try again"; a current DENY is "permission".
      assert.ok(
        reason === 'permission' || reason === 'tryAgain',
        String(error),
      );
      return true;
    });
    assert.equal(await s.deliveryRevision(), before);
    assert.equal(await s.visitState(), RESERVED);
    assert.equal((await s.runs()).length, 0);
    // A fresh review and confirm: the decision itself is DENY.
    const again = await s.review();
    assert.equal(
      again.review.moveLines?.[0]?.outcome,
      'permission',
      'the review offered Send out to a person without the permission',
    );
    assert.equal(again.grant, undefined);
  } catch (error) {
    console.log('LINKED-MOVE-FAIL m-t7', error);
    throw error;
  } finally {
    await own.admin.end();
    await own.world.close();
  }
});

test('M-T4b: the visit edited after the review (same state, new revision) -> stale, nothing moved', async () => {
  await within('m-t4b', 'Gate 11', async (s) => {
    const prepared = await s.review();
    assert.equal(prepared.review.moveLines?.[0]?.outcome, 'move');
    const { table } = await s.raw();
    await s.admin.query(
      `UPDATE north_star_module."${table}" SET revision=revision+1 WHERE record_id=$1`,
      [s.visit.recordId],
    );
    const before = await s.deliveryRevision();
    // The refusal comes back as a value, so the records are read first.
    const outcome: unknown = await s.confirm(prepared, key(41)).then(
      () => 'done',
      (error: unknown) => error,
    );
    assert.equal(
      await s.visitState(),
      RESERVED,
      'a visit changed after the review was moved',
    );
    assert.equal(await s.deliveryRevision(), before);
    refusedWith('stale')(outcome);
    assert.equal((await s.runs()).length, 0);
  });
});

test('M-T3b: reviewed already Out, then the visit is Reserved again at the same revision -> stale, never "already Out"', async () => {
  await within('m-t3b', 'Gate 12', async (s) => {
    await s.byHand('send_out');
    const prepared = await s.review();
    assert.equal(prepared.review.moveLines?.[0]?.outcome, 'alreadyMoved');
    const { table, state } = await s.raw();
    await s.admin.query(
      `UPDATE north_star_module."${table}" SET "${state}"=$2 WHERE record_id=$1`,
      [s.visit.recordId, RESERVED],
    );
    const before = await s.deliveryRevision();
    await assert.rejects(s.confirm(prepared, key(31)), refusedWith('stale'));
    assert.equal(await s.deliveryRevision(), before);
    assert.equal((await s.runs()).length, 0);
  });
});

test('M-T10: an already-Out confirm holds the visit; a by-hand change committing meanwhile makes it stale, never a wrong "already Out"', async () => {
  await within('m-t10', 'Gate 13', async (s) => {
    await s.byHand('send_out');
    const prepared = await s.review();
    assert.equal(prepared.review.moveLines?.[0]?.outcome, 'alreadyMoved');
    const { table, state } = await s.raw();
    // A by-hand Return in progress: it holds the visit's row.
    const other = await s.admin.connect();
    try {
      await other.query('BEGIN');
      await other.query(
        `SELECT 1 FROM north_star_module."${table}" WHERE record_id=$1 FOR UPDATE`,
        [s.visit.recordId],
      );
      let settled = false;
      const confirming = s.confirm(prepared, key(10)).finally(() => {
        settled = true;
      });
      confirming.catch(() => undefined);
      await new Promise((resolve) => setTimeout(resolve, 1500));
      const waited = !settled;
      await other.query(
        `UPDATE north_star_module."${table}" SET "${state}"=$2, revision=revision+1 WHERE record_id=$1`,
        [s.visit.recordId, RETURNED],
      );
      await other.query('COMMIT');
      assert.ok(waited, 'the confirm did not wait for the visit row');
      await assert.rejects(confirming, refusedWith('stale'));
    } finally {
      await other.query('ROLLBACK').catch(() => undefined);
      other.release();
    }
    assert.equal((await s.runs()).length, 0);
  });
});
