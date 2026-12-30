"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-790 (estimate 300 s)
/**
 * STEP-REQUIRED-1: an action that does a step on a record that must be named
 * goes live, whatever the step and however new the types; the record of the
 * finding is TASKS-RENTAL F2. What the check proves stays true afterwards: no
 * yes without the page's review.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const proof_names_js_1 = require("../helpers/proof-names.js");
const proof_world_js_1 = require("../helpers/proof-world.js");
const step_required_design_js_1 = require("../helpers/step-required-design.js");
(0, node_test_1.default)('deliveries, repair visits and a rule on a loader go live with a required link, and each step works', { timeout: 900_000 }, () => 
// Every step is live once the world is open: the check passed. It is one
// test, so that a go-live that is refused is one plain failure.
(0, proof_world_js_1.withProofWorld)('step-required', [...step_required_design_js_1.HIRER, ...step_required_design_js_1.REPAIRER, step_required_design_js_1.RULED_HIRES], async (w) => {
    const rows = async (table) => Number((await w.pool.query(`SELECT count(*)::text AS n FROM platform.${table}`)).rows[0].n);
    // The check booked nothing, ran no step and left no record.
    strict_1.default.equal(await rows('booking_commitments'), 0);
    strict_1.default.equal(await rows('linked_step_runs'), 0);
    for (const type of [step_required_design_js_1.HIRE, step_required_design_js_1.YARD, step_required_design_js_1.DELIVERY, step_required_design_js_1.VISIT, step_required_design_js_1.JOB])
        strict_1.default.equal((await w.world.list(`${proof_names_js_1.N}query.${type}_list`)).length, 0, type);
    const yard = await w.create(step_required_design_js_1.YARD, { name: 'North', places: '4' });
    const hire = await w.create(step_required_design_js_1.HIRE, {
        name: 'Hire 1',
        currency: 'CAD',
        starts_at: (0, proof_world_js_1.when)('2031-03-04T08:00'),
        ends_at: (0, proof_world_js_1.when)('2031-03-06T08:00'),
    }, { customer: await w.party('Birch Farm'), yard });
    const run = (type, name) => w.create(type, { name }, { hire });
    // A hand-over waits for a booking, and then for a person: the ordinary
    // press, without the page's review, does nothing.
    const early = await run(step_required_design_js_1.DELIVERY, 'Run 1');
    await strict_1.default.rejects(w.move(step_required_design_js_1.DELIVERY, early, 'delivered'), /refused at the review/u);
    strict_1.default.notEqual(await w.tried(`${step_required_design_js_1.DELIVERY}_action_delivered`, await w.onRecord(step_required_design_js_1.DELIVERY, early)), 'succeeded');
    strict_1.default.equal(await w.state(step_required_design_js_1.DELIVERY, early), 'to_do');
    // Delivered hands the machine over, Collected takes it back.
    await w.clock('2031-03-03T08:00');
    const machine = await w.create('custom_machines', { name: 'L-1' });
    const press = async (verb, args) => (await w.press(`${step_required_design_js_1.HIRE}_machines_${verb}`, await w.onRecord(step_required_design_js_1.HIRE, hire, args))).capabilityResult;
    const held = await press('hold', {
        resourceId: machine,
        quantity: '1',
        interval: {
            kind: 'time',
            start: '2031-03-04T08:00',
            end: '2031-03-06T08:00',
        },
    });
    await press('confirm', {
        bookingId: held.bookingId,
        bookingRevision: held.revision,
    });
    const booking = async () => (await w.pool.query('SELECT state FROM platform.booking_commitments WHERE booking_id=$1', [held.bookingId])).rows[0].state;
    await w.clock('2031-03-04T09:00');
    const delivery = await run(step_required_design_js_1.DELIVERY, 'Run 2');
    await w.move(step_required_design_js_1.DELIVERY, delivery, 'delivered');
    strict_1.default.equal(await booking(), 'inUse');
    await w.clock('2031-03-05T09:00');
    const collection = await run(step_required_design_js_1.COLLECTION, 'Run 3');
    await w.move(step_required_design_js_1.COLLECTION, collection, 'collected');
    strict_1.default.equal(await booking(), 'returned');
    strict_1.default.equal(await w.state(step_required_design_js_1.DELIVERY, delivery), 'done');
    strict_1.default.equal(await w.state(step_required_design_js_1.COLLECTION, collection), 'done');
    // One visit writes its job up, another finishes it.
    const client = (0, node_crypto_1.randomUUID)();
    await w.press('custom_client_create', {
        recordId: client,
        values: { [(0, proof_names_js_1.field)('custom_client_name')]: 'Alder Dairy' },
        relations: {},
    });
    const job = await w.create(step_required_design_js_1.JOB, { name: 'Pump 7', currency: 'CAD', po_number: 'PO-1' }, { client });
    const visit = (name) => w.create(step_required_design_js_1.VISIT, { name }, { job });
    await w.move(step_required_design_js_1.VISIT, await visit('Visit 1'), 'write_up');
    strict_1.default.equal((await w.world.list(`${proof_names_js_1.N}query.${step_required_design_js_1.REPORT}_list`)).length, 1);
    await w.move(step_required_design_js_1.VISIT, await visit('Visit 2'), 'finish_visit');
    strict_1.default.equal(await w.state(step_required_design_js_1.JOB, job), 'done');
    // Hires are live now, so the check may read their bookings and has to
    // read “no booking”; the rule's move comes to no yes there. It asks
    // for the time then: the test's own clock is put away meanwhile.
    await w.pool.query('CREATE OR REPLACE FUNCTION north_star_internal.booking_now() RETURNS timestamptz LANGUAGE sql VOLATILE SET search_path=pg_catalog,pg_temp AS $$ SELECT clock_timestamp() $$');
    await w.ship(step_required_design_js_1.LATER_STEPS);
    await w.ship([step_required_design_js_1.LOADER_RULE]);
    await strict_1.default.rejects(w.move(step_required_design_js_1.LATER, await run(step_required_design_js_1.LATER, 'Run 4'), 'delivered_late'), /refused at the review: .*"outcome":"noBooking"/u);
}));
