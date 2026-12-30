"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-121 (estimate 515 s)
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const board_revision_js_1 = require("../../packages/customization/src/board-revision.js");
const customer_credit_refund_js_1 = require("../../packages/customization/src/customer-credit-refund.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const tick_pages_js_1 = require("../helpers/tick-pages.js");
const ticked_buttons_js_1 = require("../helpers/ticked-buttons.js");
const visible_text_js_1 = require("../helpers/visible-text.js");
const postgres_js_1 = require("../helpers/postgres.js");
const NS = 'northstar.app:';
const RECEIPT = 'custom_customer_receipt';
const HOLD = 'custom_held_money';
const ORDER = 'custom_dispatch_orders';
const manager = 'northstar-demo-actor=manager';
/** The order, receipt and hold designs, each drafted over the one before. */
function designs() {
    const shipped = JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8'));
    const over = (base, change) => {
        const parsed = (0, index_js_1.parseCustomizationPatch)(change);
        strict_1.default.ok(parsed.status === 'parsed');
        const result = (0, index_js_1.applyCustomizationPatches)(base, [(0, index_js_1.preparePatchForRecording)(parsed.patch)], undefined, true);
        strict_1.default.ok(result.status === 'applied', JSON.stringify(result));
        return result.authored;
    };
    const invoicing = (0, index_js_1.draftLinkedDocument)(shipped, NS + 'entity.location', 'Dispatch orders', 'exactDecimal', {
        linesLabel: 'Entries',
        valueLabel: 'Requested',
        stock: 'demandAndTake',
        reference: { label: 'Goods', target: NS + 'entity.item' },
        headerReference: { label: 'Buyer', target: NS + 'entity.party' },
        columns: [{ label: 'Gross', format: 'money' }],
        invoice: { label: 'Customer bill', prefix: 'CB', amountLabel: 'Gross' },
    });
    const invoiced = over(shipped, invoicing);
    const receiving = (0, index_js_1.draftCustomerReceipt)(invoiced, 'Customer receipt', {
        target: NS + 'entity.custom_customer_bill',
        prefix: 'RC',
        applicationLabel: 'Payment allocation',
    });
    const holding = (0, customer_credit_refund_js_1.draftCustomerCreditRefund)(over(invoiced, receiving), 'Held money', {
        credit: `${NS}entity.${RECEIPT}`,
        applicationLabel: 'Hold allocation',
        prefix: 'HM',
        heldFor: `${NS}entity.${ORDER}`,
    });
    strict_1.default.ok(holding.status === 'drafted', JSON.stringify(holding));
    return {
        changes: [invoicing, receiving, holding.change],
        authored: over(over(invoiced, receiving), holding.change),
    };
}
(0, node_test_1.default)('a board names the money a record still holds before its card is closed or cancelled', { timeout: 900_000 }, async () => {
    await (0, postgres_js_1.withEphemeralPostgres)('board-held-money', async ({ connection, pool }) => {
        const options = {
            databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
            tenantSlug: 'board-held-money',
        };
        const app = await (0, composition_root_js_1.startComposedApplication)({ ...options, port: 0 });
        const opened = await (0, composition_root_js_1.openCustomizeService)(options);
        try {
            const ship = async (change) => {
                const drafted = await opened.service.draft(change, 'visualBuilder');
                strict_1.default.ok(drafted.status === 'drafted', JSON.stringify(drafted));
                await opened.service.approve(drafted.patchId);
                const live = await opened.service.activate(drafted.patchId);
                strict_1.default.equal(live.status, 'activated', JSON.stringify(live));
            };
            const { changes, authored } = designs();
            for (const change of changes)
                await ship(change);
            const target = (await opened.service.targets()).boards?.find((b) => b.frame.entityId === `${NS}entity.${ORDER}`);
            strict_1.default.ok(target, 'the orders offer no board');
            const board = (0, board_revision_js_1.draftBoardRevision)(target, 'Order board', (0, board_revision_js_1.defaultBoardChoices)(target));
            // TICK-ACT-1: the same move, over the ticked rows of the orders' list.
            const ticked = (0, ticked_buttons_js_1.tickedButton)(authored, {
                list: `${NS}surface.${ORDER}_list`,
                label: 'Close the ticked orders',
                action: `${NS}operation.${ORDER}_action_close`,
                together: 'each',
            });
            await ship({ kind: 'changeSet', patches: [board, ticked] });
            // Fixture state: the company's books, one account for each role.
            const { tenantId, environmentId } = app.runtime.identity;
            const scope = [tenantId, environmentId, agent_world_js_1.COMPANY];
            await pool.query('INSERT INTO platform.ledger_companies(tenant_id,environment_id,company_id,books_start) VALUES ($1,$2,$3,$4)', [...scope, '2000-01-01']);
            await pool.query('INSERT INTO platform.ledger_entry_counters(tenant_id,environment_id,company_id) VALUES ($1,$2,$3)', scope);
            for (const [code, kind] of [
                ['1050', 'undeposited_funds'],
                ['1100', 'receivable'],
                ['2350', 'other_current_liability'],
            ])
                await pool.query('INSERT INTO platform.ledger_accounts(tenant_id,environment_id,company_id,account_id,account_code,kind_role_id,active,label) VALUES ($1,$2,$3,gen_random_uuid(),$4,$5,true,$4)', [...scope, code, `northstar.ledger:role.${kind}`]);
            const world = (0, agent_world_js_1.worldOver)(app.runtime, String(connection.database));
            const { operationGateway, operationMediation, entry } = app.runtime;
            const as = { headers: { cookie: manager } };
            const customer = (0, agent_world_js_1.seededId)('Alpine Office Supply');
            // The company's day: in its evening the UTC day is already tomorrow.
            const day = new Intl.DateTimeFormat('sv-SE', {
                timeZone: 'America/Edmonton',
            }).format(new Date());
            const create = async (type, values, relations) => (await world.create(type, values, relations)).recordId;
            /** Issue a document: its own review, then its confirmation. */
            const issue = async (type, id, source) => {
                const operationId = `${NS}operation.${type}_action_issue`;
                const sourceRevision = source && (await world.read(RECEIPT, source)).revision;
                const result = await entry.run(as, async (view) => {
                    const { review, grant } = await operationGateway.prepareIssueConfirmation(view, operationId, id, agent_world_js_1.COMPANY, source
                        ? {
                            source,
                            applicationId: (0, node_crypto_1.randomUUID)(),
                            sourceRevision: Number(sourceRevision),
                        }
                        : undefined);
                    return operationGateway.invoke(view, {
                        schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
                        operationId,
                        input: review.input,
                        confirmationGrant: grant,
                        idempotencyKey: (0, node_crypto_1.randomUUID)(),
                    }, operationMediation.issueInvocation(view, 'UI'));
                });
                strict_1.default.equal(result.outcome, 'succeeded', JSON.stringify(result));
            };
            const order = await create(ORDER, { name: 'Order 1', currency: 'CAD' }, { location: (0, agent_world_js_1.seededId)('Calgary warehouse'), buyer: customer });
            const money = { currency: 'CAD', document_date: day, amount: '300' };
            const receipt = await create(RECEIPT, { name: 'Money received', ...money }, { customer });
            await issue(RECEIPT, receipt);
            const hold = await create(HOLD, { name: 'Held for order 1', ...money }, { customer, held_for: order });
            await issue(HOLD, hold, receipt);
            // ---- The board's own pages, as a person's browser posts them.
            const url = new URL('/', app.baseUrl);
            url.searchParams.set('surface', board.surfaceId);
            url.searchParams.set(`${NS}parameter.${ORDER}_list_legal_entity_scope`, agent_world_js_1.COMPANY);
            const send = async (form) => {
                const response = await fetch(url, {
                    method: 'POST',
                    headers: {
                        cookie: manager,
                        origin: url.origin,
                        'content-type': 'application/x-www-form-urlencoded',
                    },
                    body: new URLSearchParams(form).toString(),
                });
                return response.text();
            };
            const hidden = (html, name) => new RegExp(`name="${name}" value="([^"]*)"`, 'u').exec(html)?.[1] ??
                strict_1.default.fail(`no ${name} in ${html.slice(-1500)}`);
            /** Open the card and choose a move: the board's review page. */
            const review = async (from, label) => {
                const stage = target.stages.find((s) => s.label === from);
                const move = target.moves.find((m) => m.label === label && m.fromStateId === stage.stateId);
                strict_1.default.ok(move, `the board offers no ${label}`);
                const card = {
                    recordId: order,
                    expectedRevision: String((await world.read(ORDER, order)).revision),
                    sourceState: stage.stateId,
                };
                const carried = (html) => ({
                    ...card,
                    idempotencyKey: hidden(html, 'idempotencyKey'),
                    boardTicket: hidden(html, 'boardTicket'),
                    operationId: move.operationId,
                });
                const chosen = await send({
                    boardAction: 'choose',
                    ...carried(await send({ boardAction: 'open', ...card })),
                });
                strict_1.default.ok(chosen.includes(`Confirm ${label}</button>`), chosen);
                return {
                    warning: /<p role="alert" data-held-money>([^<]*)<\/p>/u.exec(chosen)?.[1],
                    confirm: () => send({
                        boardAction: 'confirm',
                        ...carried(chosen),
                        confirmationGrant: hidden(chosen, 'confirmationGrant'),
                    }),
                };
            };
            strict_1.default.match(await (await review('Draft', 'Open')).confirm(), /Open completed/u);
            for (const label of ['Close', 'Cancel'])
                strict_1.default.match((await review('Open', label)).warning ?? '', /^Still booked as held for this record and owed back: CAD 300\.00\. .* first release the money from the receipt and void the hold\./u, 'the board closes a record without a word about the money it holds');
            // Its ticked row says the same, and the yes covers it.
            const list = new URL('/', app.baseUrl);
            list.searchParams.set('surface', `${NS}surface.${ORDER}_list`);
            list.searchParams.set(`${NS}parameter.${ORDER}_list_legal_entity_scope`, agent_world_js_1.COMPANY);
            const { tick, yes } = (0, tick_pages_js_1.tickPresses)(async (form) => {
                const response = await fetch(list, {
                    headers: {
                        cookie: manager,
                        ...(form && { origin: list.origin }),
                    },
                    ...(form && {
                        method: 'POST',
                        body: new URLSearchParams(form),
                    }),
                });
                return { status: response.status, html: await response.text() };
            }, 'Close the ticked orders');
            const read = await tick([order]);
            strict_1.default.match((0, visible_text_js_1.pageText)(read.html), /Still booked as held for this record and owed back: CAD 300\.00\. .* first release the money from the receipt and void the hold\./u, 'an order is closed from a list without a word about the money it holds');
            // Released, not voided: the books still owe it back.
            const [line] = await world.list(`${NS}query.custom_hold_allocation_list`);
            const released = await world.invoke('custom_hold_allocation_archive', {
                recordId: receipt,
                expectedRevision: (await world.read(RECEIPT, receipt)).revision,
                arguments: { applicationIds: [line.recordId] },
            });
            strict_1.default.equal(released.outcome, 'succeeded', JSON.stringify(released));
            strict_1.default.match((await review('Open', 'Close')).warning ?? '', /owed back: CAD 300\.00\. .* first void the hold/u, 'the board passes over money released but not voided');
            // The yes was given to other words: it is asked again, and not closed.
            const late = await fetch(list, {
                method: 'POST',
                headers: { cookie: manager, origin: list.origin },
                body: new URLSearchParams(yes(read)),
            });
            const again = (0, visible_text_js_1.pageText)(await late.text());
            strict_1.default.match(again, /changed since you read it/u);
            strict_1.default.match(again, /owed back: CAD 300\.00\. .* first void the hold/u);
            // Void: nothing is held, so the board closes it without a warning.
            const voided = await world.invoke(`${HOLD}_action_void`, {
                recordId: hold,
                expectedRevision: (await world.read(HOLD, hold)).revision,
                arguments: {},
            });
            strict_1.default.equal(voided.outcome, 'succeeded', JSON.stringify(voided));
            const last = await review('Open', 'Close');
            strict_1.default.equal(last.warning, undefined, 'a warning of money not held');
            strict_1.default.match(await last.confirm(), /Close completed/u);
        }
        finally {
            await opened.close();
            await app.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
