"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * BUILDER-EXISTING-1: the boxes of "New record with lines", added to a record
 * type that already exists. The form offers only what is missing and says why
 * a choice is not possible; the reviewer's replay rebuilds the whole change
 * from the choices; nothing the type already stores is touched. A job is an
 * example only.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_path_1 = require("node:path");
const node_test_1 = __importDefault(require("node:test"));
const line_stock_fixture_js_1 = require("../helpers/line-stock-fixture.js");
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
const unbound_permission_acknowledgement_js_1 = require("../../apps/web/scripts/unbound-permission-acknowledgement.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const index_js_2 = require("../../packages/canonical-model/src/index.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const ns = 'northstar.app:';
const rows = (source, key) => (source[key] ?? []);
const JOBS = ns + 'entity.custom_jobs';
const authoredPath = (0, node_path_1.resolve)('apps/web/release/app.authored.json');
/** With the company's own deliveries: stock is taken at cost here. */
const base = (0, line_stock_fixture_js_1.baseWithArrivals)();
const parsed = (change) => {
    const result = (0, index_js_1.parseCustomizationPatch)(change);
    strict_1.default.equal(result.status, 'parsed', JSON.stringify(result));
    return result.patch;
};
/** A type with lines made without any box. */
const plain = (name, over = {}) => (0, index_js_1.draftLinkedDocument)(base, ns + 'entity.location', name, 'exactDecimal', {
    linesLabel: 'Work lines',
    valueLabel: 'Quantity',
    columns: [{ label: 'Charge', format: 'money' }],
    headerReference: { target: ns + 'entity.party', label: 'Customer' },
    reference: { target: ns + 'entity.item', label: 'Product' },
    stock: 'demandAndTakeWithCost',
    ...over,
});
const grown = (...changes) => {
    const result = (0, index_js_1.applyCustomizationPatches)(base, changes.map((c) => (0, index_js_1.preparePatchForRecording)(parsed(c))), undefined, true);
    strict_1.default.equal(result.status, 'applied', JSON.stringify(result).slice(0, 400));
    return result.authored;
};
const existing = grown(plain('Jobs'));
const INVOICE = {
    label: 'Customer bill',
    prefix: 'CB',
    amount: ns + 'field.custom_jobs_lines_charge',
    customer: ns + 'relation.custom_jobs_customer',
};
const PAID = {
    ...INVOICE,
    receipt: {
        label: 'Customer receipt',
        prefix: 'RC',
        applicationLabel: 'Payment allocation',
    },
};
const ALL = {
    timeEntries: true,
    recordCost: true,
    invoice: PAID,
};
const draft = (choice, on = existing, entity = JOBS) => (0, index_js_1.draftRecordAdditions)(on, entity, choice);
let release;
/** The live release that has Jobs without boxes, compiled once. */
const live = () => (release ??= compiledParent());
const acknowledgement = (0, unbound_permission_acknowledgement_js_1.readUnboundPermissionAcknowledgementFor)(authoredPath, 'northstar.app:package.application');
const sandbox = {
    kind: 'processIsolatedCompile',
    heapLimitBytes: 2 * 1024 * 1024 * 1024,
    wallClockLimitMilliseconds: 120_000,
};
function compiledParent() {
    const tip = (0, composed_application_runtime_js_1.parseCompiledApplication)((0, compiled_release_files_js_1.readCompiledRelease)('apps/web/release/app.compiled')).application;
    const made = (0, index_js_1.preparePatchForRecording)(parsed(plain('Jobs')));
    const result = (0, index_js_1.compileCustomizationCandidate)({
        acknowledgement,
        base,
        chain: [made],
        parent: tip,
        sandbox,
    });
    strict_1.default.equal(result.status, 'compiled', JSON.stringify(result).slice(0, 600));
    const parent = result;
    return {
        made,
        parent,
        authored: (0, index_js_2.canonicalAuthoredProjection)((0, index_js_2.parseNormalizedApplicationPackageJson)(parent.normalizedDefinitionBytes)),
    };
}
/** What the drafting service stores for a choice, and its candidate. */
function stored(choice) {
    const { made, parent, authored } = live();
    const change = draft(choice, authored);
    strict_1.default.ok(change, 'not drafted: ' + JSON.stringify(choice));
    const candidate = (0, index_js_1.compileCustomizationCandidate)({
        acknowledgement,
        base,
        chain: [made, (0, index_js_1.preparePatchForRecording)(parsed(change))],
        parent,
        sandbox,
    });
    strict_1.default.equal(candidate.status, 'compiled', JSON.stringify(candidate).slice(0, 600));
    const { normalizedDefinitionBytes, compiled } = candidate;
    const definition = (0, index_js_2.parseNormalizedApplicationPackageJson)(normalizedDefinitionBytes);
    return {
        authored,
        definition,
        storage: (0, index_js_1.storageElements)(compiled),
        saved: JSON.parse(JSON.stringify((0, index_js_1.pinCompiledPostings)((0, index_js_1.preparePatchForRecording)(parsed(change)), definition))),
    };
}
const KINDS = (change) => change?.patches.map((m) => m.kind);
(0, node_test_1.default)('only what the type does not have is offered; anything else says why', () => {
    const offers = (0, index_js_1.recordAdditionOffers)(existing, JOBS);
    strict_1.default.deepEqual([offers.timeEntries.state, offers.recordCost, offers.invoice.state], ['offered', { state: 'offered' }, 'offered']);
    strict_1.default.deepEqual(offers.invoice.choices, [
        {
            amount: INVOICE.amount,
            customer: INVOICE.customer,
            amountLabel: 'Charge',
            customerLabel: 'Customer',
            party: ns + 'entity.party',
        },
    ]);
    // A customer type the author cannot read is not offered to bill.
    const unread = (0, index_js_1.readableAdditionOffers)(offers, []);
    strict_1.default.deepEqual([unread.invoice.state, unread.invoice.choices], ['unavailable', []]);
    // A built-in type, a line table, and the slips the take step makes are
    // not where an owner adds these.
    for (const id of [
        ns + 'entity.location',
        ns + 'entity.custom_jobs_lines',
        ns + 'entity.custom_jobs_lines_slip',
        ns + 'entity.custom_jobs_lines_return',
    ])
        strict_1.default.equal((0, index_js_1.recordAdditionOffers)(existing, id), null, id);
    const bare = (0, index_js_1.recordAdditionOffers)(grown(plain('Notes', {
        stock: undefined,
        columns: [],
        headerReference: undefined,
    })), ns + 'entity.custom_notes');
    strict_1.default.deepEqual([bare.recordCost.state, bare.recordCost.why], [
        'unavailable',
        'Its lines do not take stock, so there is no cost to record.',
    ]);
    strict_1.default.match(bare.invoice.why ?? '', /no money field/u);
    // Clocked time stores nothing new, and nothing here could carry it.
    strict_1.default.equal(bare.timeEntries.state, 'unavailable');
    strict_1.default.match(bare.timeEntries.why ?? '', /changes no storage/u);
    const counted = (0, index_js_1.recordAdditionOffers)(grown(plain('Tallies', { stock: 'demandAndTake' })), ns + 'entity.custom_tallies');
    strict_1.default.match(counted.recordCost.why ?? '', /by quantity only/u);
});
(0, node_test_1.default)('a second record type collects costs too, beside the first', () => {
    const two = grown(plain('Jobs'), plain('Visits'));
    const visits = ns + 'entity.custom_visits';
    strict_1.default.equal((0, index_js_1.recordAdditionOffers)(two, visits).recordCost.state, 'offered');
    const taken = (0, index_js_1.applyCustomizationPatches)(two, [parsed(draft({ recordCost: true }, two))], undefined, true);
    strict_1.default.equal(taken.status, 'applied');
    const { authored } = taken;
    // The journal keeps naming Jobs, so the second type stores nothing new and
    // travels with a choice that does.
    const offer = (0, index_js_1.recordAdditionOffers)(authored, visits);
    strict_1.default.equal(offer.recordCost.state, 'offered');
    strict_1.default.match(offer.recordCost.why ?? '', /changes no storage/u);
    strict_1.default.equal(draft({ recordCost: true }, authored, visits), null);
    const billed = {
        recordCost: true,
        invoice: {
            ...INVOICE,
            amount: ns + 'field.custom_visits_lines_charge',
            customer: ns + 'relation.custom_visits_customer',
        },
    };
    const both = draft(billed, authored, visits);
    strict_1.default.deepEqual(both.patches.find((m) => m.kind === 'declareJournalCostObject'), { kind: 'declareJournalCostObject', entityId: visits });
    const journal = (of) => rows(of, 'operations').find((o) => JSON.stringify(o.documentPosting ?? null).includes('"costObject":{'));
    const next = (0, index_js_1.applyCustomizationPatches)(authored, [parsed(both)], undefined, true);
    strict_1.default.equal(next.status, 'applied');
    const { authored: after } = next;
    strict_1.default.deepEqual(rows(after, 'costObjects'), [
        { entityId: JOBS },
        { entityId: visits },
    ]);
    strict_1.default.deepEqual(journal(after), journal(authored));
});
(0, node_test_1.default)('a box that is already there cannot be added twice', () => {
    const once = (0, index_js_1.applyCustomizationPatches)(existing, [(0, index_js_1.preparePatchForRecording)(parsed(draft(ALL)))], undefined, true);
    strict_1.default.equal(once.status, 'applied');
    const { authored } = once;
    const other = {
        invoice: { ...INVOICE, label: 'Second bill', prefix: 'SB' },
    };
    for (const again of [
        { timeEntries: true, ...other },
        { recordCost: true },
        other,
        ALL,
    ])
        strict_1.default.equal(draft(again, authored), null, 'added twice: ' + JSON.stringify(again));
    // The invoice, the payment and its application are not offered either.
    for (const id of ['bill', 'receipt'])
        strict_1.default.equal((0, index_js_1.recordAdditionOffers)(authored, ns + 'entity.custom_customer_' + id), null);
    const offers = (0, index_js_1.recordAdditionOffers)(authored, JOBS);
    strict_1.default.deepEqual([offers.timeEntries.state, offers.recordCost.state, offers.invoice.state], ['present', 'present', 'present']);
});
(0, node_test_1.default)('a choice that does not fit is refused, never dropped', () => {
    for (const [what, choice] of Object.entries({
        'nothing ticked': {},
        'a box sent as false': { ...ALL, recordCost: false },
        'an unknown box': { ...ALL, openApproval: true },
        // A review without a storage change is admitted for a role only.
        'time alone': { timeEntries: true },
        'an amount of no line': {
            invoice: { ...INVOICE, amount: ns + 'field.custom_jobs_lines_quantity' },
        },
        'a link that is not a customer': {
            invoice: {
                ...INVOICE,
                customer: ns + 'relation.custom_jobs_location',
            },
        },
        'no prefix': { invoice: { ...INVOICE, prefix: 'cb' } },
        'one prefix twice': {
            invoice: { ...PAID, receipt: { ...PAID.receipt, prefix: 'CB' } },
        },
        'an extra word': { invoice: { ...INVOICE, account: '4000' } },
    }))
        strict_1.default.equal(draft(choice), null, what + ' was drafted');
});
(0, node_test_1.default)('the boxes add the very members a new record type gets', () => {
    const kinds = (boxes) => KINDS(plain('Jobs', boxes));
    const left = kinds({});
    const added = kinds({
        timeEntries: true,
        recordCost: true,
        invoice: {
            label: PAID.label,
            prefix: PAID.prefix,
            amountLabel: 'Charge',
            receipt: PAID.receipt,
        },
    }).filter((kind) => {
        const at = left.indexOf(kind);
        if (at < 0)
            return true;
        left.splice(at, 1);
        return false;
    });
    // On an existing type the take is repeated once, with the cost link.
    strict_1.default.deepEqual(KINDS(draft(ALL)).sort(), [...added, 'declareLineStock'].sort());
});
(0, node_test_1.default)('the replay rebuilds every choice, and a design of its boxes only', () => {
    const { authored } = live();
    for (const choice of [
        { recordCost: true },
        { invoice: INVOICE },
        ALL,
    ]) {
        const { saved, storage } = stored(choice);
        strict_1.default.ok(storage.length > 0, 'nothing for a review to prepare');
        strict_1.default.deepEqual((0, index_js_1.savedRecordAdditions)(authored, saved), {
            target: JOBS,
            boxes: choice,
        });
        strict_1.default.equal((0, index_js_1.matchesLinkedDocument)(authored, saved), false);
    }
    const { saved } = stored(ALL);
    const edit = (change) => (0, index_js_1.savedRecordAdditions)(authored, {
        ...saved,
        patches: change(structuredClone(saved.patches)),
    });
    const swap = (kind, over) => edit((all) => all.map((m) => (m.kind === kind ? { ...m, ...over } : m)));
    for (const [what, tampered] of Object.entries({
        'a member more': edit((all) => [
            ...all,
            {
                kind: 'addField',
                entity: JOBS,
                field: { type: 'text', label: 'Extra' },
                screens: 'record',
            },
        ]),
        'time rules left out': edit((all) => all.filter((m) => m.kind !== 'setTimeClockRules')),
        'cost collected elsewhere': swap('declareJournalCostObject', {
            entityId: ns + 'entity.location',
        }),
        'no cost link': swap('declareLineStock', { costObjectLink: undefined }),
        'another revenue account': swap('declareOpenItemPosting', {
            defaultRoleId: 'northstar.ledger:role.cash',
        }),
        'time on another type': edit((all) => all.map((m) => m.kind === 'addTimeEntries'
            ? { ...m, entityId: ns + 'entity.custom_customer_bill' }
            : m)),
    }))
        strict_1.default.equal(tampered, undefined, what + ' was rebuilt as reviewed');
});
(0, node_test_1.default)('what an existing record stores is left exactly as it was', () => {
    const { parent } = live();
    const before = (0, index_js_2.parseNormalizedApplicationPackageJson)(parent.normalizedDefinitionBytes);
    const { definition, storage } = stored(ALL);
    const after = definition;
    const own = (source, key) => (source[key] ?? []).filter((row) => {
        const at = JSON.stringify([row.entity, row.sourceEntity, row.entityId]);
        return at.includes('custom_jobs');
    });
    for (const key of ['entities', 'fields', 'relations', 'stateMachines']) {
        strict_1.default.ok(own(before, key).length > 0, key);
        strict_1.default.deepEqual(own(after, key), own(before, key), 'the additions changed the stored ' + key + ' of an existing type');
    }
    // Only new tables, a new empty column, and their links and indexes.
    strict_1.default.deepEqual([...new Set(storage.map((e) => e.kind))].sort(), [
        'addColumn',
        'addForeignKey',
        'createIndex',
        'createTable',
    ]);
});
/** The text the approval is bound to: rendered from the two releases. */
const bound = (from, to) => (0, index_js_1.renderReleaseDiff)({
    diff: { changes: [] },
    from: from,
    to: to,
    storage: [],
}).lines;
const OLDER = 'Lines on records of “Jobs” that exist already can be billed with this too, at their full amount. The system does not know what was billed another way before: check an older record before pressing “Bill lines”.';
const AGAIN = /With stock accounting on, the take of these lines and its put back are refused after this goes live until the owner confirms the stock accounts again/u;
/** What the approver reads of the same (STOCK-BOOKS-CARRY-2). */
const STOPS = /^Where a company has stock accounting switched on for “[^”]+” on “[^”]+”, it stops when this goes live, until the accounts are confirmed again\.$/u;
(0, node_test_1.default)('the approver reads what the additions mean for the records already there', () => {
    const { parent } = live();
    const before = (0, index_js_2.parseNormalizedApplicationPackageJson)(parent.normalizedDefinitionBytes);
    const lines = bound(before, stored(ALL).definition);
    const text = lines.join('\n');
    strict_1.default.ok(lines.includes(OLDER), 'the approver is not told that older records may be billed already');
    // The stock take and the shared manual journal, which keep their IDs.
    strict_1.default.match(text, /From now on, when stock accounting is on, each confirmed "[^"]+" slip records its cost of sales on its "Jobs"[^\n]*Slips confirmed before this change keep the posting they had/u);
    strict_1.default.match(text, /Attribute [^\n]+ expenses and income to Jobs, selected on each line\./u);
    strict_1.default.match(text, /clock in/iu);
    // The take and its put back change; nothing says so of any receipt.
    strict_1.default.equal(lines.filter((line) => STOPS.test(line)).length, 2);
    strict_1.default.doesNotMatch(text, /receipts are refused/u);
    strict_1.default.doesNotMatch(text, /does not hold back billing/u);
    // The cost alone: no billing to warn about, the accounts still wait.
    const cost = bound(before, stored({ recordCost: true }).definition);
    strict_1.default.ok(!cost.includes(OLDER));
    strict_1.default.equal(cost.filter((line) => STOPS.test(line)).length, 2);
    // The invoice alone changes no stock action, so none stops.
    const billing = bound(before, stored({ invoice: INVOICE }).definition);
    strict_1.default.ok(billing.includes(OLDER));
    strict_1.default.equal(billing.filter((line) => STOPS.test(line)).length, 0);
    // A type made with its invoice has no older records.
    const made = grown(plain('Jobs', {
        recordCost: true,
        invoice: { label: 'Bill', prefix: 'CB', amountLabel: 'Charge' },
    }));
    const fresh = bound(base, made).join('\n');
    strict_1.default.match(fresh, /Bill lines/u);
    strict_1.default.doesNotMatch(fresh, /exist already|confirms the stock accounts/u);
});
(0, node_test_1.default)('an approval, a posting rule, a rate plan or a raised record is named beside the invoice', () => {
    const gated = grown(plain('Jobs', { openApproval: true }));
    const JOB_QUERY = (rows(gated, 'queries').find((q) => q.sourceEntity.targetId === JOBS) ?? {});
    const open = rows(gated, 'stateMachines')
        .filter((m) => m.entity.targetId === JOBS)
        .flatMap((m) => m.transitions)
        .find((t) => t.label === 'Open');
    const other = {
        ...gated,
        postingRules: [
            { ruleId: 'r1', sourceTypeId: JOBS, postStepId: open.transitionId },
            { ruleId: 'r2', sourceTypeId: JOBS, postStepId: 'x', retired: true },
            { ruleId: 'r3', sourceTypeId: ns + 'entity.item', postStepId: 'x' },
        ],
        billingPlans: [
            { id: 'weekly', bindings: { evidenceQueryId: JOB_QUERY.queryId } },
            { id: 'unbound' },
        ],
        documentGenerations: [
            {
                label: 'Raise delivery',
                sourceEntityId: JOBS,
                target: { kind: 'create', entityId: ns + 'entity.item' },
            },
        ],
    };
    const offers = (0, index_js_1.recordAdditionOffers)(other, JOBS);
    strict_1.default.equal(offers.invoice.state, 'offered');
    const said = offers.billingCautions.join('\n');
    strict_1.default.match(said, /“Open” on Jobs needs an approval\. The approval does not hold back billing: lines can be billed before it is given\./u, 'the form hides that lines can be billed before the approval');
    strict_1.default.match(said, /Jobs already posts to the books by its own rule at “Open”/u);
    strict_1.default.match(said, /Rate plan “weekly” already bills Jobs/u);
    strict_1.default.doesNotMatch(said, /unbound/u);
    strict_1.default.match(said, /“Raise delivery” makes [^\n]+ from Jobs/u);
    strict_1.default.equal(offers.billingCautions.length, 4, said);
    strict_1.default.match(offers.stockCaution ?? '', AGAIN);
    // The approver of such a change reads the same sentences.
    const authored = (0, index_js_1.applyCustomizationPatches)(gated, [(0, index_js_1.preparePatchForRecording)(parsed(draft({ invoice: INVOICE }, gated)))], undefined, true);
    strict_1.default.equal(authored.status, 'applied');
    const reviewed = bound(other, {
        ...authored.authored,
        postingRules: other.postingRules,
        documentGenerations: [
            ...other.documentGenerations,
            ...authored.authored.documentGenerations,
        ],
    });
    for (const sentence of offers.billingCautions.filter((s) => !s.startsWith('Rate plan')))
        strict_1.default.ok(reviewed.includes(sentence), 'not told: ' + sentence);
    // Nothing of the kind: nothing is said, and no costed stock, no accounts.
    const quiet = (0, index_js_1.recordAdditionOffers)(existing, JOBS);
    strict_1.default.deepEqual(quiet.billingCautions, []);
    strict_1.default.match(quiet.stockCaution ?? '', AGAIN);
    const counted = (0, index_js_1.recordAdditionOffers)(grown(plain('Tallies', { stock: 'demandAndTake' })), ns + 'entity.custom_tallies');
    strict_1.default.equal(counted.stockCaution, undefined);
});
(0, node_test_1.default)('the drafter proposes the form’s own bytes, over readable types only', async () => {
    const definition = (0, index_js_2.normalizeApplicationPackage)(existing);
    const targets = (0, index_js_1.customizationTargets)(definition);
    const readable = (0, index_js_1.staffLineReferenceTargets)(existing);
    const ask = async (extra, list = readable) => {
        const systems = [];
        const answers = [
            {
                name: index_js_1.CHOOSE_CUSTOMIZATION_KINDS_TOOL,
                input: { kinds: ['declareJournalCostObject', 'declareOpenItem'] },
            },
            {
                name: index_js_1.DRAFT_CUSTOMIZATION_TOOL,
                input: {
                    kind: 'changeSet',
                    selection: { kind: 'recordAdditions', target: JOBS, ...extra },
                },
            },
        ];
        const result = await (0, index_js_1.draftPatchFromRequest)({
            modelId: 'record-additions-scripted',
            next({ system }) {
                systems.push(system);
                const answer = answers[systems.length - 1];
                return Promise.resolve({
                    text: answer ? '' : 'no tool',
                    toolCalls: answer
                        ? [{ id: `a${String(systems.length)}`, ...answer }]
                        : [],
                });
            },
        }, 'Let people clock in on jobs and bill them', targets, { definition, maximumRepairs: 0, receiptReadable: list });
        return { result: result, systems };
    };
    const { result, systems } = await ask({ ...ALL });
    strict_1.default.equal(result.status, 'parsed', JSON.stringify(result).slice(0, 400));
    strict_1.default.equal(JSON.stringify(result.patch), JSON.stringify(parsed(draft(ALL))), 'the drafter built another change than the form');
    strict_1.default.match(systems[1], /Existing record types that can gain clocked time/u);
    for (const [what, extra, list] of [
        ['time alone', { timeEntries: true }, readable],
        ['an unread type', { ...ALL }, readable.filter((r) => r.target !== JOBS)],
        [
            'an unread customer',
            { ...ALL },
            readable.filter((r) => r.target !== ns + 'entity.party'),
        ],
    ])
        strict_1.default.equal((await ask(extra, [...list])).result.status, 'invalid', what + ' was drafted');
});
