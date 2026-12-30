"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * BUILTIN-LINKS-1: built-in documents join owner-built records.
 *
 * - The built-in sales and purchase orders take an optional link to a record
 *   type the owner built (admitted by shape: a customizable, company-scoped
 *   header with its own form, record page and list). The shared catalog
 *   lists them; the screen form and the scripted AI drafter draft the same
 *   change; it applies and compiles. Required links, links to built-in
 *   targets and links on other built-ins stay refused.
 * - That link can be the way back of a button that raises the sales order.
 * - A record type can raise a record of its own type, through a link on it
 *   to itself, limited to states a new record does not start in (the loop
 *   guard); ungated or initial-state buttons are refused at apply and
 *   compile in one plain sentence.
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const customize_screen_js_1 = require("../../apps/web/src/customize-screen.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const builtin_links_fixture_js_1 = require("../helpers/builtin-links-fixture.js");
const open_item_fixture_js_1 = require("../helpers/open-item-fixture.js");
const bytes = (value) => JSON.stringify(value);
const appBase = JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8'));
const prepared = (member) => (0, index_js_2.preparePatchForRecording)(index_js_2.CustomizationPatchSchema.parse(member));
const apply = (on, ...members) => (0, index_js_2.applyCustomizationPatches)(on, members.map(prepared));
function applied(on, ...members) {
    const outcome = apply(on, ...members);
    strict_1.default.equal(outcome.status, 'applied', JSON.stringify(outcome));
    return outcome;
}
const compiles = (outcome) => {
    const compiled = (0, open_item_fixture_js_1.compileOpenItems)(outcome.authored, outcome.permissionBindings);
    strict_1.default.equal(compiled.status, 'compiled', JSON.stringify(compiled));
};
const types = applied(appBase, (0, builtin_links_fixture_js_1.linkTypes)()).authored;
const linked = applied(types, (0, builtin_links_fixture_js_1.salesOrderAgreementLink)()).authored;
function screen(targets, drafted) {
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
function scripted(kind, input) {
    const answers = [
        { tool: index_js_2.CHOOSE_CUSTOMIZATION_KINDS_TOOL, input: { kinds: [kind] } },
        { tool: index_js_2.DRAFT_CUSTOMIZATION_TOOL, input },
    ];
    let index = 0;
    return {
        modelId: 'builtin-links-scripted',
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
(0, node_test_1.default)('the shared catalog lists the built-in sales and purchase orders, and the shared item and location, as link sources, and nothing else built in', () => {
    const targets = (0, index_js_2.customizationTargets)(types);
    strict_1.default.deepEqual(targets.builtInLinkSources?.map((s) => [
        s.entityId,
        s.sharedTargetsOnly ?? false,
    ]), [
        ['northstar.app:entity.item', true],
        ['northstar.app:entity.location', true],
        [builtin_links_fixture_js_1.LINKS.purchaseOrder, false],
        [builtin_links_fixture_js_1.LINKS.salesOrder, false],
    ], 'only company-scoped documents are link sources');
});
(0, node_test_1.default)('an optional link on the sales order to an owner record applies, compiles and keeps its ID apart from first-party IDs', () => {
    const outcome = applied(types, (0, builtin_links_fixture_js_1.salesOrderAgreementLink)());
    const relation = outcome.authored.relations.find((r) => r.relationId === builtin_links_fixture_js_1.LINKS.salesOrderAgreement);
    strict_1.default.equal(relation.required, false);
    strict_1.default.equal(relation.sourceEntity.targetId, builtin_links_fixture_js_1.LINKS.salesOrder);
    strict_1.default.equal(relation.targetEntity.targetId, builtin_links_fixture_js_1.LINKS.agreement);
    // The built-in definition is untouched: only a tenant relation is added.
    strict_1.default.deepEqual(outcome.authored.entities.find((e) => e.entityId === builtin_links_fixture_js_1.LINKS.salesOrder), types.entities.find((e) => e.entityId === builtin_links_fixture_js_1.LINKS.salesOrder));
    compiles(outcome);
    compiles(applied(types, {
        ...(0, builtin_links_fixture_js_1.salesOrderAgreementLink)(),
        entity: builtin_links_fixture_js_1.LINKS.purchaseOrder,
    }));
});
(0, node_test_1.default)('a required link, a link to a built-in record, and a link on another built-in stay refused', () => {
    const cases = [
        [
            { ...(0, builtin_links_fixture_js_1.salesOrderAgreementLink)(), required: true },
            /A link on Sales order is optional and points to a record type you built\./u,
        ],
        [
            { ...(0, builtin_links_fixture_js_1.salesOrderAgreementLink)(), target: 'northstar.app:entity.item' },
            /A link on Sales order is optional and points to a record type you built\./u,
        ],
        [
            {
                ...(0, builtin_links_fixture_js_1.salesOrderAgreementLink)(),
                entity: 'northstar.app:entity.customer_payment',
            },
            /Choose a tenant record type with its own list and record page\./u,
        ],
        [
            // A shared built-in (read in every company) never links to one
            // company's record.
            { ...(0, builtin_links_fixture_js_1.salesOrderAgreementLink)(), entity: 'northstar.app:entity.item' },
            /Item is shared by every company, so its link points to a shared record type you built\. Agreement belongs to one company\./u,
        ],
        [
            { ...(0, builtin_links_fixture_js_1.salesOrderAgreementLink)(), entity: 'northstar.app:entity.party' },
            /Choose a tenant record type with its own list and record page\./u,
        ],
    ];
    for (const [member, message] of cases) {
        const outcome = apply(types, member);
        strict_1.default.notEqual(outcome.status, 'applied', `this link stays refused: ${bytes(member)}`);
        strict_1.default.match(outcome.message, message);
    }
});
(0, node_test_1.default)('the screen form and the scripted AI drafter draft the same sales order link', async () => {
    const targets = (0, index_js_2.customizationTargets)(types);
    const drafted = [];
    const page = screen(targets, drafted);
    const html = (await page.overview()).html;
    strict_1.default.match(html, /data-customize-form="addLink".*<option value="northstar\.app:entity\.sales_order">Sales order<\/option>/su);
    const response = await page.submit({
        kind: 'addLink',
        entity: builtin_links_fixture_js_1.LINKS.salesOrder,
        label: 'Agreement',
        target: builtin_links_fixture_js_1.LINKS.agreement,
    });
    strict_1.default.equal(response.statusCode, 200, response.html);
    const fromForm = (0, index_js_2.parseCustomizationPatch)(drafted[0]);
    const proposal = await (0, index_js_2.draftPatchFromRequest)(scripted('addLink', {
        kind: 'addLink',
        entity: builtin_links_fixture_js_1.LINKS.salesOrder,
        label: 'Agreement',
        target: builtin_links_fixture_js_1.LINKS.agreement,
    }), 'Let a sales order say which agreement it releases against', targets);
    strict_1.default.equal(proposal.status, 'parsed', JSON.stringify(proposal));
    strict_1.default.equal(fromForm.status, 'parsed');
    strict_1.default.equal(bytes(proposal.patch), bytes(fromForm.patch));
    applied(types, drafted[0]);
});
(0, node_test_1.default)('the catalog offers the sales order link as an optional way back, and a visit raising a visit only from later states', () => {
    const targets = (0, index_js_2.customizationTargets)(linked);
    const so = targets.documentGenerations.find((t) => t.source === builtin_links_fixture_js_1.LINKS.agreement && t.entity === builtin_links_fixture_js_1.LINKS.salesOrder);
    strict_1.default.equal(so.builtIn, true);
    strict_1.default.deepEqual(so.backLinks.map((b) => b.id), [builtin_links_fixture_js_1.LINKS.salesOrderAgreement]);
    const self = targets.documentGenerations.find((t) => t.source === builtin_links_fixture_js_1.LINKS.visit && t.entity === builtin_links_fixture_js_1.LINKS.visit);
    strict_1.default.equal(self.raisesItself, true);
    strict_1.default.deepEqual(self.backLinks.map((b) => b.id), [builtin_links_fixture_js_1.LINKS.visitReturnOf]);
    strict_1.default.deepEqual(self.states.map((s) => s.id), [builtin_links_fixture_js_1.LINKS.visitDone], 'the state a new visit starts in is never offered');
    strict_1.default.throws(() => (0, index_js_2.draftDocumentGeneration)(targets.documentGenerations, {
        ...(0, builtin_links_fixture_js_1.linkChoice)((0, builtin_links_fixture_js_1.bookReturnVisit)()),
        whenStates: undefined,
    }), /limited to states a new one does not start in: Done/u);
});
(0, node_test_1.default)('the screen form and the scripted AI drafter draft both buttons with the same bytes; both apply and compile', async () => {
    const targets = (0, index_js_2.customizationTargets)(linked);
    for (const member of [(0, builtin_links_fixture_js_1.bookReturnVisit)(), (0, builtin_links_fixture_js_1.releaseOrder)()]) {
        const t = member.target;
        const gate = member.gate;
        const drafted = [];
        const page = screen(targets, drafted);
        const form = {
            kind: 'declareDocumentGeneration',
            raiseFrom: String(member.source),
            creates: String(t.entity),
            label: String(member.label),
            backLink: String(t.backLink),
            repeat: 'once',
        };
        for (const pair of t.header)
            form[`copy ${String(pair.to)}`] = String(pair.from);
        gate?.states.forEach((s, i) => (form[`state ${String(i)}`] = s));
        const response = await page.submit(form);
        strict_1.default.equal(response.statusCode, 200, response.html);
        const proposal = await (0, index_js_2.draftPatchFromRequest)(scripted('declareDocumentGeneration', (0, builtin_links_fixture_js_1.linkChoice)(member)), 'Add a button that raises the next record from this one', targets);
        strict_1.default.equal(proposal.status, 'parsed', JSON.stringify(proposal));
        strict_1.default.equal(bytes((0, index_js_2.parseCustomizationPatch)(drafted[0])), bytes((0, index_js_2.parseCustomizationPatch)(proposal.patch)), String(member.label));
    }
    const outcome = applied(linked, (0, builtin_links_fixture_js_1.bookReturnVisit)(), (0, builtin_links_fixture_js_1.releaseOrder)());
    compiles(outcome);
    const review = (0, index_js_2.renderReleaseDiff)({
        diff: { changes: [] },
        from: (0, index_js_1.normalizeApplicationPackage)(linked),
        to: (0, index_js_1.normalizeApplicationPackage)(outcome.authored),
        storage: [],
    }).text;
    strict_1.default.match(review, /Book return visit/u);
    strict_1.default.match(review, /Release order/u);
});
(0, node_test_1.default)('a visit raising a visit without a gate, or from the state a new one starts in, is refused in one sentence', () => {
    const sentence = 'Book return visit makes another Visit from this one; limit the button to states a new Visit does not start in, so a record just raised cannot raise again by itself.';
    for (const gate of [undefined, { states: [builtin_links_fixture_js_1.LINKS.visitScheduled] }]) {
        const member = { ...(0, builtin_links_fixture_js_1.bookReturnVisit)(), gate };
        if (!gate)
            delete member.gate;
        const outcome = apply(linked, member);
        strict_1.default.equal(outcome.status, 'refused', `a self-raise not limited to later states is refused: ${bytes(outcome)}`);
        strict_1.default.equal(`${outcome.code}: ${outcome.message}`, `CUSTOMIZE_DOCUMENT_GENERATION_INVALID: ${sentence}`);
    }
});
