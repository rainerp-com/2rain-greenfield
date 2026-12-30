"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.returnCreditInitial = exports.PRESS = exports.STOCK = exports.LINES = void 0;
exports.returnCreditBench = returnCreditBench;
exports.benchOver = benchOver;
exports.returnCreditMoves = returnCreditMoves;
/**
 * RETURN-CREDIT-1: a company whose owner-built orders take stock, let part of a
 * slip come back, are billed by "Bill lines", and offer a filled-in credit when
 * billed goods come back. Everything is pressed through the released
 * operations as the signed-in owner; stored rows are only read, except where a
 * case says that it sets fixture state.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const storage_js_1 = require("../../packages/compiler/src/storage.js");
const line_position_js_1 = require("../../apps/web/src/line-position.js");
const line_stock_position_read_js_1 = require("../../packages/postgres-provider/src/line-stock-position-read.js");
const docgen_credit_js_1 = require("../../packages/postgres-provider/src/docgen-credit.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const line_stock_js_1 = require("../../packages/customization/src/line-stock.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const staff_credit_lines_js_1 = require("./staff-credit-lines.js");
const staff_document_stock_js_1 = require("./staff-document-stock.js");
const staff_held_money_js_1 = require("./staff-held-money.js");
const ns = 'northstar.app:';
exports.LINES = staff_held_money_js_1.ORDER + '_lines';
exports.STOCK = (0, line_stock_js_1.deriveLineStockIds)(ns + 'entity.' + exports.LINES);
const SLIP = exports.STOCK.slipEntityId;
const BACK = exports.STOCK.returnEntityId;
exports.PRESS = `${ns}operation.${staff_held_money_js_1.ORDER}_bill_credit_generate`;
const BILL_LINES = `${ns}operation.${staff_held_money_js_1.ORDER}_customer_bill_generate`;
/** The design, installed as the company's own application. */
const returnCreditInitial = (order = {}, 
/** The bill is added to the order afterwards, by "Add to". */
billLater = false, 
/** Made on the order before the bill reads its lines. */
first = [], 
/** With customer payments as well. */
paid = false, 
/** Made last, once the button is there. */
last = []) => (0, staff_credit_lines_js_1.billInitialWith)({
    order: { stock: 'demandAndTake', partReturns: true, ...order },
    ...(billLater && {
        bill: [
            ...first,
            {
                name: 'Customer bill',
                draft: (authored) => (0, index_js_1.draftRecordAdditions)(authored, `${ns}entity.${staff_held_money_js_1.ORDER}`, {
                    invoice: {
                        label: 'Customer bill',
                        prefix: 'CB',
                        amount: `${ns}field.${exports.LINES}_charge`,
                        customer: `${ns}relation.${staff_held_money_js_1.ORDER}_customer`,
                    },
                }),
            },
        ],
    }),
    after: [
        {
            name: 'A credit for what came back',
            draft: (authored) => (0, index_js_1.draftRecordAdditions)(authored, `${ns}entity.${staff_held_money_js_1.ORDER}`, {
                returnCredit: true,
            }),
        },
        ...last,
    ],
}, ...(paid ? ['payment'] : []), 'lineCredit', 'typedCredit');
exports.returnCreditInitial = returnCreditInitial;
/** The signed-in owner's company, with books started and two customers. */
async function returnCreditBench(f, session) {
    const { permissions } = await session.active();
    return benchOver(f, session, await (0, staff_credit_lines_js_1.creditBench)(f, session, permissions));
}
async function benchOver(f, session, c) {
    const g = await (0, staff_document_stock_js_1.staffDocumentGateway)(f, session.handle);
    const { b, customer } = c;
    const moves = returnCreditMoves({
        operationGateway: g.operationGateway,
        operationMediation: g.operationMediation,
        run: (press) => g.entry.run({}, press),
        pool: f.pool,
        company: f.company,
        locationId: f.locationId,
        customer,
        day: b.terms.document_date,
        create: b.create,
        issue: b.issue,
        opens: true,
    });
    return {
        ...c,
        /**
         * Fixture state: a second bill of the same whole line, as two could be made
         * before MANY-MAKERS-1 (0275) and still stand. The first bill's claim is
         * another button's, and is out of sight only while the second is made.
         */
        billedAgain: async (host, first) => {
            const claim = (set) => c.tamper(`UPDATE platform.open_item_supplied_lines SET ${set} WHERE item_id=$1`, [first]);
            await claim("supply_key = 'fixture ' || supply_key, consume_once = false");
            const second = await moves.billed(host);
            await claim('consume_once = true');
            return second;
        },
        /** What the order's or the return's page offers this person. */
        offers: (record) => g.entry.run({}, (view) => (0, docgen_credit_js_1.returnCreditRead)(f.review.runtime, g.queryGateway, async (shown, operationId, company) => (await g.operationGateway.previewTaskEligibility(shown, [operationId], company)) === 'eligible')(view, f.company, record)),
        /** What the order's page says beside its stock lines. */
        pageNotes: (recordId) => g.entry.run({}, async (view) => {
            const record = { entityId: `${ns}entity.${staff_held_money_js_1.ORDER}`, recordId };
            const [table] = await (0, line_stock_position_read_js_1.lineStockPositionRead)(g.queryGateway, f.review.runtime)(view, f.company, record);
            return (0, line_position_js_1.linePositionWords)(table)?.notes ?? [];
        }),
        ...moves,
    };
}
function returnCreditMoves(g) {
    const { company, customer } = g;
    const table = (entity) => `north_star_module.${(0, storage_js_1.physicalNameFor)('table', entity)}`;
    const link = (local) => (0, storage_js_1.physicalNameFor)('column', `${ns}relation.${local}/target-record-id`);
    const column = (local) => (0, storage_js_1.physicalNameFor)('column', `${ns}field.${local}`);
    const rows = async (sql, values = []) => (await g.pool.query(sql, [...values])).rows;
    /** Any released operation, confirmed as a person confirms it. */
    const press = (operationId, input, idempotencyKey = (0, node_crypto_1.randomUUID)()) => g.run((view) => g.operationGateway.invoke(view, {
        schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
        operationId,
        input: input,
        idempotencyKey,
        confirmationGrant: (0, semantic_operation_gateway_js_1.parsePinnedOperationCatalog)(view.projections.operation.payload).find((op) => op.operationId === operationId)?.confirmation ===
            'humanRequired'
            ? g.operationMediation.issueConfirmationGrant(view, operationId, input)
            : null,
    }, g.operationMediation.issueInvocation(view, 'UI')));
    const done = async (result) => {
        const answer = await result;
        strict_1.default.equal(answer.outcome, 'succeeded', JSON.stringify(answer));
        return answer;
    };
    /** A reviewed stock posting: read, then confirmed. */
    const post = async (operationId, recordId) => {
        const { review, grant } = await g.run((view) => g.operationGateway.prepareIssueConfirmation(view, operationId, recordId, company));
        const answer = await g.run((view) => g.operationGateway.invoke(view, {
            schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
            operationId,
            input: review.input,
            idempotencyKey: (0, node_crypto_1.randomUUID)(),
            confirmationGrant: grant,
        }, g.operationMediation.issueInvocation(view, 'UI')));
        strict_1.default.equal(answer.outcome, 'succeeded', JSON.stringify(answer));
    };
    /** A stocked item with `quantity` on hand; with `serials`, one of each. */
    const item = async (sku, quantity, serials) => {
        const id = (0, node_crypto_1.randomUUID)();
        await done(press(`${ns}operation.item_create`, {
            recordId: id,
            values: {
                [`${ns}field.item_sku`]: sku,
                [`${ns}field.item_name`]: 'Item ' + sku,
                [`${ns}field.item_base_unit`]: 'EA',
                [`${ns}field.item_inventory_policy`]: `${ns}option.item_inventory_policy_stocked`,
                ...(serials && {
                    [`${ns}field.item_tracking`]: `${ns}option.item_tracking_unit`,
                }),
            },
            relations: {},
        }));
        const opening = (0, node_crypto_1.randomUUID)();
        const at = new Date().toISOString();
        const own = 'inventory_transaction';
        await done(press(`${ns}operation.${own}_create`, {
            recordId: opening,
            legalEntityId: company,
            values: Object.fromEntries(Object.entries({
                actor_id: 'fixture',
                effective_at: at,
                recorded_at: at,
                reason_code: 'SETUP',
                reason_narrative: 'Opening balance',
                source_id: opening,
                source_type: 'inventoryTransaction',
                state: `${ns}option.${own}_state_draft`,
                type: `${ns}option.${own}_type_adjustment`,
            }).map(([key, value]) => [`${ns}field.${own}_${key}`, value])),
            relations: {},
        }));
        for (const [at, serial] of (serials ?? [undefined]).entries())
            await done(press(`${ns}operation.${own}_line_create`, {
                recordId: (0, node_crypto_1.randomUUID)(),
                legalEntityId: company,
                values: Object.fromEntries(Object.entries({
                    item_id: id,
                    to_location_id: g.locationId,
                    line_number: String(at + 1),
                    quantity: serial === undefined ? quantity : '1',
                    unit_id: 'EA',
                    ...(serial !== undefined && { tracking_number: serial }),
                }).map(([key, value]) => [`${ns}field.${own}_line_${key}`, value])),
                relations: { [`${ns}relation.${own}_line_transaction`]: opening },
            }));
        const posting = `${ns}operation.${own}_post`;
        if (await g.run(async (view) => (0, semantic_operation_gateway_js_1.requiresIssueReview)(view, posting)))
            await post(posting, opening);
        else
            await done(press(posting, { recordId: opening, expectedRevision: 1 }));
        return id;
    };
    const revision = async (entity, id) => Number((await rows(`SELECT revision::text FROM ${table(entity)} WHERE record_id=$1`, [id]))[0].revision);
    /** An open order; each line is [item, quantity, amount], and the unit the
     * quantity is entered in where the design asks for one. In place of an
     * amount, the values the design works it out from. */
    const order = async (name, ...lines) => {
        const id = await g.create(staff_held_money_js_1.ORDER, { name, currency: 'CAD' }, { customer, location: g.locationId });
        const lineIds = [];
        for (const [at, [product, quantity, charge, unit]] of lines.entries()) {
            const recordId = (0, node_crypto_1.randomUUID)();
            lineIds.push(recordId);
            await done(press(`${ns}operation.${exports.LINES}_create`, {
                recordId,
                legalEntityId: company,
                values: {
                    [`${ns}field.${exports.LINES}_line_number`]: String(at + 1),
                    [`${ns}field.${exports.LINES}_description`]: 'Goods',
                    ...(unit === undefined
                        ? { [`${ns}field.${exports.LINES}_requested`]: quantity }
                        : {
                            [`${ns}field.${exports.LINES}_entered_quantity`]: quantity,
                            [`${ns}field.${exports.LINES}_entered_unit`]: unit,
                        }),
                    ...(typeof charge === 'string'
                        ? { [`${ns}field.${exports.LINES}_charge`]: charge }
                        : Object.fromEntries(Object.entries(charge).map(([key, value]) => [
                            `${ns}field.${exports.LINES}_${key}`,
                            value,
                        ]))),
                },
                relations: {
                    [`${ns}relation.${exports.LINES}_parent`]: id,
                    [`${ns}relation.${exports.LINES}_product`]: product,
                },
            }));
        }
        if (g.opens)
            await done(press(`${ns}operation.${staff_held_money_js_1.ORDER}_action_open`, {
                recordId: id,
                expectedRevision: await revision(`${ns}entity.${staff_held_money_js_1.ORDER}`, id),
            }));
        return { id, lines: lineIds };
    };
    const waiting = async (entity, host) => (await rows(`SELECT record_id::text AS id FROM ${table(entity)}
          WHERE ${link(`${entity.split('entity.')[1]}_dispatch_orders`)}=$1
            AND ${(0, storage_js_1.physicalNameFor)('column', `${ns}derived_state_field.machine.${entity.split('entity.')[1]}`)} LIKE '%_ready'`, [host]))[0].id;
    /** Everything still owed leaves on one slip. */
    const ship = async (host, input = {}) => {
        await done(press(exports.STOCK.takeOperationId, { recordId: host, ...input }));
        const slip = await waiting(SLIP, host);
        await post(exports.STOCK.issueOperationId, slip);
        return slip;
    };
    const slipLines = (slip) => rows(`SELECT record_id::text AS id,
              ${link(`custom_${exports.STOCK.stem}_slip_lines_dispatch_orders_line`)}::text AS host
         FROM ${table(exports.STOCK.slipLineEntityId)}
        WHERE ${link(`custom_${exports.STOCK.stem}_slip_lines_parent`)}=$1 ORDER BY 1`, [slip]);
    /** Parts of a slip come back, by the slip's lines; confirmed. */
    const backLines = async (host, slip, parts, sendAgain = false) => {
        await done(press(exports.STOCK.putBackOperationId, {
            recordId: slip,
            quantities: parts.map(([lineId, quantity]) => ({ lineId, quantity })),
            sendAgain,
        }));
        await post(exports.STOCK.returnOperationId, await waiting(BACK, host));
    };
    /** The same, by the order's lines. */
    const back = async (host, slip, parts, sendAgain = false) => {
        const own = await slipLines(slip);
        await backLines(host, slip, parts.map(([line, quantity]) => [
            own.find((one) => one.host === line).id,
            quantity,
        ]), sendAgain);
    };
    /** "Bill lines", dated and issued; the invoice and its lines. */
    const billed = async (host, issue = true) => {
        const before = new Set((await rows(`SELECT record_id::text AS id FROM ${table(`${ns}entity.${staff_held_money_js_1.BILL}`)}`)).map((r) => r.id));
        await done(press(BILL_LINES, {
            recordId: host,
            expectedRevision: await revision(`${ns}entity.${staff_held_money_js_1.ORDER}`, host),
        }));
        const [made] = (await rows(`SELECT record_id::text AS id, revision::text FROM ${table(`${ns}entity.${staff_held_money_js_1.BILL}`)}`)).filter((r) => !before.has(r.id));
        strict_1.default.ok(made, 'no invoice was drafted');
        if (issue) {
            await done(press(`${ns}operation.${staff_held_money_js_1.BILL}_update`, {
                recordId: made.id,
                expectedRevision: Number(made.revision),
                patch: {
                    [`${ns}field.${staff_held_money_js_1.BILL}_document_date`]: g.day,
                },
            }));
            await g.issue(staff_held_money_js_1.BILL, made.id);
        }
        const lines = await rows(`SELECT record_id::text AS id, trim_scale(${column(`${staff_held_money_js_1.BILL}_lines_amount`)})::text AS amount
         FROM ${table(`${ns}entity.${staff_held_money_js_1.BILL}_lines`)}
        WHERE ${link(`${staff_held_money_js_1.BILL}_lines_parent`)}=$1 AND archived_at IS NULL ORDER BY 2 DESC`, [made.id]);
        return { id: made.id, lines: lines.map((l) => l.id) };
    };
    /** The press, and what its draft credits say. */
    const draftCredit = async (host, key) => press(exports.PRESS, {
        recordId: host,
        expectedRevision: await revision(`${ns}entity.${staff_held_money_js_1.ORDER}`, host),
    }, key);
    const notesOf = (answer) => (answer.capabilityResult
        ?.notes ?? []).join('\n');
    /** What the Task's review shows before Confirm. */
    const preview = async (host) => {
        const expectedRevision = await revision(`${ns}entity.${staff_held_money_js_1.ORDER}`, host);
        return g.run((view) => g.operationGateway.previewTaskStep(view, exports.PRESS, {
            recordId: host,
            expectedRevision,
            company: company,
        }));
    };
    /** Refused in words, before Confirm and at Confirm; nothing is made. */
    const refusedCredit = async (host, words, what) => {
        const before = (await credits()).length;
        const shown = await preview(host);
        strict_1.default.equal(shown?.kind, 'refused', what + ': ' + JSON.stringify(shown));
        strict_1.default.match(shown.message, words, what);
        await strict_1.default.rejects(draftCredit(host), words, what);
        strict_1.default.equal((await credits()).length, before, what + ': a draft was made');
        return shown.message;
    };
    /** Every live credit note with its lines, the oldest first. */
    const credits = async () => {
        const own = `${ns}entity.${staff_held_money_js_1.CREDIT}`;
        return rows(`SELECT h.record_id::text AS id,
              replace(h.${(0, storage_js_1.physicalNameFor)('column', `${ns}derived_state_field.machine.${staff_held_money_js_1.CREDIT}`)}, '${ns}state.${staff_held_money_js_1.CREDIT}_', '') AS state,
              h.${link(staff_held_money_js_1.CREDIT + '_invoice')}::text AS invoice,
              h.${column(staff_held_money_js_1.CREDIT + '_document_date')}::text AS day,
              coalesce((SELECT jsonb_agg(jsonb_build_object('line', l.${link(staff_held_money_js_1.CREDIT + '_lines_invoice_line')},
                  'amount', trim_scale(l.${column(staff_held_money_js_1.CREDIT + '_lines_amount')})::text,
                  'quantity', trim_scale(l.${column(staff_held_money_js_1.CREDIT + '_lines_quantity')})::text,
                  'words', l.${column(staff_held_money_js_1.CREDIT + '_lines_what_came_back')}) ORDER BY l.${column(staff_held_money_js_1.CREDIT + '_lines_line_number')})
                FROM ${table(own + '_lines')} l
               WHERE l.${link(staff_held_money_js_1.CREDIT + '_lines_parent')}=h.record_id AND l.archived_at IS NULL), '[]') AS lines
         FROM ${table(own)} h WHERE h.archived_at IS NULL ORDER BY h.record_id`);
    };
    const creditLines = (id, archived = false) => rows(`SELECT record_id::text AS id, revision::int
         FROM ${table(`${ns}entity.${staff_held_money_js_1.CREDIT}_lines`)}
        WHERE ${link(staff_held_money_js_1.CREDIT + '_lines_parent')}=$1 AND (archived_at IS NOT NULL)=$2`, [id, archived]);
    /** A person changes the one line of a draft credit. */
    const changeCredit = async (id, to) => {
        const [line, ...more] = await creditLines(id);
        strict_1.default.ok(line && !more.length);
        await done(press(`${ns}operation.${staff_held_money_js_1.CREDIT}_lines_update`, {
            recordId: line.id,
            expectedRevision: line.revision,
            patch: {
                [`${ns}field.${staff_held_money_js_1.CREDIT}_lines_quantity`]: to.quantity,
                [`${ns}field.${staff_held_money_js_1.CREDIT}_lines_amount`]: to.amount,
            },
        }));
    };
    const move = async (local, id, how) => done(press(`${ns}operation.${local}_${how}`, {
        recordId: id,
        expectedRevision: await revision(`${ns}entity.${local}`, id),
    }));
    /** A draft credit is removed, its lines first; and put back. */
    const discard = async ({ id }) => {
        for (const line of await creditLines(id))
            await move(staff_held_money_js_1.CREDIT + '_lines', line.id, 'archive');
        await move(staff_held_money_js_1.CREDIT, id, 'archive');
    };
    const restore = async ({ id }) => {
        await move(staff_held_money_js_1.CREDIT, id, 'restore');
        for (const line of await creditLines(id, true))
            await move(staff_held_money_js_1.CREDIT + '_lines', line.id, 'restore');
    };
    return {
        changeCredit,
        discard,
        restore,
        table,
        link,
        column,
        rows,
        press,
        done,
        post,
        item,
        revision,
        order,
        ship,
        slipLines,
        back,
        backLines,
        billed,
        draftCredit,
        notesOf,
        preview,
        refusedCredit,
        credits,
    };
}
