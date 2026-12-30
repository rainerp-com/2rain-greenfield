"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-562 (estimate 242 s)
/**
 * LINKED-STEP-MOVE slice 1a (docs/design-notes/LINKED-STEP-MOVE.md, Status
 * AMENDED, §10): completing a Delivery, confirmed by a person, also does Send
 * out on the Visit it links to -- one confirmation, one transaction, the same
 * rules as pressing Send out by hand. M-T numbers are the note's.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importStar(require("node:test"));
const pg_1 = __importDefault(require("pg"));
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const booking_slot_ui_world_js_1 = require("../helpers/booking-slot-ui-world.js");
const linked_step_fixture_js_1 = require("../helpers/linked-step-fixture.js");
const linked_move_fixture_js_1 = require("../helpers/linked-move-fixture.js");
const module_runtime_interpreter_js_1 = require("../../packages/postgres-provider/src/module-runtime-interpreter.js");
const key = (n) => `76100000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const RESERVED = `${agent_world_js_1.NS}:state.custom_visit_reserved`;
const OUT = `${agent_world_js_1.NS}:state.custom_visit_out`;
const RETURNED = `${agent_world_js_1.NS}:state.custom_visit_returned`;
const STATE = `${agent_world_js_1.NS}:derived_state_field.machine.custom_visit`;
async function openWorld(name) {
    const opened = await (0, booking_slot_ui_world_js_1.visitWorld)(name, (0, linked_move_fixture_js_1.linkedMoveRelease)());
    const admin = new pg_1.default.Pool({ connectionString: opened.world.databaseUrl });
    admin.on('error', () => undefined);
    return { ...opened, admin };
}
let shared;
(0, node_test_1.after)(async () => {
    if (!shared)
        return;
    const w = await shared;
    await w.admin.end();
    await w.world.close().catch(() => undefined);
});
async function scene(name, note, own) {
    const { world, admin } = own ?? (await (shared ??= openWorld('linked-move')));
    const visit = await world.create('custom_visit', {
        name: `Order ${name}`,
        ...(note === null ? {} : { driver_note: note }),
    });
    const delivery = await world.create('custom_delivery', { name: `D-${name}` }, { visit: visit.recordId });
    const review = (recordId = delivery.recordId, channel = 'UI') => world.runtime.entry.run(booking_slot_ui_world_js_1.manager, (view) => world.runtime.operationGateway.prepareMoveReview(view, world.runtime.operationMediation.issueInvocation(view, channel), linked_step_fixture_js_1.completeOp, recordId, agent_world_js_1.COMPANY));
    const confirm = (prepared, idempotencyKey = (0, node_crypto_1.randomUUID)()) => world.runtime.entry.run(booking_slot_ui_world_js_1.manager, (view) => world.runtime.operationGateway.invoke(view, {
        schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
        operationId: linked_step_fixture_js_1.completeOp,
        input: prepared.input ?? null,
        idempotencyKey,
        confirmationGrant: prepared.grant ?? null,
    }, world.runtime.operationMediation.issueInvocation(view, 'UI')));
    const visitRow = () => world.read('custom_visit', visit.recordId);
    const visitState = async () => (await visitRow()).values[STATE];
    const deliveryRevision = async () => (await world.read('custom_delivery', delivery.recordId)).revision;
    /** Press a Visit move by hand (the by-hand path). */
    const byHand = async (verb) => world.invoke(`custom_visit_action_${verb}`, {
        recordId: visit.recordId,
        expectedRevision: (await visitRow()).revision,
    });
    /**
     * The move step's runs as A's change documents record them (LINKED-MOVE-
     * REDO-1: no join table; A lists the step, B keeps its own evidence).
     */
    const runs = async () => (await admin.query(`SELECT d.change_document_id::text AS a_change_document_id,
                e #>> '{newState,value,outcome}' AS outcome,
                e #>> '{newState,value,targetRecordId}' AS b_record,
                e #>> '{newState,value,bChangeDocumentId}' AS b_change_document_id
           FROM platform.trust_business_change_documents d,
                jsonb_array_elements(d.changes::jsonb) e
          WHERE d.record_id=$1 AND e->>'fieldId'=$2
          ORDER BY d.recorded_at`, [delivery.recordId, (0, module_runtime_interpreter_js_1.auditFieldId)(linked_move_fixture_js_1.moveStepId)])).rows;
    const visitDocuments = async () => (await admin.query('SELECT change_document_id,invocation_id,changes FROM platform.trust_business_change_documents WHERE record_id=$1 ORDER BY recorded_at', [visit.recordId])).rows;
    /** The visit's physical row (table and state column), for raw edits. */
    const raw = async () => {
        const tables = (await admin.query("SELECT table_name FROM information_schema.columns WHERE table_schema='north_star_module' AND column_name='record_id'")).rows;
        for (const { table_name } of tables) {
            const row = (await admin
                .query(`SELECT * FROM north_star_module."${table_name}" WHERE record_id=$1`, [visit.recordId])
                .catch(() => ({ rows: [] }))).rows[0];
            if (!row)
                continue;
            const state = Object.keys(row).find((column) => typeof row[column] === 'string' &&
                [RESERVED, OUT, RETURNED].includes(row[column]));
            if (state)
                return { table: table_name, state };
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
async function within(name, note, body) {
    const s = await scene(name, note);
    try {
        await body(s);
    }
    catch (error) {
        console.log(`LINKED-MOVE-FAIL ${name}`, error);
        throw error;
    }
}
const refusedWith = (reason) => (error) => {
    strict_1.default.equal(error.code, 'MODULE_LINKED_STEP_REFUSED', String(error));
    strict_1.default.equal(error.details?.reason, reason, String(error));
    return true;
};
(0, node_test_1.default)('M-T1: one confirmation completes the delivery and sends the visit out; both records are audited', async () => {
    await within('m-t1', 'Gate 3', async (s) => {
        strict_1.default.equal(await s.visitState(), RESERVED);
        const prepared = await s.review();
        const line = prepared.review.moveLines?.[0];
        strict_1.default.equal(line?.outcome, 'move', JSON.stringify(prepared.review));
        strict_1.default.equal(line?.fromStateId, RESERVED);
        strict_1.default.equal(line?.toStateId, OUT);
        strict_1.default.ok(prepared.grant, 'a reviewed move had no grant');
        strict_1.default.ok(prepared.grant.length < 4096);
        strict_1.default.deepEqual(Object.keys(prepared.input.linkedSteps[0]).sort(), ['expect', 'stepId', 'targetRecordId', 'targetRevision']);
        const before = await s.deliveryRevision();
        const visitBefore = (await s.visitRow()).revision;
        const result = await s.confirm(prepared, key(1));
        strict_1.default.equal(result.outcome, 'succeeded');
        strict_1.default.equal(await s.deliveryRevision(), before + 1);
        strict_1.default.equal(await s.visitState(), OUT);
        strict_1.default.equal((await s.visitRow()).revision, visitBefore + 1);
        // A's change document lists the step: moved, with B's change document.
        const runs = await s.runs();
        strict_1.default.equal(runs.length, 1, "A's change document lists no move step");
        strict_1.default.equal(runs[0].outcome, 'moved');
        strict_1.default.equal(runs[0].b_record, s.visit.recordId);
        strict_1.default.equal(runs[0].a_change_document_id, result.trust?.changeDocumentId);
        // On B, as a manual press leaves it: its own accepted invocation and
        // change document, correlated with A's.
        const docs = await s.visitDocuments();
        const moved = docs.find((d) => d.change_document_id === runs[0].b_change_document_id);
        strict_1.default.ok(moved, "B's move wrote no change document");
        const invocation = (await s.admin.query('SELECT action_id,outcome,correlation_id,request_id FROM platform.trust_action_invocations WHERE invocation_id=$1', [moved.invocation_id])).rows[0];
        strict_1.default.equal(invocation?.action_id, linked_move_fixture_js_1.sendOutOp);
        strict_1.default.equal(invocation?.outcome, 'SUCCEEDED');
        const parent = (await s.admin.query("SELECT i.correlation_id,i.request_id FROM platform.trust_action_invocations i WHERE i.action_id=$1 AND i.outcome='SUCCEEDED' AND i.correlation_id=$2", [linked_step_fixture_js_1.completeOp, invocation?.correlation_id])).rows[0];
        strict_1.default.ok(parent, "B's invocation does not share A's correlation");
        strict_1.default.equal(parent.request_id, invocation?.request_id);
        // Fix round 1 item 2: B's transition occurrence is B's own -- named by
        // Send out, sealed by B's own event -- and A's by Complete, by A's.
        const occurrences = (await s.admin.query(`SELECT o.record_id::text,o.action_id,b.domain_event_id::text FROM platform.record_creation_occurrences o
           JOIN platform.record_creation_batches b USING (tenant_id,environment_id,writer_xid,request_id,action_id)
          WHERE o.kind='transitioned' AND o.record_id = ANY($1::uuid[])`, [[s.visit.recordId, s.delivery.recordId]])).rows;
        const eventOf = async (changeDocumentId) => (await s.admin.query('SELECT domain_event_id::text FROM platform.trust_business_change_documents WHERE change_document_id=$1', [changeDocumentId])).rows[0]?.domain_event_id;
        const bOccurrence = occurrences.find((o) => o.record_id === s.visit.recordId);
        strict_1.default.equal(bOccurrence?.action_id, linked_move_fixture_js_1.sendOutOp, JSON.stringify(occurrences));
        strict_1.default.equal(bOccurrence?.domain_event_id, await eventOf(moved.change_document_id), "B's event has no occurrence of its own");
        const aOccurrence = occurrences.find((o) => o.record_id === s.delivery.recordId);
        strict_1.default.equal(aOccurrence?.action_id, linked_step_fixture_js_1.completeOp);
    });
});
(0, node_test_1.default)('M-T9: a replay with the same key returns the receipt; the visit moves once', async () => {
    await within('m-t9', 'Gate 9', async (s) => {
        const prepared = await s.review();
        const first = await s.confirm(prepared, key(9));
        const again = await s.confirm(prepared, key(9));
        strict_1.default.equal(again.trust?.invocationId, first.trust?.invocationId);
        strict_1.default.equal((await s.runs()).length, 1);
        // The same reviewed confirmation under a fresh key is no second move.
        await strict_1.default.rejects(s.confirm(prepared, key(90)));
        strict_1.default.equal((await s.runs()).length, 1);
        strict_1.default.equal(await s.visitState(), OUT);
        strict_1.default.equal((await s.visitDocuments()).filter((d) => JSON.stringify(d.changes).includes(OUT)).length, 1);
    });
});
(0, node_test_1.default)('M-T17 (LINKED-MOVE-REDO-1): the delivery fails at commit after the visit moved -> neither record moves', async () => {
    await within('m-t17', 'Gate 17', async (s) => {
        // A fault that fires only at COMMIT, after both UPDATEs ran in A's
        // transaction: a deferred constraint trigger on the delivery's own row.
        const tables = (await s.admin.query("SELECT table_name FROM information_schema.columns WHERE table_schema='north_star_module' AND column_name='record_id'")).rows;
        let table;
        for (const { table_name } of tables)
            if ((await s.admin
                .query(`SELECT 1 FROM north_star_module."${table_name}" WHERE record_id=$1`, [s.delivery.recordId])
                .catch(() => ({ rowCount: 0 }))).rowCount)
                table = table_name;
        strict_1.default.ok(table, 'the delivery row was not found');
        const fault = `linked_move_commit_fault_${(0, node_crypto_1.randomUUID)().replaceAll('-', '')}`;
        await s.admin.query(`CREATE FUNCTION public.${fault}() RETURNS trigger LANGUAGE plpgsql AS $f$
         BEGIN RAISE EXCEPTION 'linked move commit fault'; END $f$`);
        await s.admin.query(`CREATE CONSTRAINT TRIGGER ${fault} AFTER UPDATE ON north_star_module."${table}"
         DEFERRABLE INITIALLY DEFERRED FOR EACH ROW
         WHEN (NEW.record_id = '${s.delivery.recordId}'::uuid)
         EXECUTE FUNCTION public.${fault}()`);
        try {
            const prepared = await s.review();
            strict_1.default.equal(prepared.review.moveLines?.[0]?.outcome, 'move');
            const before = await s.deliveryRevision();
            const docsBefore = (await s.visitDocuments()).length;
            await strict_1.default.rejects(s.confirm(prepared, key(17)));
            strict_1.default.equal(await s.deliveryRevision(), before);
            strict_1.default.equal(await s.visitState(), RESERVED, 'the visit moved although the delivery rolled back');
            strict_1.default.equal((await s.visitDocuments()).length, docsBefore);
            strict_1.default.equal((await s.runs()).length, 0);
        }
        finally {
            await s.admin.query(`DROP TRIGGER IF EXISTS ${fault} ON north_star_module."${table}"`);
            await s.admin.query(`DROP FUNCTION IF EXISTS public.${fault}()`);
        }
    });
});
(0, node_test_1.default)('M-T18 (LINKED-MOVE-ATOMIC-1): the visit refuses its own move at confirm -> the delivery is not completed alone', async () => {
    await within('m-t18', null, async (s) => {
        const prepared = await s.review();
        strict_1.default.equal(prepared.review.moveLines?.[0]?.outcome, 'move');
        const before = await s.deliveryRevision();
        const visitBefore = (await s.visitRow()).revision;
        // The outcome is recorded first and judged last: the stored records are
        // what this test is about, whatever the confirm answered.
        const answered = await s.confirm(prepared, key(18)).then(() => 'accepted', (error) => error);
        strict_1.default.deepEqual({
            delivery: await s.deliveryRevision(),
            visit: (await s.visitRow()).revision,
            visitState: await s.visitState(),
        }, { delivery: before, visit: visitBefore, visitState: RESERVED }, 'the delivery completed although the visit stayed');
        strict_1.default.equal((await s.runs()).length, 0);
        refusedWith('rule')(answered);
    });
});
(0, node_test_1.default)('M-T3: already Out and reviewed so -> the delivery completes, the visit is not moved again', async () => {
    await within('m-t3', 'Gate 4', async (s) => {
        await s.byHand('send_out');
        const docsBefore = (await s.visitDocuments()).length;
        const revision = (await s.visitRow()).revision;
        const prepared = await s.review();
        strict_1.default.equal(prepared.review.moveLines?.[0]?.outcome, 'alreadyMoved');
        strict_1.default.ok(prepared.grant);
        await s.confirm(prepared, key(3));
        strict_1.default.equal(await s.visitState(), OUT);
        strict_1.default.equal((await s.visitRow()).revision, revision);
        strict_1.default.equal((await s.visitDocuments()).length, docsBefore);
        const runs = await s.runs();
        strict_1.default.equal(runs.length, 1);
        strict_1.default.equal(runs[0].outcome, 'alreadyMoved');
        strict_1.default.equal(runs[0].b_change_document_id, null);
        strict_1.default.equal((await s.visitDocuments()).length, docsBefore, 'an already-Out visit got a second move');
    });
});
(0, node_test_1.default)('M-T4: the visit sent out by hand after a review that showed "will move" -> stale, nothing changed', async () => {
    await within('m-t4', 'Gate 5', async (s) => {
        const prepared = await s.review();
        strict_1.default.equal(prepared.review.moveLines?.[0]?.outcome, 'move');
        await s.byHand('send_out');
        const before = await s.deliveryRevision();
        await strict_1.default.rejects(s.confirm(prepared, key(4)), refusedWith('stale'));
        strict_1.default.equal(await s.deliveryRevision(), before);
        strict_1.default.equal((await s.runs()).length, 0);
    });
});
(0, node_test_1.default)('M-T5: the visit in another state reviews to wrongState and no token; an empty link stops', async () => {
    await within('m-t5', 'Gate 6', async (s) => {
        await s.byHand('send_out');
        await s.byHand('return_order');
        strict_1.default.equal(await s.visitState(), RETURNED);
        const prepared = await s.review();
        strict_1.default.equal(prepared.review.moveLines?.[0]?.outcome, 'wrongState');
        strict_1.default.equal(prepared.review.moveLines?.[0]?.currentStateId, RETURNED);
        strict_1.default.equal(prepared.grant, undefined);
        strict_1.default.equal(prepared.review.linkedSteps, undefined);
        const lonely = await s.world.create('custom_delivery', { name: 'D-x' });
        const empty = await s.review(lonely.recordId);
        strict_1.default.equal(empty.review.moveLines?.[0]?.outcome, 'linkEmpty');
        strict_1.default.equal(empty.grant, undefined);
    });
});
(0, node_test_1.default)('M-T6: a rule bound to Send out refuses -> its own message, the delivery is unchanged', async () => {
    await within('m-t6', null, async (s) => {
        const prepared = await s.review();
        // The rule runs at confirm only (it reads the row FOR UPDATE).
        strict_1.default.equal(prepared.review.moveLines?.[0]?.outcome, 'move');
        const before = await s.deliveryRevision();
        await strict_1.default.rejects(s.confirm(prepared, key(6)), (error) => {
            refusedWith('rule')(error);
            strict_1.default.equal(error.details?.message, linked_move_fixture_js_1.sendOutMessage);
            return true;
        });
        strict_1.default.equal(await s.deliveryRevision(), before);
        strict_1.default.equal(await s.visitState(), RESERVED);
        strict_1.default.equal((await s.runs()).length, 0);
        // Fix round 1 item 4 (amendment 14): the refused Send out is findable
        // from A -- its non-accepted attempt names the step, reason and move.
        const attempts = (await s.admin.query(`SELECT metadata,failure_code FROM platform.trust_action_invocations
          WHERE action_id=$1 AND outcome='FAILED' AND metadata ? 'linkedStepId'`, [linked_step_fixture_js_1.completeOp])).rows;
        const trace = attempts.find((a) => a.metadata.linkedStepReason?.value === 'rule');
        strict_1.default.ok(trace, 'a refused Send out left no trace on A');
        strict_1.default.equal(trace.failure_code, 'MODULE_LINKED_STEP_REFUSED');
        strict_1.default.equal(trace.metadata.linkedStepId?.value, linked_move_fixture_js_1.moveStepId);
        strict_1.default.equal(trace.metadata.linkedOperationId?.value, linked_move_fixture_js_1.sendOutOp);
        // By hand the same rule refuses Send out.
        await strict_1.default.rejects(s.byHand('send_out'));
    });
});
(0, node_test_1.default)('M-T11: no ordinary grant, no assistant or system channel can review or confirm the move', async () => {
    await within('m-t11', 'Gate 7', async (s) => {
        const input = {
            recordId: s.delivery.recordId,
            expectedRevision: await s.deliveryRevision(),
        };
        await strict_1.default.rejects(s.world.runtime.entry.run(booking_slot_ui_world_js_1.manager, async (view) => s.world.runtime.operationMediation.issueOrdinaryGrant(view, linked_step_fixture_js_1.completeOp, input)), semantic_operation_gateway_js_1.SemanticOperationConfirmationRequiredError);
        await strict_1.default.rejects(s.confirm({ review: null, input }, key(11)));
        await strict_1.default.rejects(s.review(s.delivery.recordId, 'AGENT'));
        await strict_1.default.rejects(s.review(s.delivery.recordId, 'SYSTEM'));
        strict_1.default.equal(await s.visitState(), RESERVED);
        strict_1.default.equal((await s.runs()).length, 0);
    });
});
(0, node_test_1.default)('M-T12: the release-verification witness passed at activation (a fresh delivery reviews to an empty link)', async () => {
    await within('m-t12', 'Gate 8', async (s) => {
        const lonely = await s.world.create('custom_delivery', { name: 'D-w' });
        const prepared = await s.review(lonely.recordId);
        strict_1.default.equal(prepared.review.moveLines?.[0]?.stepId, linked_move_fixture_js_1.moveStepId);
        strict_1.default.equal(prepared.review.moveLines?.[0]?.outcome, 'linkEmpty');
    });
});
const revokeSendOut = (admin) => admin.query('UPDATE platform.current_policy_permission_grants SET revoked_at=now() WHERE permission_id=$1 AND revoked_at IS NULL', [`${agent_world_js_1.NS}:permission.custom_visit_action_send_out`]);
(0, node_test_1.default)('M-T7: Send out permission is required -- revoked after the review, the confirm is refused; the review says so up front', async () => {
    const own = await openWorld('linked-move-t7');
    try {
        const s = await scene('m-t7', 'Gate 10', own);
        const prepared = await s.review();
        strict_1.default.equal(prepared.review.moveLines?.[0]?.outcome, 'move');
        await revokeSendOut(own.admin);
        const before = await s.deliveryRevision();
        await strict_1.default.rejects(s.confirm(prepared, key(7)), (error) => {
            const reason = error.details
                ?.reason;
            // A moved policy epoch is "try again"; a current DENY is "permission".
            strict_1.default.ok(reason === 'permission' || reason === 'tryAgain', String(error));
            return true;
        });
        strict_1.default.equal(await s.deliveryRevision(), before);
        strict_1.default.equal(await s.visitState(), RESERVED);
        strict_1.default.equal((await s.runs()).length, 0);
        // A fresh review and confirm: the decision itself is DENY.
        const again = await s.review();
        strict_1.default.equal(again.review.moveLines?.[0]?.outcome, 'permission', 'the review offered Send out to a person without the permission');
        strict_1.default.equal(again.grant, undefined);
    }
    catch (error) {
        console.log('LINKED-MOVE-FAIL m-t7', error);
        throw error;
    }
    finally {
        await own.admin.end();
        await own.world.close();
    }
});
(0, node_test_1.default)('M-T4b: the visit edited after the review (same state, new revision) -> stale, nothing moved', async () => {
    await within('m-t4b', 'Gate 11', async (s) => {
        const prepared = await s.review();
        strict_1.default.equal(prepared.review.moveLines?.[0]?.outcome, 'move');
        const { table } = await s.raw();
        await s.admin.query(`UPDATE north_star_module."${table}" SET revision=revision+1 WHERE record_id=$1`, [s.visit.recordId]);
        const before = await s.deliveryRevision();
        // The refusal comes back as a value, so the records are read first.
        const outcome = await s.confirm(prepared, key(41)).then(() => 'done', (error) => error);
        strict_1.default.equal(await s.visitState(), RESERVED, 'a visit changed after the review was moved');
        strict_1.default.equal(await s.deliveryRevision(), before);
        refusedWith('stale')(outcome);
        strict_1.default.equal((await s.runs()).length, 0);
    });
});
(0, node_test_1.default)('M-T3b: reviewed already Out, then the visit is Reserved again at the same revision -> stale, never "already Out"', async () => {
    await within('m-t3b', 'Gate 12', async (s) => {
        await s.byHand('send_out');
        const prepared = await s.review();
        strict_1.default.equal(prepared.review.moveLines?.[0]?.outcome, 'alreadyMoved');
        const { table, state } = await s.raw();
        await s.admin.query(`UPDATE north_star_module."${table}" SET "${state}"=$2 WHERE record_id=$1`, [s.visit.recordId, RESERVED]);
        const before = await s.deliveryRevision();
        await strict_1.default.rejects(s.confirm(prepared, key(31)), refusedWith('stale'));
        strict_1.default.equal(await s.deliveryRevision(), before);
        strict_1.default.equal((await s.runs()).length, 0);
    });
});
(0, node_test_1.default)('M-T10: an already-Out confirm holds the visit; a by-hand change committing meanwhile makes it stale, never a wrong "already Out"', async () => {
    await within('m-t10', 'Gate 13', async (s) => {
        await s.byHand('send_out');
        const prepared = await s.review();
        strict_1.default.equal(prepared.review.moveLines?.[0]?.outcome, 'alreadyMoved');
        const { table, state } = await s.raw();
        // A by-hand Return in progress: it holds the visit's row.
        const other = await s.admin.connect();
        try {
            await other.query('BEGIN');
            await other.query(`SELECT 1 FROM north_star_module."${table}" WHERE record_id=$1 FOR UPDATE`, [s.visit.recordId]);
            let settled = false;
            const confirming = s.confirm(prepared, key(10)).finally(() => {
                settled = true;
            });
            confirming.catch(() => undefined);
            await new Promise((resolve) => setTimeout(resolve, 1500));
            const waited = !settled;
            await other.query(`UPDATE north_star_module."${table}" SET "${state}"=$2, revision=revision+1 WHERE record_id=$1`, [s.visit.recordId, RETURNED]);
            await other.query('COMMIT');
            strict_1.default.ok(waited, 'the confirm did not wait for the visit row');
            await strict_1.default.rejects(confirming, refusedWith('stale'));
        }
        finally {
            await other.query('ROLLBACK').catch(() => undefined);
            other.release();
        }
        strict_1.default.equal((await s.runs()).length, 0);
    });
});
