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
/**
 * RECORD-FOLLOWS-1: "a record that follows" in Customize: what applies, what
 * is refused and in which words, that the form and the scripted AI drafter
 * propose the same member, and the one table that decides what a press does.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const record_follower_js_1 = require("../../packages/canonical-model/src/record-follower.js");
const customization = __importStar(require("../../packages/customization/src/index.js"));
const index_js_2 = require("../../packages/customization/src/change-kinds/index.js");
const follower_words_js_1 = require("../../packages/customization/src/follower-words.js");
const record_follows_js_1 = require("../../packages/runtime/src/record-follows.js");
const record_follows_fixture_js_1 = require("../helpers/record-follows-fixture.js");
const proof_names_js_1 = require("../helpers/proof-names.js");
const proof2_make_contract_js_1 = require("../helpers/proof2-make-contract.js");
const record_follows_invoice_js_1 = require("../helpers/record-follows-invoice.js");
const three_in_one_setup_js_1 = require("../helpers/three-in-one-setup.js");
const before = [...(0, record_follows_fixture_js_1.followTypes)(), ...(0, record_follows_fixture_js_1.followButtons)()];
const refusal = (...members) => {
    const answer = (0, record_follows_fixture_js_1.applyFollows)([...before, ...members]);
    strict_1.default.equal(answer.status, 'refused', JSON.stringify(answer).slice(0, 300));
    strict_1.default.equal(answer.code, 'CUSTOMIZE_FOLLOWER_INVALID');
    return answer.message;
};
(0, node_test_1.default)('three trades take the part; without it a design keeps its bytes; taken off, nothing is left', () => {
    const authored = (0, record_follows_fixture_js_1.followsAuthored)();
    strict_1.default.equal(authored.recordFollowers.length, 4);
    const plain = (0, index_js_1.normalizeApplicationPackage)((0, record_follows_fixture_js_1.followsAuthored)(before));
    strict_1.default.ok(!('recordFollowers' in plain));
    const off = (0, record_follows_fixture_js_1.followsAuthored)([
        ...before,
        (0, record_follows_fixture_js_1.lineFollower)(),
        {
            kind: 'declareFollower',
            entity: (0, record_follows_fixture_js_1.id)('entity', record_follows_fixture_js_1.LINE),
            madeBy: (0, record_follows_fixture_js_1.generate)(record_follows_fixture_js_1.LINE, 'collection'),
            remove: 'yes',
        },
    ]);
    strict_1.default.deepEqual(off, (0, record_follows_fixture_js_1.followsAuthored)(before));
    // A block the runtime does not know is dropped in silence nowhere.
    const kept = (0, index_js_1.normalizeApplicationPackage)(authored);
    strict_1.default.equal(kept.recordFollowers.length, 4);
    strict_1.default.equal((0, record_follower_js_1.bindRecordFollowers)(kept).length, 4);
    strict_1.default.ok(record_follower_js_1.RECORD_FOLLOWER_OPERATION_READER > 233);
});
(0, node_test_1.default)('the same button named again changes the entry', () => {
    const authored = (0, record_follows_fixture_js_1.followsAuthored)([
        ...before,
        (0, record_follows_fixture_js_1.assemblyFollower)(),
        (0, record_follows_fixture_js_1.assemblyFollower)({ withoutRight: 'goOn' }),
    ]);
    const followers = authored.recordFollowers;
    strict_1.default.deepEqual(followers.map((one) => one.withoutRight), ['goOn']);
    // The first stage only, when the owner ticks none.
    strict_1.default.deepEqual(followers[0].followStateIds, [
        (0, record_follows_fixture_js_1.id)('state', 'assembly_planned'),
    ]);
});
(0, node_test_1.default)('what does not hold together is refused in words', () => {
    strict_1.default.match(refusal((0, record_follows_fixture_js_1.lineFollower)({ dateFrom: undefined, dateTo: undefined })), /^Say when a Line needs a Collection/u);
    strict_1.default.match(refusal((0, record_follows_fixture_js_1.lineFollower)({ dateTo: undefined })), /^Choose both dates/u);
    strict_1.default.match(refusal((0, record_follows_fixture_js_1.assemblyFollower)({ callOff: [(0, record_follows_fixture_js_1.act)('assembly', 'start')] })), /“Start” cannot call an Assembly off/u);
    strict_1.default.match(refusal((0, record_follows_fixture_js_1.lineFollower)({ takeUp: (0, record_follows_fixture_js_1.act)('collection', 'schedule') })), /“Schedule” cannot take a Collection up again/u);
    strict_1.default.match(refusal((0, record_follows_fixture_js_1.lineFollower)({ follows: [(0, record_follows_fixture_js_1.id)('state', 'collection_scheduled')] })), /follows in the first stage/u);
    strict_1.default.match(refusal((0, record_follows_fixture_js_1.lineFollower)({
        aboveStages: [(0, record_follows_fixture_js_1.id)('state', 'collection_planned')],
    })), /^Choose stages of Order\.$/u);
});
(0, node_test_1.default)('records do not follow one another in a circle, nor more than three deep', () => {
    const link = (from, to) => ({
        kind: 'addLink',
        entity: (0, record_follows_fixture_js_1.id)('entity', from),
        label: to[0].toUpperCase() + to.slice(1),
        target: (0, record_follows_fixture_js_1.id)('entity', to),
        required: false,
    });
    const button = (from, to) => ({
        kind: 'declareDocumentGeneration',
        schemaVersion: 'v6',
        label: `Make ${to}`,
        source: (0, record_follows_fixture_js_1.id)('entity', from),
        target: {
            kind: 'create',
            entity: (0, record_follows_fixture_js_1.id)('entity', to),
            backLink: (0, record_follows_fixture_js_1.id)('relation', `${to}_${from}`),
            header: [
                { from: (0, record_follows_fixture_js_1.id)('field', `${from}_name`), to: (0, record_follows_fixture_js_1.id)('field', `${to}_name`) },
            ],
            repeat: 'once',
        },
    });
    const follow = (from, to, stage) => ({
        kind: 'declareFollower',
        entity: (0, record_follows_fixture_js_1.id)('entity', from),
        madeBy: (0, record_follows_fixture_js_1.generate)(from, to),
        stages: [(0, record_follows_fixture_js_1.id)('state', `${from}_${stage}`)],
    });
    const circle = [
        link('unit', 'assembly'),
        button('assembly', 'unit'),
        (0, record_follows_fixture_js_1.assemblyFollower)(),
        follow('assembly', 'unit', 'planned'),
    ];
    strict_1.default.match(refusal(...circle), /in a circle: “Unit”, then “Assembly”, then “Unit”/u);
    const deep = [
        link('test', 'check'),
        button('check', 'test'),
        link('assembly', 'test'),
        button('test', 'assembly'),
        (0, record_follows_fixture_js_1.lineFollower)(),
        (0, record_follows_fixture_js_1.checkFollower)(),
        follow('check', 'test', 'planned'),
    ];
    strict_1.default.equal((0, record_follows_fixture_js_1.applyFollows)([...before, ...deep]).status, 'applied');
    strict_1.default.match(refusal(...deep, follow('test', 'assembly', 'planned')), /^At most 3 records follow one another/u);
});
(0, node_test_1.default)('where changes wait for an approval nothing can follow, in either order', () => {
    const approval = {
        kind: 'requireApproval',
        entity: (0, record_follows_fixture_js_1.id)('entity', 'repair'),
        changes: true,
        whileIn: ['Agreed'],
    };
    const first = (0, record_follows_fixture_js_1.applyFollows)([...before, approval]);
    strict_1.default.equal(first.status, 'applied', JSON.stringify(first).slice(0, 400));
    strict_1.default.match(refusal(approval, (0, record_follows_fixture_js_1.testFollower)()), /^Changes of “Repair” wait for an approval/u);
    const later = (0, record_follows_fixture_js_1.applyFollows)([...before, (0, record_follows_fixture_js_1.testFollower)(), approval]);
    strict_1.default.equal(later.status, 'refused');
    strict_1.default.match(later.message, /^Changes of “Repair” wait for an approval/u);
});
(0, node_test_1.default)('a customer’s answer by a link changes no stage that a rule names, in either order', () => {
    const answers = (local) => ({
        kind: 'declareCustomerLink',
        schemaVersion: 'northstar.customer-link/v1',
        definitionId: `northstar.app:customer_link.custom_${local}`,
        label: 'Your answer',
        entityId: (0, record_follows_fixture_js_1.id)('entity', local),
        contactRelationId: (0, record_follows_fixture_js_1.id)('relation', `${local}_client`),
        maximumLifetimeHours: 24,
        purpose: {
            kind: 'decide',
            revisionId: 'northstar.app:document_template_revision.custom_x',
            templateId: 'northstar.app:document_template.custom_x',
            disclosedFieldIds: [(0, record_follows_fixture_js_1.id)('field', `${local}_name`)],
            includeCompanyName: true,
            approveOperationId: (0, record_follows_fixture_js_1.act)(local, local === 'order' ? 'confirm' : 'agree'),
            declineOperationId: (0, record_follows_fixture_js_1.act)(local, 'drop'),
        },
    });
    const drops = (local, from) => ({
        kind: 'extendLifecycle',
        entity: (0, record_follows_fixture_js_1.id)('entity', local),
        states: [{ label: 'Dropped' }],
        transitions: [{ label: 'Drop', from, to: 'Dropped' }],
    });
    const words = /^By “Your answer” the customer moves (an Order|a Repair) from “(Quote|Estimate)” to “(Confirmed|Agreed)”, and nobody of the company then reads that a (Collection|Test) follows\./u;
    for (const [local, from, follower] of [
        ['repair', 'Estimate', (0, record_follows_fixture_js_1.testFollower)()],
        ['order', 'Quote', (0, record_follows_fixture_js_1.lineFollower)()],
    ]) {
        strict_1.default.match(refusal(drops(local, from), answers(local), follower), words);
        strict_1.default.match(refusal(drops(local, from), follower, answers(local)), words);
    }
    // A rule that names no stage is not touched by it.
    const dated = (0, record_follows_fixture_js_1.applyFollows)([
        ...before,
        drops('repair', 'Estimate'),
        answers('repair'),
        (0, record_follows_fixture_js_1.testFollower)({ stages: undefined }),
    ]);
    strict_1.default.equal(dated.status, 'applied', JSON.stringify(dated).slice(0, 400));
});
(0, node_test_1.default)('a record that all companies share says nothing of one company’s record', () => {
    const shared = [
        {
            kind: 'addRecordType',
            label: 'Client',
            companyOwnership: 'tenantShared',
            fields: [{ label: 'Name', type: 'text', required: true }],
        },
        {
            kind: 'declareLifecycle',
            entity: (0, record_follows_fixture_js_1.id)('entity', 'client'),
            initial: 'Active',
            states: [{ label: 'Active' }, { label: 'On hold' }],
            transitions: [{ label: 'Hold', from: 'Active', to: 'On hold' }],
        },
        {
            kind: 'addLink',
            entity: (0, record_follows_fixture_js_1.id)('entity', 'repair'),
            label: 'Client',
            target: (0, record_follows_fixture_js_1.id)('entity', 'client'),
            required: false,
        },
    ];
    strict_1.default.match(refusal(...shared, (0, record_follows_fixture_js_1.testFollower)({
        above: (0, record_follows_fixture_js_1.id)('relation', 'repair_client'),
        aboveStages: [(0, record_follows_fixture_js_1.id)('state', 'client_active')],
    })), /^All companies share Client, so its stage cannot say whether a Repair of one company needs a Test\./u);
    const targets = customization.customizationTargets((0, index_js_1.normalizeApplicationPackage)((0, record_follows_fixture_js_1.followsAuthored)([...before, ...shared])));
    const offer = customization
        .changeKindOffers(index_js_2.followerKind, targets)
        .find((one) => one.button.includes('repair_test'));
    strict_1.default.deepEqual(offer.aboves, []);
});
(0, node_test_1.default)('an invoice: no stage that money recorded elsewhere changes, and not the draft a button makes', () => {
    const invoices = (0, three_in_one_setup_js_1.composeSteps)(record_follows_invoice_js_1.REMINDER_STEPS).authored;
    const rule = (...stages) => ({
        ...invoices,
        recordFollowers: [
            {
                ...invoices.recordFollowers.find((one) => String(one.operationId).includes('reminder')),
                stateIds: stages.map((one) => `${proof_names_js_1.N}state.${proof2_make_contract_js_1.BILL}_${one}`),
            },
        ],
    });
    const problem = (...stages) => (0, record_follower_js_1.recordFollowerProblem)(rule(...stages));
    strict_1.default.equal(problem('open', 'partially_settled', 'settled'), null);
    // The approver reads that its Issue only says what follows.
    const said = (def) => (0, follower_words_js_1.followerChangeSentences)({ ...def, recordFollowers: [] }, def).join(' ');
    strict_1.default.match(said(rule('open', 'partially_settled', 'settled')), /A press that posts to stock or to the books does nothing to the Reminder/u);
    strict_1.default.doesNotMatch(said((0, record_follows_fixture_js_1.followsAuthored)()), /posts to stock/u);
    strict_1.default.match(problem('open'), /when money is recorded on another page, .* Choose all three of them, or none\.$/u);
    strict_1.default.match(problem('draft', 'open', 'partially_settled', 'settled'), /drafts .* on the page of another record, .* without its first one/u);
});
(0, node_test_1.default)('a line makes one record, once, and nothing else', () => {
    const each = (0, record_follows_fixture_js_1.applyFollows)([
        ...(0, record_follows_fixture_js_1.followTypes)(),
        {
            ...(0, record_follows_fixture_js_1.followButtons)()[0],
            target: { ...(0, record_follows_fixture_js_1.followButtons)()[0].target, repeat: 'eachPress' },
        },
    ]);
    strict_1.default.equal(each.status, 'refused');
    strict_1.default.match(each.message, /^A button on a line of Order makes one record, once/u);
});
(0, node_test_1.default)('the approver reads what a press does, in stages and days by name', () => {
    const [from, to] = [(0, record_follows_fixture_js_1.followsAuthored)(before), (0, record_follows_fixture_js_1.followsAuthored)()];
    const said = (0, follower_words_js_1.followerChangeSentences)(from, to);
    strict_1.default.equal(said.length, 4);
    const line = said.find((one) => one.startsWith('Each Line'));
    strict_1.default.match(line, /while it has a date in “Stops on” and the Order it links to/u);
    strict_1.default.match(line, /It follows only while it is “Planned” or “Scheduled”/u);
    strict_1.default.match(line, /“Call off” or “Drop” calls the Collection off/u);
    strict_1.default.match(line, /Nothing runs by itself/u);
    strict_1.default.deepEqual((0, follower_words_js_1.followerChangeSentences)(to, to), []);
    strict_1.default.match((0, follower_words_js_1.followerChangeSentences)(to, from)[0], /no longer follows its/u);
});
(0, node_test_1.default)('the form and the AI drafter propose the same member', async () => {
    const definition = (0, index_js_1.normalizeApplicationPackage)((0, record_follows_fixture_js_1.followsAuthored)(before));
    const targets = customization.customizationTargets(definition);
    const offers = customization.changeKindOffers(index_js_2.followerKind, targets);
    const at = offers.findIndex((one) => one.button === (0, record_follows_fixture_js_1.generate)(record_follows_fixture_js_1.LINE, 'collection'));
    strict_1.default.ok(at >= 0, 'the line’s button is offered');
    const input = customization.changeKindFormInput(index_js_2.followerKind, offers[at], {
        dateFrom: (0, record_follows_fixture_js_1.id)('field', `${record_follows_fixture_js_1.LINE}_stops_on`),
        dateTo: (0, record_follows_fixture_js_1.id)('field', 'collection_day'),
        above: (0, record_follows_fixture_js_1.id)('relation', `${record_follows_fixture_js_1.LINE}_parent`),
        [`aboveStages:${(0, record_follows_fixture_js_1.id)('state', 'order_confirmed')}`]: 'yes',
        [`follows:${(0, record_follows_fixture_js_1.id)('state', 'collection_planned')}`]: 'yes',
        [`follows:${(0, record_follows_fixture_js_1.id)('state', 'collection_scheduled')}`]: 'yes',
        [`callOff:${(0, record_follows_fixture_js_1.act)('collection', 'call_off')}`]: 'yes',
        [`callOff:${(0, record_follows_fixture_js_1.act)('collection', 'drop')}`]: 'yes',
        takeUp: (0, record_follows_fixture_js_1.act)('collection', 'plan_again'),
    });
    strict_1.default.deepEqual(input, { ...(0, record_follows_fixture_js_1.lineFollower)(), stages: [] });
    const [built] = customization.changeKindMembers(index_js_2.followerKind, input, targets);
    const answers = [
        {
            name: customization.CHOOSE_CUSTOMIZATION_KINDS_TOOL,
            input: { kinds: ['declareFollower'] },
        },
        { name: customization.DRAFT_CUSTOMIZATION_TOOL, input },
    ];
    let asked = 0;
    const model = {
        modelId: 'declare-follower',
        next: () => {
            const answer = answers[asked];
            asked += 1;
            return Promise.resolve({
                text: answer ? '' : 'no tool',
                toolCalls: answer ? [{ id: `c${String(asked)}`, ...answer }] : [],
            });
        },
    };
    const result = await customization.draftPatchFromRequest(model, 'When a line stops, a collection job must stand on that day', targets, { maximumRepairs: 0 });
    strict_1.default.ok('status' in result && result.status === 'parsed', JSON.stringify(result).slice(0, 400));
    strict_1.default.deepEqual(result.patch, built);
});
(0, node_test_1.default)('the table: what one press does to the follower', () => {
    const entry = {
        date: { from: 'a', to: 'b' },
        takeUpOperationId: 'up',
    };
    const job = (more = {}) => ({
        recordId: 'J',
        revision: 1,
        day: '2031-06-12',
        title: 'J',
        calledOff: false,
        started: false,
        callOff: 'off',
        billed: false,
        ...more,
    });
    const on = (day, needed = day !== null) => ({ day, needed });
    const [d12, d15] = [on('2031-06-12'), on('2031-06-15')];
    const says = (...args) => {
        const found = (0, record_follows_js_1.followAct)(...args);
        return found && (found.act === 'leave' ? found.why : found.act);
    };
    const none = on(null);
    const rows = [
        ['given', says(entry, none, d12, []), 'make'],
        ['a new record', says(entry, undefined, d12, []), 'make'],
        ['never made before', says(entry, d12, d15, []), 'make'],
        ['the same day', says(entry, d12, d12, []), null],
        ['moved', says(entry, d12, d15, [job()]), 'move'],
        ['started', says(entry, d12, d15, [job({ started: true })]), 'started'],
        ['billed', says(entry, d12, d15, [job({ billed: true })]), 'billed'],
        [
            'its own day',
            says(entry, d12, d15, [job({ day: '2031-06-14' })]),
            'otherDay',
        ],
        [
            'called off by hand',
            says(entry, d12, d15, [job({ calledOff: true })]),
            'gone',
        ],
        ['taken away', says(entry, d12, none, [job()]), 'callOff'],
        [
            'taken away, started',
            says(entry, d12, none, [job({ started: true })]),
            'started',
        ],
        [
            'no action for it',
            says(entry, d12, none, [job({ callOff: null })]),
            'noAction',
        ],
        ['again', says(entry, none, d15, [job({ calledOff: true })]), 'takeUp'],
        [
            'again, no action',
            says({ date: entry.date }, none, d15, [job({ calledOff: true })]),
            'make',
        ],
        ['again, one stands', says(entry, none, d15, [job()]), 'move'],
        [
            'again, a started one',
            says(entry, none, d15, [job({ started: true })]),
            'started',
        ],
        ['two by hand', says(entry, d12, d15, [job(), job()]), 'several'],
    ];
    for (const [name, found, expected] of rows)
        strict_1.default.equal(found, expected, name);
    strict_1.default.equal((0, record_follows_js_1.dayWords)('2031-06-12'), '12 June 2031');
});
