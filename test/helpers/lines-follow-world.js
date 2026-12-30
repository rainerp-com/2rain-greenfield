"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.refusal = void 0;
exports.followingSteps = followingSteps;
exports.linesFollowWorld = linesFollowWorld;
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const index_js_1 = require("../../packages/customization/src/index.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const part_for_record_designs_js_1 = require("./part-for-record-designs.js");
const part_for_record_world_js_1 = require("./part-for-record-world.js");
/** LINES-FOLLOW-1: the same small steps for every record type whose lines hold
 * and take stock, and one sum of what is held, taken and free. */
function followingSteps(w, pool) {
    const revision = async (type, id) => (await w.world.read(type, id)).revision;
    /** Goods nobody is named for, on the shelf, at a cost each. */
    const shelve = async (item, quantity, cost = '2', at = w.main, 
    /** Yesterday noon where nothing is said. */
    received) => {
        const name = `Shelf ${(0, node_crypto_1.randomUUID)().slice(0, 8)}`;
        const o = await w.order(name, [{ item, quantity }], false, at);
        await w.receive(await w.arrival(name, o.recordId, [{ item, quantity, origin: o.lines[0], cost, at }], received));
    };
    const of = (type) => {
        const stock = (0, index_js_1.deriveLineStockIds)((0, part_for_record_designs_js_1.entity)(`${type}_lines`));
        const slipType = `${type}_lines_stock_slip`;
        const add = async (record, item, needed, number = '9', 
        /** Where the design bills its lines: the price of one. */
        price) => (await w.world.create(`${type}_lines`, {
            line_number: number,
            description: 'Part',
            needed,
            ...(price && {
                price,
                charge: String(Number(price) * Number(needed)),
            }),
        }, { parent: record, product: item })).recordId;
        /** A line in words alone, its item chosen later. */
        const describe = async (record, words, needed, number, price) => (await w.world.create(`${type}_lines`, {
            line_number: number,
            description: words,
            needed,
            price,
            charge: String(Number(price) * Number(needed)),
        }, { parent: record })).recordId;
        /** The item link of these lines, and the action that sets it later. */
        const itemLink = `${part_for_record_designs_js_1.ns}relation.${type}_lines_product`;
        const choose = async (line, target, rev) => {
            const operationId = `${itemLink.replace(':relation.', ':operation.')}_set`;
            const input = {
                recordId: line,
                expectedRevision: rev ?? (await revision(`${type}_lines`, line)),
                target,
            };
            return w.runtime.entry.run(w.manager, (view) => w.runtime.operationGateway.invoke(view, {
                schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
                operationId,
                input,
                confirmationGrant: w.runtime.operationMediation.issueOrdinaryGrant(view, operationId, input),
                idempotencyKey: (0, node_crypto_1.randomUUID)(),
            }, w.runtime.operationMediation.issueInvocation(view, 'UI', w.scope[2])));
        };
        const save = async (line, values) => w.world.invoke(`${type}_lines_update`, {
            recordId: line,
            expectedRevision: await revision(`${type}_lines`, line),
            patch: Object.fromEntries(Object.entries(values).map(([k, v]) => [
                (0, part_for_record_designs_js_1.field)(`${type}_lines_${k}`),
                v,
            ])),
        });
        const write = async (line, needed) => {
            const operationId = `${part_for_record_designs_js_1.ns}operation.${type}_lines_${needed === null ? 'archive' : 'update'}`;
            const input = {
                recordId: line,
                expectedRevision: await revision(`${type}_lines`, line),
                ...(needed !== null && {
                    patch: { [(0, part_for_record_designs_js_1.field)(`${type}_lines_needed`)]: needed },
                }),
            };
            return { operationId, input };
        };
        const slip = async (record, quantities) => w.succeeded(await w.press(stock.takeOperationId, {
            recordId: record,
            ...(quantities && {
                quantities: Object.entries(quantities).map(([lineId, quantity]) => ({ lineId, quantity })),
            }),
        })).recordId;
        /** The record with its lines, still in its first stage. */
        const start = async (name, parts, at = w.main, price) => {
            const { recordId } = await w.world.create(type, { name, ...(price && { currency: 'CAD' }) }, { customer: w.customer, location: at });
            const lines = [];
            for (const [k, [item, needed]] of parts.entries())
                lines.push(await add(recordId, item, needed, String(k + 1), price));
            return { recordId, lines };
        };
        return {
            type,
            start,
            stock,
            slipType,
            add,
            describe,
            choose,
            itemLink,
            save,
            slip,
            open: async (...given) => {
                const made = await start(...given);
                await w.move(type, made.recordId, 'open');
                return made;
            },
            need: async (line, needed) => w.succeeded(await save(line, { needed })),
            needs: async (line) => Number((await w.world.read(`${type}_lines`, line)).values[(0, part_for_record_designs_js_1.field)(`${type}_lines_needed`)]),
            remove: async (line) => w.world.invoke(`${type}_lines_archive`, {
                recordId: line,
                expectedRevision: await revision(`${type}_lines`, line),
            }),
            /** What the page asks when the line goes to `needed`, or is removed. */
            ask: async (line, needed) => {
                const { operationId, input } = await write(line, needed);
                return w.runtime.entry.run(w.manager, (view) => w.runtime.operationGateway.previewLinePutBack(view, operationId, input, w.scope[2]));
            },
            /** The one yes: `rows` of quantity and place, or what the page filled in. */
            answer: async (line, needed, ask, rows, key = (0, node_crypto_1.randomUUID)(), given) => {
                const { operationId, input } = given ?? (await write(line, needed));
                return w.runtime.entry.run(w.manager, (view) => w.runtime.operationGateway.invoke(view, {
                    schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
                    operationId,
                    input,
                    confirmationGrant: needed === null
                        ? w.runtime.operationMediation.issueOrdinaryGrant(view, operationId, input)
                        : null,
                    idempotencyKey: key,
                }, w.runtime.operationMediation.issueInvocation(view, 'UI', undefined, undefined, undefined, {
                    told: ask.told,
                    rows: rows ??
                        ask.rows.map((row) => ({
                            slipLineId: row.slipLineId,
                            quantity: row.suggested,
                            place: null,
                        })),
                })));
            },
            write,
            stage: async (record) => (await w.world.read(type, record)).values[`${part_for_record_designs_js_1.ns}derived_state_field.machine.${type}`],
            take: async (record, quantities) => {
                const id = await slip(record, quantities);
                await w.posted(stock.issueOperationId, id);
                return id;
            },
            confirm: (id) => w.posted(stock.issueOperationId, id),
            tryTake: (id) => w.post(stock.issueOperationId, id),
            review: (id) => w.runtime.entry.run(w.manager, (view) => w.runtime.operationGateway.prepareIssueConfirmation(view, stock.issueOperationId, id, w.scope[2])),
        };
    };
    /** At one place: on hand, held in all, and what is free of it. */
    const shelf = async (item, at = w.main) => {
        const r = w.table((0, part_for_record_designs_js_1.entity)('posted_stock_balance'));
        const c = (name) => r.column((0, part_for_record_designs_js_1.field)(`posted_stock_balance_${name}`));
        const { rows } = await pool.query(`SELECT coalesce(sum(${c('posted_quantity')}), 0)::text AS n FROM ${r.name}
        WHERE ${c('item_id')} = $1 AND ${c('location_id')} = $2 AND archived_at IS NULL`, [item, at]);
        const s = w.table((0, part_for_record_designs_js_1.entity)('reservation'));
        const d = (name) => s.column((0, part_for_record_designs_js_1.field)(`reservation_${name}`));
        const { rows: held } = await pool.query(`SELECT coalesce(sum(${d('quantity')}), 0)::text AS n FROM ${s.name}
        WHERE ${d('item_id')} = $1 AND ${d('location_id')} = $2
          AND ${d('state')} = $3 AND archived_at IS NULL`, [item, at, `${part_for_record_designs_js_1.ns}option.reservation_state_active`]);
        const here = Number(rows[0].n);
        return {
            here,
            held: Number(held[0].n),
            free: here - Number(held[0].n),
        };
    };
    return { shelve, of, shelf };
}
async function linesFollowWorld(authored, slug, connection, pool) {
    const w = await (0, part_for_record_world_js_1.partForRecordWorld)(authored, slug, connection, pool);
    return { ...w, ...followingSteps(w, pool) };
}
/** Saved, or the code and words of the refusal. */
const refusal = async (work) => {
    try {
        return `saved ${JSON.stringify(await work)}`;
    }
    catch (error) {
        const { code, reason, cause } = error;
        strict_1.default.ok(error instanceof Error);
        return `${String(code ?? reason)}: ${error.message}${cause ? ` (${cause.message})` : ''}`;
    }
};
exports.refusal = refusal;
