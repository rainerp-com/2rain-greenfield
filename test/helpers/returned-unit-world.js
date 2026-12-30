"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.LINES = void 0;
exports.returnedUnitWorld = returnedUnitWorld;
/**
 * GREEN-TAG-1: the returned-unit company opened without a browser, for the
 * refusals, races and controls its clicked journeys are too slow for.
 */
const node_crypto_1 = require("node:crypto");
const pg_1 = __importDefault(require("pg"));
const immediate_edits_js_1 = require("../../packages/domain/src/app/immediate-edits.js");
const index_js_1 = require("../../packages/operations-agent/src/index.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const booking_edges_world_js_1 = require("./booking-edges-world.js");
const booking_slot_ui_world_js_1 = require("./booking-slot-ui-world.js");
const returned_unit_setup_js_1 = require("./returned-unit-setup.js");
exports.LINES = {
    question: `${returned_unit_setup_js_1.CHECK_TYPES.kind}_lines`,
    answer: `${returned_unit_setup_js_1.CHECK_TYPES.check}_lines`,
};
const wall = (minutes) => new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'America/Edmonton',
    dateStyle: 'short',
    timeStyle: 'short',
})
    .format(new Date(Date.now() + minutes * 60_000))
    .replace(' ', 'T');
async function returnedUnitWorld(name, release = (0, booking_edges_world_js_1.edgesRelease)([], undefined, undefined, (0, returned_unit_setup_js_1.composeUnstocked)())) {
    const w = await (0, booking_edges_world_js_1.edgesWorld)(name, release);
    const { world, TYPES } = w;
    const admin = async (run) => {
        const pool = new pg_1.default.Pool({ connectionString: world.databaseUrl, max: 2 });
        try {
            return await run(pool);
        }
        finally {
            await pool.end();
        }
    };
    const linesOf = async (type, recordId) => {
        const rows = await world.list(`${agent_world_js_1.NS}:query.${type}_list`, {
            parentScope: { recordId, relationId: `${agent_world_js_1.NS}:relation.${type}_parent` },
        });
        const number = (row) => Number(row.values[`${agent_world_js_1.NS}:field.${type}_line_number`]);
        return [...rows].sort((a, b) => number(a) - number(b));
    };
    const kind = async (name, questions) => {
        const made = await world.create(returned_unit_setup_js_1.CHECK_TYPES.kind, { name });
        for (const [index, [question, must]] of questions.entries())
            await world.create(exports.LINES.question, { line_number: String(index + 1), question, must_pass: must }, { parent: made.recordId });
        return made.recordId;
    };
    /** FIXTURE: `run` with the booking engine's clock moved by `minutes`. */
    const atClock = (minutes, run) => admin(async (pool) => {
        const { rows } = await pool.query("SELECT pg_get_functiondef('north_star_internal.booking_now()'::regprocedure) AS sql");
        await pool.query(`CREATE OR REPLACE FUNCTION north_star_internal.booking_now() RETURNS timestamptz LANGUAGE sql VOLATILE SET search_path=pg_catalog,pg_temp AS $$ SELECT clock_timestamp() + interval '${String(minutes)} minutes' $$`);
        try {
            return await run();
        }
        finally {
            await pool.query(rows[0].sql);
        }
    });
    /** One rental of `unit`, handed over; `from` minutes from now it begins. */
    const rentOut = async (make, unit, name, from = -30) => {
        const [starts, ends] = [wall(from), wall(2 * 24 * 60)];
        const rental = await w.agreedRental(make, name, starts, ends);
        const booking = await atClock(from - 5, () => w.book(rental, unit, starts, ends));
        const out = await atClock(from + 5, () => press(rental, 'start', booking));
        return { rental, booking: out };
    };
    const press = async (rental, verb, booking, idempotencyKey = (0, node_crypto_1.randomUUID)(), expectedRevision, 
    /** When it happened, where the person says so. */
    effectiveAt) => {
        // What moves in stock, as the page reviews it; null where none does.
        const moved = await world.runtime.entry.run(booking_slot_ui_world_js_1.manager, (view) => world.runtime.operationGateway.previewUnitStock(view, (0, booking_edges_world_js_1.op)(`${TYPES.rental}_unit_${verb}`), rental, booking.bookingId, agent_world_js_1.COMPANY));
        const result = await world.invoke(`${TYPES.rental}_unit_${verb}`, {
            recordId: rental,
            expectedRevision: expectedRevision ?? (await world.read(TYPES.rental, rental)).revision,
            arguments: {
                bookingId: booking.bookingId,
                bookingRevision: booking.revision,
                ...moved?.arguments,
                ...(effectiveAt && {
                    effectiveAt,
                    reason: 'Recorded afterwards',
                }),
            },
        }, { idempotencyKey });
        const decided = result.capabilityResult;
        return { ...decided, opened: result.opened?.recordId ?? null };
    };
    /** Every live record of a type by its name. */
    const named = async (type, name) => (await world.list(`${agent_world_js_1.NS}:query.${type}_list`)).filter((row) => row.values[`${agent_world_js_1.NS}:field.${type}_name`] === name);
    /** Makes one move of each line in order; undefined leaves a line alone. */
    const answer = async (type, record, moves) => {
        for (const [index, row] of (await linesOf(type, record)).entries()) {
            const action = moves[index];
            if (action)
                await w.move(type, row.recordId, action);
        }
    };
    /** One plan of one step through the assistant's own tools. */
    const asked = async (type, record, operationId, options = {}) => {
        const shown = [];
        const assistant = new index_js_1.OperationsAgentSession({
            immediateEdits: (0, immediate_edits_js_1.firstPartyImmediateEdits)(),
            runtime: world.runtime,
            personHeaders: { cookie: 'northstar-demo-actor=manager' },
            companyId: agent_world_js_1.COMPANY,
            ...(options.runsEverything && {
                aiEmployee: {
                    approvedArgument: 'approved',
                    confirmation: () => Promise.resolve(new Proxy({}, { get: () => 'run' })),
                },
            }),
            approve: (one) => {
                shown.push(one);
                return Promise.resolve(options.yes ?? true);
            },
        });
        await assistant.call('erp_query', {
            queryId: `${agent_world_js_1.NS}:query.${type}_get`,
            arguments: { recordId: record },
        });
        const planned = await assistant.call('erp_plan', {
            intents: [{ operationId, target: record }],
        });
        const plan = planned.content;
        const run = async () => (await assistant.call('erp_execute', {
            planId: plan.planId,
            executionIdempotencyKey: 'once',
        })).content;
        return { planned, plan, shown, run };
    };
    return {
        ...w,
        asked,
        CHECK: returned_unit_setup_js_1.CHECK_TYPES.check,
        LINES: exports.LINES.answer,
        FINDINGS: `${TYPES.job}_findings`,
        answer,
        atClock,
        kind,
        linesOf,
        named,
        press,
        rentOut,
    };
}
