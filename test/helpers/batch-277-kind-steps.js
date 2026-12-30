"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.keptElsewhere = exports.LOST_WITHOUT_STOCK = exports.LOST_AND_MOVED = exports.exchangeAsks = exports.SIZE = void 0;
/**
 * BATCH-277: KIND-COUNT-1 beside its neighbours, on the order whose lines each
 * book a machine. Drafts only, by the functions of Customize's forms. Machines
 * and yards are test cases only (rule 17).
 */
const node_crypto_1 = require("node:crypto");
const index_js_1 = require("../../packages/customization/src/index.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const billing_drafts_world_js_1 = require("./billing-drafts-world.js");
const kind_count_steps_js_1 = require("./kind-count-steps.js");
const lost_of_several_steps_js_1 = require("./lost-of-several-steps.js");
const proof_world_js_1 = require("./proof-world.js");
const several_units_steps_js_1 = require("./several-units-steps.js");
const three_in_one_setup_js_1 = require("./three-in-one-setup.js");
const named = { label: 'Name', type: 'text', required: true };
exports.SIZE = 'custom_sizes';
/** EXCHANGE-ASKS-1: only one of the same size, and with a reason. */
const exchangeAsks = (short) => [
    ...(0, kind_count_steps_js_1.KIND_STEPS)(short),
    {
        name: 'Each machine is of a size',
        draft: () => (0, three_in_one_setup_js_1.set)([
            (0, three_in_one_setup_js_1.recordType)('Sizes', [named]),
            (0, three_in_one_setup_js_1.link)((0, three_in_one_setup_js_1.entity)(several_units_steps_js_1.PUMP), 'Size', (0, three_in_one_setup_js_1.entity)(exports.SIZE), false),
        ]),
    },
    {
        name: 'An exchange takes one of the same size, and says why',
        draft: (authored) => (0, index_js_1.draftSlotExchange)((0, index_js_1.slotExchangeTargets)(authored), {
            action: 'allowExchange',
            slotId: several_units_steps_js_1.SLOT,
            sameLink: (0, three_in_one_setup_js_1.relation)(`${several_units_steps_js_1.PUMP}_size`),
            askReason: true,
        }),
    },
];
exports.exchangeAsks = exchangeAsks;
/** LOST-UNIT-2 and MOVE-IN-BOOKS-1: one can be lost, and be kept elsewhere. */
const keptLater = {
    name: 'Where a machine is kept may be changed later',
    draft: (authored) => (0, index_js_1.draftSlotStock)((0, index_js_1.slotStockTargets)(authored), {
        action: 'linkStock',
        slotId: several_units_steps_js_1.SLOT,
        item: (0, three_in_one_setup_js_1.relation)(`${several_units_steps_js_1.PUMP}_stock_item`),
        location: (0, three_in_one_setup_js_1.relation)(`${several_units_steps_js_1.PUMP}_kept_at`),
        outLocation: (0, three_in_one_setup_js_1.relation)(`${several_units_steps_js_1.PUMP}_out_at`),
        placeChanges: true,
    })[0],
};
exports.LOST_AND_MOVED = [
    ...lost_of_several_steps_js_1.LOST_OF_SEVERAL.flatMap((step) => /move the pump in stock$/u.test(step.name) ? [step, keptLater] : [step]),
    { name: 'Kinds', draft: () => (0, three_in_one_setup_js_1.recordType)('Kinds', [named]) },
    (0, kind_count_steps_js_1.askByKind)('stop', false),
];
/** The same where nothing is stock: a hand-over and a loss move no goods, and
 * no line of what is lost stands on the order. */
exports.LOST_WITHOUT_STOCK = exports.LOST_AND_MOVED.filter((step) => !/in stock$|[Ll]osses|from stock|: Issue$|changed later/u.test(step.name));
/** "Change place" on a machine's own page, which names its company. */
const keptElsewhere = async (w, pump, target) => (0, billing_drafts_world_js_1.outcome)(w.app.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, async (view) => {
    const { operationGateway, operationMediation } = w.app.runtime;
    const operationId = `${proof_world_js_1.N}operation.${several_units_steps_js_1.PUMP}_kept_at_change_place`;
    const input = { ...(await w.onRecord(several_units_steps_js_1.PUMP, pump)), target };
    return operationGateway.invoke(view, {
        schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
        operationId,
        input,
        idempotencyKey: (0, node_crypto_1.randomUUID)(),
        confirmationGrant: operationMediation.issueConfirmationGrant(view, operationId, input),
    }, operationMediation.issueInvocation(view, 'UI', agent_world_js_1.COMPANY));
}));
exports.keptElsewhere = keptElsewhere;
