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
// postgres-suite: postgres-229 (estimate 408 s)
/**
 * BOOKING-EDGES-1, round 8. A rent takes a trailer out by its own action, its
 * booking exchanges it for another, and the booking is returned or cancelled
 * BEFORE the rent goes on: from the exchange until the rent's own action lets
 * go, the rent has the other one and moves that one, never the one it gave
 * back. The other one takes the stage into which the rent's own action put the
 * first, whatever became of the first since. And the exchange's page says what
 * the owner's own rules on that action say, before the yes.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importStar(require("node:test"));
const pg_1 = __importDefault(require("pg"));
const agent_world_js_1 = require("../agent/agent-world.js");
const customization = __importStar(require("../../packages/customization/src/index.js"));
const booking_rules_js_1 = require("../../packages/customization/src/booking-rules.js");
const booking_slot_exchange_js_1 = require("../../packages/customization/src/booking-slot-exchange.js");
const approval_cards_js_1 = require("../helpers/approval-cards.js");
const booking_edges_exchange_js_1 = require("../helpers/booking-edges-exchange.js");
const booking_edges_world_js_1 = require("../helpers/booking-edges-world.js");
const three_in_one_setup_js_1 = require("../helpers/three-in-one-setup.js");
const agent_world_js_2 = require("../agent/agent-world.js");
const booking_slot_ui_world_js_1 = require("../helpers/booking-slot-ui-world.js");
const linked_step_review_js_1 = require("../../apps/web/src/linked-step-review.js");
const entity = (type) => `${agent_world_js_1.NS}:entity.${type}`;
const [TRAILER, RENT, PAPER] = [
    'custom_trailers',
    'custom_rents',
    'custom_papers',
];
const state = (local) => `${agent_world_js_1.NS}:state.${TRAILER}_${local}`;
const STOPPED = ['out', 'awaiting_check', 'cleaning', 'in_repair'];
/** Three links of a trailer to its papers: a rule of each kind reads one. */
const PAPERS = ['Inspection', 'Permit', 'Insurance'];
function changes() {
    const { base, changes: own } = (0, three_in_one_setup_js_1.composeThreeInOne)();
    const more = [];
    const add = (...patches) => more.push(...patches);
    const now = () => {
        const applied = customization.applyCustomizationPatches(base, [
            ...own.map((change) => change.patch),
            ...more,
        ]);
        strict_1.default.ok(applied.status === 'applied', JSON.stringify(applied));
        return applied.authored;
    };
    const type = (label, local, stages, moves) => add({
        kind: 'addRecordType',
        label,
        companyOwnership: 'entityOwned',
        fields: [{ label: 'Name', type: 'text', required: true }],
    }, {
        kind: 'declareLifecycle',
        entity: entity(local),
        initial: stages[0],
        states: stages.map((stage) => ({ label: stage, role: 'inProgress' })),
        transitions: moves.map(([action, from, to]) => ({
            label: action,
            from,
            to,
        })),
    });
    type('Papers', PAPER, ['Open', 'Passed'], [
        ['Pass', 'Open', 'Passed'],
        ['Reopen', 'Passed', 'Open'],
    ]);
    type('Trailers', TRAILER, ['Available', 'Out', 'Awaiting check', 'Cleaning', 'In repair'], [
        ['Hand out', 'Available', 'Out'],
        ['Lend out', 'Available', 'Out'],
        ['Take back', 'Out', 'Available'],
        ['Take to check', 'Out', 'Awaiting check'],
        ['Checked', 'Awaiting check', 'Available'],
        ['Hold for check', 'Available', 'Awaiting check'],
        ['Take to cleaning', 'Out', 'Cleaning'],
        ['Cleaned', 'Cleaning', 'Available'],
        ['Take to repair', 'Out', 'In repair'],
        ['Send to repair', 'Available', 'In repair'],
        ['Back in service', 'In repair', 'Available'],
    ]);
    type('Rents', RENT, ['Agreed', 'On hire', 'Checking', 'Washing', 'Signed', 'Closed'], [
        ['Start', 'Agreed', 'On hire'],
        ['End', 'On hire', 'Checking'],
        ['Close', 'Checking', 'Closed'],
        ['Wash', 'On hire', 'Washing'],
        ['Finish', 'Washing', 'Closed'],
        ['Sign off', 'On hire', 'Signed'],
        ['Settle', 'Signed', 'Closed'],
    ]);
    const link = (from, label, to) => ({
        kind: 'addLink',
        entity: entity(from),
        label,
        target: entity(to),
        required: false,
    });
    add({
        kind: 'requireApproval',
        entity: entity(TRAILER),
        action: 'Hold for check',
    }, ...['Sign off', 'Settle'].map((action) => ({
        kind: 'requireApproval',
        entity: entity(RENT),
        action,
    })), ...PAPERS.map((label) => link(TRAILER, label, PAPER)), link(RENT, 'Loader', TRAILER));
    const rule = (paper, more, otherwise) => ({
        kind: 'guardMove',
        entity: entity(TRAILER),
        action: 'Hand out',
        requires: {
            kind: 'linkedIn',
            link: `${agent_world_js_1.NS}:relation.${TRAILER}_${paper}`,
            states: ['Passed'],
            ...more,
        },
        ...(otherwise ? { otherwise } : {}),
    });
    add(rule('inspection', { whenEmpty: 'allow' }, 'warn'), rule('permit', { whenEmpty: 'allow' }), 
    // The older kind of rule: without a paper it refuses as well.
    rule('insurance', {}));
    const resource = customization.draftBookableResource(customization.bookableResourceTargets(now()), {
        kind: 'declareBookableResource',
        bookableResource: { action: 'declare', entityId: entity(TRAILER) },
    });
    const slot = customization.draftBookingSlot(customization.bookableResourceTargets(now()), customization.bookingOwnerTargets(now()), {
        kind: 'declareBookingSlot',
        bookingSlot: {
            action: 'declare',
            ownerEntityId: entity(RENT),
            resourceEntityId: entity(TRAILER),
            role: 'loader',
            roleLabel: 'Loader',
            fulfilment: 'tracked',
            maxBackdateDays: 2,
        },
    }, [resource]);
    add(resource, slot);
    add(customization.draftResourceBlock((0, booking_rules_js_1.bookingRuleTargets)(now()), {
        kind: 'declareResourceBlock',
        resourceBlock: {
            action: 'declare',
            resourceEntity: entity(TRAILER),
            fieldId: `${agent_world_js_1.NS}:derived_state_field.machine.${TRAILER}`,
            values: STOPPED.map(state),
        },
    }));
    add((0, booking_slot_exchange_js_1.draftSlotExchange)((0, booking_slot_exchange_js_1.slotExchangeTargets)(now()), {
        action: 'allowExchange',
        slotId: slot.slotId,
    }), ...[
        ['Start', 'hand_out'],
        ['End', 'take_to_check', true],
        ['Close', 'checked'],
        ['Wash', 'take_to_cleaning', true],
        ['Finish', 'cleaned'],
        ['Sign off', 'take_to_check', true],
        ['Settle', 'checked'],
    ].map(([action, move, keeps]) => ({
        kind: 'addLinkedStep',
        entity: entity(RENT),
        action,
        link: `${agent_world_js_1.NS}:relation.${RENT}_loader`,
        operation: (0, booking_edges_world_js_1.op)(`${TRAILER}_action_${move}`),
        ...(keeps ? { keeps } : {}),
    })));
    return more;
}
let opened;
const shared = () => (opened ??= (0, booking_edges_world_js_1.edgesWorld)('booking-edges-exchange-return', (0, booking_edges_world_js_1.edgesRelease)(changes())));
(0, node_test_1.after)(async () => {
    await (await opened)?.world.close().catch(() => undefined);
});
const HELD = 'MODULE_RECORD_STILL_HELD';
/** A paper that is passed, or still open. */
async function paper(w, name, passed = true) {
    const { recordId } = await w.world.create(PAPER, { name }, {});
    if (passed)
        await w.move(PAPER, recordId, 'pass');
    return recordId;
}
async function trailers(w, code, papers = {}, count = 2) {
    const insurance = await paper(w, `Insurance ${code}`);
    const units = [];
    for (let i = 1; i <= count; i += 1)
        units.push((await w.world.create(TRAILER, { name: `Loader ${code}${String(i)}` }, { insurance, ...(i > 1 ? papers : {}) })).recordId);
    return units;
}
/** A rent whose own Start took the first trailer out. */
async function started(w, code, first, handOver = true) {
    const rent = await (0, booking_edges_exchange_js_1.booked)(w, RENT, `Rent ${code}`, first);
    if (handOver)
        await rent.handOver();
    strict_1.default.deepEqual(await rent.act('start'), [first, 'move']);
    return rent;
}
/** The rent goes on to its end with `unit`, which is its own until then. */
async function endsWith(w, rent, unit, why) {
    strict_1.default.deepEqual(await rent.act('end'), [unit, 'move'], why);
    strict_1.default.equal(await w.state(TRAILER, unit), 'awaiting_check');
    strict_1.default.equal(await (0, booking_edges_exchange_js_1.refused)(w.move(TRAILER, unit, 'checked')), HELD, 'the loader that came back can be booked without its check');
    strict_1.default.deepEqual(await rent.act('close'), [unit, 'move'], why);
    strict_1.default.equal(await w.state(TRAILER, unit), 'available');
    strict_1.default.equal((await (0, booking_edges_exchange_js_1.holds)(w, unit)).at(-1).until === null, false);
}
for (const back of [false, true])
    (0, node_test_1.default)(`returned before the rent ends: it ends with the loader it had last (the first ${back ? 'brought back' : 'still out'})`, async () => {
        const w = await shared();
        const code = back ? 'B' : 'A';
        const [first, second] = await trailers(w, code);
        const rent = await started(w, code, first);
        await rent.exchange(second);
        if (back)
            await w.move(TRAILER, first, 'take_back');
        await rent.giveBack();
        // The booking is over; the rent has not said so yet.
        strict_1.default.equal(await (0, booking_edges_exchange_js_1.refused)(w.move(TRAILER, second, 'take_back')), HELD, 'the Return let go of the loader before the rent did');
        await endsWith(w, rent, second, 'the rent took the loader it gave back');
        strict_1.default.equal(await w.state(TRAILER, first), back ? 'available' : 'out', 'the rent moved the loader it gave back');
    });
