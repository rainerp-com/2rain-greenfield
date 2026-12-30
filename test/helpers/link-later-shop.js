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
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.MAY_CHANGE = exports.CHAIN_STEPS = exports.ROUND_STEPS = exports.CREDIT_STEPS = exports.SHOP_STEPS = exports.SHARED = exports.CHAINS = exports.WORK = exports.UNITS = exports.SHOPS = exports.PEOPLE = exports.REPAIRS = exports.relation = exports.PARTS = exports.ORDERS = exports.LINES = exports.field = exports.entity = exports.changeSet = exports.BUYS = exports.BUY_LINES = void 0;
exports.openLinkLaterShop = openLinkLaterShop;
/**
 * LINK-SET-LATER S3: two trades in two companies. A distributor's order whose
 * lines are priced from the lists of its customer, whose delivery charge and
 * salesperson start from him; a repair shop's work order, which must name a
 * customer, and its units, which may get a home shop later. Test words only
 * (rule 17); every name and amount is invented.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_fs_1 = require("node:fs");
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
const apply_js_1 = require("../../packages/customization/src/apply.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const application_before_stock_count_workflow_js_1 = require("./application-before-stock-count-workflow.js");
const line_prices_fixture_js_1 = require("./line-prices-fixture.js");
Object.defineProperty(exports, "BUY_LINES", { enumerable: true, get: function () { return line_prices_fixture_js_1.BUY_LINES; } });
Object.defineProperty(exports, "BUYS", { enumerable: true, get: function () { return line_prices_fixture_js_1.BUYS; } });
Object.defineProperty(exports, "changeSet", { enumerable: true, get: function () { return line_prices_fixture_js_1.changeSet; } });
Object.defineProperty(exports, "entity", { enumerable: true, get: function () { return line_prices_fixture_js_1.entity; } });
Object.defineProperty(exports, "field", { enumerable: true, get: function () { return line_prices_fixture_js_1.field; } });
Object.defineProperty(exports, "LINES", { enumerable: true, get: function () { return line_prices_fixture_js_1.LINES; } });
Object.defineProperty(exports, "ORDERS", { enumerable: true, get: function () { return line_prices_fixture_js_1.ORDERS; } });
Object.defineProperty(exports, "PARTS", { enumerable: true, get: function () { return line_prices_fixture_js_1.PARTS; } });
Object.defineProperty(exports, "relation", { enumerable: true, get: function () { return line_prices_fixture_js_1.relation; } });
Object.defineProperty(exports, "REPAIRS", { enumerable: true, get: function () { return line_prices_fixture_js_1.REPAIRS; } });
const line_prices_world_js_1 = require("./line-prices-world.js");
const link_later_change_js_1 = require("./link-later-change.js");
const link_later_world_js_1 = require("./link-later-world.js");
const follow = __importStar(require("./record-follows-fixture.js"));
const starting_values_world_js_1 = require("./starting-values-world.js");
const three_in_one_setup_js_1 = require("./three-in-one-setup.js");
const time_clock_world_js_1 = require("./time-clock-world.js");
const N = 'northstar.app:';
exports.PEOPLE = 'custom_people';
exports.SHOPS = 'custom_shops';
exports.UNITS = 'custom_units';
exports.WORK = 'custom_work_orders';
exports.CHAINS = 'custom_chains';
exports.SHARED = ['party', 'item', exports.PEOPLE, exports.CHAINS, 'legal_entity'];
const CHARGE = (0, line_prices_fixture_js_1.field)('custom_party_delivery_charge');
const step = (name, patch) => ({
    name,
    draft: () => patch,
});
const type = (label, companyOwnership = 'entityOwned') => ({
    kind: 'addRecordType',
    label,
    companyOwnership,
    fields: [{ label: 'Name', type: 'text', required: true }],
});
const link = (of, to, label, required = false) => ({
    kind: 'addLink',
    entity: (0, line_prices_fixture_js_1.entity)(of),
    target: (0, line_prices_fixture_js_1.entity)(to),
    label,
    required,
});
const starts = (of, id, from) => ({
    kind: 'declareStartingValue',
    entity: (0, line_prices_fixture_js_1.entity)(of),
    fieldId: id,
    from,
});
const ofCustomer = (0, line_prices_fixture_js_1.relation)(`${line_prices_fixture_js_1.ORDERS}_customer`);
/** Everything but the choice that a link may change. */
const shopSteps = (salesperson) => [
    ...line_prices_fixture_js_1.PRICE_SETUP,
    step('What a customer brings along', (0, line_prices_fixture_js_1.changeSet)([
        {
            kind: 'addField',
            entity: (0, line_prices_fixture_js_1.entity)('party'),
            field: (0, line_prices_fixture_js_1.cad)('Delivery charge'),
        },
        {
            kind: 'addField',
            entity: (0, line_prices_fixture_js_1.entity)('party'),
            field: { label: 'Access note', type: 'text' },
        },
    ])),
    step('People, shops, units and work orders', (0, line_prices_fixture_js_1.changeSet)([
        type('People', 'tenantShared'),
        type('Shops'),
        type('Units'),
        type('Work orders'),
        link('party', exports.PEOPLE, 'Salesperson'),
        link(line_prices_fixture_js_1.ORDERS, exports.PEOPLE, 'Salesperson'),
        link(exports.UNITS, exports.SHOPS, 'Home shop'),
        link(exports.WORK, 'party', 'Customer', true),
        link(exports.WORK, exports.PEOPLE, 'Mechanic'),
        { kind: 'addField', entity: (0, line_prices_fixture_js_1.entity)(line_prices_fixture_js_1.ORDERS), field: (0, line_prices_fixture_js_1.cad)('Delivery') },
        {
            kind: 'addField',
            entity: (0, line_prices_fixture_js_1.entity)(line_prices_fixture_js_1.LINES),
            field: { label: 'Gate note', type: 'text' },
        },
    ])),
    ...line_prices_fixture_js_1.PRICE_RULES.slice(0, 2),
    step('What starts from the customer', (0, line_prices_fixture_js_1.changeSet)([
        starts(line_prices_fixture_js_1.ORDERS, (0, line_prices_fixture_js_1.field)(`${line_prices_fixture_js_1.ORDERS}_delivery`), `${ofCustomer} ${CHARGE}`),
        {
            ...starts(line_prices_fixture_js_1.ORDERS, (0, line_prices_fixture_js_1.relation)(`${line_prices_fixture_js_1.ORDERS}_salesperson`), `${ofCustomer} ${(0, line_prices_fixture_js_1.relation)('custom_party_salesperson')}`),
            ...salesperson,
        },
        starts(line_prices_fixture_js_1.LINES, (0, line_prices_fixture_js_1.field)(`${line_prices_fixture_js_1.LINES}_gate_note`), `${(0, line_prices_fixture_js_1.relation)(`${line_prices_fixture_js_1.LINES}_parent`)} ${ofCustomer} ${(0, line_prices_fixture_js_1.field)('custom_party_access_note')}`),
    ])),
];
exports.SHOP_STEPS = shopSteps({});
/** The same trade, where the salesperson is a person's own choice, only
 * suggested, and agreed orders count against the customer's limit. */
