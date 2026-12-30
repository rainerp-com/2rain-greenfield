"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * DOCUMENT-FROM-SOURCE-1: an owner-built record creates a draft of a
 * standard document through the shared Raise path (X5-DOCGEN), drafted in
 * Customize by the screen form or by the AI drafter with the same bytes.
 *
 * - The shared catalog lists the built-in purchase and sales orders their
 *   modules admit, with no link back, and the "only lines short of what they
 *   need" choice on a line table with two numbers.
 * - The screen form and the scripted AI drafter both propose the fixture
 *   bytes for a job-like record raising a purchase order for its short lines
 *   and a contract-like record raising a sales order; both apply and compile,
 *   the shortfall under its own reader rung.
 * - The binder refuses an incoherent shortfall in a plain sentence.
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const customize_screen_js_1 = require("../../apps/web/src/customize-screen.js");
const document_generation_js_1 = require("../../packages/canonical-model/src/document-generation.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const document_from_source_fixture_js_1 = require("../helpers/document-from-source-fixture.js");
const open_item_fixture_js_1 = require("../helpers/open-item-fixture.js");
const bytes = (value) => JSON.stringify(value);
const appBase = JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8'));
const prepared = (member) => (0, index_js_2.preparePatchForRecording)(index_js_2.CustomizationPatchSchema.parse(member));
function applied(on, ...members) {
    const outcome = (0, index_js_2.applyCustomizationPatches)(on, members.map(prepared));
    strict_1.default.equal(outcome.status, 'applied', JSON.stringify(outcome));
    return outcome;
}
const types = applied(appBase, (0, document_from_source_fixture_js_1.fromSourceTypes)()).authored;
const targets = (0, index_js_2.customizationTargets)(types);
const offered = (member) => targets.documentGenerations.find((t) => t.source === member.source && t.entity === member.target.entity);
const CASES = [
    { name: 'job -> purchase order (short lines)', member: (0, document_from_source_fixture_js_1.raiseShortParts)() },
    { name: 'contract -> sales order', member: (0, document_from_source_fixture_js_1.raiseContractOrder)() },
];
/** The member in the order the catalog lists the new record's fields. */
function inCatalogOrder(member, target) {
    const t = member.target;
    const lines = t.lines;
    const order = (pairs, copies) => [...pairs].sort((a, b) => copies.findIndex((c) => c.to === a.to) -
        copies.findIndex((c) => c.to === b.to));
    const table = target.lineTables.find((l) => l.to === lines.to);
    return {
        ...member,
        target: {
            ...t,
            header: order(t.header, target.header),
            lines: { ...lines, map: order(lines.map, table.copies) },
        },
    };
}
function screen(drafted) {
    const service = {
        draft: (input) => {
            drafted.push(input);
            return Promise.resolve({
                canonicalDiffDigest: 'c'.repeat(64),
                patchId: '11111111-1111-4111-8111-111111111111',
                releaseId: 'r',
                releaseRoot: 'b'.repeat(64),
                renderedDigest: 'd'.repeat(64),
                renderedDiff: 'drafted',
                revisionId: 'v',
                reused: false,
                status: 'drafted',
            });
        },
        status: () => Promise.resolve({
            rollbackAvailable: false,
            activeChain: [],
            activeFence: 1,
            upgrades: [],
            upgradeRefusal: null,
            activeReleaseId: 'r',
            patches: [],
        }),
        targets: () => Promise.resolve(targets),
    };
    return {
        overview: () => (0, customize_screen_js_1.renderCustomizeScreen)(service, 'http://local/?customize', null),
        submit: (form) => (0, customize_screen_js_1.renderCustomizeScreen)(service, 'http://local/?customize', {
            action: 'draft',
            ...form,
        }),
    };
}
function scripted(input) {
    const answers = [
        {
            tool: index_js_2.CHOOSE_CUSTOMIZATION_KINDS_TOOL,
            input: { kinds: ['declareDocumentGeneration'] },
        },
        { tool: index_js_2.DRAFT_CUSTOMIZATION_TOOL, input },
    ];
    let index = 0;
    return {
        modelId: 'document-from-source-scripted',
        next() {
            const answer = answers[index++];
            return Promise.resolve({
                text: answer ? '' : 'no tool',
                toolCalls: answer
                    ? [
                        {
                            id: `c${String(index)}`,
                            input: answer.input,
                            name: answer.tool,
                        },
                    ]
                    : [],
            });
        },
    };
}
(0, node_test_1.default)('the catalog lists the built-in purchase and sales orders, with no link back, and the short-lines choice', () => {
    const po = offered((0, document_from_source_fixture_js_1.raiseShortParts)());
    const so = offered((0, document_from_source_fixture_js_1.raiseContractOrder)());
    strict_1.default.ok(po && so, 'both pairs are offered');
    for (const t of [po, so]) {
        strict_1.default.equal(t.builtIn, true);
        strict_1.default.deepEqual(t.backLinks, []);
    }
    const parts = po.lineTables.find((l) => l.to === document_from_source_fixture_js_1.FROM_SOURCE.purchaseOrderLinesParent);
    strict_1.default.deepEqual(parts.short?.map((i) => [i.label, i.numbers.map((n) => n.label)]), [['Ordered quantity', ['Needed', 'On hand']]]);
    // The order's number, state, order date and cost are never offered.
    const offeredFields = [
        ...po.header.map((c) => c.to),
        ...parts.copies.map((c) => c.to),
    ];
    for (const local of [
        'purchase_order_number',
        'purchase_order_order_date',
        'purchase_order_line_unit_price',
    ])
        strict_1.default.ok(!offeredFields.includes(document_from_source_fixture_js_1.FROM_SOURCE.app(local)), local);
    strict_1.default.ok(!so.header.some((c) => c.to === document_from_source_fixture_js_1.FROM_SOURCE.app('sales_order_order_date')), 'the order date is stamped by the press');
});
(0, node_test_1.default)('the screen form drafts the fixture bytes for both, and they apply', async () => {
    for (const { name, member } of CASES) {
        const target = offered(member);
        const drafted = [];
        const page = screen(drafted);
        const html = (await page.overview()).html;
        strict_1.default.ok(html.includes(`A button on ${target.sourceLabel} creates a ${target.entityLabel}`), name);
        const t = member.target;
        const lines = t.lines;
        const form = {
            kind: 'declareDocumentGeneration',
            raiseFrom: String(member.source),
            creates: String(t.entity),
            label: String(member.label),
            backLink: '',
            repeat: 'once',
            lines: `${String(lines.from)} ${String(lines.to)}`,
        };
        for (const pair of t.header)
            form[`copy ${String(pair.to)}`] = String(pair.from);
        for (const pair of lines.map)
            form[`line ${String(lines.from)} ${String(lines.to)} ${String(pair.to)}`] = String(pair.from);
        const short = lines.short;
        if (short)
            for (const key of ['needed', 'have', 'into'])
                form[`short ${String(lines.from)} ${String(lines.to)} ${key}`] = String(short[key]);
        const response = await page.submit(form);
        strict_1.default.equal(response.statusCode, 200, response.html);
        strict_1.default.match(response.html, /creates a draft .*own review and approval/u);
        if (short)
            strict_1.default.match(response.html, /whose Needed is more than its On hand .* with the difference in Ordered quantity/u);
        strict_1.default.equal(bytes(drafted[0]), bytes(inCatalogOrder(member, target)));
        applied(types, drafted[0]);
    }
});
(0, node_test_1.default)('the AI drafter, scripted with the same choice, proposes the same bytes', async () => {
    for (const { name, member } of CASES) {
        const proposal = await (0, index_js_2.draftPatchFromRequest)(scripted((0, document_from_source_fixture_js_1.fromSourceChoice)(member)), 'Add a button that creates the order from this record', targets);
        strict_1.default.equal(proposal.status, 'parsed', JSON.stringify(proposal));
        const parsed = (0, index_js_2.parseCustomizationPatch)(member);
        strict_1.default.equal(parsed.status, 'parsed');
        strict_1.default.equal(bytes(proposal.patch), bytes(parsed.patch), name);
    }
});
(0, node_test_1.default)('both buttons apply as a person-confirmed action and compile; the shortfall under its own rung', () => {
    const outcome = applied(types, (0, document_from_source_fixture_js_1.raiseShortParts)(), (0, document_from_source_fixture_js_1.raiseContractOrder)());
    const generations = outcome.authored.documentGenerations;
    const po = generations.find((g) => g.operationId === document_from_source_fixture_js_1.FROM_SOURCE.poOperation);
    strict_1.default.deepEqual(po.target.lines.shortfall, {
        neededFieldId: document_from_source_fixture_js_1.FROM_SOURCE.custom('service_job_lines_needed'),
        haveFieldId: document_from_source_fixture_js_1.FROM_SOURCE.custom('service_job_lines_on_hand'),
        toFieldId: document_from_source_fixture_js_1.FROM_SOURCE.app('purchase_order_line_ordered_quantity'),
    });
    const so = generations.find((g) => g.operationId === document_from_source_fixture_js_1.FROM_SOURCE.soOperation);
    strict_1.default.deepEqual(so.target.stampFieldIds, [
        document_from_source_fixture_js_1.FROM_SOURCE.app('sales_order_order_date'),
    ]);
    for (const id of [document_from_source_fixture_js_1.FROM_SOURCE.poOperation, document_from_source_fixture_js_1.FROM_SOURCE.soOperation])
        strict_1.default.equal(outcome.authored.operations.find((o) => o.operationId === id)
            ?.confirmation, 'humanRequired');
    const compiled = (0, open_item_fixture_js_1.compileOpenItems)(outcome.authored, outcome.permissionBindings);
    strict_1.default.equal(compiled.status, 'compiled');
    strict_1.default.ok(compiled.bundle.releaseManifest.projections.some((p) => p.familyId ===
        'northstar.compiler:projection-family.surface-manifest' &&
        p.requiredRuntimeCapability.minimumVersion >=
            document_generation_js_1.DOCGEN_SHORTFALL_SURFACE_READER));
    const review = (0, index_js_2.renderReleaseDiff)({
        diff: { changes: [] },
        from: (0, index_js_1.normalizeApplicationPackage)(types),
        to: (0, index_js_1.normalizeApplicationPackage)(outcome.authored),
        storage: [],
    }).text;
    strict_1.default.match(review, /“Order missing parts” on “Service job”: creates one draft “Purchase order”, which then goes through its own review and approval, .*“Parts” lines whose “Needed” is more than their “On hand” into “Purchase order line” \(copying “Item”\), with the difference copied into “Ordered quantity”/u);
});
(0, node_test_1.default)('an incoherent shortfall is refused in a plain sentence, before apply or at apply', () => {
    const code = 'CUSTOMIZE_DOCUMENT_GENERATION_INVALID';
    const withShort = (short, map) => {
        const member = (0, document_from_source_fixture_js_1.raiseShortParts)();
        const t = member.target;
        const lines = t.lines;
        return {
            ...member,
            target: { ...t, lines: { ...lines, short, ...(map && { map }) } },
        };
    };
    const refusal = (member) => {
        const outcome = (0, index_js_2.applyCustomizationPatches)(types, [
            prepared(member),
        ]);
        return outcome.status === 'refused'
            ? `${outcome.code}: ${outcome.message}`
            : outcome.status;
    };
    const c = document_from_source_fixture_js_1.FROM_SOURCE.custom;
    const a = document_from_source_fixture_js_1.FROM_SOURCE.app;
    const good = (0, document_from_source_fixture_js_1.raiseShortParts)().target.lines;
    strict_1.default.equal(refusal(withShort({
        ...good.short,
        have: c('service_job_lines_needed'),
    })), `${code}: Choose two different stored numbers of Parts, counted alike, for what a line needs and what it has.`);
    strict_1.default.equal(refusal(withShort({ ...good.short, have: c('service_job_lines_item') })), `${code}: Choose two different stored numbers of Parts, counted alike, for what a line needs and what it has.`);
    strict_1.default.equal(refusal(withShort({
        ...good.short,
        into: a('purchase_order_line_unit_price'),
    })), `${code}: Unit price cannot be filled by a button on Purchase order.`);
    strict_1.default.equal(refusal(withShort(good.short, [
        ...good.map,
        {
            from: c('service_job_lines_needed'),
            to: a('purchase_order_line_ordered_quantity'),
        },
    ])), `${code}: Purchase order line has two values copied into one field.`);
    // The drafter refuses what the catalog does not list, before apply.
    const choice = (0, document_from_source_fixture_js_1.fromSourceChoice)((0, document_from_source_fixture_js_1.raiseShortParts)());
    const lines = choice.copyLines;
    for (const [onlyShort, message] of [
        [
            { ...lines.onlyShort, into: a('purchase_order_line_item_id') },
            /Choose where the difference goes on each Purchase order line: Ordered quantity\./u,
        ],
        [
            { ...lines.onlyShort, have: c('service_job_lines_needed') },
            /Choose two different numbers of each Parts line/u,
        ],
    ])
        strict_1.default.throws(() => (0, index_js_2.draftDocumentGeneration)(targets.documentGenerations, {
            ...choice,
            copyLines: { ...lines, onlyShort },
        }), message);
    strict_1.default.throws(() => (0, index_js_2.draftDocumentGeneration)(targets.documentGenerations, {
        ...choice,
        backLink: document_from_source_fixture_js_1.FROM_SOURCE.jobLinesParent,
    }), /has no link back/u);
});
