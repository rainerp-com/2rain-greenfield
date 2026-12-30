"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * SELL-HOME-1, without a database: the rule "only while nothing has it" as the
 * form, the assistant, the approver and an older program see it, and which slip
 * a move that takes a thing away, or brings it back, asks for.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const customize_screen_js_1 = require("../../apps/web/src/customize-screen.js");
const document_posting_engines_js_1 = require("../../packages/canonical-model/src/document-posting-engines.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const move_condition_js_1 = require("../../packages/canonical-model/src/move-condition.js");
const stock_beside_move_js_1 = require("../../packages/canonical-model/src/stock-beside-move.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const guard_move_js_1 = require("../../packages/customization/src/guard-move.js");
const staff_review_kinds_js_1 = require("../../packages/postgres-provider/src/staff-review-kinds.js");
const last_function_text_js_1 = require("../helpers/last-function-text.js");
const proof_hire_stock_steps_js_1 = require("../helpers/proof-hire-stock-steps.js");
const proof_names_js_1 = require("../helpers/proof-names.js");
const sell_home_steps_js_1 = require("../helpers/sell-home-steps.js");
const three_in_one_setup_js_1 = require("../helpers/three-in-one-setup.js");
const { authored } = (0, three_in_one_setup_js_1.composeSteps)(sell_home_steps_js_1.SELL_STEPS);
const targets = (0, index_js_2.customizationTargets)((0, index_js_1.normalizeApplicationPackage)(structuredClone(authored)));
const apply = (from, ...patches) => (0, index_js_2.applyCustomizationPatches)(from, patches);
const made = (from, ...patches) => {
    const done = apply(from, ...patches);
    strict_1.default.equal(done.status, 'applied', JSON.stringify(done).slice(0, 400));
    return done.authored;
};
const refused = (...patches) => {
    const done = apply(authored, ...patches);
    strict_1.default.equal(done.status, 'refused', JSON.stringify(done).slice(0, 200));
    return done.message;
};
const conditionsOf = (of, action) => of.stateMachines
    .find((machine) => machine.entity.targetId === (0, proof_names_js_1.entity)(proof_hire_stock_steps_js_1.PUMP))
    .transitions.find(({ label }) => label === action).conditions;
const booked = (action, otherwise) => ({
    kind: 'guardMove',
    entity: (0, proof_names_js_1.entity)(proof_hire_stock_steps_js_1.PUMP),
    action,
    requires: { kind: 'notBooked' },
    ...(otherwise && { otherwise }),
});
const floor = (of) => Math.max(0, ...(0, document_posting_engines_js_1.postingOperationReaderFloors)(of));
const lines = (from, to) => (0, guard_move_js_1.moveConditionLines)(from, to).join('\n');
(0, node_test_1.default)('the rule stands on every action into the stage and raises the reader; the older rule keeps its bytes', () => {
    const sold = made(authored, (0, sell_home_steps_js_1.free)('Sell', 'sale'));
    const condition = {
        kind: 'notBooked',
        nobodyHas: true,
        stockLeaves: 'sale',
        otherwise: 'refuse',
    };
    for (const action of ['Sell', 'Sell from check', 'Sell from repair'])
        strict_1.default.deepEqual(conditionsOf(sold, action), [condition]);
    strict_1.default.equal(conditionsOf(sold, 'Take the sale back'), undefined);
    strict_1.default.ok(floor(sold) >= move_condition_js_1.NOBODY_HAS_OPERATION_READER);
    const older = made(authored, booked('Sell'));
    strict_1.default.deepEqual(conditionsOf(older, 'Sell'), [
        { kind: 'notBooked', otherwise: 'refuse' },
    ]);
    strict_1.default.ok(floor(older) < move_condition_js_1.NOBODY_HAS_OPERATION_READER);
});
(0, node_test_1.default)('the wider rule takes the place of the older one, and never makes a refusal a warning', () => {
    const both = made(authored, booked('Sell'), (0, sell_home_steps_js_1.free)('Sell', 'sale'));
    strict_1.default.equal(conditionsOf(both, 'Sell').length, 1);
    strict_1.default.equal(conditionsOf(both, 'Sell')[0].nobodyHas, true);
    strict_1.default.match(refused(booked('Sell'), (0, sell_home_steps_js_1.free)('Sell', 'sale', 'warn')), /already looks at this/u);
    strict_1.default.match(refused((0, sell_home_steps_js_1.free)('Sell'), booked('Sell')), /already looks at this/u);
});
(0, node_test_1.default)('it is offered only where it means something', () => {
    strict_1.default.match(refused((0, sell_home_steps_js_1.free)('Delivered', undefined, undefined, proof_hire_stock_steps_js_1.JOB)), /No record books a Delivery jobs/u);
    strict_1.default.match(refused({
        ...booked('Sell'),
        requires: { kind: 'notBooked', stockLeaves: 'sale' },
    }), /only for an action that waits until nothing has it/u);
    // Without the link to stock nothing is said of stock, and no slip is taken.
    const bare = structuredClone(authored);
    bare.operations = bare.operations.filter((operation) => operation.documentPosting?.effect !== 'transfer');
    const noStock = apply(bare, (0, sell_home_steps_js_1.free)('Sell', 'sale'));
    strict_1.default.equal(noStock.status, 'refused');
    strict_1.default.match(JSON.stringify(noStock), /is not stock here/u);
    strict_1.default.doesNotMatch(lines(bare, made(bare, (0, sell_home_steps_js_1.free)('Sell'))), /stock/u);
});
(0, node_test_1.default)('the form, the assistant and the approver say the same change', async () => {
    const target = targets.guardMoves.find((t) => t.entityId === (0, proof_names_js_1.entity)(proof_hire_stock_steps_js_1.PUMP));
    strict_1.default.equal(target.stocked, true);
    strict_1.default.deepEqual((0, customize_screen_js_1.notBookedRequirement)({
        notBooked: 'yes',
        nobodyHas: 'yes',
        stockLeaves: 'adjustment',
    }), (0, sell_home_steps_js_1.free)('Scrap', 'adjustment').requires);
    strict_1.default.deepEqual((0, customize_screen_js_1.notBookedRequirement)({ notBooked: 'yes', stockLeaves: '' }), { kind: 'notBooked' });
    const action = target.moves.find(({ label }) => label === 'Scrap');
    const asked = async (more) => {
        const answers = [
            {
                name: index_js_2.CHOOSE_CUSTOMIZATION_KINDS_TOOL,
                input: { kinds: ['guardMove'] },
            },
            {
                name: index_js_2.DRAFT_CUSTOMIZATION_TOOL,
                input: {
                    kind: 'guardMove',
                    entity: (0, proof_names_js_1.entity)(proof_hire_stock_steps_js_1.PUMP),
                    action: action.operationId,
                    ...more,
                },
            },
        ];
        let turn = 0;
        const proposal = await (0, index_js_2.draftPatchFromRequest)({
            modelId: 'sell-home-scripted',
            next: () => {
                const answer = answers[turn++];
                return Promise.resolve({
                    text: answer ? '' : 'no tool',
                    toolCalls: answer ? [{ id: `c${String(turn)}`, ...answer }] : [],
                });
            },
        }, 'A pump is written off only while nothing has it', targets);
        return proposal.patch;
    };
    strict_1.default.deepEqual(await asked({
        notBooked: true,
        nobodyHas: true,
        stockLeaves: 'adjustment',
    }), (0, sell_home_steps_js_1.free)('Scrap', 'adjustment'));
    strict_1.default.equal(await asked({ notBooked: true, stockLeaves: 'sale' }), undefined);
    // The page's own form: the box, the slip, and what they send.
    const drafts = [];
    const screen = (submission) => (0, customize_screen_js_1.renderCustomizeScreen)({
        status: () => Promise.resolve({
            rollbackAvailable: false,
            activeChain: [],
            activeFence: 2,
            upgrades: [],
            upgradeRefusal: null,
            activeReleaseId: 'r',
            activeReleaseRoot: 'a'.repeat(64),
            patches: [],
        }),
        targets: () => Promise.resolve(targets),
        draft: (patch) => {
            drafts.push(patch);
            return Promise.resolve({ status: 'refused', message: 'stop here' });
        },
    }, '/?customize', submission);
    const { html } = await screen();
    strict_1.default.match(html, /name="nobodyHas" value="yes"/u);
    strict_1.default.match(html, /<option value="adjustment">A stock adjustment</u);
    await screen({
        action: 'draft',
        kind: 'guardMove',
        entityId: (0, proof_names_js_1.entity)(proof_hire_stock_steps_js_1.PUMP),
        operationId: action.operationId,
        notBooked: 'yes',
        nobodyHas: 'yes',
        stockLeaves: 'adjustment',
        otherwise: 'refuse',
    });
    strict_1.default.deepEqual(drafts, [(0, sell_home_steps_js_1.free)('Scrap', 'adjustment')]);
    const said = lines(authored, made(authored, (0, sell_home_steps_js_1.free)('Scrap', 'adjustment')));
    strict_1.default.match(said, /^Write off, Scrap, Scrap from check and Scrap from repair on Pumps is refused while a Pumps is booked/u);
    strict_1.default.match(said, /or anything else has it\. Each is named with its day/u);
    strict_1.default.match(said, /takes nothing out of stock\. .*which slip does: a stock adjustment\./u);
    // What counts as having it, and what does not, with the reason.
    strict_1.default.match(said, /these count as having a Pumps: .*“Start check” on Checks; “Take the pump in” on Repairs/u);
    strict_1.default.match(said, /a Repairs record that “Damaged” opens/u);
    strict_1.default.match(said, /These do not count: “Look at it” on Deals, because neither “Available” nor “Small remark” stops bookings\./u);
    strict_1.default.equal(target.holders, (0, guard_move_js_1.holdersSentence)(authored, (0, proof_names_js_1.entity)(proof_hire_stock_steps_js_1.PUMP)));
    // Nothing that takes one: only bookings are looked at, and that is said.
    strict_1.default.match((0, guard_move_js_1.holdersSentence)({ ...authored, stateMachines: [] }, (0, proof_names_js_1.entity)(proof_hire_stock_steps_js_1.PUMP)), /^Only bookings are looked at: /u);
    strict_1.default.doesNotMatch(said, /can still be booked/u);
    // Before "Sold" stops bookings the approver reads that it does not.
    const before = (0, three_in_one_setup_js_1.composeSteps)(sell_home_steps_js_1.SELL_STEPS.slice(0, -1)).authored;
    strict_1.default.match(lines(before, made(before, (0, sell_home_steps_js_1.free)('Sell', 'sale'))), /A Pumps in “Sold” can still be booked: that stage does not stop bookings\./u);
});
(0, node_test_1.default)('which slip: only from the rule, whatever the stages are called or marked', () => {
    const effect = (from, to, conditions) => ({
        lifecycle: 'active',
        effect: {
            kind: 'transitionStateEffect',
            entity: { targetId: 'a:entity.unit' },
            stateFieldId: 'a:state.unit',
            fromStateId: from,
            toStateId: to,
            ...(conditions && { conditions }),
        },
    });
    const rule = (stockLeaves) => ({
        kind: 'notBooked',
        nobodyHas: true,
        ...(stockLeaves && { stockLeaves }),
    });
    const stock = {
        lifecycle: 'active',
        documentPosting: {
            effect: 'transfer',
            header: { entity: 'a:entity.unit' },
            roles: { item: 'a:relation.item', location: 'a:relation.place' },
        },
    };
    const sell = effect('free', 'sold', [rule('sale')]);
    const lose = effect('free', 'sold', [rule('adjustment')]);
    const plain = effect('free', 'gone');
    const back = effect('sold', 'free');
    const found = effect('gone', 'free');
    const says = (move, ...operations) => {
        const one = (0, stock_beside_move_js_1.stockBesideMove)(operations, move.effect);
        return one && [one.way, one.by];
    };
    strict_1.default.deepEqual(says(sell, stock, sell, back), ['leaves', 'sale']);
    strict_1.default.deepEqual(says(back, stock, sell, back), ['after', 'sale']);
    // Not said, as for a unit that only goes to repair: nothing is told.
    const unsaid = effect('free', 'repair', [rule()]);
    strict_1.default.equal(says(unsaid, stock, unsaid), null);
    // Two ways into one stage: the program does not choose.
    strict_1.default.deepEqual(says(back, stock, sell, lose, back), ['after', null]);
    strict_1.default.equal(says(plain, stock, sell, plain), null);
    strict_1.default.equal(says(found, stock, sell, plain, found), null);
    strict_1.default.equal(says(sell, sell, back), null, 'a type that is no stock');
    strict_1.default.equal(says(back, stock, { ...sell, lifecycle: 'retired' }, back), null);
    strict_1.default.equal((0, stock_beside_move_js_1.stockBesideMoveWords)({ way: 'leaves', by: null }, 'P-1', 'Sell', null, null), 'P-1 is also stock. “Sell” takes nothing out of stock. If no slip of any kind has taken this one out yet, make a slip (that of the sale, or else a stock adjustment of -1). If one has, do not make a second.');
});
(0, node_test_1.default)('a step onward from Sold reverses nothing by itself, and a second kind of slip is never asked for', () => {
    // Collected after a sale: the slip stays, unless the thing itself is back.
    strict_1.default.equal((0, stock_beside_move_js_1.stockBesideMoveWords)({ way: 'after', by: 'sale' }, 'P-1', 'Collected', null, null), 'P-1 is also stock. “Collected” changes no stock. Only if the thing itself comes back with this, and a slip took it out, reverse that slip. If it stays away, leave the stock as it is.');
    // Written off after a sale: the slip of the sale counts too.
    strict_1.default.match((0, stock_beside_move_js_1.stockBesideMoveWords)({ way: 'leaves', by: 'adjustment' }, 'P-1', 'Write off', null, null), /If no slip of any kind has taken this one out yet, make a stock adjustment of -1\. If one has, do not make a second\.$/u);
});
(0, node_test_1.default)('closed in the real sign-in, in the worker and in the database', () => {
    const opened = (0, staff_review_kinds_js_1.openedKinds)(['guardMove']);
    strict_1.default.equal((0, staff_review_kinds_js_1.everyKindOpened)(booked('Sell'), opened), true);
    strict_1.default.equal((0, staff_review_kinds_js_1.everyKindOpened)((0, sell_home_steps_js_1.free)('Sell'), opened), false);
    const sql = (0, last_function_text_js_1.lastFunctionText)('north_star_internal.staff_member_closed_part');
    for (const part of ['nobodyHas', 'stockLeaves'])
        strict_1.default.ok(sql.includes(`('guardMove','$.**.${part}')`), part);
});
(0, node_test_1.default)('the two rules of the proof compose on one design', () => {
    const both = (0, three_in_one_setup_js_1.composeSteps)([...sell_home_steps_js_1.SELL_STEPS, ...sell_home_steps_js_1.RULES]).authored;
    strict_1.default.deepEqual(['Sell', 'Write off'].map((action) => conditionsOf(both, action)[0].stockLeaves), ['sale', 'adjustment']);
});
