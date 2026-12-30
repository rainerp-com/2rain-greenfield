"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.exchangeRelease = exports.VISIT_MOVE = exports.EXCHANGE = exports.RENTAL_SLOT = void 0;
exports.exchangeWorld = exchangeWorld;
/**
 * UNIT-EXCHANGE-1: the unit-stock world whose Visit may also exchange its
 * booked unit, as `addBookingSlotTasks` with `exchange` writes it.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = require("node:test");
const pg_1 = __importDefault(require("pg"));
const booking_slot_corrections_js_1 = require("../../packages/customization/src/booking-slot-corrections.js");
const booking_slot_exchange_js_1 = require("../../packages/customization/src/booking-slot-exchange.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const builder_stock_books_js_1 = require("./builder-stock-books.js");
const unit_stock_fixture_js_1 = require("./unit-stock-fixture.js");
const unit_stock_world_js_1 = require("./unit-stock-world.js");
exports.RENTAL_SLOT = `${agent_world_js_1.NS}:slot.custom_visit_rental`;
exports.EXCHANGE = (0, booking_slot_exchange_js_1.slotExchangeIds)(exports.RENTAL_SLOT);
const VISIT_MOVE = (verb) => `custom_visit_action_${verb}`;
exports.VISIT_MOVE = VISIT_MOVE;
/** Its rental role also lets a hand-over or return be put right
 * (HIRE-CORRECT-1). */
const exchangeRelease = (corrections = false) => (0, unit_stock_fixture_js_1.costedUnitStock)((app) => {
    // Cancel cancels the visit, so no booking may follow it.
    const cancel = app.stateMachines
        .flatMap((machine) => machine.transitions)
        .find((t) => t.transitionId === `${agent_world_js_1.NS}:transition.custom_visit_cancel`);
    cancel.meaning = 'cancels';
    strict_1.default.equal((0, booking_slot_exchange_js_1.applySlotExchange)(app, exports.RENTAL_SLOT, { exchange: exports.EXCHANGE }, 'Rental unit'), null);
    if (corrections) {
        const { choices } = (0, booking_slot_corrections_js_1.slotCorrectionsMember)(exports.RENTAL_SLOT, true);
        strict_1.default.equal((0, booking_slot_corrections_js_1.applySlotCorrections)(app, exports.RENTAL_SLOT, choices, 'Rental unit'), null);
    }
    return (0, builder_stock_books_js_1.withReceiptBooks)(app);
});
exports.exchangeRelease = exchangeRelease;
/** The company keeps its stock in the books, from before its first movement. */
async function keepBooks(admin, { take, back }) {
    const { rows } = await admin.query('SELECT tenant_id::text AS t,environment_id::text AS e FROM platform.active_release_pointers');
    const { t, e } = rows[0];
    const client = await admin.connect();
    try {
        await client.query('BEGIN');
        await client.query("SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true)", [t, e]);
        await client.query('SELECT north_star_internal.ledger_provision_company($1)', [agent_world_js_1.COMPANY]);
        await client.query("SELECT north_star_internal.ledger_set_books_start($1,'2020-01-01')", [agent_world_js_1.COMPANY]);
        await client.query('COMMIT');
    }
    finally {
        client.release();
    }
    const books = await (0, builder_stock_books_js_1.enrolBuilderBooks)(admin, [t, e, agent_world_js_1.COMPANY], false);
    await books.enable(take.operation.operationId);
    await books.enable(back.operation.operationId);
}
/** Starts the world before the file's tests and closes it after them. */
function exchangeWorld(label, options = {}) {
    const made = (0, exports.exchangeRelease)(options.corrections);
    const w = { made };
    let finish;
    let running;
    (0, node_test_1.before)(async () => {
        await new Promise((ready, failed) => {
            running = (0, agent_world_js_1.withAgentWorlds)(label, async (worlds) => {
                const world = await worlds.fresh(label, made.release);
                const admin = new pg_1.default.Pool({ connectionString: world.databaseUrl });
                try {
                    const u = await (0, unit_stock_world_js_1.unitStockWorld)(world, admin);
                    if (options.books)
                        await keepBooks(admin, made);
                    const review = (v, other, actor = 'manager') => world.runtime.entry.run({ headers: { cookie: `northstar-demo-actor=${actor}` } }, (view) => world.runtime.operationGateway.previewUnitStock(view, exports.EXCHANGE.operationId, v.visit, v.bookingId, agent_world_js_1.COMPANY, other));
                    const exchange = async (v, other, revision, o = {}) => {
                        // A press that cannot be reviewed is still sent and refused.
                        const reviewed = o.reviewed === undefined
                            ? (await review(v, other).catch(() => null))?.arguments
                            : o.reviewed;
                        const done = await world.invoke('custom_visit_rental_exchange', {
                            recordId: v.visit,
                            expectedRevision: (await world.read('custom_visit', v.visit))
                                .revision,
                            arguments: {
                                bookingId: v.bookingId,
                                bookingRevision: revision,
                                replacementResourceId: other,
                                reason: null,
                                ...reviewed,
                                ...o.arguments,
                            },
                        }, {
                            idempotencyKey: o.key ?? (0, node_crypto_1.randomUUID)(),
                            ...(o.actor && { actor: o.actor }),
                        });
                        return done.capabilityResult;
                    };
                    Object.assign(w, { world, admin, u, review, exchange });
                    ready();
                    await new Promise((done) => (finish = done));
                }
                finally {
                    await admin.end();
                    await world.close();
                }
            }).catch(failed);
        });
    });
    (0, node_test_1.after)(async () => {
        finish?.();
        await running;
    });
    return w;
}
