"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.standsWorld = standsWorld;
/**
 * BILLED-STANDS-1: a day on the repairs and projects of
 * `billed-stands-fixture.ts`, by the operations their pages press.
 */
const billed_stands_fixture_js_1 = require("./billed-stands-fixture.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const pg_1 = __importDefault(require("pg"));
const billed_stands_js_1 = require("../../packages/postgres-provider/src/billed-stands.js");
const charge_so_far_js_1 = require("../../packages/postgres-provider/src/charge-so-far.js");
const module_runtime_interpreter_js_1 = require("../../packages/postgres-provider/src/module-runtime-interpreter.js");
const request_context_js_1 = require("../../packages/postgres-provider/src/request-context.js");
const request_runtime_view_js_1 = require("../../packages/runtime/src/request-runtime-view.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const proof_names_js_1 = require("./proof-names.js");
const proof2_make_contract_js_1 = require("./proof2-make-contract.js");
const proof2_make_deal_js_1 = require("./proof2-make-deal.js");
const { Pool, escapeIdentifier } = pg_1.default;
const manager = { headers: { cookie: 'northstar-demo-actor=manager' } };
async function standsWorld(w) {
    await w.books();
    const customer = await w.party('Customer A');
    const o = (0, proof2_make_deal_js_1.office)(w, customer);
    await w.seat('manager', 'Ana');
    /** The time clock runs forward only. */
    let instant = Date.now() - 10 * 86_400_000;
    const at = (moment) => w.pool.query(`CREATE OR REPLACE FUNCTION north_star_internal.time_now() RETURNS timestamptz LANGUAGE sql VOLATILE SET search_path=pg_catalog,pg_temp AS $$ SELECT '${new Date(moment).toISOString()}'::timestamptz $$`);
    /** A repair with its costs, each "Sold at", and an agreed price if any. */
    const repair = async (name, costs, agreed, links = {}) => {
        const id = await w.create(billed_stands_fixture_js_1.REPAIR, { name, currency: 'CAD', hour_price: '64' }, { customer, ...links });
        for (const [k, sold_at] of costs.entries())
            await w.create(billed_stands_fixture_js_1.COSTS, { line_number: String(k + 1), work: `Cost ${String(k + 1)}`, sold_at }, { parent: id });
        const line = agreed === undefined
            ? undefined
            : await w.create(billed_stands_fixture_js_1.AGREED, { line_number: '1', work: 'Agreed price', agreed }, { parent: id });
        return { id, line };
    };
    const go = (id, action) => (0, proof2_make_deal_js_1.refused)(w.move(billed_stands_fixture_js_1.REPAIR, id, action));
    const press = async (id, button, more = {}) => (await w.press(`${billed_stands_fixture_js_1.REPAIR}_${button}_generate`, {
        ...(await w.onRecord(billed_stands_fixture_js_1.REPAIR, id)),
        ...more,
    })).capabilityResult;
    const billCosts = (id) => press(id, 'bill');
    const billTime = (id) => press(id, 'bill_time');
    const billAgreed = (one, upTo) => press(one.id, 'bill_from_repairs_agreed_price', {
        shares: [{ lineId: one.line, upTo }],
    });
    const clocked = async (id, minutes) => {
        await at(instant);
        const { entryId, revision } = (await w.press(`${billed_stands_fixture_js_1.REPAIR}_clock_in`, { recordId: id })).capabilityResult;
        await at((instant += minutes * 60_000));
        await w.press(`${billed_stands_fixture_js_1.REPAIR}_clock_out`, {
            recordId: id,
            arguments: { entryId, entryRevision: revision },
        });
        instant += 60_000;
    };
    const number = async (bill) => String(await w.value(proof2_make_contract_js_1.BILL, bill, 'number'));
    /** Void, and the sentence of its refusal, as the page shows it. */
    const voidSaid = async (bill) => w.press(`${proof2_make_contract_js_1.BILL}_action_void`, await w.onRecord(proof2_make_contract_js_1.BILL, bill, {})).then(() => 'done', (error) => error.sentence ?? error.message);
    const effectOf = (type, action) => w.authored.stateMachines
        .filter((one) => one.entity.targetId === (0, proof_names_js_1.entity)(type))
        .flatMap((one) => one.transitions)
        .find(({ transitionId }) => transitionId.endsWith(`_${action}`));
    /** What the page asks before this move. */
    const rest = (type, id, action) => w.app.runtime.entry.run(manager, (view) => {
        const { fromState, toState } = effectOf(type, action);
        return w.app.runtime.unbilledLines.rest(view, agent_world_js_1.COMPANY, { entityId: (0, proof_names_js_1.entity)(type), recordId: id }, { from: fromState.targetId, to: toState.targetId, cancels: false });
    });
    /** What a person, the assistant and an approver read before this move. */
    const warned = (type, id, action) => w.app.runtime.entry.run(manager, (view) => w.app.runtime.operationGateway.previewMoveWarnings(view, `${proof_names_js_1.N}operation.${type}_action_${action}`, id, agent_world_js_1.COMPANY));
    /** The buttons whose lines are still on a draft of this record. */
    const drafted = async (type, id) => (await w.app.runtime.entry.run(manager, (view) => w.app.runtime.unbilledLines.drafted(view, agent_world_js_1.COMPANY, {
        entityId: (0, proof_names_js_1.entity)(type),
        recordId: id,
    }))).map((one) => one.slice(one.indexOf(type) + type.length + 1));
    /** A phase in work at an agreed price, billed up to a percent and issued. */
    const phase = async (name, agreed, upTo) => {
        const id = await w.create(billed_stands_fixture_js_1.PHASE, { name, currency: 'CAD' }, { customer });
        const line = await w.create(billed_stands_fixture_js_1.PHASE_PRICE, { line_number: '1', work: name, agreed }, { parent: id });
        await w.move(billed_stands_fixture_js_1.PHASE, id, 'start');
        const { documentId } = (await w.press(`${billed_stands_fixture_js_1.PHASE}_bill_generate`, {
            ...(await w.onRecord(billed_stands_fixture_js_1.PHASE, id)),
            shares: [{ lineId: line, upTo }],
        })).capabilityResult;
        await o.issue(documentId);
        return { id, bill: documentId };
    };
    /** The move with the answer a page sends along with the yes. */
    const closed = async (type, id, action, yes, channel = 'UI') => w.world.invoke(`${type}_action_${action}`, { ...(await w.onRecord(type, id)), billedRest: yes }, { channel });
    /** What the record's own history keeps of it. */
    const keptRest = async (id) => (await w.pool.query(`SELECT c#>>'{newState,value}' AS kept
           FROM platform.trust_business_change_documents d
          CROSS JOIN LATERAL jsonb_array_elements(d.changes) c
          WHERE d.record_id=$1 AND c->>'fieldId'='billedRest'`, [id])).rows.map(({ kept }) => JSON.parse(kept));
    /** Issued and void, its lines never to be billed again: their claims are not
     * released (MONEY-ASKS-1 leaves them so). Written as it stands then: the
     * trigger lets no claim come back, so it is set aside for this. */
    const voidedForGood = async (bill) => {
        await o.issue(bill);
        strict_1.default.equal(await voidSaid(bill), 'done');
        const client = await w.pool.connect();
        try {
            await client.query('SET session_replication_role = replica');
            const kept = await client.query('UPDATE platform.open_item_supplied_lines SET released_at=NULL WHERE item_id=$1', [bill]);
            strict_1.default.ok(kept.rowCount, 'no claim was kept');
        }
        finally {
            await client.query('SET session_replication_role = origin');
            client.release();
        }
    };
    /** Takes the right to read a type away from everybody; gives it back. */
    const withoutRead = async (type, run) => {
        const { rows } = await w.pool.query('DELETE FROM platform.current_policy_permission_grants WHERE permission_id=$1 RETURNING *', [`${proof_names_js_1.N}permission.${type}_read`]);
        if (!rows.length)
            throw new Error(`${type} had no right to take away`);
        try {
            await run();
        }
        finally {
            for (const grant of rows)
                await w.pool.query(`INSERT INTO platform.current_policy_permission_grants
           SELECT * FROM jsonb_populate_record(NULL::platform.current_policy_permission_grants, $1)`, [JSON.stringify(grant)]);
        }
    };
    /** What the writer of a link answers before it writes: Customize makes no
     * action that sets a link later, a hand-written design may have one. */
    const relinkSaid = (type, recordId, link, target) => w.app.runtime.entry.run(manager, async (view) => {
        const { host, port, database } = w.pool.options;
        const own = new Pool({
            host,
            port,
            database,
            user: 'north_star_runtime',
        });
        try {
            const storage = await (0, charge_so_far_js_1.storageOf)(own, view);
            const said = await (0, request_context_js_1.withTrustedRequestTransaction)(own, (0, request_runtime_view_js_1.trustedContextForRequestRuntimeView)(view), (client) => (0, module_runtime_interpreter_js_1.withModuleRuntimeRole)(client, () => (0, billed_stands_js_1.refuseBilledMove)({ client, storage, view, company: agent_world_js_1.COMPANY }, {
                effectKind: 'setRelationEffect',
                entityId: (0, proof_names_js_1.entity)(type),
                recordId,
                label: 'Move',
                move: undefined,
                links: { [(0, proof_names_js_1.relation)(`${type}_${link}`)]: target },
                rest: null,
            }, {
                company: () => Promise.resolve(agent_world_js_1.COMPANY),
                mayOpen: () => Promise.resolve(true),
            })));
            return said && 'refused' in said ? said.refused : 'done';
        }
        finally {
            await own.end();
        }
    });
    /** The table a type is stored in. */
    const tableOf = async (type) => {
        const { rows } = await w.pool.query(`SELECT DISTINCT e->>'physicalTableName' AS name
         FROM platform.release_artifact_blobs blob
        CROSS JOIN LATERAL jsonb_array_elements(convert_from(blob.canonical_bytes, 'UTF8')::jsonb->'entities') e
        WHERE blob.artifact_kind = 'projectionChunk' AND e->>'entityId' = $1
          AND e ? 'physicalTableName'`, [(0, proof_names_js_1.entity)(type)]);
        return `north_star_module.${escapeIdentifier(rows[0].name)}`;
    };
    /** A credit note for one line of a bill, issued. */
    const credit = async (bill, amount) => {
        const [line] = await w.linesOf(`${proof2_make_contract_js_1.BILL}_lines`, bill);
        const id = await w.create(billed_stands_fixture_js_1.CREDIT, { name: 'Credit', currency: 'CAD', document_date: (0, proof2_make_deal_js_1.day)() }, { customer, invoice: bill });
        await w.create(`${billed_stands_fixture_js_1.CREDIT}_lines`, { line_number: '1', item: 'Back', amount }, { parent: id, invoice_line: line.recordId });
        await o.posted(`${billed_stands_fixture_js_1.CREDIT}_action_issue`, id);
        return id;
    };
    return {
        ...o,
        customer,
        repair,
        go,
        billCosts,
        billTime,
        billAgreed,
        clocked,
        number,
        credit,
        voidSaid,
        tableOf,
        relinkSaid,
        voidedForGood,
        withoutRead,
        rest,
        warned,
        drafted,
        phase,
        closed,
        keptRest,
    };
}
