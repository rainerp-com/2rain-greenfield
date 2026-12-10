// postgres-suite: postgres-83 (estimate 240 s)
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
  deliveryId,
  linkedMoveAuthored,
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
  const runs = async () =>
    (
      await admin.query<{
        outcome: string;
        b_record: string;
        b_operation: string;
        b_change_document_id: string | null;
        human_id: string;
        parent_request_key: string;
      }>(
        'SELECT outcome,b_record,b_operation,b_change_document_id,human_id,parent_request_key FROM platform.linked_move_runs WHERE b_record=$1 ORDER BY created_at',
        [visit.recordId],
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
    // Join row: moved, with B's change document.
    const runs = await s.runs();
    assert.equal(runs.length, 1, 'the move step wrote no join row');
    assert.equal(runs[0]!.outcome, 'moved');
    assert.equal(runs[0]!.b_operation, sendOutOp);
    assert.equal(runs[0]!.parent_request_key, key(1));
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
    // On A: its change document lists the move step.
    const aDoc = (
      await s.admin.query<{ changes: { fieldId: string }[] }>(
        'SELECT changes FROM platform.trust_business_change_documents WHERE record_id=$1 ORDER BY recorded_at DESC LIMIT 1',
        [s.delivery.recordId],
      )
    ).rows[0]!;
    assert.ok(
      aDoc.changes.some((c) => c.fieldId === auditFieldId(moveStepId)),
      JSON.stringify(aDoc.changes),
    );
    // B's block reads the run under B's own read.
    const shownRuns = () =>
      s.world.runtime.entry.run(manager, (view) =>
        s.world.runtime.operationGateway.readLinkedMoveRuns(
          view,
          s.visit.recordId,
        ),
      );
    const shown = await shownRuns();
    assert.equal(shown.length, 1);
    assert.equal(shown[0]!.aRecord, s.delivery.recordId);
    assert.equal(shown[0]!.outcome, 'moved');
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
    // Fix round 1 item 6: the line survives a release that renames or
    // drops the move (the run keeps its own type and read).
    await s.admin.query(
      `UPDATE platform.linked_move_runs SET b_operation=$2 WHERE b_record=$1`,
      [s.visit.recordId, `${NS}:operation.custom_visit_action_retired`],
    );
    assert.equal(
      (await shownRuns()).length,
      1,
      'the history was dropped when the release changed',
    );
  });
});

test('M-T9: a replay with the same key returns the receipt; the visit moves once', async () => {
  await within('m-t9', 'Gate 9', async (s) => {
    const prepared = await s.review();
    const first = await s.confirm(prepared, key(9));
    const again = await s.confirm(prepared, key(9));
    assert.equal(again.trust?.invocationId, first.trust?.invocationId);
    assert.equal((await s.runs()).length, 1);
    assert.equal(
      (await s.visitDocuments()).filter((d) =>
        JSON.stringify(d.changes).includes(OUT),
      ).length,
      1,
    );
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

test('M-T16: the join row is never taken from its caller -- a run with no moves in its transaction is refused (fix round 1 item 5)', async () => {
  await within('m-t16', 'Gate 16', async (s) => {
    const { table } = await s.raw();
    const scope = (
      await s.admin.query<{
        tenant_id: string;
        environment_id: string;
        release_id: string;
      }>(
        `SELECT v.tenant_id,v.environment_id,p.release_id FROM north_star_module."${table}" v
           JOIN platform.active_release_pointers p USING (tenant_id,environment_id) WHERE v.record_id=$1`,
        [s.visit.recordId],
      )
    ).rows[0]!;
    const forged = async (outcome: 'moved' | 'alreadyMoved') => {
      const client = await s.admin.connect();
      try {
        await client.query('BEGIN');
        await client.query(
          `SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true),
                  set_config('north_star.principal_id',$3,true),set_config('north_star.creation_action',$4,true)`,
          [scope.tenant_id, scope.environment_id, randomUUID(), completeOp],
        );
        await client.query(
          'SELECT platform.record_linked_move_run($1,$2,$3,$4,$5,$6,$7)',
          [
            scope.release_id,
            randomUUID(),
            moveStepId,
            s.delivery.recordId,
            s.visit.recordId,
            outcome,
            outcome === 'moved' ? randomUUID() : null,
          ],
        );
      } finally {
        await client.query('ROLLBACK').catch(() => undefined);
        client.release();
      }
    };
    for (const outcome of ['moved', 'alreadyMoved'] as const)
      await assert.rejects(forged(outcome), /linkedStep\.unavailable/u);
    assert.equal((await s.runs()).length, 0);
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
    await assert.rejects(s.confirm(prepared, key(41)), refusedWith('stale'));
    assert.equal(await s.deliveryRevision(), before);
    assert.equal(await s.visitState(), RESERVED);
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

test('M-T15: the customer Decide door refuses a move that does a linked step (definer, amendment 6)', async () => {
  await within('m-t15', 'Gate 14', async (s) => {
    // The stored definition is normalized: every machine and operation
    // carries its lifecycle, and a machine its derived state field.
    const app = structuredClone(linkedMoveAuthored()) as {
      stateMachines: {
        lifecycle?: string;
        entity: { targetId: string };
        stateField?: { fieldId: string };
      }[];
      operations: { lifecycle?: string }[];
    };
    for (const node of [...app.stateMachines, ...app.operations])
      node.lifecycle ??= 'active';
    for (const machine of app.stateMachines)
      machine.stateField ??= {
        fieldId: `${NS}:derived_state_field.machine.${machine.entity.targetId.split('.').pop()!}`,
      };
    const edge = async (definition: unknown) =>
      (
        await s.admin.query(
          'SELECT * FROM platform.contact_decision_edge($1::jsonb,$2,$3)',
          [JSON.stringify(definition), deliveryId, completeOp],
        )
      ).rowCount;
    // The stepped Complete is no Decide edge ...
    assert.equal(
      await edge(app),
      0,
      'a stepped move was admitted as a Decide edge',
    );
    // ... and the same move without its step is one (the refusal is the step).
    const plain = structuredClone(app) as unknown as {
      stateMachines: { transitions: Record<string, unknown>[] }[];
    };
    for (const machine of plain.stateMachines)
      for (const transition of machine.transitions)
        delete transition.linkedSteps;
    assert.equal(await edge(plain), 1);
  });
});
