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
var __exportStar = (this && this.__exportStar) || function(m, exports) {
    for (var p in m) if (p !== "default" && !Object.prototype.hasOwnProperty.call(exports, p)) __createBinding(exports, m, p);
};
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.later = exports.wall = void 0;
exports.hires = hires;
/**
 * PROOF-1, SCENARIOS-HIRE.md: hires with one price rule each, as the price
 * scenarios need them. A pump here is a record without stock; stock is in
 * `proof-hire-stock`. Drafts only, by the functions of Customize's forms.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const proof_world_js_1 = require("./proof-world.js");
const proof_hire_designs_js_1 = require("./proof-hire-designs.js");
__exportStar(require("./proof-hire-designs.js"), exports);
/** The wall clock of the company at an instant. */
const wall = (ms) => new Intl.DateTimeFormat('sv-SE', {
    timeZone: proof_world_js_1.ZONE,
    dateStyle: 'short',
    timeStyle: 'short',
})
    .format(new Date(ms))
    .replace(' ', 'T');
exports.wall = wall;
/** A wall-clock time some days (and hours) after another. */
const later = (civil, days) => (0, exports.wall)((0, proof_world_js_1.at)(civil) + days * proof_world_js_1.DAY);
exports.later = later;
/** What a price scenario does with one hire. */
function hires(w) {
    const pump = (name = 'P-1') => w.create(proof_hire_designs_js_1.PUMP, { name });
    const hire = async (type, customer, starts, ends, unit) => {
        const id = await w.create(type.local, {
            name: `Hire from ${starts}`,
            currency: 'CAD',
            starts_at: (0, proof_world_js_1.when)(starts),
            ends_at: (0, proof_world_js_1.when)(ends),
        }, { customer });
        await w.move(type.local, id, 'agree');
        let booking;
        const step = async (verb, args) => {
            const done = await w.press(`${type.local}_pumps_${verb}`, await w.onRecord(type.local, id, args));
            booking = done.capabilityResult;
        };
        const now = () => ({
            bookingId: booking.bookingId,
            bookingRevision: booking.revision,
        });
        return {
            id,
            type,
            book: async () => {
                const resourceId = unit ?? (await pump());
                await w.clock((0, proof_world_js_1.at)(starts) - proof_world_js_1.DAY);
                await step('hold', {
                    resourceId,
                    quantity: '1',
                    interval: { kind: 'time', start: starts, end: ends },
                });
                await step('confirm', now());
            },
            out: async (civil = starts) => {
                await w.clock(civil);
                await step('start', { ...now(), reason: null });
            },
            back: async (civil) => {
                await w.clock(civil);
                await step('return', { ...now(), reason: null });
            },
            /** Back at a moment that has passed, written down now. */
            lateBack: (civil) => step('return', {
                ...now(),
                effectiveAt: new Date((0, proof_world_js_1.at)(civil)).toISOString(),
                reason: 'Written down later',
            }),
            exchange: async (civil, other) => {
                await w.clock(civil);
                await step('exchange', {
                    ...now(),
                    replacementResourceId: other,
                    reason: 'It broke',
                });
            },
            generate: () => w.generate(type.local, id),
            amounts: () => w.amounts(id),
            /** The one invoice the last charge stands on. */
            invoice: async () => (await w.charges(id)).at(-1).invoice,
            /** Dates and issues that invoice; which one it was. */
            issue: async (day) => {
                const invoice = (await w.charges(id)).at(-1).invoice;
                strict_1.default.equal(await w.issue(proof_hire_designs_js_1.INVOICE, invoice, day), 'succeeded');
                return invoice;
            },
            page: () => w.page(type.local, id),
        };
    };
    /** Agreed, booked, out and back, in one go. */
    const whole = async (type, customer, from, to, agreed = to) => {
        const one = await hire(type, customer, from, agreed);
        await one.book();
        await one.out();
        await one.back(to);
        return one;
    };
    /** Prices published from a hire of their own, kept to publish more. */
    const priced = async (type, customer, values) => {
        const holder = await hire(type, customer, '2026-05-01T09:00', '2026-05-02T09:00');
        const publish = (more, options) => w.publish(type.local, holder.id, type.rule, { ...values, ...more }, options);
        await publish({});
        return publish;
    };
    const billed = async (one, expected, message) => {
        strict_1.default.equal(await one.generate(), 'succeeded');
        strict_1.default.deepEqual(await one.amounts(), expected, message);
    };
    return { pump, hire, whole, priced, billed };
}