(0, node_test_1.default)('a booking cancelled after an exchange: the rent goes on with the other one until its own action lets go', async () => {
    const w = await shared();
    const [first, second] = await trailers(w, 'C');
    const rent = await started(w, 'C', first, false);
    await rent.exchange(second);
    strict_1.default.equal(await w.state(TRAILER, second), 'out');
    await rent.cancel();
    strict_1.default.equal(await (0, booking_edges_exchange_js_1.refused)(w.move(TRAILER, second, 'take_back')), HELD, 'the cancelled booking let go of the loader before the rent did');
    await w.move(TRAILER, first, 'take_back');
    await endsWith(w, rent, second, 'the rent took the loader it gave back');
    strict_1.default.equal(await w.state(TRAILER, first), 'available');
});
(0, node_test_1.default)('returned before the rent starts: it starts with the loader it signed for, and goes on with that one', async () => {
    const w = await shared();
    const [first, second] = await trailers(w, 'K');
    const rent = await (0, booking_edges_exchange_js_1.booked)(w, RENT, 'Rent K', first);
    await rent.exchange(second);
    await rent.handOver();
    await rent.giveBack();
    strict_1.default.deepEqual(await rent.act('start'), [first, 'move']);
    await endsWith(w, rent, first, 'the rent moved the loader of a booking that is over, not the one it has');
    strict_1.default.equal(await w.state(TRAILER, second), 'available');
});
(0, node_test_1.default)('the other one goes where the rent’s own action put the first, not where the first is now', async () => {
    const w = await shared();
    const [first, second, third] = await trailers(w, 'D', {}, 3);
    const rent = await started(w, 'D', first);
    await w.move(TRAILER, first, 'take_to_repair');
    strict_1.default.equal((await rent.stage(second))?.toStateId, state('out'), 'a healthy loader goes out as In repair');
    await rent.exchange(second);
    strict_1.default.equal(await w.state(TRAILER, second), 'out');
    strict_1.default.equal(await w.state(TRAILER, first), 'in_repair');
    await w.move(TRAILER, first, 'back_in_service');
    // The hold keeps that action through an exchange, too.
    await w.move(TRAILER, second, 'take_to_repair');
    await rent.exchange(third);
    strict_1.default.equal(await w.state(TRAILER, third), 'out', 'after one exchange the hold no longer says where the rent had it');
    await rent.giveBack();
    await endsWith(w, rent, third, 'the rent ended with another loader');
});
(0, node_test_1.default)('where no action leads there, or only one that cannot be pressed here, the exchange is refused and says which', async () => {
    const w = await shared();
    for (const [code, action, reached, notHere] of [
        ['E', 'wash', 'cleaning', undefined],
        ['F', 'end', 'awaiting_check', (0, booking_edges_world_js_1.op)(`${TRAILER}_action_hold_for_check`)],
    ]) {
        const [first, second] = await trailers(w, code);
        const rent = await started(w, code, first);
        strict_1.default.deepEqual(await rent.act(action), [first, 'move']);
        strict_1.default.equal(await rent.exchange(second).then(() => 'exchanged', (error) => error.message), 'booking.exchangeNoStage', 'the rent was given a loader its own next action cannot move');
        const stage = await rent.stage(second);
        strict_1.default.equal(stage?.toStateId, state(reached));
        strict_1.default.equal(stage?.operationId, null);
        strict_1.default.equal(stage?.notHere, notHere);
        strict_1.default.equal(await w.state(TRAILER, second), 'available');
        strict_1.default.equal((await (0, booking_edges_exchange_js_1.holds)(w, first)).at(-1).until, null);
    }
});
(0, node_test_1.default)('of two actions that lead there, the one this person may press', async () => {
    const w = await shared();
    const [first, second] = await trailers(w, 'G');
    const rent = await started(w, 'G', first);
    await w.without(`${TRAILER}_action_hand_out`, async () => {
        const stage = await rent.stage(second);
        strict_1.default.deepEqual([stage?.operationId, stage?.denied], [(0, booking_edges_world_js_1.op)(`${TRAILER}_action_lend_out`), undefined], 'an exchange this person may do was refused');
        await rent.exchange(second);
    });
    strict_1.default.equal(await w.state(TRAILER, second), 'out');
});
/** The exchange pressed on the rent's own page. */
function exchangePage(w, rent, other) {
    const page = (0, booking_edges_world_js_1.pageOf)(w.world, RENT, rent);
    const inputs = {
        [`${agent_world_js_1.NS}:input.${RENT}_loader_exchange_other`]: other,
        [`${agent_world_js_1.NS}:input.${RENT}_loader_exchange_reason`]: '',
    };
    return {
        async review() {
            await page.post('loader_exchange');
            return page.post('loader_exchange', { taskStage: 'prepare', ...inputs });
        },
        confirm: (review) => page.post('loader_exchange', {
            taskStage: 'confirm',
            preparedId: /name="preparedId" value="([^"]+)"/u.exec(review)?.[1] ?? '',
            ...inputs,
        }),
    };
}
(0, node_test_1.default)('an exchange says what the owner’s rule on the action warns of, before the yes', async () => {
    const w = await shared();
    const [first, second] = await trailers(w, 'H', {
        inspection: await paper(w, 'Inspection H', false),
    });
    const rent = await started(w, 'H', first);
    const page = exchangePage(w, rent.id, second);
    const review = await page.review();
    strict_1.default.match(review, /data-task-prepared/u, review);
    strict_1.default.ok(review.includes('data-move-warning>Papers Inspection H is Open, not Passed. You can still confirm.</p>'), `the owner's warning was lost: ${review}`);
    const done = await page.confirm(review);
    strict_1.default.equal(await w.state(TRAILER, second), 'out', done);
});
for (const [code, link, said] of [
    [
        'I',
        'permit',
        'Hand out is not possible now. Papers Permit I is Open, not Passed. Nothing was changed.',
    ],
    [
        'J',
        'insurance',
        'Loader J2 cannot hand out yet: Papers Insurance J is Open, not Passed.',
    ],
])
    (0, node_test_1.default)(`an exchange that a rule refuses says the rule’s own words in the review, and at the press if it is met only then (${link})`, async () => {
        const w = await shared();
        const permit = await paper(w, `${link === 'permit' ? 'Permit' : 'Insurance'} ${code}`, false);
        const [first, second] = await trailers(w, code, { [link]: permit });
        const rent = await started(w, code, first);
        const page = exchangePage(w, rent.id, second);
        const review = await page.review();
        strict_1.default.ok(review.includes('data-task-review-refusal') && review.includes(said), `the review did not say the owner's rule: ${review}`);
        strict_1.default.doesNotMatch(review, /value="confirm"/u);
        // Met in the review, broken again before the yes.
        await w.move(PAPER, permit, 'pass');
        const free = await page.review();
        strict_1.default.match(free, /data-task-prepared/u, free);
        strict_1.default.doesNotMatch(free, /data-move-warning/u);
        await w.move(PAPER, permit, 'reopen');
        const pressed = await page.confirm(free);
        strict_1.default.ok(pressed.includes(said), `the page did not say the owner's rule: ${pressed}`);
        strict_1.default.doesNotMatch(pressed, /MODULE_TRANSITION_GUARD_REFUSED|Retry same request|may have committed/u);
        strict_1.default.equal(await w.state(TRAILER, second), 'available');
        strict_1.default.equal((await (0, booking_edges_exchange_js_1.holds)(w, first)).at(-1).until, null);
    });
