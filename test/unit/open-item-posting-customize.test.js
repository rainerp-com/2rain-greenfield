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
const without_capability_moves_js_1 = require("../helpers/without-capability-moves.js");
const without_stated_total_js_1 = require("../helpers/without-stated-total.js");
const ledger_cost_object_fixture_js_1 = require("../helpers/ledger-cost-object-fixture.js");
const ledger_cost_object_js_1 = require("../../packages/canonical-model/src/ledger-cost-object.js");
const read_model_dependencies_js_1 = require("../../packages/canonical-model/src/read-model-dependencies.js");
const hosted_card_js_1 = require("../../packages/runtime/src/hosted-card.js");
const node_crypto_1 = require("node:crypto");
const promises_1 = require("node:fs/promises");
const node_path_1 = require("node:path");
const node_os_1 = require("node:os");
const hosted_card_provider_js_1 = require("../../packages/postgres-provider/src/hosted-card-provider.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const customization = __importStar(require("../../packages/customization/src/index.js"));
const upgrade_replay_js_1 = require("../../packages/customization/src/upgrade-replay.js");
const open_item_posting_js_1 = require("../../packages/customization/src/open-item-posting.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const ai_draft_kinds_js_1 = require("../../packages/customization/src/ai-draft-kinds.js");
const customize_screen_js_1 = require("../../apps/web/src/customize-screen.js");
const drafting_kind_choice_js_1 = require("../helpers/drafting-kind-choice.js");
const open_item_fixture_js_1 = require("../helpers/open-item-fixture.js");
const build_eval_cases_js_1 = require("../agent/build-eval-cases.js");
const role = (name) => 'northstar.ledger:role.' + name;
const base = (0, open_item_fixture_js_1.openItemAuthored)({ posting: [] });
const choice = (entity = open_item_fixture_js_1.NOTE, def = 'revenue', allowed = [def], lines = false) => ({
    kind: 'declareOpenItemPosting',
    entity,
    defaultRoleId: role(def),
    allowedRoleIds: allowed.map(role),
    lineChoosesAccount: lines,
});
const parse = customization.CustomizationPatchSchema.parse;
function apply(authored, ...input) {
    return customization.applyCustomizationPatches(authored, input.map((i) => parse(i)));
}
function accepted(authored, ...input) {
    const result = apply(authored, ...input);
    strict_1.default.equal(result.status, 'applied', JSON.stringify(result.status === 'applied' ? null : result));
    return result.authored;
}
function rules(authored) {
    return authored.openItemPostings;
}
(0, node_test_1.default)('posting role offers follow direction, side and lines', () => {
    const targets = customization.customizationTargets(base.authored).postingTargets;
    strict_1.default.deepEqual(targets.find((t) => t.entityId === open_item_fixture_js_1.RECEIPT)?.roleIds, [role('cash'), role('undeposited_funds')], 'receipt offered an income role');
    for (const entity of [open_item_fixture_js_1.NOTE, open_item_fixture_js_1.CREDIT])
        strict_1.default.deepEqual(targets.find((t) => t.entityId === entity)?.roleIds, ['revenue', 'other_income', 'discounts_given'].map(role));
    strict_1.default.equal(apply(base.authored, choice(open_item_fixture_js_1.RECEIPT)).status, 'refused', 'receipt accepted an income role');
    const bills = (0, open_item_fixture_js_1.openItemAuthored)({ tax: 'payable', posting: [] }).authored;
    const billTargets = customization.customizationTargets(bills).postingTargets;
    strict_1.default.deepEqual(billTargets.find((t) => t.entityId === open_item_fixture_js_1.NOTE)?.roleIds, [
        'expense',
        'other_expense',
        'prepaid_expense',
        'fixed_asset',
        'bank_fees',
    ].map(role));
    strict_1.default.deepEqual(billTargets.find((t) => t.entityId === open_item_fixture_js_1.RECEIPT)?.roleIds, [
        role('cash'),
    ]);
    for (const role of [
        'receivable',
        'payable',
        'tax_payable',
        'tax_recoverable',
        'inventory_asset',
        'cost_of_sales',
        'deferred_revenue',
        'owner_equity',
        'retained_earnings',
        'rounding_difference',
        'currency_clearing',
        'opening_balance',
        'loan',
    ])
        strict_1.default.throws(() => parse(choice(open_item_fixture_js_1.NOTE, role)));
    strict_1.default.throws(() => parse({ ...choice(), amount: 'subtotal plus lines' }));
    strict_1.default.match((0, ai_draft_kinds_js_1.describeDrafterKind)('declareOpenItemPosting'), /undeposited_funds/u);
});
(0, node_test_1.default)('a line choice needs at least two roles and a fixed posting admits only its default', () => {
    for (const change of [
        choice(open_item_fixture_js_1.NOTE, 'revenue', ['revenue', 'other_income']),
        choice(open_item_fixture_js_1.NOTE, 'revenue', ['revenue'], true),
        choice(open_item_fixture_js_1.NOTE, 'revenue', ['other_income']),
        choice(open_item_fixture_js_1.NOTE, 'revenue', ['revenue', 'revenue'], true),
        choice(open_item_fixture_js_1.RECEIPT, 'cash', ['cash', 'undeposited_funds'], true),
    ]) {
        strict_1.default.equal(apply(base.authored, change).status, 'refused', 'unused or ambiguous roles were accepted');
    }
    const changed = accepted(base.authored, choice(open_item_fixture_js_1.NOTE, 'revenue', ['other_income', 'revenue'], true));
    const editorChoices = changed.surfaces
        .flatMap((s) => s.documentEditor?.lineFields ?? [])
        .find((f) => f.fieldId === rules(changed)[0].counterRole.lineRoleFieldId);
    strict_1.default.deepEqual(editorChoices?.presentation, {
        kind: 'choice',
        options: [
            { value: role('other_income'), label: 'Other income' },
            { value: role('revenue'), label: 'Revenue' },
        ],
    });
    strict_1.default.equal(rules(changed)[0].counterRole.lineRoleFieldId, 'northstar.app:field.custom_fee_note_lines_posting_role');
    const duplicate = apply(changed, choice());
    strict_1.default.equal(duplicate.status, 'refused');
    const bound = (0, index_js_1.bindOpenItems)((0, index_js_1.normalizeApplicationPackage)(changed));
    strict_1.default.equal(bound.status, 'bound', JSON.stringify(bound));
    const rendered = customization.renderReleaseDiff({
        from: base.authored,
        to: changed,
        diff: { changes: [] },
        storage: [],
    });
    strict_1.default.match(rendered.text, /Fee note posts to Revenue.*Other income/i);
    strict_1.default.equal((0, open_item_posting_js_1.postingRoleLabel)(role('undeposited_funds')), 'Undeposited funds');
    strict_1.default.deepEqual((0, customize_screen_js_1.patchFromForm)({
        kind: 'declareOpenItemPosting',
        entity: open_item_fixture_js_1.NOTE,
        defaultRoleId: role('revenue'),
        lineChoosesAccount: 'on',
        ['role:' + role('other_income')]: 'on',
    }), choice(open_item_fixture_js_1.NOTE, 'revenue', ['revenue', 'other_income'], true));
});
(0, node_test_1.default)('retiring and redeclaring different counter roles preserves ledger rule identity', () => {
    const first = rules(accepted(base.authored, choice()))[0];
    const second = rules(accepted(base.authored, choice(open_item_fixture_js_1.NOTE, 'other_income')))[0];
    strict_1.default.notEqual(first.id, second.id, 'different choices reused a posting rule ID');
    const lined = choice(open_item_fixture_js_1.NOTE, 'revenue', ['other_income', 'revenue'], true);
    const pinned = customization.preparePatchForRecording(parse(lined), base.authored);
    strict_1.default.equal(pinned.kind, 'declareOpenItemPosting');
    if (pinned.kind !== 'declareOpenItemPosting')
        strict_1.default.fail();
    const row = rules(accepted(base.authored, pinned))[0];
    strict_1.default.equal(pinned.shape?.ruleId, row.id);
    strict_1.default.equal(pinned.shape?.lineRoleFieldId, row.counterRole.lineRoleFieldId);
    strict_1.default.equal(row.id, rules(accepted(base.authored, {
        ...lined,
        allowedRoleIds: [...lined.allowedRoleIds].reverse(),
    }))[0].id);
});
(0, node_test_1.default)('posting replay pins the side of the stable target', () => {
    const pinned = customization.preparePatchForRecording(parse(choice()), base.authored);
    const flipped = structuredClone(base.authored);
    flipped.openItems.find((i) => i.entityId === open_item_fixture_js_1.NOTE).side = 'credit';
    const result = apply(flipped, pinned);
    strict_1.default.equal(result.status, 'refused', 'replay accepted a change of side');
    strict_1.default.match(result.message, new RegExp(open_item_fixture_js_1.NOTE));
});
(0, node_test_1.default)('fields and a relabelled list compile with the posting active and after rollback', () => {
    const field = {
        kind: 'addField',
        entity: open_item_fixture_js_1.NOTE,
        field: { label: 'Reference detail', type: 'text' },
        screens: 'record',
    };
    const list = base.authored.surfaces.find((s) => s.surfaceId === 'northstar.app:surface.custom_fee_note_list');
    const first = list.list.columns[0].field;
    const arrange = {
        kind: 'arrangeLayout',
        surface: list.surfaceId,
        order: [],
        hide: [],
        relabel: [{ field: first, label: 'Document' }],
    };
    const moved = structuredClone(base.authored);
    moved.entities.find((e) => e.entityId === open_item_fixture_js_1.NOTE).label =
        'Rental invoice';
    const pin = customization.preparePatchForRecording(parse(choice(open_item_fixture_js_1.NOTE, 'revenue', ['revenue', 'other_income'], true)), base.authored);
    for (const chain of [[pin], []]) {
        // Rolling back retires a patch by restoring the earlier active chain.
        const change = parse({
            kind: 'changeSet',
            patches: [...chain, field, arrange],
        });
        const replayed = (0, upgrade_replay_js_1.replayCustomizationPatches)(moved, [change], [
            {
                parent: base.authored,
                patchId: 'field-and-layout',
                differentBase: true,
            },
        ]);
        strict_1.default.ok(replayed.status === 'applied', JSON.stringify(replayed.status === 'applied' ? null : replayed));
        const patched = replayed.authored;
        strict_1.default.ok(patched.fields.some((f) => f.entity.targetId === open_item_fixture_js_1.NOTE && f.label === 'Reference detail'));
        strict_1.default.equal(patched.surfaces
            .find((s) => s.surfaceId === list.surfaceId)
            .list.columns.find((c) => c.field === first).label, 'Document');
        const compiled = (0, open_item_fixture_js_1.compileOpenItems)(patched, base.bindings);
        strict_1.default.equal(compiled.status, 'compiled', JSON.stringify(compiled.status === 'compiled' ? null : compiled.diagnostics));
        const bound = (0, index_js_1.bindOpenItems)((0, index_js_1.normalizeApplicationPackage)(patched));
        strict_1.default.ok(bound.status === 'bound');
        const op = bound.binding.operations.get(open_item_fixture_js_1.ISSUE_NOTE);
        strict_1.default.equal(op?.bindingVersion, chain.length ? 'openItem.issue/v2' : 'openItem.issue/v1');
    }
});
(0, node_test_1.default)('the posting drafter handles the seven AI-BUILD-1 requests on their issuing types', async () => {
    const answers = {
        IP01: choice(open_item_fixture_js_1.NOTE, 'revenue'),
        IP02: choice(open_item_fixture_js_1.RECEIPT, 'undeposited_funds'),
        IP03: choice(open_item_fixture_js_1.NOTE, 'expense'),
    };
    strict_1.default.deepEqual(build_eval_cases_js_1.OPEN_ITEM_POSTING_CASES.map((c) => c.id), ['IP01', 'IP02', 'IP03', 'IP04', 'IP05', 'IP06', 'IP07']);
    for (const c of build_eval_cases_js_1.OPEN_ITEM_POSTING_CASES) {
        const { authored } = (0, open_item_fixture_js_1.openItemAuthored)({
            posting: c.issueFixture === 'posted' ? ['fee_note'] : [],
            ...(c.issueFixture === 'payable' && { tax: 'payable' }),
        });
        const definition = (0, index_js_1.normalizeApplicationPackage)(authored);
        const targets = customization.customizationTargets(definition);
        const input = answers[c.id] ?? {
            kind: 'unsupported',
            missingCapability: 'This posting is outside the permitted counter roles or amount rule.',
        };
        const drafted = await customization.draftPatchFromRequest({
            modelId: 'scripted',
            next: async (request) => {
                if ((0, drafting_kind_choice_js_1.choosesKinds)(request))
                    return (0, drafting_kind_choice_js_1.kindChoice)([{ kind: 'declareOpenItemPosting' }]);
                return {
                    text: '',
                    toolCalls: [
                        { id: c.id, name: customization.DRAFT_CUSTOMIZATION_TOOL, input },
                    ],
                };
            },
        }, c.request, targets, { definition: definition });
        if (c.expect.outcome === 'unsupported') {
            strict_1.default.equal(drafted.status, 'unsupported', c.id);
            continue;
        }
        strict_1.default.ok(c.expect.outcome === 'openItemPosting' && drafted.status === 'parsed', `${c.id}: ${JSON.stringify(drafted)}`);
        const bound = (0, index_js_1.bindOpenItems)((0, index_js_1.normalizeApplicationPackage)(accepted(authored, drafted.patch)));
        strict_1.default.ok(bound.status === 'bound');
        const entity = 'northstar.app:entity.' + c.expect.entity;
        const issue = [...bound.binding.operations.values()].find((op) => op.bindingVersion === 'openItem.issue/v2' &&
            op.item.entityId === entity);
        strict_1.default.ok(issue?.bindingVersion === 'openItem.issue/v2', c.id);
        strict_1.default.deepEqual(issue.item.posting?.counterRole, {
            defaultRoleId: role(c.expect.role),
            allowedRoleIds: [role(c.expect.role)],
        });
        if (c.expect.taxDirection)
            strict_1.default.equal(issue.tax?.direction, c.expect.taxDirection);
    }
});
(0, node_test_1.default)('manual journal cost-object declaration compiles the scoped read and raises both readers', () => {
    for (const scope of ['header', 'line']) {
        const fixture = (0, ledger_cost_object_fixture_js_1.manualRepairDefinition)(scope);
        const authored = (0, without_capability_moves_js_1.withoutCapabilityMoves)((0, without_stated_total_js_1.withoutCommerceReaders)(fixture.authored));
        const { bindings } = fixture;
        const withoutInquiries = {
            ...authored,
            queries: authored.queries.filter((query) => !query.readModel?.queries?.inquiryOwner),
        };
        for (const [definition, queryFloor] of [
            [withoutInquiries, ledger_cost_object_js_1.COST_OBJECT_QUERY_READER],
            [authored, read_model_dependencies_js_1.RECORD_INQUIRY_QUERY_READER],
        ]) {
            const compiled = (0, open_item_fixture_js_1.compileOpenItems)(definition, bindings);
            strict_1.default.equal(compiled.status, 'compiled', JSON.stringify(compiled.status === 'failed' && compiled.diagnostics));
            const readers = compiled.bundle.releaseManifest.projections;
            for (const [family, floor] of [
                ['query-catalog', queryFloor],
                ['operation-catalog', ledger_cost_object_js_1.COST_OBJECT_OPERATION_READER],
            ])
                strict_1.default.equal(readers.find((r) => r.familyId.endsWith('.' + family))
                    ?.requiredRuntimeCapability.minimumVersion, floor);
        }
        const shared = structuredClone(authored);
        shared.entities.find((e) => e.entityId === ledger_cost_object_fixture_js_1.UNIT).companyOwnership = 'tenantShared';
        strict_1.default.equal((0, open_item_fixture_js_1.compileOpenItems)(shared, bindings).status, 'failed');
    }
});
(0, node_test_1.default)('hosted collection pins the released credit, debit, application and exact reads', () => {
    const { authored } = (0, open_item_fixture_js_1.openItemAuthored)({
        posting: true,
        hostedCollection: true,
    });
    const bound = (0, index_js_1.bindOpenItems)((0, index_js_1.normalizeApplicationPackage)(authored));
    strict_1.default.equal(bound.status, 'bound', JSON.stringify(bound));
    const apply = bound.binding.operations.get(open_item_fixture_js_1.APPLY);
    strict_1.default.ok(apply?.bindingVersion === 'openItem.apply/v1' && apply.cardCollection);
    strict_1.default.equal(apply.source.entityId, open_item_fixture_js_1.RECEIPT);
    strict_1.default.equal(apply.target.entityId, open_item_fixture_js_1.NOTE);
    const wrong = structuredClone(authored);
    wrong.cardCollections[0].receiptEntityId = open_item_fixture_js_1.CREDIT;
    strict_1.default.equal((0, index_js_1.bindOpenItems)((0, index_js_1.normalizeApplicationPackage)(wrong)).status, 'refused', 'wrong credit endpoint accepted');
    authored.openItemPostings.find((r) => r.openItemEntityId === open_item_fixture_js_1.RECEIPT).counterRole = {
        defaultRoleId: role('cash'),
        allowedRoleIds: [role('cash')],
    };
    strict_1.default.equal((0, index_js_1.bindOpenItems)((0, index_js_1.normalizeApplicationPackage)(authored)).status, 'refused', 'non-clearing receipt accepted');
});
(0, node_test_1.default)('one hosted collection binder resolves five businesses by their declared record and operation IDs', () => {
    const { authored } = (0, open_item_fixture_js_1.openItemAuthored)({
        posting: true,
        hostedCollection: true,
    });
    for (const prefix of [
        'repair',
        'distribution',
        'fabrication',
        'freight',
        'field_service',
    ]) {
        const rename = (value) => value
            .replaceAll('custom_fee_note', prefix + '_charge')
            .replaceAll('custom_receipt', prefix + '_tender');
        const definition = (0, index_js_1.normalizeApplicationPackage)(JSON.parse(rename(JSON.stringify(authored))));
        const result = (0, index_js_1.bindOpenItems)(definition);
        strict_1.default.equal(result.status, 'bound', prefix + ': ' + JSON.stringify(result));
        const operation = result.binding.operations.get(rename(open_item_fixture_js_1.APPLY));
        strict_1.default.ok(operation?.bindingVersion === 'openItem.apply/v1' &&
            operation.cardCollection);
        strict_1.default.deepEqual([operation.source.entityId, operation.target.entityId], [rename(open_item_fixture_js_1.RECEIPT), rename(open_item_fixture_js_1.NOTE)]);
        strict_1.default.equal(operation.cardCollection.receiptIssue, rename(open_item_fixture_js_1.ISSUE_RECEIPT));
    }
});
(0, node_test_1.default)('delayed dispatch preserves the reviewed absolute checkout expiry', async () => {
    const directory = await (0, promises_1.mkdtemp)((0, node_path_1.join)((0, node_os_1.tmpdir)(), 'hosted-expiry-'));
    let now = Date.now();
    const provider = new hosted_card_provider_js_1.FakeHostedCardProvider(directory, () => now);
    const request = {
        merchant: (0, node_crypto_1.randomUUID)(),
        occurrence: (0, node_crypto_1.randomUUID)(),
        providerKey: (0, node_crypto_1.randomUUID)(),
        minor: 16800,
        currency: 'CAD',
        expires: now + 23 * 3600_000,
    };
    try {
        now += 10 * 3600_000;
        const accepted = await provider.create(request);
        const path = await provider.reveal(request.merchant, accepted.session);
        now = request.expires;
        await strict_1.default.rejects(provider.pay(path.split('/').at(-1), request.merchant), /card.checkoutExpired/u, 'late dispatch extended the payable window');
        await strict_1.default.rejects(provider.create({
            ...request,
            occurrence: (0, node_crypto_1.randomUUID)(),
            providerKey: (0, node_crypto_1.randomUUID)(),
        }), /card.checkoutExpired/u);
    }
    finally {
        await (0, promises_1.rm)(directory, { recursive: true, force: true });
    }
});
for (const [currency, scale, expected] of [
    ['JPY', 0, 'JPY 16800'],
    ['CAD', 2, 'CAD 168.00'],
    ['ALL', 2, 'ALL 168.00'],
    ['KWD', 3, 'KWD 16.800'],
]) {
    (0, node_test_1.default)(`hosted amount uses the money exponent for ${currency} independently of locale data`, (t) => {
        // Retail display precision can differ from the accounting exponent (ALL).
        t.mock.method(Intl, 'NumberFormat', function () {
            return {
                resolvedOptions: () => ({ maximumFractionDigits: scale === 0 ? 2 : 0 }),
            };
        });
        strict_1.default.equal((0, hosted_card_js_1.hostedCaptureAmount)(currency, '16800', scale), expected);
    });
}
(0, node_test_1.default)('captured amounts below one major unit and unknown units stay explicit', () => {
    strict_1.default.equal((0, hosted_card_js_1.hostedCaptureAmount)('KWD', '12', 3), 'KWD 0.012');
    strict_1.default.equal((0, hosted_card_js_1.hostedCaptureAmount)('ZZZ', '16800', null), 'ZZZ 16800 minor units');
});
