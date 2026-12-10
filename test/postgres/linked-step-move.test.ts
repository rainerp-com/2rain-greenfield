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
    // Fix round 1 item 2: each move's transition occurrence is its own --
    // recorded under its own action and sealed by its own event.
    const occurrence = async (recordId: string) =>
      (
        await s.admin.query<{ action_id: string; domain_event_id: string }>(
          `SELECT o.action_id,b.domain_event_id FROM platform.record_creation_occurrences o
             JOIN platform.record_creation_batches b USING (tenant_id,environment_id,writer_xid,request_id,action_id)
            WHERE o.record_id=$1 AND o.kind='transitioned'`,
          [recordId],
        )
      ).rows;
    const bEvent = (
      await s.admin.query<{ domain_event_id: string }>(
        'SELECT domain_event_id FROM platform.trust_action_invocations WHERE invocation_id=$1',
        [moved.invocation_id],
      )
    ).rows[0]!.domain_event_id;
    assert.deepEqual(
      await occurrence(s.visit.recordId),
      [{ action_id: sendOutOp, domain_event_id: bEvent }],
      "B's move was not recorded as its own occurrence under its own event",
    );
    assert.deepEqual(
      (await occurrence(s.delivery.recordId)).map((o) => o.action_id),
      [completeOp],
    );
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
    const shown = await s.world.runtime.entry.run(manager, (view) =>
      s.world.runtime.operationGateway.readLinkedMoveRuns(
        view,
        s.visit.recordId,
      ),
    );
    assert.equal(shown.length, 1);
    assert.equal(shown[0]!.aRecord, s.delivery.recordId);
    assert.equal(shown[0]!.outcome, 'moved');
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
    // Amendment 14 (fix round 1 item 4): the refused confirm is findable
    // from A -- its failed invocation names A, the step, why and B's move.
    const traces = (
      await s.admin.query<{ trace: Record<string, unknown> }>(
        `SELECT metadata->'linkedStep'->'value' AS trace FROM platform.trust_action_invocations
          WHERE action_id=$1 AND outcome='FAILED' AND failure_code='MODULE_LINKED_STEP_REFUSED'
            AND metadata->'linkedStep'->'value'->>'recordId'=$2`,
        [completeOp, s.delivery.recordId],
      )
    ).rows;
    assert.equal(traces.length, 1, 'the refused Send out left no trace on A');
    assert.deepEqual(
      {
        stepId: traces[0]!.trace.stepId,
        reason: traces[0]!.trace.reason,
        operationId: traces[0]!.trace.operationId,
      },
      { stepId: moveStepId, reason: 'rule', operationId: sendOutOp },
    );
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
    await assert.rejects(s.confirm(prepared, key(31)), (error: unknown) => {
      refusedWith('stale')(error);
      // The runner's own compare refuses it, before B is held or decided
      // (the join definer would refuse it too, later, by engine code).
      assert.equal(
        (error as { details?: { engineCode?: string } }).details?.engineCode,
        undefined,
        'the outcome compare did not refuse it; a later guard did',
      );
      return true;
    });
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

test('M-T4c: reviewed already Out, then the visit is edited (still Out, new revision) -> stale, never "already Out"', async () => {
  await within('m-t4c', 'Gate 15', async (s) => {
    await s.byHand('send_out');
    const prepared = await s.review();
    assert.equal(prepared.review.moveLines?.[0]?.outcome, 'alreadyMoved');
    const { table } = await s.raw();
    await s.admin.query(
      `UPDATE north_star_module."${table}" SET revision=revision+1 WHERE record_id=$1`,
      [s.visit.recordId],
    );
    const before = await s.deliveryRevision();
    await assert.rejects(s.confirm(prepared, key(42)), refusedWith('stale'));
    assert.equal(await s.deliveryRevision(), before);
    assert.equal((await s.runs()).length, 0);
  });
});

test("M-T16: B's move history survives a release that retires the move (fix round 1 item 6)", async () => {
  await within('m-t16', 'Gate 16', async (s) => {
    const prepared = await s.review();
    await s.confirm(prepared, key(16));
    const [run] = (
      await s.admin.query<Record<string, unknown>>(
        'SELECT * FROM platform.linked_move_runs WHERE b_record=$1',
        [s.visit.recordId],
      )
    ).rows;
    assert.ok(run);
    // A run recorded under an earlier release, by a move that release had
    // and the current one does not (a fixture row: the definer writes only
    // what the current transaction did).
    const retired = `${NS}:operation.custom_visit_action_retired_send_out`;
    const earlier = randomUUID();
    const fixture = await s.admin.connect();
    try {
      await fixture.query('BEGIN');
      await fixture.query("SET LOCAL session_replication_role = 'replica'");
      await fixture.query(
        `INSERT INTO platform.linked_move_runs (tenant_id,environment_id,parent_request_key,step_id,release_id,a_record,
           a_operation,b_record,b_entity,b_operation,b_read_permission,outcome,b_change_document_id,human_id,created_at)
         SELECT tenant_id,environment_id,$2,step_id,$3,a_record,a_operation,b_record,b_entity,$4,b_read_permission,
                'alreadyMoved',NULL,human_id,created_at - interval '1 day'
           FROM platform.linked_move_runs WHERE b_record=$1`,
        [s.visit.recordId, randomUUID(), earlier, retired],
      );
      await fixture.query('COMMIT');
    } finally {
      fixture.release();
    }
    const shown = await s.world.runtime.entry.run(manager, (view) =>
      s.world.runtime.operationGateway.readLinkedMoveRuns(
        view,
        s.visit.recordId,
      ),
    );
    assert.deepEqual(
      shown.map((line) => line.bOperation),
      [retired, sendOutOp],
      "B's history lost the run of a move the current release retired",
    );
  });
});

test("M-T17: the join row is the definer's own -- a call naming an A that did not move in this transaction is refused (fix round 1 item 5)", async () => {
  await within('m-t17', 'Gate 17', async (s) => {
    const prepared = await s.review();
    await s.confirm(prepared, key(17));
    const [run] = (
      await s.admin.query<{
        tenant_id: string;
        environment_id: string;
        release_id: string;
        step_id: string;
        a_record: string;
        a_operation: string;
        human_id: string;
      }>(
        'SELECT tenant_id,environment_id,release_id,step_id,a_record,a_operation,human_id FROM platform.linked_move_runs WHERE b_record=$1',
        [s.visit.recordId],
      )
    ).rows;
    assert.ok(run);
    const forger = await s.admin.connect();
    try {
      await forger.query('BEGIN');
      await forger.query(
        `SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true),
                set_config('north_star.principal_id',$3,true)`,
        [run.tenant_id, run.environment_id, run.human_id],
      );
      // The delivery completed in an earlier transaction and the visit is
      // Out: a fresh request key would otherwise read as "already Out".
      await assert.rejects(
        forger.query(
          'SELECT platform.record_linked_move_run($1,$2,$3,$4,$5,$6)',
          [
            run.release_id,
            randomUUID(),
            run.step_id,
            run.a_record,
            run.a_operation,
            null,
          ],
        ),
        /linkedStep\.unavailable/u,
      );
    } finally {
      await forger.query('ROLLBACK').catch(() => undefined);
      forger.release();
    }
    assert.equal((await s.runs()).length, 1);
  });
});
