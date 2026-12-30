"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-369 (estimate 321 s)
/**
 * PAIRS-FIX-1, drafted and made live through Customize, one change after the
 * other on a company at work: lines take stock, stages come later, the latest
 * change is rolled back and made again. A slip that was prepared before the
 * stages existed is neither lost nor taken twice, whichever design is live.
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const inventory_valuation_fixture_js_1 = require("../helpers/inventory-valuation-fixture.js");
const part_pairs_company_js_1 = require("../helpers/part-pairs-company.js");
const part_pairs_run_js_1 = require("../helpers/part-pairs-run.js");
const postgres_js_1 = require("../helpers/postgres.js");
const LINES = `${part_pairs_company_js_1.ORDER}_lines`;
const SLIP = `${LINES}_stock_slip`;
(0, node_test_1.default)('stages added after lines take stock, rolled back and added again', { timeout: 1_200_000 }, async () => {
    const order = (0, part_pairs_run_js_1.orderOf)((0, part_pairs_run_js_1.partOf)('stock.lines'), (0, part_pairs_run_js_1.partOf)('stage.plain'));
    strict_1.default.ok(typeof order !== 'string');
    const tried = (0, part_pairs_run_js_1.tryParts)(order);
    strict_1.default.equal(tried.stage, 'worked', tried.said);
    const stages = tried.chain.at(-1);
    // As the form sends it: what Save assigns is assigned when it is saved.
    const before = tried.chain
        .slice(0, -1)
        .map((one) => Object.fromEntries(Object.entries(one).filter(([key]) => key !== 'ids')));
    await (0, postgres_js_1.withEphemeralPostgres)('pairs-fix-rollback', async ({ connection }) => {
        const options = {
            databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
            tenantSlug: 'pairs-fix-rollback',
        };
        const app = await (0, composition_root_js_1.startComposedApplication)({ ...options, port: 0 });
        const opened = await (0, composition_root_js_1.openCustomizeService)(options);
        try {
            const ship = async (change) => {
                const drafted = await opened.service.draft(change, 'visualBuilder');
                strict_1.default.ok(drafted.status === 'drafted', JSON.stringify(drafted));
                await opened.service.approve(drafted.patchId);
                const live = await opened.service.activate(drafted.patchId);
                strict_1.default.equal(live.status, 'activated');
            };
            await ship({
                kind: 'changeSet',
                patches: [...(0, part_pairs_company_js_1.companyChain)(), ...before].flatMap((one) => 'patches' in one ? one.patches : [one]),
            });
            const world = (0, agent_world_js_1.worldOver)(app.runtime, String(connection.database), options.databaseUrl, options.tenantSlug);
            const master = async (kind, values) => {
                const recordId = (0, node_crypto_1.randomUUID)();
                await world.invoke(`${kind}_create`, {
                    recordId,
                    values: Object.fromEntries(Object.entries(values).map(([key, value]) => [
                        `${agent_world_js_1.NS}:field.${kind}_${key}`,
                        value,
                    ])),
                    relations: {},
                });
                return recordId;
            };
            const customer = await master('party', {
                name: 'Customer',
                number: 'C-FIX',
            });
            const shelf = await master('location', {
                code: 'FIX',
                name: 'Shelf',
                type: `${agent_world_js_1.NS}:option.warehouse`,
            });
            const item = await master('item', {
                sku: 'FIX',
                name: 'Part',
                description: null,
                base_unit: 'EA',
                price_cad: '25',
            });
            await (0, inventory_valuation_fixture_js_1.seedInventoryValuation)({
                item,
                location: shelf,
                customer,
                scope: agent_world_js_1.COMPANY,
                invoke: world.invoke,
                create: (local, values, relations) => world.create(local, values, relations),
            }, { costs: ['5'] });
            const at = (day) => ({
                schemaVersion: 'northstar.date-time-value/v1',
                civil: `${day}T09:00`,
                zone: 'America/Edmonton',
            });
            const make = async () => {
                const { recordId } = await world.create(part_pairs_company_js_1.ORDER, {
                    name: 'Order',
                    currency: 'CAD',
                    day: '2026-03-02',
                    fee: '7',
                    priority: `${agent_world_js_1.NS}:option.${part_pairs_company_js_1.ORDER}_priority_normal`,
                    starts_at: at('2026-03-02'),
                    ends_at: at('2026-03-03'),
                }, { customer });
                await world.create(LINES, {
                    line_number: '1',
                    description: 'Part',
                    quantity: '2',
                    unit: 'EA',
                    price: '9.1',
                }, { parent: recordId, product: item, take_from: shelf });
                return recordId;
            };
            const outcome = (work) => work.then(() => 'done', (error) => String(error.message));
            const take = (recordId) => world.invoke(`${LINES}_stock_draft_take`, { recordId });
            const move = async (verb, recordId) => world.invoke(`${part_pairs_company_js_1.ORDER}_action_${verb}`, {
                recordId,
                expectedRevision: (await world.read(part_pairs_company_js_1.ORDER, recordId)).revision,
            });
            const slips = async () => world.list(`${agent_world_js_1.NS}:query.${SLIP}_list`).then((all) => all.length);
            const waiting = async () => {
                const all = await world.list(`${agent_world_js_1.NS}:query.${SLIP}_list`);
                return all.filter((one) => Object.values(one.values).includes(`${agent_world_js_1.NS}:state.${SLIP}_ready`));
            };
            const confirm = async () => {
                const [slip, ...more] = await waiting();
                strict_1.default.ok(slip && !more.length, 'one slip waits');
                const { entry, operationGateway, operationMediation } = app.runtime;
                const person = {
                    headers: { cookie: 'northstar-demo-actor=manager' },
                };
                const operationId = `${agent_world_js_1.NS}:operation.${SLIP}_take`;
                const { review, grant } = await entry.run(person, (view) => operationGateway.prepareIssueConfirmation(view, operationId, slip.recordId, agent_world_js_1.COMPANY));
                await entry.run(person, (view) => operationGateway.invoke(view, {
                    schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
                    operationId,
                    input: review.input,
                    confirmationGrant: grant,
                    idempotencyKey: (0, node_crypto_1.randomUUID)(),
                }, operationMediation.issueInvocation(view, 'UI')));
            };
            const onHand = async () => {
                const all = await world.list(`${agent_world_js_1.NS}:query.posted_stock_balance_list`);
                return all.reduce((sum, { values }) => sum +
                    Number(values[`${agent_world_js_1.NS}:field.posted_stock_balance_posted_quantity`]), 0);
            };
            const start = await onHand();
            // Day one, no stages: a slip is prepared and waits.
            const early = await make();
            await take(early);
            strict_1.default.equal((await waiting()).length, 1);
            // Stages go live. The same order starts in the first of them.
            await ship(stages);
            await move('agree', early);
            strict_1.default.match(await outcome(move('reopen', early)), /slip|wait/iu, 'an order went back while its slip waits');
            await confirm();
            strict_1.default.equal(start - (await onHand()), 2, 'two pieces, once');
            strict_1.default.notEqual(await outcome(take(early)), 'done');
            strict_1.default.equal(await outcome(move('reopen', early)), 'done');
            // Rolled back: no stages, and nothing is owed or taken again.
            const second = await make();
            await take(second);
            strict_1.default.equal((await opened.service.rollback()).status, 'rolledBack');
            strict_1.default.notEqual(await outcome(take(early)), 'done');
            await confirm();
            strict_1.default.equal(start - (await onHand()), 4);
            // And made again: both orders stand where they stood.
            await ship(stages);
            strict_1.default.notEqual(await outcome(take(early)), 'done');
            strict_1.default.notEqual(await outcome(take(second)), 'done');
            strict_1.default.equal(await outcome(move('agree', second)), 'done');
            strict_1.default.equal(await outcome(move('reopen', second)), 'done');
            strict_1.default.equal(await slips(), 2);
            strict_1.default.equal(start - (await onHand()), 4);
        }
        finally {
            await opened.close();
            await app.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
