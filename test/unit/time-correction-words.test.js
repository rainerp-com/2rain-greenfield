"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * CLOCK-CLOSED-1, pure: whether a record can be approved again, what the
 * review of a correction says where it cannot, and the words where no clock
 * starts because the work is over.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const time_clock_js_1 = require("../../apps/web/src/time-clock.js");
const time_words_js_1 = require("../../packages/runtime/src/time-words.js");
const clock_stages_js_1 = require("../../packages/canonical-model/src/clock-stages.js");
const time_billing_fixture_js_1 = require("../helpers/time-billing-fixture.js");
const SLIP = `${time_billing_fixture_js_1.JOB}_lines_stock_slip`;
const TYPE = 'app:entity.job';
const move = (from, to, cancels = false) => ({
    lifecycle: 'active',
    effect: {
        kind: 'transitionStateEffect',
        entity: { targetId: TYPE },
        stateFieldId: 'app:field.stage',
        fromStateId: from,
        toStateId: to,
        ...(cancels && { cancels }),
    },
});
const JOB = [
    move('draft', 'open'),
    move('open', 'approved'),
    move('approved', 'closed'),
    move('open', 'cancelled', true),
];
const again = (stage, approved, more = []) => (0, clock_stages_js_1.approvableAgain)([...JOB, ...more], TYPE, stage, approved);
(0, node_test_1.default)('a record is approved again only if actions lead out of the approved stages and back in', () => {
    const both = ['approved', 'closed'];
    strict_1.default.equal(again('open', both), true, 'not approved yet');
    strict_1.default.equal(again('closed', both), false, 'a last stage');
    strict_1.default.equal(again('approved', both), false, 'only another approved stage');
    strict_1.default.equal(again('cancelled', both), false);
    strict_1.default.equal((0, clock_stages_js_1.approvableAgain)(JOB, TYPE, null, both), true, 'a stage nobody may read is said to be a last one');
    strict_1.default.equal(again('closed', both, [move('closed', 'open')]), true);
    // By way of another stage; a loop with no approval in it ends.
    strict_1.default.equal(again('closed', both, [move('closed', 'draft'), move('open', 'draft')]), true);
    strict_1.default.equal(again('closed', both, [move('closed', 'kept'), move('kept', 'closed')]), true);
    strict_1.default.equal(again('closed', ['approved'], [move('closed', 'kept')]), false);
});
(0, node_test_1.default)('the review says before the yes that nothing bills it, and the way out', () => {
    const about = { typeLabel: 'Job', stage: 'Closed, so it is finished now' };
    const said = (approval, act) => (0, time_words_js_1.correctionNotes)({ ...about, approval, day: false }, act).join(' ');
    strict_1.default.match(said('never', 'correct'), /This Job cannot be approved again, so no button bills the corrected time, and nothing will remind you of it\. Settle it by hand\. Bill what an issued invoice does not hold yet: type an invoice for the customer\. Credit what an issued invoice holds too much\./u);
    strict_1.default.match(said('never', 'add'), /no button bills the added time, and nothing will remind you of it\. Bill it by hand/u);
    for (const act of ['correct', 'add']) {
        strict_1.default.doesNotMatch(said('never', act), /next bill|approved again\.$/u);
        strict_1.default.match(said('again', act), /only once it is approved again\./u);
        strict_1.default.doesNotMatch(said(null, act), /approved|by hand/u);
    }
    strict_1.default.doesNotMatch(said('never', 'remove'), /cannot be approved/u);
});
const marks = (roles) => [
    {
        list: {
            columns: [
                {
                    statusRoles: Object.entries(roles).map(([value, role]) => ({
                        value,
                        role,
                    })),
                },
            ],
        },
    },
];
const over = (operations, roles = {}, first) => (0, clock_stages_js_1.overStagesOf)(operations, marks(roles), TYPE, first ? () => first : undefined)
    ?.stateIds;
(0, node_test_1.default)('the work is over only where the owner said so: marked as Success, or cancelled', () => {
    strict_1.default.deepEqual(over(JOB, { closed: 'success' }), ['closed', 'cancelled']);
    strict_1.default.deepEqual(over(JOB), ['cancelled'], 'an end without a mark');
    strict_1.default.deepEqual(over([...JOB, move('closed', 'open')], { closed: 'success' }), ['cancelled'], 'one that can be opened again');
    strict_1.default.equal(over([]), undefined, 'a type without stages');
});
(0, node_test_1.default)('a type marked in part: a neutral last stage and one that needs attention take time', () => {
    // New, In repair, Ready for pick-up: 0:30 at Ready is clocked, 32.00 at 64.00.
    const repair = [
        move('new', 'inRepair'),
        move('inRepair', 'ready'),
        move('new', 'cancelled', true),
    ];
    const some = { inRepair: 'inProgress', cancelled: 'blocked' };
    strict_1.default.deepEqual(over(repair, some), ['cancelled'], 'over is guessed from the shape of the design');
    strict_1.default.deepEqual(over(repair, { ...some, ready: 'attention' }), [
        'cancelled',
    ]);
    strict_1.default.deepEqual(over(repair, { ...some, ready: 'success' }), [
        'ready',
        'cancelled',
    ]);
});
(0, node_test_1.default)('the first stage is never over, though an action cancels by going back to it', () => {
    const back = [
        move('new', 'scheduled'),
        move('scheduled', 'new', true),
        move('scheduled', 'gone', true),
        move('gone', 'scheduled'),
    ];
    strict_1.default.deepEqual(over(back, {}, 'new'), ['gone'], 'no new job takes time');
    // Where the first is not known, a stage that leads on needs its mark too.
    strict_1.default.equal(over(back), undefined);
    strict_1.default.deepEqual(over(back, { gone: 'blocked' }), ['gone']);
});
(0, node_test_1.default)('a move that only an engine makes leads on as an action does', () => {
    // A slip leaves Ready by Post alone, which is no action of its own.
    const { authored } = (0, time_billing_fixture_js_1.timeBillingAuthored)(time_billing_fixture_js_1.BEFORE_BUTTONS, []);
    const operations = authored.operations.map((one) => ({
        lifecycle: 'active',
        ...one,
    }));
    const stage = (name) => `northstar.app:state.${SLIP}_${name}`;
    const found = (0, clock_stages_js_1.overStagesOf)(operations, marks({ [stage('ready')]: 'success', [stage('taken')]: 'success' }), `northstar.app:entity.${SLIP}`);
    strict_1.default.deepEqual(found?.stateIds, [stage('taken')]);
});
(0, node_test_1.default)('where no clock starts, the way on is a new record, never another one', () => {
    strict_1.default.equal((0, time_clock_js_1.clockOverSentence)({
        typeLabel: 'Task',
        recordLabel: 'Job',
        stage: 'Closed',
        leadsOn: false,
    }), 'The Job of this Task is Closed: the work on it is over, so no clock can start here. No action leads on from Closed, so make a new Job for more work. Clocking out is always possible.');
});
