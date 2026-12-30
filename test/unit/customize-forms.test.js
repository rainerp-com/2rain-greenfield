"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * CUSTOMIZE-FORMS-1: the owner builds a linked step, lines that take stock
 * and a rate plan binding in Customize, by the screen form and by asking the
 * AI drafter, never by typing JSON. For each member: the form compiles to the
 * very bytes of the hand-written fixture member; the drafter, scripted with
 * the same choice, proposes those bytes; every combination the shared
 * catalog lists is accepted by apply; and an unlisted ID is refused before
 * apply. The fixtures are the oracles (linked-step, line-stock and
 * billing-drafts fixtures).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const customize_screen_js_1 = require("../../apps/web/src/customize-screen.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const booking_slot_js_1 = require("../../packages/customization/src/booking-slot.js");
const record_follows_fixture_js_1 = require("../helpers/record-follows-fixture.js");
const record_pairs_fixture_js_1 = require("../helpers/record-pairs-fixture.js");
const linked_step_js_1 = require("../../packages/canonical-model/src/linked-step.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const billing_drafts_fixture_js_1 = require("../helpers/billing-drafts-fixture.js");
const line_stock_fixture_js_1 = require("../helpers/line-stock-fixture.js");
const docgen_fixture_js_1 = require("../helpers/docgen-fixture.js");
const linked_step_fixture_js_1 = require("../helpers/linked-step-fixture.js");
const bytes = (value) => JSON.stringify(value);
/** A screen service that records what the form drafts. */
function screen(targets, drafted) {
    const service = {
        draft: (input) => {
            drafted.push(input);
            const parsed = (0, index_js_2.parseCustomizationPatch)(input);
            strict_1.default.equal(parsed.status, 'parsed', JSON.stringify(parsed));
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
/** The model answers the kind choice, then the draft, as scripted. */
function scripted(kind, input) {
    const answers = [
        { tool: index_js_2.CHOOSE_CUSTOMIZATION_KINDS_TOOL, input: { kinds: [kind] } },
        { tool: index_js_2.DRAFT_CUSTOMIZATION_TOOL, input },
    ];
    let index = 0;
    return {
        modelId: 'customize-forms-scripted',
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
const optionValue = (html, value) => html.includes(`value="${value.replaceAll('&', '&amp;').replaceAll('"', '&quot;')}"`);
(0, node_test_1.default)('the five members are drafted kinds now; their dated exceptions are gone', () => {
    for (const kind of [
        'addLinkedStep',
        'declareLineStock',
        'bindRatePlan',
        'declareDocumentGeneration',
        'addBookingSlotTasks',
    ]) {
        strict_1.default.ok(kind in index_js_2.DRAFTER_KINDS, kind);
        strict_1.default.ok(!(kind in index_js_2.DRAFTER_EXCEPTIONS), kind);
    }
});
// ------------------------------------------------------------ linked step
function linkedStepCase() {
    const base = (0, linked_step_fixture_js_1.linkedStepBase)();
    const { before, step } = (0, linked_step_fixture_js_1.linkedStepChain)(base);
    const applied = (0, index_js_2.applyCustomizationPatches)(base, before);
    strict_1.default.equal(applied.status, 'applied');
    const authored = applied.authored;
    return {
        base,
        before,
        step,
        authored,
        targets: (0, index_js_2.customizationTargets)(authored),
    };
}
(0, node_test_1.default)('linked step: the screen form drafts the fixture bytes (delivery -> Hand over)', async () => {
    const { base, before, step, targets } = linkedStepCase();
    const drafted = [];
    const page = screen(targets, drafted);
    const html = (await page.overview()).html;
    strict_1.default.match(html, /A move on Delivery also does a step on a linked record/u);
    const fixture = step;
    const choice = `${String(fixture.link)} ${String(fixture.operation)}`;
    strict_1.default.ok(optionValue(html, choice), 'the step is offered');
    strict_1.default.ok(optionValue(html, 'Complete'), 'the move is offered');
    const response = await page.submit({
        kind: 'addLinkedStep',
        entity: linked_step_fixture_js_1.deliveryId,
        move: 'Complete',
        step: choice,
    });
    strict_1.default.equal(response.statusCode, 200, response.html);
    strict_1.default.match(response.html, /also does Hand over Rental unit on the Visit/u);
    strict_1.default.equal(bytes(drafted[0]), bytes(step));
    const applied = (0, index_js_2.applyCustomizationPatches)(base, [
        ...before,
        drafted[0],
    ]);
    strict_1.default.equal(applied.status, 'applied', JSON.stringify(applied));
});
(0, node_test_1.default)('linked step: the AI drafter, offered the catalog, proposes the same bytes', async () => {
    const { step, targets } = linkedStepCase();
    strict_1.default.match((0, index_js_2.draftingSystemPrompt)(targets), /Linked step targets/u);
    const proposal = await (0, index_js_2.draftPatchFromRequest)(scripted('addLinkedStep', step), 'When a delivery is completed, hand over the unit on its visit', targets);
    strict_1.default.equal(proposal.status, 'parsed', JSON.stringify(proposal));
    strict_1.default.equal(bytes(proposal.patch), bytes(step));
});
(0, node_test_1.default)('linked step: every listed combination applies and passes admission; an unlisted one is refused before apply', () => {
    const { base, before, step, targets } = linkedStepCase();
    const offered = targets.linkedSteps ?? [];
    strict_1.default.ok(offered.length > 0);
    // The linkable operations are read from the catalog, not named here:
    // Hand over (S1) and, with LINKED-STEP-S2 on the base, Return.
    strict_1.default.ok(offered.every((t) => t.steps.every((s) => /_(?:start|return)$/u.test(s.operation))));
    for (const target of offered)
        for (const move of target.moves)
            for (const choice of target.steps) {
                const member = (0, index_js_2.draftLinkedStep)(offered, {
                    kind: 'addLinkedStep',
                    entity: target.entityId,
                    action: move.action,
                    link: choice.link,
                    operation: choice.operation,
                });
                const applied = (0, index_js_2.applyCustomizationPatches)(base, [
                    ...before,
                    member,
                ]);
                strict_1.default.equal(applied.status, 'applied', JSON.stringify(applied));
                strict_1.default.equal((0, linked_step_js_1.compiledLinkedSteps)(applied.authored).problem, null);
            }
    const fixture = step;
    for (const wrong of [
        { ...fixture, operation: fixture.operation + '_x' },
        { ...fixture, link: String(fixture.link) + '_x' },
        { ...fixture, action: 'Reopen' },
        { ...fixture, entity: String(fixture.entity) + '_x' },
    ])
        strict_1.default.throws(() => (0, index_js_2.draftLinkedStep)(offered, wrong));
    // STEPS-1: with the step declared, the move is still offered, for a further
    // step; it says what it does already, and the same step is refused again.
    const after = (0, index_js_2.applyCustomizationPatches)(base, [...before, step]);
    strict_1.default.equal(after.status, 'applied');
    const again = (0, index_js_2.customizationTargets)(after.authored).linkedSteps;
    strict_1.default.deepEqual(again[0].moves[0].does?.map(({ link, operation }) => ({
        link,
        operation,
    })), [{ link: fixture.link, operation: fixture.operation }]);
    strict_1.default.throws(() => (0, index_js_2.draftLinkedStep)(again, fixture), /already does/u);
});
// ------------------------------------------------------------ line stock
const STOCK_CASES = [
    {},
    { label: 'Job', locationOn: 'line', unit: true, noun: 'material' },
];
function lineStockCase(options) {
    const host = (0, line_stock_fixture_js_1.hostChange)(options);
    const applied = (0, line_stock_fixture_js_1.applyChain)([host]);
    strict_1.default.equal(applied.status, 'applied');
    const authored = applied.authored;
    return {
        host,
        authored,
        member: (0, line_stock_fixture_js_1.lineStockMember)(options),
        targets: (0, index_js_2.customizationTargets)(authored),
    };
}
(0, node_test_1.default)('line stock: the screen form drafts the fixture bytes (parts -> off stock)', async () => {
    for (const options of STOCK_CASES) {
        const { host, member, targets } = lineStockCase(options);
        const drafted = [];
        const page = screen(targets, drafted);
        const html = (await page.overview()).html;
        strict_1.default.match(html, /take stock<\/legend>/u);
        const location = member.location;
        const form = {
            kind: 'declareLineStock',
            lines: String(member.lines),
            noun: String(member.noun ?? ''),
            item: String(member.item),
            quantity: String(member.quantity),
            unit: String(member.unit ?? ''),
            location: `${location.on} ${location.link}`,
        };
        for (const value of [form.item, form.quantity, form.location])
            strict_1.default.ok(optionValue(html, value), value);
        const response = await page.submit(form);
        strict_1.default.equal(response.statusCode, 200, response.html);
        strict_1.default.equal(bytes(drafted[0]), bytes(member));
        const applied = (0, line_stock_fixture_js_1.applyChain)([host, drafted[0]]);
        strict_1.default.equal(applied.status, 'applied', JSON.stringify(applied));
    }
});
(0, node_test_1.default)('line stock: the form says why a second lines table of one record type cannot hold, offers no hold boxes, and refuses a forced one', async () => {
    const move = (label) => `${line_stock_fixture_js_1.NS}:operation.custom_repair_order_action_${label}`;
    const applied = (0, line_stock_fixture_js_1.applyChain)([
        (0, line_stock_fixture_js_1.hostChange)(),
        {
            kind: 'addLineTable',
            entity: ent('repair_order'),
            label: 'Consumables',
            fields: [
                { label: 'Description', type: 'text' },
                { label: 'Qty', type: 'decimal', scale: 2 },
            ],
        },
        {
            kind: 'addLink',
            entity: ent('repair_order_consumables'),
            label: 'Item',
            target: `${line_stock_fixture_js_1.NS}:entity.item`,
        },
        (0, line_stock_fixture_js_1.lineStockMember)({ noun: 'parts' }, {
            hold: {
                on: [move('parts_used')],
                releaseOn: [move('cancel'), move('invoice')],
            },
        }),
    ]);
    strict_1.default.equal(applied.status, 'applied', JSON.stringify(applied));
    const drafted = [];
    const page = screen((0, index_js_2.customizationTargets)(applied.authored), drafted);
    const html = (await page.overview()).html;
    const sentence = 'Repair order already holds stock for its Lines. For now a record type holds stock for one lines table only, so Consumables cannot hold stock too; leave the hold out for Consumables.';
    strict_1.default.ok(html.includes('Repair order Consumables take stock</legend>'));
    strict_1.default.ok(html.includes(sentence));
    strict_1.default.doesNotMatch(html, /name="hold_(?:on|release):/u);
    const response = await page.submit({
        kind: 'declareLineStock',
        lines: (0, line_stock_fixture_js_1.rel)('repair_order_consumables_parent'),
        item: (0, line_stock_fixture_js_1.rel)('repair_order_consumables_item'),
        quantity: (0, line_stock_fixture_js_1.fld)('repair_order_consumables_qty'),
        location: `header ${(0, line_stock_fixture_js_1.rel)('repair_order_take_from')}`,
        [`hold_on:${move('parts_used')}`]: '1',
    });
    strict_1.default.ok(response.html.includes(sentence), response.html);
    strict_1.default.deepEqual(drafted, []);
});
(0, node_test_1.default)('line stock: the AI drafter, offered the catalog, proposes the same bytes', async () => {
    for (const options of STOCK_CASES) {
        const { member, targets } = lineStockCase(options);
        strict_1.default.match((0, index_js_2.draftingSystemPrompt)(targets), /Lines that can take stock/u);
        const choice = {
            kind: 'declareLineStock',
            lineTable: member.lines,
            ...(member.noun !== undefined && { noun: member.noun }),
            item: member.item,
            quantity: member.quantity,
            ...(member.unit !== undefined && { unit: member.unit }),
            location: member.location,
        };
        const proposal = await (0, index_js_2.draftPatchFromRequest)(scripted('declareLineStock', choice), 'Take the parts on the lines from stock', targets);
        strict_1.default.equal(proposal.status, 'parsed', JSON.stringify(proposal));
        // The proposal is the parsed member, as the fixture member parses.
        const parsed = (0, index_js_2.parseCustomizationPatch)(member);
        strict_1.default.equal(parsed.status, 'parsed');
        strict_1.default.equal(bytes(proposal.patch), bytes(parsed.patch));
        // The drafter never supplies the recorded IDs.
        await strict_1.default.rejects(async () => {
            const refused = await (0, index_js_2.draftPatchFromRequest)(scripted('declareLineStock', { ...choice, ids: {} }), 'Take the parts on the lines from stock', targets);
            if (refused.status === 'parsed')
                throw new Error('kept');
            throw new Error('refused');
        }, /refused/u);
    }
});
(0, node_test_1.default)('line stock: every listed combination applies; an unlisted one is refused before apply', () => {
    for (const options of STOCK_CASES) {
        const { host, authored, member, targets } = lineStockCase(options);
        const offered = targets.lineStock ?? [];
        strict_1.default.equal(offered.length, 1);
        for (const t of offered)
            for (const item of t.items)
                for (const quantity of t.quantities)
                    for (const unit of [undefined, ...t.units.map((u) => u.id)])
                        for (const location of t.locations) {
                            const drafted = (0, index_js_2.draftLineStock)(offered, {
                                kind: 'declareLineStock',
                                lineTable: t.lines,
                                item: item.id,
                                quantity: quantity.id,
                                ...(unit && { unit }),
                                location: { on: location.on, link: location.id },
                            });
                            const applied = (0, line_stock_fixture_js_1.applyChain)([host, drafted]);
                            strict_1.default.equal(applied.status, 'applied', JSON.stringify(applied));
                        }
        for (const wrong of [
            { ...member, item: String(member.item) + '_x' },
            { ...member, quantity: String(member.quantity) + '_x' },
            { ...member, unit: String(member.lines) },
            { ...member, location: { on: 'line', link: 'northstar.app:relation.x' } },
        ]) {
            const { kind, lines, item, quantity, unit, location } = wrong;
            strict_1.default.throws(() => (0, index_js_2.draftLineStock)(offered, {
                kind,
                lineTable: lines,
                item,
                quantity,
                unit,
                location,
            }));
        }
        // Once the lines take stock they are no longer offered: all that is left
        // to add is part returns (RETURN-PART-2).
        const declared = (0, line_stock_fixture_js_1.applyChain)([host, member]);
        strict_1.default.equal(declared.status, 'applied');
        strict_1.default.deepEqual((0, index_js_2.customizationTargets)(declared.authored).lineStock?.map((t) => [
            t.lines,
            t.adds,
        ]), [[member.lines, 'partReturns']]);
        strict_1.default.ok(authored);
    }
});
// ------------------------------------------------------------ rate plan
const REVENUE = 'northstar.ledger:role.revenue';
/** A taxed, posted fee note: every line names a role and a tax code. */
const TAXED_LINES = [
    { componentId: 'time', roleId: REVENUE, taxCode: { code: 'GST' } },
];
const BILLING_CASES = [
    {},
    { possession: {} },
    // The fee note posts each line to a role: the member names it.
    { posting: true, lines: [{ componentId: 'time', roleId: REVENUE }] },
    { tax: 'receivable', posting: true, lines: TAXED_LINES },
];
function billingCase(options) {
    const { authored } = (0, billing_drafts_fixture_js_1.billingDraftsAuthored)({ ...options, unbound: true });
    const member = (0, billing_drafts_fixture_js_1.bindRatePlanMember)(options);
    return { authored, member, targets: (0, index_js_2.customizationTargets)(authored) };
}
const applyTo = (authored, ...members) => {
    const applied = (0, index_js_2.applyCustomizationPatches)(authored, members);
    strict_1.default.equal(applied.status, 'applied', JSON.stringify(applied));
    return applied;
};
/** The screen form a person fills to draft this fixture member. */
function ratePlanForm(member) {
    const roles = member.roles;
    const source = member.source;
    const timing = member.timing;
    const drafts = member.drafts;
    const line = drafts.lines?.[0];
    return {
        kind: 'bindRatePlan',
        billedType: String(member.billedType),
        plan: JSON.stringify([billing_drafts_fixture_js_1.WEEKLY_PLAN, '1']),
        customer: roles.customer,
        currency: roles.currency,
        start: roles.start,
        end: roles.end,
        zone: roles.zone,
        source: source.slotId ?? '',
        timing: timing.time.when,
        documentType: line?.roleId
            ? `${drafts.documentType} ${line.roleId}`
            : drafts.documentType,
        taxCode: line?.taxCode?.code ?? '',
    };
}
(0, node_test_1.default)('rate plan: the screen form drafts the fixture bytes, and they apply (rate plan -> order)', async () => {
    for (const options of BILLING_CASES) {
        const { authored, member, targets } = billingCase(options);
        const drafted = [];
        const page = screen(targets, drafted);
        const html = (await page.overview()).html;
        strict_1.default.match(html, /Bill Agreement by a rate plan/u);
        const form = ratePlanForm(member);
        for (const value of [
            form.plan,
            form.customer,
            form.currency,
            form.documentType,
            ...(form.source ? [form.source] : []),
        ])
            strict_1.default.ok(optionValue(html, value), value);
        // Start and end are pre-selected by their labels' meaning.
        strict_1.default.ok(html.includes(`value="${form.start}" selected`), 'start');
        strict_1.default.ok(html.includes(`value="${form.end}" selected`), 'end');
        if (options.posting)
            strict_1.default.match(html, /Fee note, each charge posted as Revenue/u);
        else
            strict_1.default.doesNotMatch(html, /each charge posted as/u);
        const response = await page.submit(form);
        strict_1.default.equal(response.statusCode, 200, response.html);
        strict_1.default.equal(bytes(drafted[0]), bytes(member), JSON.stringify(options));
        applyTo(authored, drafted[0]);
    }
});
(0, node_test_1.default)('rate plan: the AI drafter, offered the catalog, proposes the same bytes', async () => {
    for (const options of BILLING_CASES) {
        const { member, targets } = billingCase(options);
        strict_1.default.match((0, index_js_2.draftingSystemPrompt)(targets), /Rate plan binding targets/u);
        const choice = { ...member };
        delete choice.schemaVersion;
        const proposal = await (0, index_js_2.draftPatchFromRequest)(scripted('bindRatePlan', choice), 'Bill agreements weekly and generate charges onto a fee note', targets);
        strict_1.default.equal(proposal.status, 'parsed', JSON.stringify(proposal));
        strict_1.default.equal(bytes(proposal.patch), bytes(member));
    }
});
(0, node_test_1.default)('rate plan: the drafter declares a plan version and binds it in one change set', async () => {
    const { authored } = billingCase({});
    const base = structuredClone(authored);
    base.billingPlans = [];
    strict_1.default.equal((0, index_js_2.customizationTargets)(base).ratePlanBindings, undefined);
    const member = (0, billing_drafts_fixture_js_1.bindRatePlanMember)({});
    const choice = { ...member };
    delete choice.schemaVersion;
    const change = {
        kind: 'changeSet',
        patches: [(0, billing_drafts_fixture_js_1.weeklyPlanMember)(), choice],
    };
    const answers = [
        {
            tool: index_js_2.CHOOSE_CUSTOMIZATION_KINDS_TOOL,
            input: { kinds: ['addRatePlanVersion', 'bindRatePlan'] },
        },
        { tool: index_js_2.DRAFT_CUSTOMIZATION_TOOL, input: change },
    ];
    let index = 0;
    const model = {
        modelId: 'customize-forms-scripted',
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
    const proposal = await (0, index_js_2.draftPatchFromRequest)(model, 'Add the weekly agreement plan and bill agreements by it onto a fee note', (0, index_js_2.customizationTargets)(base), { definition: base });
    strict_1.default.equal(proposal.status, 'parsed', JSON.stringify(proposal));
    const patch = proposal.patch;
    const expected = (0, index_js_2.parseCustomizationPatch)({
        kind: 'changeSet',
        patches: [(0, billing_drafts_fixture_js_1.weeklyPlanMember)(), member],
    });
    strict_1.default.equal(expected.status, 'parsed');
    strict_1.default.equal(bytes(patch), bytes(expected.patch));
    applyTo(base, ...patch.patches);
});
(0, node_test_1.default)('rate plan: every listed role, slot, quantity and invoice role applies; an unlisted one is refused before apply', () => {
    for (const options of BILLING_CASES) {
        const { authored, member, targets } = billingCase(options);
        const offered = targets.ratePlanBindings;
        const type = offered.billedTypes.find((t) => t.entityId === member.billedType);
        const roles = member.roles;
        const choice = { ...member };
        delete choice.schemaVersion;
        const quoteOnly = { ...choice };
        delete quoteOnly.drafts;
        const draft = (input) => (0, index_js_2.draftRatePlanBinding)(offered, input);
        // Quote only: every listed customer (link or required text) but the
        // field already read as the currency (one field, one role).
        for (const customer of type.customers) {
            const drafted = () => draft({ ...quoteOnly, roles: { ...roles, customer: customer.id } });
            if (customer.id === roles.currency)
                strict_1.default.throws(drafted, /different field/u);
            else
                applyTo(authored, drafted());
        }
        // Every listed start and end pair.
        for (const start of type.dateTimes)
            for (const end of type.dateTimes)
                if (start.id !== end.id)
                    applyTo(authored, draft({
                        ...choice,
                        roles: { ...roles, start: start.id, end: end.id },
                    }));
        // Every listed quantity, billing the agreed dates.
        for (const quantity of type.quantities)
            if (![roles.customer, roles.currency].includes(quantity.id))
                applyTo(authored, draft({
                    ...quoteOnly,
                    source: { kind: 'agreedInterval' },
                    roles: { ...roles, quantity: quantity.id },
                }));
        // Every listed tracked role, billing its possession.
        for (const slot of type.slots)
            applyTo(authored, draft({
                ...choice,
                source: { kind: 'bookingPossession', slotId: slot.id },
            }));
        if (options.possession)
            strict_1.default.ok(type.slots.length > 0);
        // Every listed invoice and posting role it allows (with a tax code when
        // taxed).
        for (const invoice of offered.invoices)
            for (const roleId of invoice.roleIds.length
                ? invoice.roleIds
                : [undefined])
                applyTo(authored, draft({
                    ...choice,
                    drafts: {
                        documentType: invoice.entityId,
                        ...((roleId || invoice.taxed) && {
                            lines: [
                                {
                                    componentId: 'time',
                                    ...(roleId && { roleId }),
                                    ...(invoice.taxed && { taxCode: { code: 'GST' } }),
                                },
                            ],
                        }),
                    },
                }));
        const invoice = offered.invoices[0];
        // Generate charges needs a customer link to the record the invoice names.
        for (const customer of type.customers.filter((c) => c.targetEntityId !== invoice.counterpartyEntityId))
            strict_1.default.throws(() => draft({ ...choice, roles: { ...roles, customer: customer.id } }));
        const drafts = choice.drafts;
        const wrong = [
            { ...choice, plan: { id: billing_drafts_fixture_js_1.WEEKLY_PLAN, version: '2' } },
            { ...choice, billedType: 'northstar.app:entity.custom_other' },
            { ...choice, roles: { ...roles, currency: roles.start } },
            { ...choice, roles: { ...roles, end: roles.start } },
            { ...choice, roles: { ...roles, zone: 'Mountain' } },
            { ...choice, timing: { rent: { when: 'advance' } } },
            { ...choice, drafts: { documentType: String(member.billedType) } },
            { ...choice, ids: {} },
            // Two lines for one component.
            {
                ...choice,
                drafts: {
                    ...drafts,
                    lines: [{ componentId: 'time' }, { componentId: 'time' }],
                },
            },
        ];
        if (!options.possession)
            wrong.push({
                ...choice,
                source: { kind: 'bookingPossession', slotId: billing_drafts_fixture_js_1.POSSESSION_SLOT },
            });
        for (const input of wrong)
            strict_1.default.throws(() => draft(input));
        // What the guidance promises is refused before apply, by a sentence.
        if (invoice.roleIds.length) {
            strict_1.default.throws(() => draft({ ...choice, drafts: { documentType: invoice.entityId } }), /posts each charge to a role: choose one for time \(Other income, Revenue\)/u);
        }
        else
            strict_1.default.throws(() => draft({
                ...choice,
                drafts: {
                    documentType: invoice.entityId,
                    lines: [{ componentId: 'time', roleId: REVENUE }],
                },
            }), /Choose a posting role Fee note allows \(it names none\)/u);
        if (invoice.taxed)
            // SALES-TAX-T3A: a charge may leave it out; Issue asks for it.
            strict_1.default.doesNotThrow(() => draft({
                ...choice,
                drafts: {
                    documentType: invoice.entityId,
                    lines: [{ componentId: 'time', roleId: REVENUE }],
                },
            }));
        else
            strict_1.default.throws(() => draft({
                ...choice,
                drafts: {
                    documentType: invoice.entityId,
                    lines: [
                        {
                            componentId: 'time',
                            ...(invoice.roleIds.length && { roleId: REVENUE }),
                            taxCode: { code: 'GST' },
                        },
                    ],
                },
            }), /Fee note is not taxed: leave the tax code out/u);
        // Once bound, neither the plan nor the record type is offered again.
        const bound = applyTo(authored, member);
        strict_1.default.equal((0, index_js_2.customizationTargets)(bound.authored).ratePlanBindings, undefined);
    }
});
(0, node_test_1.default)('rate plan: every listed quantity applies, billing the agreed dates', () => {
    const { authored, member } = billingCase({});
    const added = applyTo(authored, {
        kind: 'addField',
        entity: member.billedType,
        field: { label: 'Units', type: 'number', required: true },
    });
    const offered = (0, index_js_2.customizationTargets)(added.authored).ratePlanBindings;
    const type = offered.billedTypes.find((t) => t.entityId === member.billedType);
    strict_1.default.ok(type.quantities.some((q) => q.label === 'Units'));
    const choice = { ...member };
    delete choice.schemaVersion;
    for (const quantity of type.quantities) {
        const bound = applyTo(added.authored, (0, index_js_2.draftRatePlanBinding)(offered, {
            ...choice,
            roles: { ...member.roles, quantity: quantity.id },
        }));
        // The review names the customer, currency and quantity fields read.
        const text = (0, index_js_2.renderReleaseDiff)({
            diff: { changes: [] },
            from: (0, index_js_1.normalizeApplicationPackage)(added.authored),
            to: (0, index_js_1.normalizeApplicationPackage)(bound.authored),
            storage: [],
        }).text;
        strict_1.default.match(text, new RegExp(`Reads the customer from “Customer”, the currency from “Currency” and the quantity from “${quantity.label}”\\.`, 'u'));
    }
});
(0, node_test_1.default)('rate plan: an empty or tampered submission is refused by a sentence, never raw JSON', async () => {
    const { member, targets } = billingCase({
        posting: true,
        lines: [{ componentId: 'time', roleId: REVENUE }],
    });
    const form = ratePlanForm(member);
    const refusals = [
        [
            { kind: 'bindRatePlan' },
            /Choose the rate plan, the customer, the currency, when it starts, when it ends, the time zone before reviewing\./u,
        ],
        [{ ...form, plan: 'not json' }, /Choose the rate plan before/u],
        [{ ...form, start: '' }, /Choose when it starts before/u],
        [{ ...form, customer: 'northstar.app:relation.x' }, /customer/u],
        [{ ...form, zone: '' }, /Choose the time zone before/u],
        [
            { ...form, source: 'northstar.app:slot.custom_other' },
            /tracked booking role/u,
        ],
        [{ ...form, timing: 'sometime' }, /missing or were not offered/u],
        // A role with no invoice is refused, never dropped.
        [{ ...form, documentType: '', roleId: REVENUE }, /choose an invoice/u],
        [{ ...form, documentType: '', taxCode: 'GST' }, /choose an invoice/u],
        // The invoice lists roles: none chosen is refused by name.
        [
            { ...form, documentType: String(member.drafts.documentType) },
            /posts each charge to a role/u,
        ],
        [
            {
                ...form,
                documentType: `${String(member.drafts.documentType)} northstar.ledger:role.other`,
            },
            /Choose a posting role Fee note allows: Other income, Revenue\./u,
        ],
        // An untaxed invoice refuses a tax code.
        [{ ...form, taxCode: 'GST' }, /not taxed: leave the tax code out/u],
    ];
    for (const [submitted, message] of refusals) {
        const drafted = [];
        const response = await screen(targets, drafted).submit(submitted);
        strict_1.default.notEqual(response.statusCode, 200, JSON.stringify(submitted));
        strict_1.default.match(response.html, message, JSON.stringify(submitted));
        strict_1.default.doesNotMatch(response.html, /"code":|\[\s*\{|ZodError/u);
        strict_1.default.equal(drafted.length, 0);
    }
});
(0, node_test_1.default)('rate plan: start and end without a meaningful label are not pre-selected', async () => {
    const { member, targets } = billingCase({});
    const offered = targets.ratePlanBindings;
    const renamed = {
        ...targets,
        ratePlanBindings: {
            ...offered,
            billedTypes: offered.billedTypes.map((t) => ({
                ...t,
                dateTimes: t.dateTimes.map((d, i) => ({
                    ...d,
                    label: `Date ${String(i)}`,
                })),
            })),
        },
    };
    const html = (await screen(renamed, []).overview()).html;
    strict_1.default.match(html, /<select name="start" required><option value="">Choose…<\/option>/u);
    strict_1.default.match(html, /<select name="end" required><option value="">Choose…<\/option>/u);
    strict_1.default.ok(!html.includes(`value="${String(member.roles.start)}" selected`));
});
(0, node_test_1.default)('rate plan: a record type whose only required text is its currency offers no customer', () => {
    const { authored } = billingCase({});
    const offered = (0, index_js_2.ratePlanBindingTargets)(authored);
    const type = offered.billedTypes[0];
    // Drop every customer but the currency field itself.
    const currency = type.currencies[0].id;
    const stripped = structuredClone(authored);
    stripped.relations = stripped.relations.filter((r) => !type.customers.some((c) => c.id === r.relationId));
    stripped.fields = stripped.fields.filter((f) => f.fieldId === currency || !type.customers.some((c) => c.id === f.fieldId));
    strict_1.default.equal((0, index_js_2.ratePlanBindingTargets)(stripped).billedTypes.some((t) => t.entityId === type.entityId), false);
});
(0, node_test_1.default)('the three catalogs read every fixture without throwing (formOffers never hides a bug)', () => {
    const { authored: linked } = linkedStepCase();
    strict_1.default.ok((0, index_js_2.linkedStepTargets)(linked).length > 0);
    for (const options of STOCK_CASES)
        strict_1.default.ok((0, index_js_2.lineStockTargets)(lineStockCase(options).authored).length > 0);
    for (const options of BILLING_CASES)
        strict_1.default.ok((0, index_js_2.ratePlanBindingTargets)(billingCase(options).authored).billedTypes.length >
            0);
});
// ---------------------------------------- button that creates a record
const appBase = JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8'));
const prepared = (member) => (0, index_js_2.preparePatchForRecording)(index_js_2.CustomizationPatchSchema.parse(member));
function appliedOver(on, ...members) {
    const applied = (0, index_js_2.applyCustomizationPatches)(on, members.map(prepared));
    strict_1.default.equal(applied.status, 'applied', JSON.stringify(applied));
    return applied.authored;
}
function docgenCases() {
    const types = appliedOver(appBase, (0, docgen_fixture_js_1.docgenTypes)());
    const jobs = appliedOver(types, (0, docgen_fixture_js_1.docgenJobTypes)());
    return [
        { on: types, member: (0, docgen_fixture_js_1.raiseRepairOrder)() },
        { on: jobs, member: (0, docgen_fixture_js_1.raiseJob)() },
    ];
}
/** The flat drafted choice of a fixture member. */
function docgenChoice(member) {
    const target = member.target;
    const lines = target.lines;
    return {
        kind: 'declareDocumentGeneration',
        label: member.label,
        raiseFrom: member.source,
        creates: target.entity,
        backLink: target.backLink,
        ...(member.gate !== undefined && {
            whenStates: member.gate.states,
        }),
        copy: target.header,
        ...(lines && {
            copyLines: { from: lines.from, to: lines.to, copy: lines.map },
        }),
        repeat: target.repeat,
    };
}
(0, node_test_1.default)('docgen: the screen form drafts the fixture bytes, and they apply (inspection -> repair order, survey -> job)', async () => {
    for (const { on, member } of docgenCases()) {
        const targets = (0, index_js_2.customizationTargets)(on);
        const drafted = [];
        const page = screen(targets, drafted);
        const html = (await page.overview()).html;
        const target = member.target;
        const offered = targets.documentGenerations.find((t) => t.source === member.source && t.entity === target.entity);
        strict_1.default.ok(offered, 'the pair is offered');
        strict_1.default.ok(html.includes(`A button on ${offered.sourceLabel} creates a ${offered.entityLabel}`));
        const lines = target.lines;
        const form = {
            kind: 'declareDocumentGeneration',
            raiseFrom: String(member.source),
            creates: String(target.entity),
            label: String(member.label),
            backLink: String(target.backLink),
            repeat: String(target.repeat),
            lines: `${String(lines.from)} ${String(lines.to)}`,
        };
        for (const pair of target.header) {
            form[`copy ${String(pair.to)}`] = String(pair.from);
            strict_1.default.ok(optionValue(html, String(pair.from)));
        }
        for (const pair of lines.map)
            form[`line ${String(lines.from)} ${String(lines.to)} ${String(pair.to)}`] = String(pair.from);
        const response = await page.submit(form);
        strict_1.default.equal(response.statusCode, 200, response.html);
        strict_1.default.match(response.html, /that links back, copying/u);
        // The form lists the copies in the new record's field order: the
        // fixture member, its copies in that order.
        const order = (pairs, copies) => [...pairs].sort((a, b) => copies.findIndex((c) => c.to === a.to) -
            copies.findIndex((c) => c.to === b.to));
        const toLines = offered.lineTables.find((l) => l.to === lines.to);
        const expected = {
            ...member,
            target: {
                ...target,
                header: order(target.header, offered.header),
                lines: { ...lines, map: order(lines.map, toLines.copies) },
            },
        };
        strict_1.default.equal(bytes(drafted[0]), bytes(expected));
        appliedOver(on, drafted[0]);
    }
});
(0, node_test_1.default)('docgen: the AI drafter, offered the catalog, proposes the same bytes', async () => {
    for (const { on, member } of docgenCases()) {
        const targets = (0, index_js_2.customizationTargets)(on);
        strict_1.default.match((0, index_js_2.draftingSystemPrompt)(targets), /Buttons that create one record from another/u);
        const proposal = await (0, index_js_2.draftPatchFromRequest)(scripted('declareDocumentGeneration', docgenChoice(member)), 'Add a button that raises the next record with its lines', targets);
        strict_1.default.equal(proposal.status, 'parsed', JSON.stringify(proposal));
        const parsed = (0, index_js_2.parseCustomizationPatch)(member);
        strict_1.default.equal(parsed.status, 'parsed');
        strict_1.default.equal(bytes(proposal.patch), bytes(parsed.patch));
    }
});
(0, node_test_1.default)('docgen: every listed choice applies; an unlisted one is refused before apply', () => {
    for (const { on, member } of docgenCases()) {
        const offered = (0, index_js_2.customizationTargets)(on).documentGenerations;
        strict_1.default.ok(offered.length > 0);
        for (const t of offered) {
            /** Required copies (first choice), plus `extra`, plus every currency
             * copy an amount needs. */
            const withRequired = (copies, extra) => {
                const chosen = [
                    ...copies
                        .filter((c) => c.required && !extra.some((e) => e.to === c.to))
                        .map((c) => ({ from: c.from[0].id, to: c.to })),
                    ...extra,
                ];
                for (const pair of [...chosen]) {
                    const currency = copies
                        .find((c) => c.to === pair.to)
                        ?.from.find((f) => f.id === pair.from)?.withCurrency;
                    if (currency && !chosen.some((p) => p.to === currency.to))
                        chosen.push(currency);
                }
                return chosen;
            };
            const base = {
                kind: 'declareDocumentGeneration',
                label: 'Make next',
                raiseFrom: t.source,
                creates: t.entity,
                // DOCUMENT-FROM-SOURCE-1: a built-in document has no link back.
                backLink: t.builtIn ? '' : t.backLinks[0].id,
                copy: withRequired(t.header, []),
            };
            const applies = (choice) => appliedOver(on, (0, index_js_2.draftDocumentGeneration)(offered, choice));
            for (const backLink of t.backLinks)
                applies({ ...base, backLink: backLink.id });
            for (const copy of t.header)
                for (const from of copy.from)
                    applies({
                        ...base,
                        copy: withRequired(t.header, [{ from: from.id, to: copy.to }]),
                    });
            for (const lines of t.lineTables)
                for (const copy of lines.copies)
                    for (const from of copy.from)
                        applies({
                            ...base,
                            copyLines: {
                                from: lines.from,
                                to: lines.to,
                                copy: withRequired(lines.copies, [
                                    { from: from.id, to: copy.to },
                                ]),
                            },
                        });
            // DOCUMENT-FROM-SOURCE-1: every listed shortfall applies (any two of
            // an entry's numbers, the difference into that entry's field), beside
            // the required copies and at least one copy of its own.
            for (const lines of t.lineTables)
                for (const into of lines.short ?? []) {
                    const others = lines.copies.filter((c) => c.to !== into.id);
                    const required = withRequired(others, []);
                    const copy = required.length
                        ? required
                        : others
                            .slice(0, 1)
                            .map((c) => ({ from: c.from[0].id, to: c.to }));
                    if (!copy.length)
                        continue;
                    for (const needed of into.numbers)
                        for (const have of into.numbers)
                            if (needed.id !== have.id)
                                applies({
                                    ...base,
                                    copyLines: {
                                        from: lines.from,
                                        to: lines.to,
                                        copy,
                                        onlyShort: {
                                            needed: needed.id,
                                            have: have.id,
                                            into: into.id,
                                        },
                                    },
                                });
                }
            for (const state of t.states)
                applies({ ...base, whenStates: [state.id] });
            if (t.builtIn)
                strict_1.default.throws(() => (0, index_js_2.draftDocumentGeneration)(offered, { ...base, repeat: 'eachPress' }), /once per/u);
            else
                applies({ ...base, repeat: 'eachPress' });
            const required = t.header.find((c) => c.required);
            const wrong = [
                [
                    { ...base, creates: t.source },
                    /Choose a listed pair of company-owned/u,
                ],
                t.builtIn
                    ? [{ ...base, backLink: 'x' }, /has no link back/u]
                    : [
                        { ...base, backLink: `${t.backLinks[0].id}_x` },
                        /Choose the link on .* that points back/u,
                    ],
                [
                    { ...base, whenStates: ['northstar.app:state.x'] },
                    /Choose states of .*|has no lifecycle/u,
                ],
                [
                    { ...base, copy: [...base.copy, { from: 'x', to: 'y' }] },
                    /Choose a listed field or link of .* to copy into/u,
                ],
                [
                    { ...base, copyLines: { from: 'x', to: 'y', copy: [] } },
                    /Choose listed line tables to copy|has no lines that can be copied/u,
                ],
                [{ ...base, ids: {} }, /unrecognized|Unrecognized/u],
                [{ ...base, amount: 1 }, /unrecognized|Unrecognized/u],
                ...(required
                    ? [
                        [
                            {
                                ...base,
                                copy: base.copy.filter((p) => p.to !== required.to),
                            },
                            /Copy a value into .*: required on /u,
                        ],
                    ]
                    : []),
            ];
            for (const [input, message] of wrong)
                strict_1.default.throws(() => (0, index_js_2.draftDocumentGeneration)(offered, input), message, JSON.stringify(input));
        }
        // An amount in a stored currency needs its currency copied as well.
        const job = offered.find((t) => t.header.some((c) => c.from.some((f) => f.withCurrency)));
        if (job) {
            const copy = job.header.find((c) => c.from.some((f) => f.withCurrency));
            const from = copy.from.find((f) => f.withCurrency);
            strict_1.default.throws(() => (0, index_js_2.draftDocumentGeneration)(offered, {
                kind: 'declareDocumentGeneration',
                label: 'Make next',
                raiseFrom: job.source,
                creates: job.entity,
                backLink: job.backLinks[0].id,
                copy: [
                    ...job.header
                        .filter((c) => c.required)
                        .map((c) => ({ from: c.from[0].id, to: c.to })),
                    { from: from.id, to: copy.to },
                ],
            }), /as well: .* is an amount in that currency/u);
        }
        // Once the button exists, the pair is no longer offered.
        const declared = appliedOver(on, member);
        const target = member.target;
        strict_1.default.equal(((0, index_js_2.customizationTargets)(declared).documentGenerations ?? []).some((t) => t.source === member.source && t.entity === target.entity), false);
    }
});
// ---------------------------------------- booking role Tasks
const ent = (local) => `northstar.app:entity.custom_${local}`;
/** A Rental order with an Equipment role declared as booking.slot/v1 (no
 * Tasks), as a role was before roles came with their Tasks. */
function v1RoleCase() {
    const named = (label) => ({
        kind: 'addRecordType',
        label,
        companyOwnership: 'entityOwned',
        fields: [{ label: 'Name', type: 'text', required: true }],
    });
    const chain = [named('Equipment'), named('Rental order')].map((p) => index_js_2.CustomizationPatchSchema.parse(p));
    const authoredOf = (c) => {
        const applied = (0, index_js_2.applyCustomizationPatches)(appBase, c);
        strict_1.default.equal(applied.status, 'applied', JSON.stringify(applied));
        return applied.authored;
    };
    const resource = (0, index_js_2.draftBookableResource)((0, index_js_2.bookableResourceTargets)(authoredOf(chain)), {
        kind: 'declareBookableResource',
        bookableResource: { action: 'declare', entityId: ent('equipment') },
    });
    chain.push(resource);
    const a = authoredOf(chain);
    const v2 = (0, index_js_2.draftBookingSlot)((0, index_js_2.bookableResourceTargets)(a), (0, index_js_2.bookingOwnerTargets)(a), {
        kind: 'declareBookingSlot',
        bookingSlot: {
            action: 'declare',
            ownerEntityId: ent('rental_order'),
            resourceEntityId: ent('equipment'),
            role: 'equipment',
            roleLabel: 'Equipment',
        },
    }, [resource]);
    const choices = { ...v2.choices };
    delete choices.taskIds;
    delete choices.bookings;
    choices.operationIds = Object.fromEntries(Object.entries(choices.operationIds).filter(([verb]) => verb !== 'changeInterval'));
    const v1 = booking_slot_js_1.BookingSlotPatch.parse({
        ...v2,
        choices,
        slotRevision: (0, booking_slot_js_1.slotRevision)(v2.slotId, choices),
    });
    chain.push(v1);
    const authored = authoredOf(chain);
    return {
        chain,
        v1,
        authored,
        member: (0, index_js_2.draftBookingSlotTasks)([v1], {
            kind: 'addBookingSlotTasks',
            bookingSlotTasks: { action: 'add', slotId: v1.slotId },
        }),
        targets: (0, index_js_2.customizationTargets)(authored),
    };
}
(0, node_test_1.default)('booking Tasks: the screen form and the drafter draft the recorded bytes, and they apply', async () => {
    const { chain, v1, member, targets } = v1RoleCase();
    const offered = targets.bookingSlotTasks ?? [];
    strict_1.default.deepEqual(offered.map((t) => [t.slotId, t.roleLabel, t.missing]), [[v1.slotId, 'Equipment', ['Hold', 'Confirm', 'Cancel']]]);
    const drafted = [];
    const page = screen(targets, drafted);
    const html = (await page.overview()).html;
    strict_1.default.match(html, /Book Equipment from the Rental order page/u);
    const response = await page.submit({
        kind: 'addBookingSlotTasks',
        slotId: v1.slotId,
    });
    strict_1.default.equal(response.statusCode, 200, response.html);
    strict_1.default.equal(bytes(drafted[0]), bytes(member));
    const applied = (0, index_js_2.applyCustomizationPatches)(appBase, [
        ...chain,
        drafted[0],
    ]);
    strict_1.default.equal(applied.status, 'applied', JSON.stringify(applied));
    // Once the Tasks are there, the role is no longer offered.
    strict_1.default.equal((0, index_js_2.customizationTargets)(applied.authored).bookingSlotTasks, undefined);
    strict_1.default.match((0, index_js_2.draftingSystemPrompt)(targets), /Booking roles whose owner's page lacks their Tasks/u);
    const proposal = await (0, index_js_2.draftPatchFromRequest)(scripted('addBookingSlotTasks', {
        kind: 'addBookingSlotTasks',
        bookingSlotTasks: { action: 'add', slotId: v1.slotId },
    }), 'Let people book equipment from the rental order page', targets);
    strict_1.default.equal(proposal.status, 'parsed', JSON.stringify(proposal));
    strict_1.default.equal(bytes(proposal.patch), bytes(member));
    for (const slotId of [`${v1.slotId}_x`, 'northstar.app:slot.custom_other'])
        strict_1.default.throws(() => (0, index_js_2.draftBookingSlotTasksChoice)(offered, {
            kind: 'addBookingSlotTasks',
            bookingSlotTasks: { action: 'add', slotId },
        }), /Choose a listed booking role whose Tasks are missing: Equipment on Rental order/u);
    const refused = await screen(targets, []).submit({
        kind: 'addBookingSlotTasks',
        slotId: '',
    });
    strict_1.default.notEqual(refused.statusCode, 200);
    strict_1.default.doesNotMatch(refused.html, /ZodError|"code":/u);
});
(0, node_test_1.default)('booking Tasks: a role declared with its Tasks is not offered', () => {
    const { authored } = v1RoleCase();
    strict_1.default.equal((0, index_js_2.bookingSlotTasksTargets)(authored).length, 1);
    const types = appliedOver(appBase, (0, docgen_fixture_js_1.docgenTypes)());
    strict_1.default.equal((0, index_js_2.bookingSlotTasksTargets)(types).length, 0);
    strict_1.default.ok((0, index_js_2.documentGenerationTargets)(types).length > 0);
});
// ---------------------------------------- fix round 1 (CUSTOMIZE-FORMS-2)
/**
 * Plan -> Order: two line tables (Tasks, Materials) copy into one (Lines);
 * the Order has two links back to the Plan (Origin plan, Parent plan) and a
 * required Customer link the Plan fills from two links (Billing customer,
 * Site customer). The Plan has a lifecycle for a state gate.
 */
function fixRoundCase(backLinkLabels = ['Origin plan', 'Parent plan']) {
    const text = (label, required = false) => ({
        label,
        type: 'text',
        required,
    });
    const patches = [
        {
            kind: 'addRecordType',
            label: 'Customer',
            companyOwnership: 'entityOwned',
            fields: [text('Name', true)],
        },
        {
            kind: 'addRecordType',
            label: 'Plan',
            companyOwnership: 'entityOwned',
            fields: [text('Name', true)],
        },
        {
            kind: 'addRecordType',
            label: 'Order',
            companyOwnership: 'entityOwned',
            fields: [text('Name', true)],
        },
        {
            kind: 'declareLifecycle',
            entity: ent('plan'),
            initial: 'Draft',
            states: [
                { label: 'Draft', role: 'inProgress' },
                { label: 'Agreed', role: 'success' },
            ],
            transitions: [{ from: 'Draft', to: 'Agreed', label: 'Agree' }],
        },
        ...backLinkLabels.map((label) => ({
            kind: 'addLink',
            entity: ent('order'),
            label,
            target: ent('plan'),
            required: false,
        })),
        ...['Billing customer', 'Site customer'].map((label) => ({
            kind: 'addLink',
            entity: ent('plan'),
            label,
            target: ent('customer'),
            required: false,
        })),
        {
            kind: 'addLink',
            entity: ent('order'),
            label: 'Customer',
            target: ent('customer'),
            required: true,
        },
        ...[
            [ent('plan'), 'Tasks'],
            [ent('plan'), 'Materials'],
            [ent('order'), 'Lines'],
        ].map(([entity, label]) => ({
            kind: 'addLineTable',
            entity,
            label,
            fields: [{ label: 'Part', type: 'text' }],
        })),
    ];
    const on = appliedOver(appBase, ...patches);
    const targets = (0, index_js_2.customizationTargets)(on);
    const offered = (targets.documentGenerations ?? []).find((t) => t.source === ent('plan') && t.entity === ent('order'));
    strict_1.default.ok(offered, JSON.stringify(targets.documentGenerations));
    return { on, targets, offered };
}
/** The form for one pair, so another pair's selects are not read. */
const formOf = (html, t) => html
    .split('<form ')
    .find((f) => f.includes(`name="raiseFrom" value="${t.source}"><input type="hidden" name="creates" value="${t.entity}"`)) ?? '';
/** The required Name copy every form of the pair must also carry. */
const nameCopy = (t) => {
    const name = t.header.find((h) => h.toLabel === 'Name');
    return { from: name.from[0].id, to: name.to };
};
const selectOf = (form, name) => new RegExp(`<select name="${name}">.*?</select>`, 'u').exec(form)?.[0] ?? '';
(0, node_test_1.default)('docgen: two source line tables into one target keep their own copies, by name and through the screen', async () => {
    const { targets, offered } = fixRoundCase();
    strict_1.default.equal(offered.lineTables.length, 2);
    const html = (await screen(targets, []).overview()).html;
    for (const l of offered.lineTables)
        strict_1.default.ok(html.includes(`name="line ${l.from} ${l.to} ${l.copies[0].to}"`), `${l.fromLabel} has its own select`);
    for (const chosen of offered.lineTables) {
        const drafted = [];
        const form = {
            kind: 'declareDocumentGeneration',
            raiseFrom: offered.source,
            creates: offered.entity,
            label: 'Create order',
            backLink: offered.backLinks[0].id,
            repeat: 'once',
            lines: `${chosen.from} ${chosen.to}`,
        };
        for (const c of offered.header.filter((h) => h.required))
            form[`copy ${c.to}`] = c.from[0].id;
        // Every source table's select is submitted, as a browser would.
        for (const l of offered.lineTables)
            for (const c of l.copies)
                form[`line ${l.from} ${l.to} ${c.to}`] = c.from[0].id;
        const response = await screen(targets, drafted).submit(form);
        strict_1.default.equal(response.statusCode, 200, response.html);
        const lines = drafted[0].target.lines;
        strict_1.default.equal(lines.from, chosen.from);
        strict_1.default.deepEqual(lines.map.map((m) => m.from), chosen.copies.map((c) => c.from[0].id));
        // The two tables' fields are different: the copy is the chosen table's.
        for (const other of offered.lineTables.filter((l) => l !== chosen))
            strict_1.default.notDeepEqual(lines.map.map((m) => m.from), other.copies.map((c) => c.from[0].id));
    }
});
(0, node_test_1.default)('docgen: no link or required copy is pre-selected by field order; the draft refuses the empty choice with a sentence', async () => {
    const { targets, offered } = fixRoundCase();
    const html = (await screen(targets, []).overview()).html;
    const back = selectOf(formOf(html, offered), 'backLink');
    strict_1.default.match(back, /<option value="">Choose\.\.\.<\/option>/u);
    strict_1.default.ok(!back.includes('selected'), back);
    const customer = offered.header.find((h) => h.toLabel === 'Customer');
    strict_1.default.ok(customer.required);
    strict_1.default.equal(customer.from.length, 2);
    const copy = selectOf(formOf(html, offered), `copy ${customer.to}`);
    strict_1.default.match(copy, /<option value="">Choose\.\.\.<\/option>/u);
    strict_1.default.ok(!copy.includes('selected'), copy);
    const form = {
        kind: 'declareDocumentGeneration',
        raiseFrom: offered.source,
        creates: offered.entity,
        label: 'Create order',
        backLink: offered.backLinks[0].id,
        repeat: 'once',
        lines: '',
        [`copy ${nameCopy(offered).to}`]: nameCopy(offered).from,
        [`copy ${customer.to}`]: customer.from[0].id,
    };
    for (const [submitted, message] of [
        [{ ...form, backLink: '' }, /Choose the link on Order that points back/u],
        [
            { ...form, [`copy ${customer.to}`]: '' },
            /Copy a value into Customer: required on Order\./u,
        ],
    ]) {
        const drafted = [];
        const response = await screen(targets, drafted).submit(submitted);
        strict_1.default.notEqual(response.statusCode, 200);
        strict_1.default.match(response.html, message);
        strict_1.default.doesNotMatch(response.html, /ZodError|"code":|missing or were not/u);
        strict_1.default.equal(drafted.length, 0);
    }
});
(0, node_test_1.default)('docgen: a link is pre-selected only when one choice or its label matches', async () => {
    // The one link labelled like the source record type is chosen for the owner.
    const same = fixRoundCase(['Plan', 'Parent plan']);
    const back = selectOf(formOf((await screen(same.targets, []).overview()).html, same.offered), 'backLink');
    strict_1.default.match(back, /<option value="[^"]*" selected>Plan<\/option>/u);
    // One back link: nothing to choose, nothing to skip.
    const one = fixRoundCase(['Origin plan']);
    const only = selectOf(formOf((await screen(one.targets, []).overview()).html, one.offered), 'backLink');
    strict_1.default.doesNotMatch(only, /Choose\.\.\./u);
    strict_1.default.equal(one.offered.backLinks.length, 1);
});
(0, node_test_1.default)('docgen: the form preview names the back link and the state and press rules, through the screen', async () => {
    const { targets, offered } = fixRoundCase();
    const customer = offered.header.find((h) => h.toLabel === 'Customer');
    const agreed = offered.states.find((s) => s.label === 'Agreed');
    const drafted = [];
    const response = await screen(targets, drafted).submit({
        kind: 'declareDocumentGeneration',
        raiseFrom: offered.source,
        creates: offered.entity,
        label: 'Create order',
        backLink: offered.backLinks.find((b) => b.label === 'Parent plan').id,
        [`copy ${nameCopy(offered).to}`]: nameCopy(offered).from,
        [`copy ${customer.to}`]: customer.from[0].id,
        'state 0': agreed.id,
        lines: '',
        repeat: 'eachPress',
    });
    strict_1.default.equal(response.statusCode, 200, response.html);
    strict_1.default.match(response.html, /that links back through Parent plan/u);
    strict_1.default.match(response.html, /every press creates another/u);
    strict_1.default.match(response.html, /only while Agreed/u);
    strict_1.default.doesNotMatch(response.html, /each .* line as a/u);
    const member = drafted[0];
    strict_1.default.deepEqual(member.gate.states, [agreed.id]);
    strict_1.default.equal(member.target.repeat, 'eachPress');
    strict_1.default.equal(member.target.lines, undefined);
    // The preview lists exactly the fields copied.
    strict_1.default.deepEqual(member.target.header.map((p) => p.to), offered.header.filter((h) => h.required).map((h) => h.to));
});
(0, node_test_1.default)('docgen: Approve names the back link when two point back, and copied links by their own label', () => {
    const { on } = fixRoundCase();
    const targets = (0, index_js_2.customizationTargets)(on);
    const offered = targets.documentGenerations.find((t) => t.source === ent('plan') && t.entity === ent('order'));
    const customer = offered.header.find((h) => h.toLabel === 'Customer');
    const site = customer.from.find((f) => f.label === 'Site customer');
    const parent = offered.backLinks.find((b) => b.label === 'Parent plan');
    const member = (0, index_js_2.draftDocumentGeneration)(targets.documentGenerations, {
        kind: 'declareDocumentGeneration',
        label: 'Create order',
        raiseFrom: offered.source,
        creates: offered.entity,
        backLink: parent.id,
        copy: [nameCopy(offered), { from: site.id, to: customer.to }],
    });
    const applied = appliedOver(on, member);
    const text = (0, index_js_2.renderReleaseDiff)({
        diff: { changes: [] },
        from: (0, index_js_1.normalizeApplicationPackage)(on),
        to: (0, index_js_1.normalizeApplicationPackage)(applied),
        storage: [],
    }).text;
    strict_1.default.match(text, /creates one “Order” linked back to it through “Parent plan”/u);
    strict_1.default.match(text, /“Name” and “Site customer”/u);
    strict_1.default.doesNotMatch(text, /copying “Customer”/u);
    // The same pair with one back link says nothing extra.
    const single = fixRoundCase(['Origin plan']);
    const one = single.targets.documentGenerations.find((t) => t.source === ent('plan') && t.entity === ent('order'));
    const c1 = one.header.find((h) => h.toLabel === 'Customer');
    const plain = (0, index_js_2.renderReleaseDiff)({
        diff: { changes: [] },
        from: (0, index_js_1.normalizeApplicationPackage)(single.on),
        to: (0, index_js_1.normalizeApplicationPackage)(appliedOver(single.on, (0, index_js_2.draftDocumentGeneration)(single.targets.documentGenerations, {
            kind: 'declareDocumentGeneration',
            label: 'Create order',
            raiseFrom: one.source,
            creates: one.entity,
            backLink: one.backLinks[0].id,
            copy: [nameCopy(one), { from: c1.from[0].id, to: c1.to }],
        }))),
        storage: [],
    }).text;
    strict_1.default.doesNotMatch(plain, /linked back to it through/u);
});
(0, node_test_1.default)('docgen: an amount-less pair offers "No lines" and refuses a tampered line table with a sentence', async () => {
    const { targets, offered } = fixRoundCase();
    const html = (await screen(targets, []).overview()).html;
    strict_1.default.match(html, /<option value="">No lines<\/option>/u);
    strict_1.default.match(html, /Every press creates another/u);
    const customer = offered.header.find((h) => h.toLabel === 'Customer');
    const response = await screen(targets, []).submit({
        kind: 'declareDocumentGeneration',
        raiseFrom: offered.source,
        creates: offered.entity,
        label: 'Create order',
        backLink: offered.backLinks[0].id,
        [`copy ${nameCopy(offered).to}`]: nameCopy(offered).from,
        [`copy ${customer.to}`]: customer.from[0].id,
        lines: 'x y',
    });
    strict_1.default.notEqual(response.statusCode, 200);
    strict_1.default.match(response.html, /Choose listed line tables to copy: /u);
    strict_1.default.doesNotMatch(response.html, /missing or were not offered/u);
});
(0, node_test_1.default)('booking Tasks: the sentence says what each Task does, the read, and the state rule', async () => {
    const { v1, targets } = v1RoleCase();
    const html = (await screen(targets, []).overview()).html;
    strict_1.default.match(html, /Hold takes effect when pressed/u);
    strict_1.default.match(html, /a person confirms each Confirm and Cancel/u);
    strict_1.default.doesNotMatch(html, /A person confirms each\./u);
    strict_1.default.match(html, /See Rental order bookings/u);
    strict_1.default.match(html, /every state of the Rental order/u);
    strict_1.default.match(html, /limitBookingStates, built in BOOKING-SLOT-UI-3/u);
    strict_1.default.match(index_js_2.DRAFTER_KINDS.addBookingSlotTasks.guidance, /every state of the record until a state limit is set; limitBookingStates \(BOOKING-SLOT-UI-3\)/u);
    strict_1.default.match(index_js_2.DRAFTER_KINDS.addBookingSlotTasks.guidance, /'See <Owner> bookings'/u);
    strict_1.default.ok(v1.slotId);
});
(0, node_test_1.default)('booking Tasks: a role missing one Task is offered for that one only', async () => {
    const { chain, v1, authored } = v1RoleCase();
    // Give the role all three Tasks, then take one off the page.
    const applied = (0, index_js_2.applyCustomizationPatches)(appBase, [
        ...chain,
        (0, index_js_2.draftBookingSlotTasksChoice)((0, index_js_2.bookingSlotTasksTargets)(authored), {
            kind: 'addBookingSlotTasks',
            bookingSlotTasks: { action: 'add', slotId: v1.slotId },
        }),
    ]);
    strict_1.default.equal(applied.status, 'applied', JSON.stringify(applied));
    const whole = JSON.parse(JSON.stringify(applied.authored));
    const page = whole.surfaces.find((s) => s.surfaceId === 'northstar.app:surface.custom_rental_order_detail' &&
        s.surfaceRole === 'record');
    const composition = page.composition;
    const before = composition.actions.length;
    composition.actions = composition.actions.filter((a) => !/cancel/u.test(String(a.actionId)));
    strict_1.default.equal(composition.actions.length, before - 1);
    const one = (0, index_js_2.bookingSlotTasksTargets)(whole);
    strict_1.default.deepEqual(one.map((t) => t.missing), [['Cancel']]);
    const html = (await screen((0, index_js_2.customizationTargets)(whole), []).overview()).html;
    strict_1.default.match(html, /Adds Cancel for Equipment to the Rental order page/u);
});
(0, node_test_1.default)('booking Tasks: an empty slot is refused with its sentence', async () => {
    const { targets } = v1RoleCase();
    const refused = await screen(targets, []).submit({
        kind: 'addBookingSlotTasks',
        slotId: '',
    });
    strict_1.default.notEqual(refused.statusCode, 200);
    strict_1.default.match(refused.html, /Choose a listed booking role whose Tasks are missing: Equipment on Rental order/u);
    strict_1.default.doesNotMatch(refused.html, /missing or were not offered/u);
});
(0, node_test_1.default)('rate plan: two ambiguous "end" labels are not pre-selected', async () => {
    const { targets } = billingCase({});
    const offered = targets.ratePlanBindings;
    const renamed = {
        ...targets,
        ratePlanBindings: {
            ...offered,
            billedTypes: offered.billedTypes.map((t) => ({
                ...t,
                dateTimes: t.dateTimes.map((d, i) => ({
                    ...d,
                    label: i === 0 ? 'Start' : i === 1 ? 'End date' : `Ends at ${String(i)}`,
                })),
            })),
        },
    };
    const html = (await screen(renamed, []).overview()).html;
    strict_1.default.ok(offered.billedTypes.every((t) => t.dateTimes.length >= 3) ||
        /name="end" required><option value="">Choose…/u.test(html));
    strict_1.default.match(html, /<select name="end" required><option value="">Choose…/u);
});
(0, node_test_1.default)('a ZodError sentence is only for form actions', async () => {
    const { targets } = v1RoleCase();
    const service = {
        status: () => Promise.reject(Object.assign(new Error('x'), { name: 'ZodError' })),
        targets: () => Promise.resolve(targets),
    };
    const response = await (0, customize_screen_js_1.renderCustomizeScreen)(service, 'http://local/?customize', { action: 'approve', patchId: 'p' });
    strict_1.default.doesNotMatch(response.html, /missing or were not offered/u);
});
(0, node_test_1.default)('RECORD-FOLLOWS-2: the second button of a pair says on its form what each of the two writes', async () => {
    const [first, second] = (0, record_pairs_fixture_js_1.orderButtons)();
    const targets = (0, index_js_2.customizationTargets)((0, index_js_1.normalizeApplicationPackage)((0, record_follows_fixture_js_1.followsAuthored)([...(0, record_pairs_fixture_js_1.pairTypes)(), first])));
    const offered = targets.documentGenerations.find((t) => t.source.endsWith('custom_order') && t.entity.endsWith('custom_job'));
    const form = formOf((await screen(targets, []).overview()).html, offered);
    const { mark, header, backLink } = second.target;
    strict_1.default.match(form, /Every Job it makes gets/u);
    strict_1.default.match(form, /and every one “Plan delivery” makes from now on gets/u);
    strict_1.default.ok(selectOf(form, 'mark').includes(`value="${mark.field} ${mark.option}">Direction: Back`), form);
    const drafted = [];
    const answers = {
        kind: 'declareDocumentGeneration',
        raiseFrom: offered.source,
        creates: offered.entity,
        label: 'Plan collection',
        backLink,
        repeat: 'once',
        ...Object.fromEntries(header.map(({ from, to }) => [`copy ${to}`, from])),
        mark: `${mark.field} ${mark.option}`,
    };
    const half = await screen(targets, drafted).submit(answers);
    strict_1.default.match(half.html, /Say what “Plan delivery” writes into Direction/u);
    strict_1.default.equal(drafted.length, 0);
    const whole = await screen(targets, drafted).submit({
        ...answers,
        markFirst: `${mark.field} ${mark.first}`,
    });
    strict_1.default.equal(whole.statusCode, 200, whole.html);
    strict_1.default.deepEqual(drafted[0].target, second.target);
});
