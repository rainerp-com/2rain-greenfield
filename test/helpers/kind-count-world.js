"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.PUMP = exports.listPage = exports.askPage = exports.TO = exports.FROM = void 0;
exports.kindYard = kindYard;
exports.customerOf = customerOf;
exports.atOnce = atOnce;
/** KIND-COUNT-1: a yard with machines of a kind, on a database; every step goes
 * through the operation its page presses. */
const strict_1 = __importDefault(require("node:assert/strict"));
const semantic_query_gateway_js_1 = require("../../packages/runtime/src/semantic-query-gateway.js");
const node_crypto_1 = require("node:crypto");
const agent_world_js_1 = require("../agent/agent-world.js");
const billing_drafts_world_js_1 = require("./billing-drafts-world.js");
const kind_count_steps_js_1 = require("./kind-count-steps.js");
const proof_world_js_1 = require("./proof-world.js");
const several_units_js_1 = require("./several-units.js");
Object.defineProperty(exports, "PUMP", { enumerable: true, get: function () { return several_units_js_1.PUMP; } });
const stock_tracking_owner_js_1 = require("./stock-tracking-owner.js");
const two_connections_js_1 = require("./two-connections.js");
const manager = { headers: { cookie: 'northstar-demo-actor=manager' } };
const verb = (name) => `${several_units_js_1.UNIT}_pump_kind_${name}`;
exports.FROM = '2027-06-10T09:00';
exports.TO = '2027-06-12T09:00';
async function kindYard(w, code = '', 
/** How many pieces, since when, and whether a line has stages. */
{ stocked = '3', since, stages = true, numbered = false, } = {}) {
    if (numbered)
        await followNumbers(w);
    const s = await (0, several_units_js_1.severalUnits)(w, stocked, since, code, numbered);
    const kind = await w.create(several_units_js_1.KIND, { name: `Small${code}` });
    const belongs = async (how, of, pump) => w.tried(verb(how), {
        ...(await w.onRecord(several_units_js_1.KIND, of)),
        arguments: { resourceId: pump, reason: 'Our count', asNow: true },
    });
    for (const pump of s.pumps)
        strict_1.default.equal(await belongs('add', kind, pump), 'succeeded');
    const interval = (from, to) => ({
        kind: 'time',
        start: from,
        end: to,
    });
    /** How many are free, by the read behind the page. */
    const free = async (from = exports.FROM, to = exports.TO, of = kind, line) => {
        const answer = await availability(of, from, to, line);
        return Number(answer.available);
    };
    const availability = async (of, from, to, 
    /** The line that asks, where only some things suit it. */
    line) => {
        const queryId = `${proof_world_js_1.N}query.${several_units_js_1.KIND}_availability`;
        const found = await w.world.runtime.entry.run(manager, (view) => w.world.runtime.queryGateway.invoke(view, {
            schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
            queryId,
            arguments: {
                [`${proof_world_js_1.N}parameter.${several_units_js_1.KIND}_get_legal_entity_scope`]: agent_world_js_1.COMPANY,
                recordId: of,
                availability: {
                    from: new Date((0, proof_world_js_1.at)(from)).toISOString(),
                    until: new Date((0, proof_world_js_1.at)(to)).toISOString(),
                    ...(line && {
                        work: {
                            operationId: `${proof_world_js_1.N}operation.${verb('hold')}`,
                            recordId: line,
                            companyId: agent_world_js_1.COMPANY,
                        },
                    }),
                },
            },
        }));
        const value = Object.values(found.records[0].values).find((one) => typeof one === 'object' && one !== null && 'resources' in one);
        return value.resources[0];
    };
    /** A line that asks for some of a kind. */
    const asks = (line) => {
        let claim;
        let answer;
        const now = () => ({
            bookingId: claim.bookingId,
            bookingRevision: claim.revision,
        });
        const step = async (name, args) => {
            const input = { ...(await w.onRecord(several_units_js_1.UNIT, line)), arguments: args };
            const said = await (0, billing_drafts_world_js_1.outcome)(w.world.invoke(verb(name), input).then((done) => {
                answer = done.capabilityResult;
                return done;
            }));
            claim = (await live(line, kind_count_steps_js_1.BY_KIND));
            return said;
        };
        return {
            line,
            claim: () => claim,
            /** What the last press said beside its yes. */
            answer: () => answer,
            /** What stands in the database for it. */
            seen: () => live(line, kind_count_steps_js_1.BY_KIND),
            hold: (count, from = exports.FROM, to = exports.TO, of = kind) => step('hold', {
                resourceId: of,
                quantity: count,
                interval: interval(from, to),
            }),
            confirm: () => step('confirm', now()),
            cancel: () => step('cancel', { ...now(), reason: null }),
            count: (now_) => step('changecount', { ...now(), quantity: now_, reason: null }),
            dates: (from, to) => step('changeinterval', { ...now(), interval: interval(from, to) }),
            choose: (pump, into) => step('choose', {
                ...now(),
                resourceId: pump,
                ...(into && { intoRecordId: into }),
                reason: null,
            }),
        };
    };
    /** The live booking of a line in one role, as the database has it. */
    const live = async (line, slot) => {
        const { rows } = await w.pool.query(`SELECT f.booking_id AS "bookingId", f.revision, f.state, f.quantity::int AS quantity
         FROM platform.booking_commitments f JOIN platform.booking_owner_cursors o USING (owner_key)
        WHERE o.record_id=$1 AND f.slot_id=$2 AND f.state IN ('hold','confirmed','inUse')`, [line, slot]);
        strict_1.default.ok(rows.length <= 1);
        return rows[0];
    };
    /** An agreed line of a new order of this customer. */
    const lineOf = async (customer, from = exports.FROM, to = exports.TO, shop) => {
        const order = await s.order(await w.party(customer));
        const unit = await order.unit(from, to);
        if (shop)
            await w.edit(several_units_js_1.UNIT, unit.line, { shop });
        if (stages)
            await unit.move('agree');
        return { order, unit, asks: asks(unit.line) };
    };
    /** Other hours for what a line has by its name. */
    const moveNamed = async (line, from, to) => {
        const booked = (await live(line, several_units_js_1.SLOT));
        return w.tried(`${several_units_js_1.UNIT}_pump_change_interval`, await w.onRecord(several_units_js_1.UNIT, line, {
            bookingId: booked.bookingId,
            bookingRevision: booked.revision,
            interval: interval(from, to),
        }));
    };
    /** Hand over or Return of what a line has by its name, with its stock. */
    const handOver = async (line, step) => {
        const booked = (await live(line, several_units_js_1.SLOT));
        const moves = await w.world.runtime.entry.run(manager, (view) => w.world.runtime.operationGateway.previewUnitStock(view, `${proof_world_js_1.N}operation.${several_units_js_1.UNIT}_pump_${step}`, line, booked.bookingId, agent_world_js_1.COMPANY));
        return w.press(`${several_units_js_1.UNIT}_pump_${step}`, await w.onRecord(several_units_js_1.UNIT, line, {
            bookingId: booked.bookingId,
            bookingRevision: booked.revision,
            reason: null,
            ...moves?.arguments,
        }));
    };
    /** Pieces of the yard's machines taken out by a slip, or written off;
     * 'succeeded' or why not. */
    const slip = (pieces, number, off = false) => (0, billing_drafts_world_js_1.outcome)((async () => {
        const recordId = (0, node_crypto_1.randomUUID)();
        const at_ = new Date().toISOString();
        await w.world.create('inventory_transaction', {
            actor_id: 'kind-count',
            recorded_at: at_,
            source_id: recordId,
            source_type: 'inventoryTransaction',
            state: `${proof_world_js_1.N}option.inventory_transaction_state_draft`,
            effective_at: at_,
            reason_code: 'MOVE',
            reason_narrative: 'Lent out',
            type: `${proof_world_js_1.N}option.inventory_transaction_type_${off ? 'adjustment' : 'transfer'}`,
        }, {}, recordId);
        await w.world.create('inventory_transaction_line', {
            from_location_id: s.depot,
            to_location_id: off ? null : s.out,
            item_id: s.item,
            line_number: '1',
            quantity: off ? `-${pieces}` : pieces,
            unit_id: 'EA',
            ...(number && { tracking_number: number }),
        }, { transaction: recordId });
        return w.world.invoke('inventory_transaction_post', {
            recordId,
            expectedRevision: await w.revision('inventory_transaction', recordId),
        });
    })());
    /** Days on which one machine is in service. */
    const service = (pump, from, to) => w.create(kind_count_steps_js_1.SERVICE, { name: 'Service', from, to }, { machine: pump });
    /** The bookings that are short, as a page reads them. */
    const short = (of) => w.world.runtime.entry.run(manager, (view) => w.app.runtime.kindShort(view, agent_world_js_1.COMPANY, {
        entityId: `${proof_world_js_1.N}entity.${several_units_js_1.KIND}`,
        ...(of && { recordId: of }),
    }));
    /** What the page says before the yes when a thing is held by its name. */
    const namePage = (line, pump) => reviewed(w, line, `${several_units_js_1.UNIT}_pump_hold`, {
        [`${proof_world_js_1.N}input.${several_units_js_1.UNIT}_pump_hold_resource`]: pump,
        ...hoursOf(`${proof_world_js_1.N}input.${several_units_js_1.UNIT}_pump_hold_when`),
    });
    /** While the right to see the bookings of lines is taken away. */
    const withoutBookings = async (work) => {
        const set = (value) => w.pool.query(`UPDATE platform.current_policy_permission_grants SET revoked_at=${value} WHERE permission_id=$1`, [`${proof_world_js_1.N}permission.${several_units_js_1.UNIT}_bookings`]);
        strict_1.default.ok((await set('clock_timestamp()')).rowCount);
        try {
            await work();
        }
        finally {
            await set('NULL');
        }
    };
    return {
        ...s,
        short,
        slip,
        service,
        namePage,
        withoutBookings,
        kind,
        belongs,
        free,
        availability,
        asks,
        live,
        lineOf,
        moveNamed,
        handOver,
    };
}
/** Somebody goods can be sold to. */
async function customerOf(w, name) {
    const party = await w.party(name);
    await w.press('party_role_create', {
        recordId: (0, node_crypto_1.randomUUID)(),
        values: {
            [(0, proof_world_js_1.field)('party_role_kind')]: `${proof_world_js_1.N}option.customer`,
            [(0, proof_world_js_1.field)('party_role_status')]: `${proof_world_js_1.N}option.active`,
        },
        relations: { [(0, proof_world_js_1.relation)('party_role_party')]: party },
    });
    return party;
}
/** The company follows stock by number, as its owner switches it on. */
async function followNumbers(w) {
    const { tenantId, environmentId } = w.app.runtime.identity;
    const scope = { tenantId, environmentId };
    await (0, stock_tracking_owner_js_1.switchStockTracking)(w.pool, scope, await (0, stock_tracking_owner_js_1.seatStaffAccount)(w.pool, scope, 'staff-owner'), agent_world_js_1.COMPANY);
}
/** The inputs of an interval as the page posts them. */
const hoursOf = (inputId, from = exports.FROM, to = exports.TO) => ({
    [`${inputId}:start`]: from,
    [`${inputId}:end`]: to,
});
/** A Task of a line, up to what stands before the yes; in words. */
async function reviewed(w, line, task, inputs) {
    const url = w.urlOf(several_units_js_1.UNIT, line);
    const post = async (values) => {
        const answer = await fetch(url, {
            method: 'POST',
            redirect: 'manual',
            headers: { ...manager.headers, origin: url.origin },
            body: new URLSearchParams({
                compositionAction: `${proof_world_js_1.N}action.${task}`,
                ...values,
            }),
        });
        return answer.text();
    };
    const taskToken = /name="taskToken" value="([^"]+)"/u.exec(await post({}))?.[1];
    strict_1.default.ok(taskToken, 'the Task opens');
    const shown = (0, proof_world_js_1.words)(await post({ taskToken, taskStage: 'prepare', ...inputs }));
    strict_1.default.ok(shown, `what stands before the yes of ${task}`);
    return shown;
}
const askPage = (w, line, kind, count, from = exports.FROM, to = exports.TO) => reviewed(w, line, verb('hold'), {
    ...hoursOf(`${proof_world_js_1.N}input.${several_units_js_1.UNIT}_pump_kind_when`, from, to),
    [`${proof_world_js_1.N}input.${several_units_js_1.UNIT}_pump_kind_which`]: kind,
    [`${proof_world_js_1.N}input.${several_units_js_1.UNIT}_pump_kind_count`]: count,
});
exports.askPage = askPage;
const listPage = async (w, type) => {
    const url = new URL('/', w.app.baseUrl);
    url.searchParams.set('surface', `${proof_world_js_1.N}surface.${type}_list`);
    url.searchParams.set(`${proof_world_js_1.N}parameter.${type}_list_legal_entity_scope`, agent_world_js_1.COMPANY);
    return (0, proof_world_js_1.words)(await (await fetch(url, manager)).text());
};
exports.listPage = listPage;
/** Presses that all wait for one kind's row, let go together: PostgreSQL
 * sends them on one after the other. */
async function atOnce(w, kind, presses, 
/** What somebody else does, and is done with, while they wait. */
meanwhile) {
    const holder = await w.pool.connect();
    try {
        await holder.query('BEGIN');
        // Asked for once, so that the kind has its row to wait for.
        const { rowCount } = await holder.query(`SELECT FROM platform.booking_resources WHERE record_id=$1 AND kind='class' FOR UPDATE`, [kind]);
        strict_1.default.equal(rowCount, 1);
        const said = presses.map((press) => press());
        await (0, two_connections_js_1.untilTheyWait)(w.pool, presses.length);
        await meanwhile?.();
        await holder.query('COMMIT');
        return await Promise.all(said);
    }
    finally {
        holder.release();
    }
}
