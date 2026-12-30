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
exports.GENERATE = void 0;
exports.severalUnits = severalUnits;
exports.openOrders = openOrders;
/** SEVERAL-UNITS-1: one order and its units, on a database, each step reviewed as its page does it. */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const move_unbilled_warning_js_1 = require("../../apps/web/src/move-unbilled-warning.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const arrange_js_1 = require("../agent/arrange.js");
const hire_corrections_js_1 = require("./hire-corrections.js");
const proof_world_js_1 = require("./proof-world.js");
const several_units_steps_js_1 = require("./several-units-steps.js");
__exportStar(require("./several-units-steps.js"), exports);
const manager = { headers: { cookie: 'northstar-demo-actor=manager' } };
async function severalUnits(w, stocked = '3', 
/** Since when they are in stock. */
since, 
/** Another set of pumps beside the first, in the same books. */
code = '', 
/** Each piece has the number of its pump, P-1 and so on; or all are of one
 * lot, L-7, and every pump is called that. */
numbered = false) {
    if (!code)
        await w.books();
    const item = await w.create('item', {
        sku: `PUMP${code}`,
        name: `Pump${code}`,
        base_unit: 'EA',
        ...(numbered && {
            tracking: `${proof_world_js_1.N}option.item_tracking_${numbered === 'lot' ? 'batch' : 'unit'}`,
        }),
    });
    const place = (code, name) => w.create('location', { code, name, type: `${proof_world_js_1.N}option.warehouse` });
    const depot = await place(`DEPOT${code}`, `Depot${code}`);
    const out = await place(`OUT${code}`, `With customers${code}`);
    if (numbered === true)
        for (let k = 1; k <= Number(stocked); k += 1)
            await (0, arrange_js_1.openingStock)(w.world, item, depot, '1', since, `P-${String(k)}`);
    else
        await (0, arrange_js_1.openingStock)(w.world, item, depot, stocked, since, numbered ? 'L-7' : undefined);
    const pump = (name) => w.create(several_units_steps_js_1.PUMP, { name }, { stock_item: item, kept_at: depot, out_at: out });
    const pumps = [];
    for (const name of ['P-1', 'P-2', 'P-3'])
        pumps.push(await pump(numbered === 'lot' ? 'L-7' : name));
    /** Pieces at the depot / with customers, by the stock's own list. */
    const pieces = async () => {
        const rows = await w.world.list(`${proof_world_js_1.N}query.posted_stock_balance_list`);
        const at = (where) => rows
            .filter((r) => [item, where].every((id) => Object.values(r.values).includes(id)))
            .reduce((sum, r) => sum +
            Number(Object.entries(r.values).find(([k]) => /quantity/u.test(k))?.[1]), 0);
        return `${String(at(depot))}/${String(at(out))}`;
    };
    const amounts = w.authored().fields.some((f) => f.fieldId === (0, proof_world_js_1.field)(`${several_units_steps_js_1.UNIT}_amount`));
    const order = async (customer, name = 'Order') => {
        const id = await w.create(several_units_steps_js_1.ORDER, { name, currency: 'CAD' }, { customer });
        let lines = 0;
        /** One line of the order: a unit with dates of its own. */
        const unit = async (starts, ends) => {
            const line = (0, node_crypto_1.randomUUID)();
            await w.press(`${several_units_steps_js_1.UNIT}_create`, {
                recordId: line,
                legalEntityId: agent_world_js_1.COMPANY,
                values: {
                    [(0, proof_world_js_1.field)(`${several_units_steps_js_1.UNIT}_line_number`)]: String((lines += 1)),
                    [(0, proof_world_js_1.field)(`${several_units_steps_js_1.UNIT}_what`)]: `Unit ${String(lines)}`,
                    [(0, proof_world_js_1.field)(`${several_units_steps_js_1.UNIT}_starts_at`)]: (0, proof_world_js_1.when)(starts),
                    [(0, proof_world_js_1.field)(`${several_units_steps_js_1.UNIT}_ends_at`)]: (0, proof_world_js_1.when)(ends),
                    ...(amounts && { [(0, proof_world_js_1.field)(`${several_units_steps_js_1.UNIT}_amount`)]: '5' }),
                },
                relations: { [(0, proof_world_js_1.relation)(`${several_units_steps_js_1.UNIT}_parent`)]: id },
            });
            let booking;
            const step = async (verb, args, other) => {
                const moves = ['start', 'return', 'exchange'].includes(verb)
                    ? await w.world.runtime.entry.run(manager, (view) => w.world.runtime.operationGateway.previewUnitStock(view, `${proof_world_js_1.N}operation.${several_units_steps_js_1.UNIT}_pump_${verb}`, line, booking.bookingId, agent_world_js_1.COMPANY, ...(other ? [other] : [])))
                    : null;
                const done = await w.press(`${several_units_steps_js_1.UNIT}_pump_${verb}`, await w.onRecord(several_units_steps_js_1.UNIT, line, { ...args, ...moves?.arguments }));
                if (verb !== 'cancel')
                    booking = done.capabilityResult;
                return done;
            };
            const now = () => ({
                bookingId: booking.bookingId,
                bookingRevision: booking.revision,
            });
            return {
                line,
                move: (action) => w.move(several_units_steps_js_1.UNIT, line, action),
                /** Its booking was written this many times by something else. */
                written: (times) => {
                    booking = { ...booking, revision: booking.revision + times };
                },
                hold: (what) => step('hold', {
                    resourceId: what,
                    quantity: '1',
                    interval: { kind: 'time', start: starts, end: ends },
                }),
                confirm: () => step('confirm', now()),
                cancel: () => step('cancel', { ...now(), reason: null }),
                /** Now, or written down now for an earlier time. */
                out: (effectiveAt) => step('start', {
                    ...now(),
                    ...(effectiveAt
                        ? { effectiveAt, reason: 'Written down later' }
                        : { reason: null }),
                }),
                /** Now, or written down now for an earlier time. */
                back: (effectiveAt) => step('return', {
                    ...now(),
                    ...(effectiveAt
                        ? { effectiveAt, reason: 'Written down later' }
                        : { reason: null }),
                }),
                exchange: (other) => step('exchange', { ...now(), replacementResourceId: other, reason: null }, other),
                page: () => w.page(several_units_steps_js_1.UNIT, line),
                /** Taken off the order; the refusal in words when it may not. */
                remove: async () => w.tried(`${several_units_steps_js_1.UNIT}_archive`, await w.onRecord(several_units_steps_js_1.UNIT, line)),
            };
        };
        return { id, unit, move: (a) => w.move(several_units_steps_js_1.ORDER, id, a) };
    };
    /** Held, confirmed and handed over at the clock, one after the other. */
    const goesOut = async (unit, name) => {
        const thing = await pump(name);
        await unit.hold(thing);
        await unit.confirm();
        return { out: unit.out, thing };
    };
    /** What Generate charges on the order says before the yes. */
    const preview = (id) => w.world.runtime.entry.run(manager, async (view) => {
        const shown = await w.world.runtime.operationGateway.previewTaskStep(view, exports.GENERATE, {
            recordId: id,
            expectedRevision: await w.revision(several_units_steps_js_1.ORDER, id),
            company: agent_world_js_1.COMPANY,
        });
        return shown?.kind === 'preview'
            ? [shown.summary, ...shown.rows.map((row) => row.join(' | '))].join('\n')
            : JSON.stringify(shown);
    });
    /** The charge so far of a record, as its page and the lists read it. */
    const soFar = (type, id, due = false) => w.world.runtime.entry.run(manager, async (view) => {
        const { chargesSoFar } = w.app.runtime;
        const read = await chargesSoFar.read(view, {
            quoteQueryId: chargesSoFar.quoteFor(view, `${proof_world_js_1.N}entity.${type}`),
            records: [{ recordId: id, revision: await w.revision(type, id) }],
            company: agent_world_js_1.COMPANY,
            due,
        });
        strict_1.default.equal(read.status, 'read');
        return read.cells[id];
    });
    /** What a person who closes the order is told before the yes. */
    const closing = (id) => w.world.runtime.entry.run(manager, async (view) => String(await (0, move_unbilled_warning_js_1.moveUnbilledWarning)(view, w.app.runtime.chargesSoFar, {
        entityId: `${proof_world_js_1.N}entity.${several_units_steps_js_1.ORDER}`,
        operationId: `${proof_world_js_1.N}operation.${several_units_steps_js_1.ORDER}_action_close`,
        recordId: id,
        revision: await w.revision(several_units_steps_js_1.ORDER, id),
        company: agent_world_js_1.COMPANY,
    })));
    /** The same on the page itself, with all else that is said there. */
    const closingPage = async (id) => {
        const url = w.urlOf(several_units_steps_js_1.ORDER, id);
        const answer = await fetch(url, {
            method: 'POST',
            redirect: 'manual',
            headers: { ...manager.headers, origin: url.origin },
            body: new URLSearchParams({
                operationId: `${proof_world_js_1.N}operation.${several_units_steps_js_1.ORDER}_action_close`,
                recordId: id,
                expectedRevision: String(await w.revision(several_units_steps_js_1.ORDER, id)),
            }),
        });
        return (await answer.text()).replace(/<[^>]+>|\s+/gu, ' ');
    };
    /** What the lines of an invoice say, with their amounts. */
    const said = async (invoice) => (await w.linesOf(several_units_steps_js_1.INVOICE, invoice))
        .map(({ values }) => `${String(values[(0, proof_world_js_1.field)(`${several_units_steps_js_1.INVOICE}_lines_item`)])} = ${String(values[(0, proof_world_js_1.field)(`${several_units_steps_js_1.INVOICE}_lines_amount`)])}`)
        .sort();
    return {
        item,
        depot,
        out,
        pump,
        pumps,
        pieces,
        order,
        goesOut,
        preview,
        closing,
        closingPage,
        soFar,
        said,
    };
}
/** Orders without stages (`OPEN_STEPS`), whose units are held and confirmed. */
async function openOrders(w) {
    const sixDaysAgo = new Date(Date.now() - 6 * 86_400_000).toISOString();
    const s = await severalUnits(w, '70', sixDaysAgo);
    const alder = await w.party('Alder');
    let made = 0;
    const ordered = async (...ends) => {
        const one = await s.order(alder, `Order ${String((made += 1))}`);
        const units = [];
        for (const [k, [from, to]] of ends.entries()) {
            const unit = await one.unit(from, to);
            await s.goesOut(unit, `M-${String(made)}${String(k + 1)}`);
            units.push(unit);
        }
        return { ...one, units };
    };
    const cents = async (line) => (await w.charges(line, several_units_steps_js_1.INVOICE)).map((c) => c.cents);
    const invoicesOf = async (...lines) => [
        ...new Set((await Promise.all(lines.map((line) => w.charges(line, several_units_steps_js_1.INVOICE)))).flatMap((some) => some.map((c) => c.invoice))),
    ];
    const generate = (id) => w.generate(several_units_steps_js_1.ORDER, id);
    /** 90.00 a day, on the unit whose page has the price form. */
    const prices = (line) => w.publish(several_units_steps_js_1.UNIT, line, several_units_steps_js_1.RULE, { day: '90', week: '630', fourWeek: '2520' });
    /** Its return and then its hand-over put right as if neither had happened. */
    const neverOut = async (line) => {
        const url = w.urlOf(several_units_steps_js_1.UNIT, line);
        for (const what of ['return', 'hand-over']) {
            const taken = await (0, hire_corrections_js_1.put)({
                post: async (values) => {
                    const answer = await fetch(url, {
                        method: 'POST',
                        redirect: 'manual',
                        headers: {
                            cookie: 'northstar-demo-actor=manager',
                            origin: url.origin,
                        },
                        body: new URLSearchParams(values),
                    });
                    return { status: answer.status, html: await answer.text() };
                },
            }, 'never', undefined, `${several_units_steps_js_1.UNIT}_pump`);
            strict_1.default.match(await taken.press(), /data-task-result|: done/u, what);
            await w.clock(Date.now());
        }
    };
    return {
        ...s,
        alder,
        ordered,
        cents,
        invoicesOf,
        generate,
        prices,
        neverOut,
    };
}
exports.GENERATE = `${proof_world_js_1.N}operation.${several_units_steps_js_1.ORDER}_billing_generate`;
