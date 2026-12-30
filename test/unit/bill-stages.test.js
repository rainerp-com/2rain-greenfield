"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * BILL-LINES-STAGE-1: the one choice "Billed in these stages". What it
 * writes, what a design that says nothing means, that form and assistant
 * draft the same bytes, and what author and approver read.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const customize_screen_js_1 = require("../../apps/web/src/customize-screen.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const bill_stage_words_js_1 = require("../../packages/customization/src/bill-stage-words.js");
const document_generation_draft_js_1 = require("../../packages/customization/src/document-generation-draft.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const record_additions_js_1 = require("../../packages/customization/src/record-additions.js");
const time_billing_fixture_js_1 = require("../helpers/time-billing-fixture.js");
const NS = 'northstar.app';
const JOB = 'custom_orders';
const state = (name) => `${NS}:state.${JOB}_${name}`;
/** The form's own record with lines and clocked time, and no button yet. */
const { authored } = (0, time_billing_fixture_js_1.timeBillingAuthored)(time_billing_fixture_js_1.BEFORE_BUTTONS, [
    (now) => (0, index_js_2.draftLinkedDocument)(now, `${NS}:entity.location`, 'Orders', 'exactDecimal', {
        linesLabel: 'Order lines',
        valueLabel: 'Quantity',
        columns: [{ label: 'Charge', format: 'money' }],
        headerReference: { label: 'Customer', target: `${NS}:entity.party` },
        reference: { label: 'Product', target: `${NS}:entity.item` },
        stock: 'demandAndTake',
        timeEntries: true,
    }),
]);
const bills = (0, index_js_2.lineBillingTargets)(authored).filter((t) => t.source === `${NS}:entity.${JOB}` && t.document === `${NS}:entity.${time_billing_fixture_js_1.BILL}`);
const times = (0, index_js_2.timeBillingTargets)(authored).filter((t) => t.mapping.startsWith(`["${NS}:entity.${JOB}"`));
const applied = (from, patch) => {
    const result = (0, index_js_2.applyCustomizationPatches)(from, [patch], undefined, true);
    strict_1.default.ok(result.status === 'applied', JSON.stringify(result));
    return result.authored;
};
const normalized = (d) => structuredClone((0, index_js_1.normalizeApplicationPackage)(d));
const said = (from, to) => (0, index_js_2.renderReleaseDiff)({
    diff: { changes: [] },
    from: normalized(from),
    to: normalized(to),
    storage: [],
}).text;
const lifecycle = (entity, more) => ({
    kind: 'extendLifecycle',
    entity,
    states: [],
    transitions: [],
    ...more,
});
(0, node_test_1.default)('a cancelled end is told by its marks, never by its name', () => {
    const move = (from, to, cancels = false) => ({
        from,
        to,
        cancels,
    });
    const close = move('open', 'closed');
    const cancel = move('open', 'cancelled', true);
    strict_1.default.equal((0, index_js_1.isCancelledEnd)('cancelled', [close, cancel], false), true);
    strict_1.default.equal((0, index_js_1.isCancelledEnd)('closed', [close, cancel], false), false, 'an end reached by an ordinary action was taken for a cancelled one');
    // Named "cancelled", with neither mark: not guessed.
    strict_1.default.equal((0, index_js_1.isCancelledEnd)('cancelled', [move('open', 'cancelled')], false), false, 'a stage was taken for a cancelled one without a mark');
    strict_1.default.equal((0, index_js_1.isCancelledEnd)('cancelled', [move('open', 'cancelled')], true), true);
    // One way in that does not cancel, or a way out: not a cancelled end.
    strict_1.default.equal((0, index_js_1.isCancelledEnd)('closed', [close, move('late', 'closed', true)], false), false);
    strict_1.default.equal((0, index_js_1.isCancelledEnd)('cancelled', [cancel, move('cancelled', 'open')], true), false);
    // An action that stays in the stage leads nowhere.
    strict_1.default.equal((0, index_js_1.isCancelledEnd)('cancelled', [cancel, move('cancelled', 'cancelled')], true), true);
});
(0, node_test_1.default)('the lines button lists every stage of its record and marks the cancelled one', () => {
    strict_1.default.equal(bills.length, 1);
    strict_1.default.deepEqual(bills[0].stages?.map((s) => [s.label, s.cancelled, s.unmarkedEnd]), [
        ['Draft', false, false],
        ['Open', false, false],
        ['Closed', false, false],
        ['Cancelled', true, false],
    ]);
    strict_1.default.deepEqual(times[0].stages, bills[0].stages);
});
(0, node_test_1.default)('form and assistant draft the same choice, in the order of the stages; none ticked keeps the bytes', () => {
    const key = (0, index_js_2.lineBillingKey)(bills[0]);
    const ticked = (0, customize_screen_js_1.billStageAnswers)({
        billMapping: key,
        label: 'Bill lines',
        [`billStage_${state('closed')}`]: state('closed'),
        [`billStage_${state('open')}`]: state('open'),
    });
    const { member, stages } = (0, index_js_2.draftLineBilling)(bills, key, 'Bill', {}, undefined, ticked);
    strict_1.default.deepEqual(member.gate, { states: [state('open'), state('closed')] });
    strict_1.default.equal(stages, 'Billed only while the record is “Open” or “Closed”.');
    const ai = (input) => (0, document_generation_draft_js_1.draftDocumentGenerationFromInput)({ lineBilling: bills, timeBilling: times }, { kind: 'declareDocumentGeneration', label: 'Bill', ...input });
    strict_1.default.deepEqual(ai({
        billMapping: key,
        whenStates: [state('closed'), state('open')],
    }), member);
    const plain = (0, index_js_2.draftLineBilling)(bills, key, 'Bill', {}, undefined, (0, customize_screen_js_1.billStageAnswers)({}));
    strict_1.default.ok(!('gate' in plain.member));
    strict_1.default.equal(plain.stages, 'Billed in every stage except “Cancelled”. “Cancelled” counts as cancelled because it is a last stage marked Blocked, also for records already in it: what is still owed there is not billed by a button. To bill it there, choose the stages.');
    const time = {
        mapping: times[0].mapping,
        rate: times[0].rates[0].id,
        rounding: 'exact',
        detail: 'total',
        describe: times[0].describe[0].id,
    };
    const timed = (0, index_js_2.draftTimeBilling)(times, 'Bill', time, ticked);
    strict_1.default.deepEqual(timed.gate, member.gate);
    strict_1.default.deepEqual(ai({ time, whenStates: ticked }), timed);
    strict_1.default.ok(!('gate' in (0, index_js_2.draftTimeBilling)(times, 'Bill', time)));
    strict_1.default.throws(() => (0, index_js_2.draftTimeBilling)(times, 'Bill', { ...time, approvedStates: [state('open')] }, ticked), /not both\.$/u);
    strict_1.default.match((0, customize_screen_js_1.timeBillingForms)(times), /<legend>Billed in these stages<\/legend>/u);
});
(0, node_test_1.default)('a stage of another record, or one that is not listed, is refused in words', () => {
    strict_1.default.throws(() => (0, index_js_2.draftLineBilling)(bills, (0, index_js_2.lineBillingKey)(bills[0]), 'Bill', {}, undefined, [`${NS}:state.custom_jobs_open`]), /^Error: Choose listed stages in which it is billed: Draft, Open, Closed, Cancelled\.$/u, 'a stage of another record was accepted');
});
(0, node_test_1.default)('the button keeps its chosen stages, also for a draft at Issue', () => {
    const { member } = (0, index_js_2.draftLineBilling)(bills, (0, index_js_2.lineBillingKey)(bills[0]), 'Bill again', {}, undefined, [state('open'), state('closed')]);
    const to = applied(authored, member);
    const button = to.documentGenerations.find((g) => g.label === 'Bill again');
    const states = [state('open'), state('closed')];
    strict_1.default.deepEqual(button.gateStateIds, states);
    strict_1.default.deepEqual(button.target.holdStateIds, states);
    strict_1.default.deepEqual((0, index_js_1.chosenBillStages)(button), states);
    strict_1.default.match(said(authored, to), /\(when it is “Open” and “Closed”\)/u);
    strict_1.default.doesNotMatch(said(authored, to), /in every stage except/u);
});
(0, node_test_1.default)('the approver reads where nothing is billed, and when a later change starts or stops it', () => {
    const entity = `${NS}:entity.${JOB}`;
    const { member } = (0, index_js_2.draftLineBilling)(bills, (0, index_js_2.lineBillingKey)(bills[0]), 'Bill again');
    const to = applied(authored, member);
    strict_1.default.match(said(authored, to), /“Bill again” bills a “Orders” in every stage except “Cancelled”\./u, 'the approver is not told where nothing is billed');
    const blocked = /“Cancelled” counts as cancelled because it is a last stage marked Blocked, also for records already in it: what is still owed there is not billed by a button\. To bill it there, choose the stages\./u;
    strict_1.default.match(said(authored, to), blocked, 'the approver does not read what the mark Blocked does');
    strict_1.default.match((0, bill_stage_words_js_1.billStagesSentence)(bills[0].stages, undefined), blocked);
    // An action that leads on from Cancelled: it is billed there again.
    const reopened = applied(to, lifecycle(entity, {
        transitions: [{ label: 'Reopen', from: 'Cancelled', to: 'Open' }],
    }));
    strict_1.default.match(said(to, reopened), /“Bill again” bills a “Orders” that is “Cancelled” again\./u);
    // A new cancelled end stops it.
    const refused = applied(to, lifecycle(entity, {
        states: [{ label: 'Refused' }],
        transitions: [
            { label: 'Refuse', from: 'Open', to: 'Refused', cancels: true },
        ],
    }));
    strict_1.default.match(said(to, refused), /“Bill again” does not bill a “Orders” that is “Refused”: that is a cancelled record\. A draft made before stays, but can no longer be issued/u);
    // Refused is marked as cancelling, not Blocked; a Blocked end says so.
    strict_1.default.doesNotMatch(said(to, refused), /marked Blocked/u);
    strict_1.default.match(said(to, applied(to, lifecycle(entity, {
        states: [{ label: 'Failed', role: 'blocked' }],
        transitions: [{ label: 'Fail', from: 'Open', to: 'Failed' }],
    }))), /that is “Failed”: that is a cancelled record\. .*“Failed” counts as cancelled because it is a last stage marked Blocked/su);
    // BILLED-STANDS-1: one that only cancelling actions lead to is not billed
    // either, also where a record may be brought back from there.
    const back = applied(refused, lifecycle(entity, {
        transitions: [{ label: 'Bring back', from: 'Refused', to: 'Open' }],
    }));
    strict_1.default.equal((0, index_js_1.billStagesOf)(back, entity).find((s) => s.label === 'Refused').cancelled, true, 'a cancelled stage counts as billed once a record may come back');
    // Which marks decide whether billed work is held, only told of without them.
    const halted = applied(to, lifecycle(entity, {
        states: [{ label: 'Busy' }, { label: 'Over', role: 'success' }],
        transitions: [
            { label: 'Work', from: 'Draft', to: 'Busy' },
            { label: 'End', from: 'Busy', to: 'Over' },
            { label: 'Undo', from: 'Busy', to: 'Draft' },
        ],
    }));
    strict_1.default.match(said(to, halted), /A “Orders” with an issued bill goes back from “Busy” to “Draft” after only being told of that bill, because “Busy” is not marked In progress\./u, 'the approver is not told that a mark decides it');
    strict_1.default.doesNotMatch(said(halted, halted), /not marked In progress/u);
    // An end nobody marked is billed, and the author and approver read it.
    const unmarked = applied(authored, lifecycle(entity, {
        states: [{ label: 'Void' }],
        transitions: [{ label: 'Leave', from: 'Open', to: 'Void' }],
    }));
    const stages = (0, index_js_1.billStagesOf)(unmarked, entity);
    strict_1.default.deepEqual(stages.filter((s) => s.unmarkedEnd).map((s) => s.label), ['Void']);
    strict_1.default.match(said(unmarked, applied(unmarked, member)), /No action leaves “Void”, and nothing says whether that is a finish or a cancellation, so it is billed there too\./u);
    // A change that touches neither says nothing.
    strict_1.default.deepEqual((0, bill_stage_words_js_1.billStageChanges)(normalized(to), normalized(to)), []);
});
(0, node_test_1.default)('BATCH-271: the first stage is never called off, though only a cancelling action leads back to it', () => {
    const moves = [
        { from: 'new', to: 'planned', cancels: false },
        { from: 'planned', to: 'new', cancels: true },
        { from: 'planned', to: 'dropped', cancels: true },
        { from: 'dropped', to: 'planned', cancels: false },
    ];
    const off = (first, blocked = false) => ['new', 'planned', 'dropped'].filter((stage) => (0, index_js_1.isCalledOff)(stage, moves, blocked, first));
    strict_1.default.deepEqual(off('new'), ['dropped'], 'a new record is cancelled');
    strict_1.default.deepEqual(off('dropped'), ['new']);
    // Not known, as on a page: only a stage that is marked Blocked as well.
    strict_1.default.deepEqual(off(undefined), []);
    strict_1.default.deepEqual(off(undefined, true), ['new', 'dropped']);
});
(0, node_test_1.default)('a stage added after the owner chose is not billed, and the approver reads it', () => {
    const { member } = (0, index_js_2.draftLineBilling)(bills, (0, index_js_2.lineBillingKey)(bills[0]), 'Bill again', {}, undefined, [state('open')]);
    const to = applied(authored, member);
    const later = applied(to, lifecycle(`${NS}:entity.${JOB}`, {
        states: [{ label: 'Checked' }],
        transitions: [
            { label: 'Check', from: 'Open', to: 'Checked' },
            { label: 'Close checked', from: 'Checked', to: 'Closed' },
        ],
    }));
    strict_1.default.match(said(to, later), /“Bill again” does not bill a “Orders” that is “Checked”: the stages it bills in were chosen before\./u);
});
/** The Builder's own form: an order with an invoice, billed in some stages. */
const orderWith = (stages, priceLabel) => (0, index_js_2.draftLinkedDocument)((0, time_billing_fixture_js_1.timeBillingAuthored)(time_billing_fixture_js_1.BEFORE_BUTTONS).authored, `${NS}:entity.location`, 'Works', 'exactDecimal', {
    linesLabel: 'Work items',
    valueLabel: 'Quantity',
    columns: [
        { label: 'Charge', format: 'money' },
        ...(priceLabel
            ? [{ label: priceLabel, format: 'money' }]
            : []),
    ],
    headerReference: { label: 'Customer', target: `${NS}:entity.party` },
    reference: { label: 'Product', target: `${NS}:entity.item` },
    stock: 'demandAndTake',
    invoice: {
        label: 'Works invoice',
        amountLabel: 'Charge',
        prefix: 'WI',
        ...(priceLabel && { priceLabel }),
        ...(stages && { stages }),
    },
});
/** The change as it is saved and reviewed: recorded, posting pins compiled. */
const recorded = (from, change) => {
    const parsed = (0, index_js_2.parseCustomizationPatch)(change);
    strict_1.default.ok(parsed.status === 'parsed');
    const saved = (0, index_js_2.preparePatchForRecording)(parsed.patch);
    return (0, index_js_2.pinCompiledPostings)(saved, (0, index_js_1.normalizeApplicationPackage)(applied(from, saved)));
};
(0, node_test_1.default)('the signed-in Builder: the ticked stages are drafted, and only what a form can draft is rebuilt', () => {
    const base = (0, time_billing_fixture_js_1.timeBillingAuthored)(time_billing_fixture_js_1.BEFORE_BUTTONS).authored;
    const chosen = recorded(base, orderWith(['Open', 'Closed']));
    const button = chosen.patches.find((p) => p.kind === 'declareDocumentGeneration');
    strict_1.default.deepEqual(button?.gate, {
        states: [
            `${NS}:state.custom_works_open`,
            `${NS}:state.custom_works_closed`,
        ],
    });
    strict_1.default.equal((0, index_js_2.matchesLinkedDocument)(base, chosen), true, 'a saved design with chosen stages cannot be sent for review');
    const plain = recorded(base, orderWith());
    strict_1.default.equal((0, index_js_2.matchesLinkedDocument)(base, plain), true);
    strict_1.default.ok(!JSON.stringify(plain).includes('"gate"'));
    strict_1.default.equal(orderWith(['Finished']), null);
    strict_1.default.equal(orderWith(['Open', 'Open']), null);
    strict_1.default.equal(orderWith([]), null);
});
(0, node_test_1.default)('a button that bills what was taken keeps the ticked stages and its line total', () => {
    const base = (0, time_billing_fixture_js_1.timeBillingAuthored)(time_billing_fixture_js_1.BEFORE_BUTTONS).authored;
    const gate = {
        states: [
            `${NS}:state.custom_works_open`,
            `${NS}:state.custom_works_closed`,
        ],
    };
    const total = `${NS}:field.custom_works_lines_charge`;
    const said = (member) => {
        const { gate: at, target } = member;
        return [at, target.lines.kind, target.lines.total];
    };
    // The Builder's form.
    const chosen = recorded(base, orderWith(['Open', 'Closed'], 'Unit price'));
    strict_1.default.deepEqual(said(chosen.patches.find((p) => p.kind === 'declareDocumentGeneration')), [gate, 'taken', total], 'the ticked stages did not reach the button that bills what was taken');
    strict_1.default.equal((0, index_js_2.matchesLinkedDocument)(base, chosen), true);
    // Customize and the assistant, on an order without a button yet.
    const { patches } = chosen;
    const [target] = (0, index_js_2.takenBillingTargets)(applied(base, {
        ...chosen,
        patches: patches.filter((p) => p.kind !== 'declareDocumentGeneration'),
    })).filter((t) => t.amount.endsWith('_unit_price'));
    strict_1.default.deepEqual(target.stages?.map((s) => s.label), ['Draft', 'Open', 'Closed', 'Cancelled']);
    const { member, stages } = (0, index_js_2.draftLineBilling)([target], (0, index_js_2.lineBillingKey)(target), 'Bill taken', {}, total, gate.states);
    strict_1.default.deepEqual(said(member), [gate, 'taken', total]);
    strict_1.default.equal(stages, 'Billed only while the record is “Open” or “Closed”.');
    // Asked which amount is the total, the ticked stages are not forgotten.
    const asked = (0, customize_screen_js_1.lineBillingTotal)(target, 'Bill taken', gate.states);
    strict_1.default.deepEqual([...asked.matchAll(/name="billStage_[^"]*" value="([^"]*)"/gu)].map(([, value]) => value), gate.states, 'the question for the line total lost the ticked stages');
});
(0, node_test_1.default)('the signed-in Builder: an existing record type offers its own stages, and the change is rebuilt', () => {
    const entity = `${NS}:entity.${JOB}`;
    const offers = (0, record_additions_js_1.recordAdditionOffers)(authored, entity);
    strict_1.default.deepEqual(offers.invoice.stages?.map((s) => s.label), ['Draft', 'Open', 'Closed', 'Cancelled']);
    const [pair] = offers.invoice.choices;
    const boxes = {
        invoice: {
            label: 'Order invoice',
            prefix: 'OI',
            amount: pair.amount,
            customer: pair.customer,
            stages: ['Closed'],
        },
    };
    const change = recorded(authored, (0, record_additions_js_1.draftRecordAdditions)(authored, entity, boxes));
    strict_1.default.ok(JSON.stringify(change).includes(JSON.stringify({ gate: { states: [state('closed')] } }).slice(1, -1)));
    strict_1.default.deepEqual((0, record_additions_js_1.savedRecordAdditions)(authored, change), { target: entity, boxes }, 'a saved change with chosen stages cannot be sent for review');
});
