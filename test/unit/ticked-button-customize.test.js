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
 * TICK-ACT-1: a button over the ticked rows of a list, as Customize, the
 * assistant and the approver see it: a place of the one button block. Two
 * trades: the bills of an office, and the jobs of a repair shop. A company that
 * did not ask for it keeps every byte.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const document_posting_engines_js_1 = require("../../packages/canonical-model/src/document-posting-engines.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const linked_step_js_1 = require("../../packages/canonical-model/src/linked-step.js");
const step_catalog_js_1 = require("../../packages/canonical-model/src/step-catalog.js");
const tick_actions_js_1 = require("../../packages/canonical-model/src/tick-actions.js");
const customization = __importStar(require("../../packages/customization/src/index.js"));
const ticked_button_js_1 = require("../../packages/customization/src/ticked-button.js");
const staff_review_kinds_js_1 = require("../../packages/postgres-provider/src/staff-review-kinds.js");
const tick_actions_js_2 = require("../../apps/web/src/tick-actions.js");
const company_rule_fixture_js_1 = require("../helpers/company-rule-fixture.js");
const line_host_fixture_js_1 = require("../helpers/line-host-fixture.js");
const monthly_books_designs_js_1 = require("../helpers/monthly-books-designs.js");
const posting_rule_fixture_js_1 = require("../helpers/posting-rule-fixture.js");
const ticked_buttons_js_1 = require("../helpers/ticked-buttons.js");
const normal = (source) => (0, index_js_1.normalizeApplicationPackage)(structuredClone(source));
const op = (local) => `${monthly_books_designs_js_1.NS}:operation.${local}`;
const JOBS = `${monthly_books_designs_js_1.NS}:surface.custom_job_list`;
const JOB_NAME = `${monthly_books_designs_js_1.NS}:field.custom_job_name`;
const shop = line_host_fixture_js_1.lineTypes;
const plain = (0, monthly_books_designs_js_1.booksAuthored)(shop);
const jobs = (0, ticked_button_js_1.tickedButtonOffers)(plain).find((one) => one.surface === JOBS);
const CLOSE = jobs.type.entries.find((one) => one.name === 'Close');
const closing = {
    list: JOBS,
    label: 'Close the ticked jobs',
    action: CLOSE.operationId,
    together: 'each',
};
const renaming = {
    list: JOBS,
    label: 'Rename',
    action: op('custom_job_update'),
    together: 'all',
    askInRow: [JOB_NAME],
};
const refused = (ticked, on = plain) => {
    try {
        (0, ticked_buttons_js_1.tickedButton)(on, { ...closing, ...ticked });
    }
    catch (error) {
        return error.message;
    }
    return 'accepted';
};
(0, node_test_1.default)('a button is added, changed in its place and taken off; a list without one keeps every byte', () => {
    const close = (0, ticked_buttons_js_1.tickedButton)(plain, closing);
    const on = (0, monthly_books_designs_js_1.booksAuthored)([...shop, close, (0, ticked_buttons_js_1.tickedButton)(plain, renaming)]);
    strict_1.default.deepEqual((0, tick_actions_js_1.bindTickActions)(normal(on)).map((one) => [
        one.button,
        one.kind,
        one.does,
        one.together,
        one.asks.map((ask) => [ask.label, ask.per]),
    ]), [
        ['Close the ticked jobs', 'move', 'Close', 'each', []],
        ['Rename', 'setField', 'Change fields', 'all', [['Name', 'row']]],
    ]);
    const chain = [...shop, close, (0, ticked_buttons_js_1.tickedButton)(plain, renaming)];
    const changed = (0, monthly_books_designs_js_1.booksAuthored)([
        ...chain,
        (0, ticked_buttons_js_1.tickedButton)(on, { ...closing, label: 'Finish them', together: 'all' }, closing.label),
    ]);
    strict_1.default.deepEqual((0, tick_actions_js_1.bindTickActions)(changed).map((one) => [one.button, one.together]), [
        ['Finish them', 'all'],
        ['Rename', 'all'],
    ]);
    const off = (0, monthly_books_designs_js_1.booksAuthored)([
        ...shop,
        close,
        (0, ticked_buttons_js_1.tickedButton)((0, monthly_books_designs_js_1.booksAuthored)([...shop, close]), closing, closing.label, true),
    ]);
    strict_1.default.deepEqual((0, tick_actions_js_1.bindTickActions)(off), []);
    strict_1.default.deepEqual(on.permissions, plain.permissions);
    strict_1.default.deepEqual(on.operations, plain.operations);
    const floors = (authored) => (0, document_posting_engines_js_1.postingOperationReaderFloors)(normal(authored)).includes(tick_actions_js_1.TICK_ACTIONS_OPERATION_READER);
    strict_1.default.deepEqual([plain, on, off].map(floors), [false, true, false]);
});
(0, node_test_1.default)('what cannot be done on ticked rows is refused in words', () => {
    strict_1.default.match(refused({ askOnce: [JOB_NAME] }), /asks for a field that its action does not take/u);
    strict_1.default.match(refused({ ...renaming, askInRow: [] }), /asks for at least one/u);
    strict_1.default.match(refused({ action: op('custom_job_create') }), /Choose what the button does/u);
    strict_1.default.match(refused({ addUp: JOB_NAME }), /no number of these rows/u);
    strict_1.default.match(refused({ label: 'close  THE ticked jobs' }, (0, monthly_books_designs_js_1.booksAuthored)([...shop, (0, ticked_buttons_js_1.tickedButton)(plain, closing)])), /has a button .* already/u);
    // Where the books say so, only one of the two is offered.
    const office = (0, monthly_books_designs_js_1.booksAuthored)([(0, monthly_books_designs_js_1.supplierTypes)()]);
    const bills = `${monthly_books_designs_js_1.NS}:surface.custom_office_bill_list`;
    strict_1.default.match(refused({
        list: bills,
        action: op('custom_office_allocation_create'),
        together: 'each',
    }, office), /only be done for all ticked rows or for none/u);
    strict_1.default.match(refused({
        list: bills,
        action: op('custom_office_bill_action_issue'),
        together: 'all',
    }, office), /only be done row by row/u);
    // A draft written by hand is asked the same.
    const forged = structuredClone((0, ticked_buttons_js_1.tickedButton)(plain, closing));
    forged.target.operationId = op('custom_tool_update');
    strict_1.default.match((0, ticked_button_js_1.newTickedButtonProblem)((0, monthly_books_designs_js_1.booksAuthored)([...shop, forged]), [
        forged,
    ]), /cannot be done on ticked rows of this list/u);
});
(0, node_test_1.default)('a button whose action went is idle: it does nothing, says why, and stops no other change', () => {
    const on = (0, monthly_books_designs_js_1.booksAuthored)([...shop, (0, ticked_buttons_js_1.tickedButton)(plain, closing)]);
    const without = structuredClone(on);
    const close = without.operations.find((one) => one.operationId === CLOSE.operationId);
    close.lifecycle = 'retired';
    strict_1.default.deepEqual((0, tick_actions_js_1.bindTickActions)(without), []);
    strict_1.default.match((0, ticked_button_js_1.tickedButtonOffers)(without).find((one) => one.surface === JOBS)
        .existing[0].idle, /cannot be done on ticked rows/u);
    strict_1.default.match((0, ticked_button_js_1.tickedButtonSentences)(on, without)[0], /the button “Close the ticked jobs” stops working/u);
});
(0, node_test_1.default)('a move says what it writes and is offered as it can be done: by a posting rule, a warning, a credit limit, the steps of a company rule', () => {
    const rowsOf = (from, key) => from[key];
    const moveOf = (design, local) => rowsOf(design, 'stateMachines')
        .flatMap((machine) => rowsOf(machine, 'transitions'))
        .find(({ transitionId }) => transitionId === (0, posting_rule_fixture_js_1.step)(local));
    const told = (design, entity) => Object.fromEntries((0, tick_actions_js_1.tickedTypes)(design)
        .get(entity)
        .entries.filter(({ kind }) => kind === 'move')
        .map(({ name, effects, ticked }) => [
        name,
        [...effects, ticked.together.join(' ')].join(' '),
    ]));
    const POSTS = 'It posts to the books. each';
    const { authored } = (0, posting_rule_fixture_js_1.postingRuleCustomized)([posting_rule_fixture_js_1.forfeitMember]);
    strict_1.default.deepEqual(told(authored, posting_rule_fixture_js_1.DEPOSIT), {
        Forfeit: POSTS,
        Return: 'all each',
        Restore: POSTS,
        Recheck: 'all each',
    });
    // An ended rule posts nothing more, and still takes back what it posted.
    const ended = structuredClone(authored);
    rowsOf(ended, 'postingRules')[0].retired = true;
    strict_1.default.equal(told(ended, posting_rule_fixture_js_1.DEPOSIT).Forfeit, 'all each');
    strict_1.default.equal(told(ended, posting_rule_fixture_js_1.DEPOSIT).Restore, POSTS);
    // A warning is worked out for one record, after the one before it.
    const warned = structuredClone(authored);
    moveOf(warned, 'deposit_return').conditions = [
        { kind: 'clocksStopped', otherwise: 'warn' },
    ];
    strict_1.default.equal(told(warned, posting_rule_fixture_js_1.DEPOSIT).Return, 'each');
    strict_1.default.throws(() => (0, ticked_buttons_js_1.tickedButton)(warned, {
        list: posting_rule_fixture_js_1.DEPOSIT.replace(':entity.', ':surface.') + '_list',
        label: 'Return them',
        action: posting_rule_fixture_js_1.DEPOSIT.replace(':entity.', ':operation.') + '_action_return',
        together: 'all',
    }), /can only be done row by row/u);
    // To let a record through at its credit limit, its own page is needed.
    const limited = structuredClone(authored);
    moveOf(limited, 'deposit_return').conditions = [
        { kind: 'creditLimit', otherwise: 'warn' },
    ];
    strict_1.default.equal(told(limited, posting_rule_fixture_js_1.DEPOSIT).Return, undefined);
    moveOf(limited, 'deposit_return').conditions = [
        { kind: 'creditLimit', otherwise: 'refuse' },
    ];
    strict_1.default.equal(told(limited, posting_rule_fixture_js_1.DEPOSIT).Return, 'all each');
    // Steps that only a company rule proposes are the move's as well.
    const ruled = (0, company_rule_fixture_js_1.hireAuthored)([
        customization.preparePatchForRecording(customization.CustomizationPatchSchema.parse((0, company_rule_fixture_js_1.cleaningRule)())),
    ]);
    const returned = rowsOf(ruled, 'stateMachines')
        .flatMap((machine) => rowsOf(machine, 'transitions'))
        .find(({ transitionId }) => transitionId === company_rule_fixture_js_1.RETURNED);
    delete returned.linkedSteps;
    strict_1.default.equal(told(ruled, company_rule_fixture_js_1.HIRE)[String(returned.label)], undefined);
    delete ruled.logicBlocks;
    strict_1.default.ok(told(ruled, company_rule_fixture_js_1.HIRE)[String(returned.label)]);
});
(0, node_test_1.default)('settling is offered only where a payment can be made whole by a press', () => {
    const pays = (authored) => (0, ticked_button_js_1.tickedButtonOffers)(authored)
        .find((one) => one.surface.endsWith('custom_office_bill_list'))
        .type.entries.some((one) => one.kind === 'settle');
    strict_1.default.equal(pays((0, monthly_books_designs_js_1.booksAuthored)([(0, monthly_books_designs_js_1.supplierTypes)()])), true);
    const asks = {
        kind: 'addField',
        entity: `${monthly_books_designs_js_1.NS}:entity.custom_office_payment`,
        field: { label: 'Reason', type: 'text', required: true },
    };
    strict_1.default.equal(pays((0, monthly_books_designs_js_1.booksAuthored)([(0, monthly_books_designs_js_1.supplierTypes)(), asks])), false);
});
(0, node_test_1.default)('an entry that pays is started by a yes to ticked rows and by nothing else', () => {
    const office = (0, monthly_books_designs_js_1.booksAuthored)([(0, monthly_books_designs_js_1.supplierTypes)()]);
    for (const entry of Object.values(step_catalog_js_1.STEP_CATALOG)) {
        if (entry.onlyByYes) {
            strict_1.default.equal(entry.proposable, undefined, entry.kind);
            strict_1.default.ok(entry.notAStep, entry.kind);
            for (const { operationId } of office.operations)
                for (const entity of ['bill', 'payment', 'allocation'])
                    strict_1.default.notEqual((0, linked_step_js_1.linkableAction)(office, operationId, `${monthly_books_designs_js_1.NS}:entity.custom_office_${entity}`)?.kind, entry.kind, `${entry.kind} can be a step of another action`);
        }
        if (entry.posts && entry.ticked)
            strict_1.default.deepEqual(entry.ticked.together, [entry.ticked.by === 'row' ? 'each' : 'all'], entry.kind);
    }
});
(0, node_test_1.default)('the design is walked once, however many lists and actions it has', () => {
    const large = structuredClone(plain);
    const jobType = large.entities.find((one) => String(one.entityId).endsWith('custom_job'));
    for (let at = 0; at < 100; at += 1)
        large.entities.push({
            ...jobType,
            entityId: `${monthly_books_designs_js_1.NS}:entity.custom_type_${String(at)}`,
        });
    const walks = {};
    const counted = new Proxy(large, {
        get(target, key) {
            if (Array.isArray(target[key]))
                walks[key] = (walks[key] ?? 0) + 1;
            return target[key];
        },
    });
    (0, tick_actions_js_1.tickedTypes)(counted);
    for (const key of ['operations', 'fields', 'stateMachines', 'entities'])
        strict_1.default.ok((walks[key] ?? 0) <= 4, `${key} is read ${String(walks[key])} times`);
});
(0, node_test_1.default)('the approver reads what the button does, on how many rows, and that no right is added', () => {
    const to = (0, monthly_books_designs_js_1.booksAuthored)([...shop, (0, ticked_buttons_js_1.tickedButton)(plain, closing)]);
    const [sentence, ...more] = (0, ticked_button_js_1.tickedButtonSentences)(plain, to);
    strict_1.default.equal(more.length, 0);
    strict_1.default.match(sentence, /“Job” gets the button “Close the ticked jobs” over the ticked rows\. It does “Close”/u);
    strict_1.default.match(sentence, /at most 50 at a time/u);
    strict_1.default.match(sentence, /a refused one is named, and the others are done/u);
    strict_1.default.match(sentence, /No permission is added/u);
    strict_1.default.match((0, ticked_button_js_1.tickedButtonSentences)(to, plain)[0], /no longer has the button/u);
    strict_1.default.deepEqual((0, ticked_button_js_1.tickedButtonSentences)(to, to), []);
});
(0, node_test_1.default)('a ready list and its button are written when they are drafted: another catalogue, or none, replays to the same bytes', () => {
    const base = (0, monthly_books_designs_js_1.booksAuthored)([(0, monthly_books_designs_js_1.supplierTypes)()]);
    const targets = customization.customizationTargets(normal(base));
    const ready = targets.lists
        .flatMap((one) => one.ofSource?.ready ?? [])
        .find((one) => one.label === 'Bills to pay');
    const parsed = customization.parseCustomizationPatch(JSON.parse(JSON.stringify({ kind: 'changeSet', patches: ready.patches })));
    strict_1.default.ok(parsed.status === 'parsed', JSON.stringify(parsed).slice(0, 400));
    const recorded = customization.recordedChange(parsed.patch, normal(base));
    const replay = () => {
        const result = customization.applyCustomizationPatches(base, [recorded], undefined, undefined, undefined, undefined, undefined, true);
        strict_1.default.ok(result.status === 'applied', JSON.stringify(result));
        return result.authored;
    };
    const now = replay();
    strict_1.default.deepEqual((0, tick_actions_js_1.bindTickActions)(now).map((one) => [one.button, one.kind, one.together]), [['Pay', 'settle', 'all']]);
    const catalogue = step_catalog_js_1.STEP_CATALOG;
    const { settle } = catalogue;
    const others = [
        [
            'other words',
            {
                ...settle,
                ticked: { ...settle.ticked, says: 'Something else.' },
            },
            1,
        ],
        [
            'other ways',
            {
                ...settle,
                ticked: { ...settle.ticked, together: ['each'] },
            },
            0,
        ],
        ['no longer ticked', { ...settle, ticked: undefined }, 0],
    ];
    for (const [what, entry, buttons] of others) {
        catalogue.settle = entry;
        try {
            strict_1.default.equal(JSON.stringify(replay()), JSON.stringify(now), what);
            // The button is idle, the list stays, and Customize opens.
            strict_1.default.equal((0, tick_actions_js_1.bindTickActions)(now).length, buttons, what);
            strict_1.default.ok(customization.customizationTargets(normal(now)).lists.length);
        }
        finally {
            catalogue.settle = settle;
        }
    }
});
(0, node_test_1.default)('it is closed where people sign in, by its place and by its runner', () => {
    strict_1.default.ok(staff_review_kinds_js_1.STAFF_PARTS_CLOSED.untilOwnReview.addPopupActionRevision.includes('kind=tickedRows'), 'a button over ticked rows is open where people sign in');
    // Whoever adds one has it reviewed first; the runner there cannot pay.
    strict_1.default.match((0, node_fs_1.readFileSync)('apps/api/src/pilot-composition-root.ts', 'utf8'), /tickRun: tickRun\([^;]*?withoutEngine\(engines, 'settle'\)/u);
});
(0, node_test_1.default)('amounts of two currencies are never one sum', () => {
    const amount = (unit, value) => ({
        unit,
        value,
        money: true,
    });
    strict_1.default.deepEqual((0, tick_actions_js_2.tickTotals)([
        amount('CAD', '100.10'),
        amount('USD', '5'),
        amount('CAD', '0.2'),
    ]).map(({ unit, value }) => `${unit} ${value}`), ['CAD 100.3', 'USD 5']);
});
(0, node_test_1.default)('the assistant drafts the same member as the form', async () => {
    const targets = customization.customizationTargets(normal(plain));
    const { list, label, ...ticked } = closing;
    const input = {
        kind: 'addPopupActionRevision',
        button: {
            option: (0, ticked_button_js_1.tickedOptionId)({ surface: list }),
            label,
            inputs: [],
            ticked,
        },
    };
    const seen = [];
    const answers = [
        {
            name: customization.CHOOSE_CUSTOMIZATION_KINDS_TOOL,
            input: { kinds: ['addPopupActionRevision'] },
        },
        { name: customization.DRAFT_CUSTOMIZATION_TOOL, input },
    ];
    const result = await customization.draftPatchFromRequest({
        modelId: 'ticked-button',
        next(request) {
            seen.push(request);
            const answer = answers[seen.length - 1];
            return Promise.resolve({
                text: answer ? '' : 'no tool',
                toolCalls: answer
                    ? [{ id: `c${String(seen.length)}`, ...answer }]
                    : [],
            });
        },
    }, 'Let us tick several jobs and close them together', targets, { maximumRepairs: 0 });
    strict_1.default.ok('status' in result && result.status === 'parsed', JSON.stringify(result).slice(0, 400));
    // Each press of either gives the button and its version IDs of their own.
    const own = (member) => {
        const { actionId, revisionId, ...rest } = member;
        strict_1.default.ok(actionId && revisionId);
        return rest;
    };
    strict_1.default.deepEqual(own(result.patch), own((0, ticked_buttons_js_1.tickedButton)(plain, closing)));
    strict_1.default.ok((0, monthly_books_designs_js_1.booksChain)([...shop, result.patch]).status === 'applied');
});