exports.CREDIT_STEPS = [
    ...shopSteps({ suggest: 'yes' }),
    step('An order is a draft, then open', {
        kind: 'declareLifecycle',
        entity: (0, line_prices_fixture_js_1.entity)(line_prices_fixture_js_1.ORDERS),
        initial: 'Draft',
        states: [{ label: 'Draft' }, { label: 'Open' }, { label: 'Done' }],
        transitions: [
            { label: 'Open', from: 'Draft', to: 'Open' },
            { label: 'Finish', from: 'Open', to: 'Done' },
        ],
    }),
    step('An open order may still be edited', {
        kind: 'extendLifecycle',
        entity: (0, line_prices_fixture_js_1.entity)(line_prices_fixture_js_1.ORDERS),
        states: [],
        transitions: [],
        editableIn: ['Open'],
    }),
    step('Open orders count against the limit', {
        kind: 'guardMove',
        entity: (0, line_prices_fixture_js_1.entity)(line_prices_fixture_js_1.ORDERS),
        action: 'Open',
        requires: {
            kind: 'creditLimit',
            customer: ofCustomer,
            limit: (0, line_prices_fixture_js_1.field)('party_credit_limit'),
            amount: {
                field: (0, line_prices_fixture_js_1.field)(`${line_prices_fixture_js_1.LINES}_amount`),
                lines: (0, line_prices_fixture_js_1.relation)(`${line_prices_fixture_js_1.LINES}_parent`),
            },
            agreed: ['Open'],
        },
    }),
];
/** A unit is checked on the day of its shop's round: a check follows it. */
exports.ROUND_STEPS = [
    ...exports.CREDIT_STEPS,
    step('Rounds and checks', (0, line_prices_fixture_js_1.changeSet)([
        {
            kind: 'addField',
            entity: (0, line_prices_fixture_js_1.entity)(exports.SHOPS),
            field: { label: 'Round on', type: 'date' },
        },
        {
            kind: 'addField',
            entity: (0, line_prices_fixture_js_1.entity)(exports.UNITS),
            field: { label: 'Checked on', type: 'date' },
        },
        follow.type('Check', [follow.date('On')]),
        follow.link('check', 'Unit', 'units'),
        follow.planned('check'),
    ])),
    step('The day starts from the shop', starts(exports.UNITS, (0, line_prices_fixture_js_1.field)(`${exports.UNITS}_checked_on`), `${(0, line_prices_fixture_js_1.relation)(`${exports.UNITS}_home_shop`)} ${(0, line_prices_fixture_js_1.field)(`${exports.SHOPS}_round_on`)}`)),
    step('Plan check', follow.button('Plan check', 'units', 'check', ['units_checked_on', 'check_on'], {}, 'unit')),
    step('A check follows the unit', {
        kind: 'declareFollower',
        entity: (0, line_prices_fixture_js_1.entity)(exports.UNITS),
        madeBy: follow.generate('units', 'check'),
        dateFrom: (0, line_prices_fixture_js_1.field)(`${exports.UNITS}_checked_on`),
        dateTo: (0, line_prices_fixture_js_1.field)('custom_check_on'),
        callOff: [follow.act('check', 'call_off')],
    }),
];
/**
 * The repair shop: a repair has a customer, and "Prices as", the chain he
 * belongs to, which starts from him and which its parts are priced for. Open
 * repairs count against the customer's limit.
 */
