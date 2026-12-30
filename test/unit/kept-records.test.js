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
 * JOB-RIGHT-1: "what was agreed stays" and "no longer offered, old records
 * keep it", as Customize, the assistant and the approver see them; and the
 * refusal of a second action into the stage that posts.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_path_1 = require("node:path");
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const move_condition_js_1 = require("../../packages/canonical-model/src/move-condition.js");
const document_posting_engines_js_1 = require("../../packages/canonical-model/src/document-posting-engines.js");
const posting_entrances_js_1 = require("../../packages/canonical-model/src/posting-entrances.js");
const kept_records_js_1 = require("../../packages/canonical-model/src/kept-records.js");
const customization = __importStar(require("../../packages/customization/src/index.js"));
const index_js_2 = require("../../packages/customization/src/change-kinds/index.js");
const kept_records_fixture_js_1 = require("../helpers/kept-records-fixture.js");
const kept_figures_fixture_js_1 = require("../helpers/kept-figures-fixture.js");
const three_in_one_setup_js_1 = require("../helpers/three-in-one-setup.js");
const part_pairs_run_js_1 = require("../helpers/part-pairs-run.js");
const base = JSON.parse((0, node_fs_1.readFileSync)((0, node_path_1.resolve)('apps/web/release/app.authored.json'), 'utf8'));
const parse = (input) => {
    const parsed = customization.parseCustomizationPatch(input);
    strict_1.default.equal(parsed.status, 'parsed', JSON.stringify(parsed));
    return parsed.patch;
};
const TYPES = { kind: 'changeSet', patches: (0, kept_records_fixture_js_1.keptPatches)() };
const apply = (...changes) => customization.applyCustomizationPatches(base, [TYPES, ...changes].map(parse));
const authored = (...changes) => {
    const applied = apply(...changes);
    strict_1.default.equal(applied.status, 'applied', JSON.stringify(applied).slice(0, 400));
    return applied.authored;
};
const refused = (...changes) => {
    const outcome = apply(...changes);
    strict_1.default.equal(outcome.status, 'refused');
    return outcome;
};
const normal = (source) => (0, index_js_1.normalizeApplicationPackage)(structuredClone(source));
const operationCatalogReader = (source) => Math.max(0, ...(0, document_posting_engines_js_1.postingOperationReaderFloors)(source));
const targetsOf = (source) => customization.customizationTargets(normal(source));
(0, node_test_1.default)('the shipped application holds nothing new: its bytes are what they were', () => {
    const text = (0, node_fs_1.readFileSync)((0, node_path_1.resolve)('apps/web/release/app.authored.json'), 'utf8');
    strict_1.default.doesNotMatch(text, /"keeps"|"partsBack"|"partsBilled"/u);
});
(0, node_test_1.default)('a design without either rule holds nothing new', () => {
    const plain = authored();
    strict_1.default.equal((0, kept_records_js_1.declaresKeptRecords)(plain), false);
    strict_1.default.doesNotMatch(JSON.stringify(normal(plain)), /"keeps"/u);
    strict_1.default.equal((0, kept_records_js_1.keptRecordsProblem)(plain), null);
});
(0, node_test_1.default)('both rules are written on the Archive operation, and taken off again to the same bytes', () => {
    const plain = authored();
    const ruled = authored(kept_records_fixture_js_1.KEPT.while, kept_records_fixture_js_1.KEPT.links);
    strict_1.default.equal((0, kept_records_js_1.declaresKeptRecords)(ruled), true);
    strict_1.default.equal((0, kept_records_js_1.keptRecordsProblem)(normal(ruled)), null);
    strict_1.default.ok(operationCatalogReader(normal(ruled)) >= kept_records_js_1.KEPT_RECORDS_OPERATION_READER);
    strict_1.default.ok(operationCatalogReader(normal(plain)) < kept_records_js_1.KEPT_RECORDS_OPERATION_READER);
    const off = authored(kept_records_fixture_js_1.KEPT.while, kept_records_fixture_js_1.KEPT.links, { ...kept_records_fixture_js_1.KEPT.while, states: [], linkedStates: [], actions: [] }, { ...kept_records_fixture_js_1.KEPT.links, links: [] });
    strict_1.default.equal(JSON.stringify(off), JSON.stringify(plain));
});
(0, node_test_1.default)('the approver reads what stays, which actions still take it out, and what it means to end one', () => {
    const plain = normal(authored());
    const ruled = normal(authored(kept_records_fixture_js_1.KEPT.while, kept_records_fixture_js_1.KEPT.links));
    const [stays, ends] = (0, kept_records_js_1.keptRecordLines)(plain, ruled);
    strict_1.default.equal([stays, ends].sort().join('\n'), [
        'A Kinds of work record can be archived while Tasks still name it: it is then no longer offered. Old Tasks keep it, with its name and what they read from it, and can still be edited. Nobody can choose it for a new one. Restoring it offers it again.',
        'While the linked Jobs is Agreed or Closed, a Sections record that is Included stays as it is: nobody can edit, archive or restore it, link it to another Jobs, or add, change or remove its lines. “Include” and “Leave out” are refused then too. No other Sections record can be made or linked there.',
    ].join('\n'));
    strict_1.default.deepEqual((0, kept_records_js_1.keptRecordLines)(ruled, ruled), []);
    strict_1.default.equal((0, kept_records_js_1.keptRecordLines)(ruled, plain).length, 2);
});
(0, node_test_1.default)('the approver reads which actions are judged by what they change', () => {
    const made = (0, three_in_one_setup_js_1.composeSteps)([...kept_figures_fixture_js_1.FIGURES_SETUP]).authored;
    const ruled = (0, three_in_one_setup_js_1.composeSteps)([...kept_figures_fixture_js_1.FIGURES_SETUP, kept_figures_fixture_js_1.FIGURES_RULE]).authored;
    strict_1.default.deepEqual((0, kept_records_js_1.keptRecordLines)(made, ruled), [
        'While the linked Jobs is Agreed or Closed, a Sections record that is Included, Seen or Aside stays as it is: nobody can edit, archive or restore it, link it to another Jobs, or add, change or remove its lines. “Include” is refused then too. “Approve” and “Withdraw” still work, and change what is Included, Seen or Aside. “Look over”, “Look again”, “Set aside” and “Count again”, “Finish”, “Finish with an extra”, “Not finished”, “Drop” and “Take up again” on its Tasks, “Skip” and “Need again” on its Materials and “Skip” and “Need again” on its Outside work still work, but one is refused when it would change “Price” of the Jobs or “Tasks to do and done” or “Outside cost” of the Sections record, or which lines count there. “Hours done” and “Materials needed” of the Sections record can still change. A new Sections record can still be made there.',
    ]);
});
(0, node_test_1.default)('a refusal names an action that is possible from where the records stand', () => {
    const { authored: design } = (0, three_in_one_setup_js_1.composeSteps)([...kept_figures_fixture_js_1.FIGURES_SETUP]);
    const { entity, linkedStates, states, actions } = kept_figures_fixture_js_1.FIGURES_RULE.draft();
    const says = (own, linked) => kept_records_js_1.KEPT_SENTENCES.figures((0, kept_records_js_1.keptWhileWords)(design, entity, {
        relationId: kept_records_fixture_js_1.KEPT.while.link,
        linkedEntityId: 'northstar.app:entity.custom_jobs',
        linkedStateIds: linkedStates,
        stateIds: states,
        transitionIds: actions,
    }, {
        own: `northstar.app:state.${kept_records_fixture_js_1.SECTIONS}_${own}`,
        linked: linked && `northstar.app:state.custom_jobs_${linked}`,
    }), ['Price'])
        .split('Nothing was changed. ')
        .at(-1);
    strict_1.default.equal(says('included', 'closed'), 'Use “Withdraw” on the Sections record instead.');
    strict_1.default.equal(says('seen', 'agreed'), 'To change it, first use “Back to quote” on the Jobs.');
    strict_1.default.equal(says('seen', 'closed'), 'No action of the Jobs leads back from where it is now.');
    // Where the job stands is not told to who may not open it.
    strict_1.default.equal(says('seen', null), 'Ask somebody who may open the Jobs.');
});
(0, node_test_1.default)('what cannot be kept is refused in words', () => {
    const state = (local) => `northstar.app:state.${local}`;
    const cases = [
        [[{ ...kept_records_fixture_js_1.KEPT.while, states: [] }], /at least one stage on each side/u],
        [
            [{ ...kept_records_fixture_js_1.KEPT.while, states: [state(`${kept_records_fixture_js_1.SECTIONS}_new`)] }],
            /The first stage of a record type is not one of them/u,
        ],
        [
            [{ ...kept_records_fixture_js_1.KEPT.while, linkedStates: [state('custom_jobs_quote')] }],
            /The first stage of a record type is not one of them/u,
        ],
        [[kept_records_fixture_js_1.KEPT.while, kept_records_fixture_js_1.KEPT.while], /already stays as it is/u],
        [
            [
                {
                    ...kept_records_fixture_js_1.KEPT.while,
                    actions: ['northstar.app:transition.custom_jobs_agree'],
                },
            ],
            /does not touch the stages you ticked/u,
        ],
        [
            [{ ...kept_records_fixture_js_1.KEPT.while, states: [], linkedStates: [], actions: [] }],
            /no such rule to take off/u,
        ],
        [
            [{ ...kept_records_fixture_js_1.KEPT.while, entity: 'northstar.app:entity.party' }],
            /a record type you built/u,
        ],
        [
            [{ ...kept_records_fixture_js_1.KEPT.links, entity: 'northstar.app:entity.party' }],
            /a record type you built/u,
        ],
        [
            [
                {
                    ...kept_records_fixture_js_1.KEPT.links,
                    links: ['northstar.app:relation.custom_sections_job'],
                },
            ],
            /cannot stay when a Kinds of work record is archived/u,
        ],
        [[kept_records_fixture_js_1.KEPT.links, kept_records_fixture_js_1.KEPT.links], /can already be archived/u],
        // The Job a Section stays with is itself never archived from under it.
        [
            [
                kept_records_fixture_js_1.KEPT.while,
                {
                    kind: 'declareKeptLinks',
                    entity: 'northstar.app:entity.custom_jobs',
                    links: [kept_records_fixture_js_1.KEPT.while.link],
                },
            ],
            /cannot stay when a Jobs record is archived/u,
        ],
    ];
    for (const [changes, says] of cases)
        strict_1.default.match(refused(...changes).message, says);
});
(0, node_test_1.default)('the compiler refuses a rule the writer could not decide', () => {
    const broken = authored(kept_records_fixture_js_1.KEPT.while);
    const archive = broken.operations.find((o) => o.effect.keeps);
    const rule = archive.effect.keeps
        .whileLinked[0];
    rule.stateIds = [`northstar.app:state.${kept_records_fixture_js_1.SECTIONS}_new`];
    strict_1.default.match((0, kept_records_js_1.keptRecordsProblem)(broken).rule, /never in the first stage/u);
});
(0, node_test_1.default)('an action the customer decides, and a lifecycle the platform moves, are never said to be stopped', () => {
    const design = authored(kept_records_fixture_js_1.KEPT.while);
    design.customerLinks = [
        {
            lifecycle: 'active',
            purpose: {
                kind: 'decide',
                approveOperationId: `northstar.app:operation.${kept_records_fixture_js_1.SECTIONS}_action_include`,
                declineOperationId: `northstar.app:operation.${kept_records_fixture_js_1.SECTIONS}_action_leave_out`,
            },
        },
    ];
    strict_1.default.match((0, kept_records_js_1.keptRecordsProblem)(design).rule, /an action a customer decides on a link is one of them/u);
    strict_1.default.match((0, kept_records_js_1.keptRecordsProblem)(authored(kept_records_fixture_js_1.KEPT.while), new Set()).rule, /from a type only its own actions move/u);
});
(0, node_test_1.default)('the form and the assistant propose the same change', async () => {
    const targets = targetsOf(authored());
    for (const [kind, member, form] of [
        [
            index_js_2.keptWhileKind,
            kept_records_fixture_js_1.KEPT.while,
            Object.fromEntries([
                ...kept_records_fixture_js_1.KEPT.while.linkedStates.map((id) => [`linkedStates:${id}`, 'yes']),
                ...kept_records_fixture_js_1.KEPT.while.states.map((id) => [`states:${id}`, 'yes']),
            ]),
        ],
        [
            index_js_2.keptLinksKind,
            kept_records_fixture_js_1.KEPT.links,
            Object.fromEntries(kept_records_fixture_js_1.KEPT.links.links.map((id) => [`links:${id}`, 'yes'])),
        ],
    ]) {
        const offers = customization.changeKindOffers(kind, targets);
        const offer = offers.find((one) => one.entityId === member.entity);
        strict_1.default.ok(offer, kind.kind);
        const input = customization.changeKindFormInput(kind, offer, form);
        strict_1.default.deepEqual(input, member);
        let at = 0;
        const answers = [
            {
                name: customization.CHOOSE_CUSTOMIZATION_KINDS_TOOL,
                input: { kinds: [kind.kind] },
            },
            { name: customization.DRAFT_CUSTOMIZATION_TOOL, input: member },
        ];
        const drafted = await customization.draftPatchFromRequest({
            modelId: 'kept-records',
            next: () => {
                const answer = answers[at];
                at += 1;
                return Promise.resolve({
                    text: answer ? '' : 'no tool',
                    toolCalls: answer ? [{ id: `c${String(at)}`, ...answer }] : [],
                });
            },
        }, 'What was agreed must stay', targets, { maximumRepairs: 0 });
        strict_1.default.ok('status' in drafted && drafted.status === 'parsed', JSON.stringify(drafted).slice(0, 400));
        strict_1.default.deepEqual(drafted.patch, customization.changeKindMembers(kind, input, targets)[0]);
    }
});
(0, node_test_1.default)('an action beside the one that posts is refused, whichever comes last', () => {
    const says = /“Agree by phone” would bring Orders to “Agreed” and post nothing to the books: only “Agree” posts there\./u;
    for (const order of [
        ['stage.plain', 'books.order', 'stage.second'],
        ['stage.plain', 'stage.second', 'books.order'],
    ]) {
        const tried = (0, part_pairs_run_js_1.tryParts)(order.map(part_pairs_run_js_1.partOf));
        strict_1.default.notEqual(tried.stage, 'worked', order.join());
        strict_1.default.match(tried.said ?? '', says);
    }
});
(0, node_test_1.default)('an app that has such an action already is left as it is, and can still be changed', () => {
    const two = (0, part_pairs_run_js_1.tryParts)(['stage.plain', 'books.order'].map(part_pairs_run_js_1.partOf)).authored;
    const machine = two.stateMachines.find((m) => String(m.entity.targetId).endsWith('custom_orders'));
    strict_1.default.deepEqual((0, posting_entrances_js_1.unpostedEntrances)(two), []);
    const agree = machine.transitions.find((t) => t.label === 'Agree');
    machine.transitions.push({
        ...agree,
        label: 'Agree by phone',
        transitionId: `${String(agree.transitionId)}_by_phone`,
    });
    strict_1.default.equal((0, posting_entrances_js_1.unpostedEntrances)(two).length, 1);
    const more = parse({
        kind: 'addRecordType',
        label: 'Notes',
        companyOwnership: 'entityOwned',
        fields: [{ label: 'Name', type: 'text', required: true }],
    });
    strict_1.default.equal(customization.applyCustomizationPatches(two, [more]).status, 'applied');
});
(0, node_test_1.default)('a runtime that cannot read the two new waits refuses the release', () => {
    const floors = (parts) => {
        const tried = (0, part_pairs_run_js_1.tryParts)(parts.map(part_pairs_run_js_1.partOf));
        strict_1.default.equal(tried.stage, 'worked', tried.said);
        return operationCatalogReader(normal(tried.authored));
    };
    const stock = ['stage.plain', 'stock.lines'];
    strict_1.default.ok(floors(stock) < move_condition_js_1.PARTS_SETTLED_OPERATION_READER);
    strict_1.default.ok(floors([...stock, 'rule.partsBack']) >= move_condition_js_1.PARTS_SETTLED_OPERATION_READER);
});
(0, node_test_1.default)('only an action a record can make unposted is said not to post', () => {
    const N = 'northstar.app:';
    const move = (name, from, to) => ({
        operationId: `${N}operation.${name}`,
        lifecycle: 'active',
        label: name,
        effect: {
            kind: 'transitionStateEffect',
            entity: { targetId: `${N}entity.bill` },
            transition: { targetId: `${N}transition.${name}` },
            fromStateId: from,
            toStateId: to,
        },
    });
    const plain = [
        move('ready', 'draft', 'ready'),
        move('not_ready', 'ready', 'draft'),
        move('issue', 'ready', 'issued'),
        move('pay', 'issued', 'paid'),
        move('open_again', 'paid', 'issued'),
    ];
    const second = [...plain, move('by_phone', 'draft', 'issued')];
    const queries = {
        postingRules: {
            rules: [
                {
                    sourceTypeId: `${N}entity.bill`,
                    post: { transitionId: `${N}transition.issue`, toStateId: 'issued' },
                },
            ],
        },
    };
    const says = (operations, name) => (0, posting_entrances_js_1.unpostedMoveSentence)(queries, { operations }, `${N}operation.${name}`);
    for (const name of ['issue', 'open_again', 'pay', 'ready'])
        strict_1.default.equal(says(plain, name), null, name);
    // Beside an action that skips the posting, the way back in skips it too.
    for (const name of ['by_phone', 'open_again'])
        strict_1.default.match(says(second, name) ?? '', /does not write to the books/u);
    strict_1.default.equal(says(second, 'issue'), null);
});
(0, node_test_1.default)('a total over records that only link to a kept record is refused, whichever comes last', () => {
    const N = 'northstar.app:';
    const outside = [
        {
            kind: 'addRecordType',
            label: 'Outside work',
            companyOwnership: 'entityOwned',
            fields: [
                { label: 'Name', type: 'text', required: true },
                {
                    label: 'Cost',
                    type: 'money',
                    currency: { kind: 'fixed', code: 'CAD' },
                    required: true,
                },
                { label: 'Hours', type: 'decimal', scale: 2, required: true },
            ],
        },
        {
            kind: 'addLink',
            entity: `${N}entity.custom_outside_work`,
            target: `${N}entity.${kept_records_fixture_js_1.SECTIONS}`,
            label: 'Section',
            required: false,
        },
    ];
    const total = (of, label, through, adds) => ({
        kind: 'addDerivedValue',
        schemaVersion: 'v6',
        entity: `${N}entity.${of}`,
        value: {
            kind: 'total',
            label,
            relationId: `${N}relation.${through}`,
            operator: 'sum',
            aggregandFieldId: `${N}field.${adds}`,
        },
    });
    const by = (label, adds) => total(kept_records_fixture_js_1.SECTIONS, label, 'custom_outside_work_section', adds);
    const cost = by('Outside cost', 'custom_outside_work_cost');
    const hours = by('Outside hours', 'custom_outside_work_hours');
    const taken = total('custom_jobs', 'Hours to come', `${kept_records_fixture_js_1.SECTIONS}_job`, `${kept_records_fixture_js_1.SECTIONS}_outside_hours`);
    const money = /A Sections record stays as it was agreed with its Jobs, but its total “Outside cost” adds Outside work records that only link to it\. Those can still be changed.*Make them lines of the Sections record, leave that total out, or do without the rule/u;
    for (const changes of [
        [cost, kept_records_fixture_js_1.KEPT.while],
        [kept_records_fixture_js_1.KEPT.while, cost],
    ])
        strict_1.default.match(refused(...outside, ...changes).message, money);
    // Hours are no money, and nobody agreed on them.
    authored(...outside, hours, kept_records_fixture_js_1.KEPT.while);
    // Until the job takes them.
    for (const changes of [
        [hours, taken, kept_records_fixture_js_1.KEPT.while],
        [kept_records_fixture_js_1.KEPT.while, hours, taken],
    ])
        strict_1.default.match(refused(...outside, ...changes).message, /its total “Outside hours” adds Outside work records .*\(“Hours to come” of the Jobs\)/u);
    // Without the rule nothing is asked.
    authored(...outside, cost, hours, taken);
    // And the compiler refuses a design that says it anyway.
    const design = authored(...outside, cost);
    const ruled = authored(...outside, kept_records_fixture_js_1.KEPT.while);
    strict_1.default.equal((0, kept_records_js_1.keptRecordsProblem)(ruled), null);
    strict_1.default.match((0, kept_records_js_1.keptRecordsProblem)({ ...ruled, rollups: design.rollups })?.rule ?? '', money);
});