/**
 * BATCH-262, with ONE-DOOR-1: an action of the rent that needs an approval.
 * The person who decides reads the loader the rent has now and what becomes of
 * it; an approval covers that loader and no other.
 */
const buyer = { headers: { cookie: 'northstar-demo-actor=buyer' } };
let mayDecide = false;
async function letBuyerDecide(w) {
    if (mayDecide)
        return;
    mayDecide = true;
    const admin = new pg_1.default.Pool({ connectionString: w.world.databaseUrl });
    try {
        const [tenant, environment, principal] = await w.world.runtime.entry.run(buyer, async (v) => [v.tenantId, v.environmentId, v.principalId]);
        const role = (0, node_crypto_1.randomUUID)();
        await admin.query(`INSERT INTO platform.current_policy_roles (tenant_id, environment_id, role_id, role_key)
       VALUES ($1,$2,$3,'rent-approver')`, [tenant, environment, role]);
        for (const [right, type] of [
            [`${RENT}_approve_sign_off`, RENT],
            [`${RENT}_approve_settle`, RENT],
            [`${RENT}_read`, RENT],
            [`${TRAILER}_read`, TRAILER],
        ])
            await admin.query(`INSERT INTO platform.current_policy_permission_grants (tenant_id, environment_id, role_id, permission_id, resource_id)
         VALUES ($1,$2,$3,$4,$5)`, [tenant, environment, role, `${agent_world_js_1.NS}:permission.${right}`, entity(type)]);
        await admin.query(`INSERT INTO platform.current_policy_memberships (tenant_id, environment_id, membership_id, principal_id, role_id, legal_entity_id)
       VALUES ($1,$2,$3,$4,$5,$6)`, [tenant, environment, (0, node_crypto_1.randomUUID)(), principal, role, agent_world_js_2.COMPANY]);
    }
    finally {
        await admin.end();
    }
}
/** Asks for the action, answers what the approver reads, and says yes. */
async function askAndApprove(w, rent, action) {
    await letBuyerDecide(w);
    const approvals = w.world.runtime.recordApprovals;
    const { revision } = await w.world.read(RENT, rent);
    const asked = await w.world.runtime.entry.run(booking_slot_ui_world_js_1.manager, (view) => approvals.submit(view, (0, booking_edges_world_js_1.op)(`${RENT}_action_${action}`), { recordId: rent, expectedRevision: revision }, agent_world_js_2.COMPANY));
    return w.world.runtime.entry.run(buyer, async (view) => {
        const { html } = await (0, approval_cards_js_1.answerCard)(w.world.runtime, view, asked, agent_world_js_2.COMPANY);
        strict_1.default.equal(await approvals.decide(view, asked, 'APPROVED', 'Checked'), 'decided');
        return html;
    });
}
(0, node_test_1.default)('an approval after an exchange: the approver reads the loader the rent has, and a yes for the first does not move the second', async () => {
    const w = await shared();
    const [first, second] = await trailers(w, 'Q');
    const rent = await started(w, 'Q', first);
    const before = await askAndApprove(w, rent.id, 'sign_off');
    strict_1.default.match(before, /“Take to check” on \w+ Loader Q1, from Out to/u);
    strict_1.default.match(before, /After it this record still has \w+ Loader Q1,/u);
    strict_1.default.ok((await w.review(RENT, rent.id, 'sign_off')).grant);
    await rent.exchange(second);
    const stale = await w.review(RENT, rent.id, 'sign_off');
    strict_1.default.equal(stale.review.needsApproval, true, 'the yes for the first loader covers the second');
    strict_1.default.equal(stale.grant, undefined);
    const now = await askAndApprove(w, rent.id, 'sign_off');
    strict_1.default.match(now, /“Take to check” on \w+ Loader Q2, from Out to/u, 'the approver read of the loader the rent gave back');
    strict_1.default.deepEqual(await rent.act('sign_off'), [second, 'move']);
    strict_1.default.equal(await w.state(TRAILER, second), 'awaiting_check');
    strict_1.default.equal(await w.state(TRAILER, first), 'out');
    const last = await askAndApprove(w, rent.id, 'settle');
    strict_1.default.match(last, /After it this record no longer has \w+ Loader Q2\./u);
    strict_1.default.deepEqual(await rent.act('settle'), [second, 'move']);
    strict_1.default.equal(await w.state(TRAILER, second), 'available');
});
(0, node_test_1.default)('an approved action whose step cannot be done as approved is refused in words, with the approval and without', async () => {
    const w = await shared();
    const [first] = await trailers(w, 'R');
    const rent = await started(w, 'R', first);
    await w.move(TRAILER, first, 'take_to_repair');
    const read = async () => {
        const reviewed = await w.review(RENT, rent.id, 'sign_off');
        strict_1.default.equal(reviewed.grant, undefined, 'an approved action left the loader where it was not approved to stay');
        strict_1.default.equal(reviewed.review.needsApproval, undefined, 'a yes is asked for a step that cannot be done as approved');
        strict_1.default.equal(reviewed.review.moveLines?.[0]?.outcome, 'notAsApproved');
        return (0, linked_step_review_js_1.linkedStepSummary)(reviewed.review, () => strict_1.default.fail('no booking line'), () => ({
            step: 'Take to check',
            target: 'Trailer',
            targetName: 'R1',
            state: (id) => String(id).split(`${TRAILER}_`).at(-1),
        })).text;
    };
    const words = 'This action needs an approval, and what is approved is that Trailer R1 goes from out to awaiting_check (Take to check). It is in_repair now. Bring it to out first, or ask whoever manages Customize to take the approval off this action.';
    strict_1.default.equal(await read(), words);
    await askAndApprove(w, rent.id, 'sign_off');
    strict_1.default.equal(await read(), words);
    // The same action without an approval goes on, as it always did.
    strict_1.default.deepEqual(await rent.act('end'), [first, 'goesOn']);
});