exports.CHAIN_STEPS = [
    ...line_prices_fixture_js_1.PRICE_SETUP,
    step('A note on a customer', {
        kind: 'addField',
        entity: (0, line_prices_fixture_js_1.entity)('party'),
        field: { label: 'Access note', type: 'text' },
    }),
    step('Whose prices', (0, line_prices_fixture_js_1.changeSet)([
        type('Chains', 'tenantShared'),
        link(exports.CHAINS, 'party', 'Prices of'),
        link('party', exports.CHAINS, 'Chain'),
        link(line_prices_fixture_js_1.REPAIRS, 'party', 'Prices as'),
    ])),
    step('A repair is planned, then open', {
        kind: 'declareLifecycle',
        entity: (0, line_prices_fixture_js_1.entity)(line_prices_fixture_js_1.REPAIRS),
        initial: 'Planned',
        states: [{ label: 'Planned' }, { label: 'Open' }, { label: 'Done' }],
        transitions: [
            { label: 'Open', from: 'Planned', to: 'Open' },
            { label: 'Finish', from: 'Open', to: 'Done' },
        ],
    }),
    step('An open repair may still be edited', {
        kind: 'extendLifecycle',
        entity: (0, line_prices_fixture_js_1.entity)(line_prices_fixture_js_1.REPAIRS),
        states: [],
        transitions: [],
        editableIn: ['Open'],
    }),
    step('A part starts from the price lists', {
        ...line_prices_fixture_js_1.partPrice,
        whose: (0, line_prices_fixture_js_1.relation)(`${line_prices_fixture_js_1.REPAIRS}_prices_as`),
    }),
    step('What a part comes to', (0, line_prices_fixture_js_1.worksOut)(line_prices_fixture_js_1.PARTS, 'quantity', { savedRecords: 'keep' })),
    step('Whose prices starts from the customer', starts(line_prices_fixture_js_1.REPAIRS, (0, line_prices_fixture_js_1.relation)(`${line_prices_fixture_js_1.REPAIRS}_prices_as`), `${(0, line_prices_fixture_js_1.relation)(`${line_prices_fixture_js_1.REPAIRS}_customer`)} ${(0, line_prices_fixture_js_1.relation)('custom_party_chain')} ${(0, line_prices_fixture_js_1.relation)(`${exports.CHAINS}_prices_of`)}`)),
    step('Open repairs count against the limit', {
        kind: 'guardMove',
        entity: (0, line_prices_fixture_js_1.entity)(line_prices_fixture_js_1.REPAIRS),
        action: 'Open',
        requires: {
            kind: 'creditLimit',
            customer: (0, line_prices_fixture_js_1.relation)(`${line_prices_fixture_js_1.REPAIRS}_customer`),
            limit: (0, line_prices_fixture_js_1.field)('party_credit_limit'),
            amount: {
                field: (0, line_prices_fixture_js_1.field)(`${line_prices_fixture_js_1.PARTS}_amount`),
                lines: (0, line_prices_fixture_js_1.relation)(`${line_prices_fixture_js_1.PARTS}_parent`),
            },
            agreed: ['Open'],
        },
    }),
    step('What is bought is priced by its supplier', line_prices_fixture_js_1.buyPrice),
    step('The links of a repair', (0, link_later_change_js_1.mayChange)(line_prices_fixture_js_1.REPAIRS, ['customer', 'prices_as'])),
    step('Whom it is bought from', (0, link_later_change_js_1.mayChange)(line_prices_fixture_js_1.BUYS, ['supplier'])),
];
exports.MAY_CHANGE = [
    step('The links of an order', (0, link_later_change_js_1.mayChange)(line_prices_fixture_js_1.ORDERS, ['customer', 'salesperson'])),
    step('The home shop of a unit', (0, link_later_change_js_1.mayChange)(exports.UNITS, ['home_shop'])),
    step('Whom a work order is for', (0, link_later_change_js_1.mayChange)(exports.WORK, ['customer'])),
    step('Changes', {
        kind: 'declareChangeHistory',
        entity: (0, line_prices_fixture_js_1.entity)(line_prices_fixture_js_1.ORDERS),
        show: true,
    }),
];
async function openLinkLaterShop(slug, steps = exports.SHOP_STEPS) {
    const { authored } = (0, three_in_one_setup_js_1.composeSteps)(steps === exports.CHAIN_STEPS ? steps : [...steps, ...exports.MAY_CHANGE]);
    authored.package = JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8')).package;
    const release = (0, application_before_stock_count_workflow_js_1.nextPlatformRelease)((0, compiled_release_files_js_1.readCompiledRelease)('apps/web/release/app.compiled'), authored, (0, apply_js_1.customPermissionBindings)(authored));
    const w = await (0, time_clock_world_js_1.timeWorld)(slug, release);
    const { runtime } = w.world;
    const press = async (operation, input, { who = w.ana, company = agent_world_js_1.COMPANY } = {}) => w.run(who.actor, (view) => {
        const operationId = `${N}operation.${operation}`;
        return runtime.operationGateway.invoke(view, {
            schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
            operationId,
            input: input,
            idempotencyKey: (0, node_crypto_1.randomUUID)(),
            confirmationGrant: /_set_|_action_|_archive$/u.test(operation)
                ? runtime.operationMediation.issueConfirmationGrant(view, operationId, input)
                : null,
        }, runtime.operationMediation.issueInvocation(view, 'UI', company));
    });
    const create = async (of, values, links = {}, company = agent_world_js_1.COMPANY) => {
        const recordId = (0, node_crypto_1.randomUUID)();
        const done = await press(`${of}_create`, {
            recordId,
            ...(exports.SHARED.includes(of) ? {} : { legalEntityId: company }),
            values: Object.fromEntries(Object.entries((0, starting_values_world_js_1.typed)(values)).map(([key, value]) => [
                (0, line_prices_fixture_js_1.field)(key.startsWith('custom_') ? key : `${of}_${key}`),
                value,
            ])),
            relations: Object.fromEntries(Object.entries(links).map(([key, id]) => [
                (0, line_prices_fixture_js_1.relation)(key.startsWith('custom_') ? key : `${of}_${key}`),
                id,
            ])),
        }, { company });
        strict_1.default.equal(done.outcome, 'succeeded', JSON.stringify(done));
        return recordId;
    };
    const read = async (of, id, links = []) => (await w.run(w.ana.actor, (view) => runtime.queryGateway.invoke(view, {
        schemaVersion: 'northstar.semantic-query-request/v1',
        queryId: `${N}query.${of}_get`,
        arguments: {
            recordId: id,
            ...(exports.SHARED.includes(of) ? {} : { [(0, time_clock_world_js_1.SCOPE)(of)]: agent_world_js_1.COMPANY }),
            ...(links.length && {
                relationTargets: links.map((one) => (0, line_prices_fixture_js_1.relation)(`${of}_${one}`)),
            }),
        },
    }))).records[0];
    /** The record a link names now. */
    const names = async (of, id, link) => (await read(of, id, [link])).relationLabels?.[(0, line_prices_fixture_js_1.relation)(`${of}_${link}`)]
        ?.recordId ?? null;
    const edit = async (of, id, values) => {
        const done = await press(`${of}_update`, {
            recordId: id,
            expectedRevision: (await read(of, id)).revision,
            patch: Object.fromEntries(Object.entries((0, starting_values_world_js_1.typed)(values)).map(([key, value]) => [
                (0, line_prices_fixture_js_1.field)(`${of}_${key}`),
                value,
            ])),
        });
        strict_1.default.equal(done.outcome, 'succeeded', JSON.stringify(done));
    };
    let parties = 0;
    const party = (name, more = {}, links = {}) => create('party', { number: `K-${String((parties += 1))}`, name, ...more }, links);
    const archive = async (of, id) => {
        const done = await press(`${of}_archive`, {
            recordId: id,
            expectedRevision: (await read(of, id)).revision,
        });
        strict_1.default.equal(done.outcome, 'succeeded', JSON.stringify(done));
    };
    const prices = (0, line_prices_world_js_1.pricesWorld)({
        create,
        edit,
        press: (operation, input) => press(operation, input),
        world: { read },
    });
    /** The lines of the history that this record's page tells. */
    const documents = async (id) => (await w.admin.query(`SELECT action_id AS action FROM platform.trust_business_change_documents
          WHERE record_id=$1 ORDER BY stored_order`, [id])).rows.map(({ action }) => action.split(':operation.')[1]);
    return {
        w,
        press,
        create,
        read,
        names,
        edit,
        party,
        archive,
        prices,
        documents,
        pages: (0, link_later_world_js_1.linkLaterPages)({ run: w.run, gateway: runtime.linkChanges }),
    };
}
