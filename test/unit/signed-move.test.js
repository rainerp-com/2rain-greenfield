"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * SIGNED-MOVE-1: `guardMove` with `requires: { kind: 'signed' }`. A person's
 * move waits for the record's own signature slot. It is the X3 guard with
 * "signature" evidence; the compiler allows a slot in that one place only;
 * the record's edits stop where that move lands, never because of the slot
 * alone (review B1). The database half is
 * test/postgres/signed-move.test.ts. Order and Customer are test cases only.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_path_1 = require("node:path");
const node_test_1 = __importDefault(require("node:test"));
const unbound_permission_acknowledgement_js_1 = require("../../apps/web/scripts/unbound-permission-acknowledgement.js");
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
const customize_screen_js_1 = require("../../apps/web/src/customize-screen.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const document_posting_engines_js_1 = require("../../packages/canonical-model/src/document-posting-engines.js");
const formula_validation_bindings_js_1 = require("../../packages/canonical-model/src/formula-validation-bindings.js");
const formula_validation_js_1 = require("../../packages/canonical-model/src/formula-validation.js");
const reader_rungs_js_1 = require("../../packages/canonical-model/src/reader-rungs.js");
const documents_js_1 = require("../../packages/compiler/src/documents.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const guard_move_js_1 = require("../../packages/customization/src/guard-move.js");
const signature_slot_draft_js_1 = require("../../packages/customization/src/signature-slot-draft.js");
const signed_terms_js_1 = require("../../packages/customization/src/signed-terms.js");
const customer_link_js_1 = require("../../packages/customization/src/customer-link.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const at = (local) => `northstar.app:${local}`;
const authoredPath = (0, node_path_1.resolve)('apps/web/release/app.authored.json');
const base = JSON.parse((0, node_fs_1.readFileSync)(authoredPath, 'utf8'));
const order = at('entity.custom_order_form');
const slotId = at('field.custom_order_form_customer_signature');
const update = at('operation.custom_order_form_update');
const accept = at('operation.custom_order_form_action_accept');
const members = [
    {
        kind: 'addRecordType',
        label: 'Order Form',
        companyOwnership: 'entityOwned',
        fields: [{ label: 'Name', type: 'text', required: true }],
    },
    {
        kind: 'addLink',
        entity: order,
        target: at('entity.party'),
        label: 'Customer',
        recipientScope: 'tenantShared',
        required: false,
    },
    {
        kind: 'declareLifecycle',
        entity: order,
        initial: 'Quote',
        states: [{ label: 'Quote' }, { label: 'Offered' }, { label: 'Accepted' }],
        transitions: [
            { label: 'Offer', from: 'Quote', to: 'Offered' },
            { label: 'Revise', from: 'Offered', to: 'Quote' },
            { label: 'Accept', from: 'Offered', to: 'Accepted' },
            // A second action into the same state waits too (X3 A3).
            { label: 'Accept at once', from: 'Quote', to: 'Accepted' },
        ],
    },
];
const template = {
    kind: 'addDocumentTemplateRevision',
    schemaVersion: 'northstar.document-template-revision/v1',
    templateId: at('template.custom_order_form_sheet'),
    revisionId: at('revision.custom_order_form_sheet_1'),
    previousRevisionId: null,
    entityId: order,
    label: 'Order form',
    documentKind: 'quote',
    headerQueryId: at('query.custom_order_form_get'),
    identityFieldId: at('field.custom_order_form_name'),
    currencyFieldId: null,
    format: {
        locale: 'en-CA',
        timeZone: 'America/Edmonton',
        currency: 'CAD',
        dateStyle: 'medium',
        numberGrouping: true,
        pageSize: 'LETTER',
    },
    layout: [
        { kind: 'heading', text: 'Order form' },
        {
            kind: 'field',
            label: 'Order',
            fieldId: at('field.custom_order_form_name'),
        },
    ],
    pageNumbers: true,
};
const slot = {
    kind: 'addDocumentField',
    schemaVersion: 'northstar.document-field/v1',
    type: 'signature',
    entityId: order,
    fieldId: slotId,
    label: 'Customer signature',
    source: { kind: 'template', templateId: template.templateId },
    consent: {
        consentId: at('consent.order_form'),
        revision: 1,
        locale: 'en-CA',
        title: 'Order form consent',
        text: 'By typing my name and pressing Sign I agree to this order form.',
    },
    order: 'sequential',
    signers: [
        {
            position: 1,
            roleId: at('signer.customer'),
            label: 'Customer',
            party: {
                kind: 'contact',
                relationId: at('relation.custom_order_form_customer'),
            },
            capacityLabel: 'Authorized representative',
        },
    ],
    completion: { kind: 'none' },
};
const guard = {
    kind: 'guardMove',
    entity: order,
    action: 'Accept',
    requires: { kind: 'signed', field: slotId },
};
const set = (...patches) => ({ kind: 'changeSet', patches });
const unguarded = set(...members, template, slot);
const whole = set(...members, template, slot, guard);
function authored(chain) {
    const result = (0, index_js_2.applyCustomizationPatches)(base, chain);
    strict_1.default.equal(result.status, 'applied', JSON.stringify(result));
    return result.authored;
}
const rows = (d, key) => (d[key] ?? []);
const operation = (d, id) => rows(d, 'operations').find((o) => o.operationId === id);
const signedRule = (d) => rows(d, 'formulaRules').find((r) => r.targetId === order);
function refused(change, chain = [unguarded]) {
    const result = (0, index_js_2.applyCustomizationPatches)(base, [
        ...chain,
        change,
    ]);
    strict_1.default.equal(result.status, 'refused', JSON.stringify(result));
    return result.message;
}
const normalized = (chain) => structuredClone((0, index_js_1.normalizeApplicationPackage)(authored(chain)));
/** The documents refusal of a release edited after normalizing, or null. */
function documentsRefusal(edit) {
    const definition = normalized([whole]);
    edit(definition);
    const result = (0, documents_js_1.compileDocuments)(definition);
    return result?.message ?? null;
}
(0, node_test_1.default)('a signed guard rides in the change set of its slot; other move rules keep their own draft', () => {
    strict_1.default.equal((0, index_js_2.parseCustomizationPatch)(guard).status, 'parsed');
    const together = (0, index_js_2.parseCustomizationPatch)(whole);
    strict_1.default.equal(together.status, 'parsed', JSON.stringify(together));
    strict_1.default.equal((0, index_js_2.parseCustomizationPatch)({
        ...guard,
        requires: { kind: 'signed', field: slotId, states: ['Accepted'] },
    }).status, 'invalid');
    strict_1.default.equal((0, index_js_2.parseCustomizationPatch)(set({
        ...guard,
        requires: { kind: 'linkedIn', link: at('relation.x'), states: ['A'] },
    })).status, 'unsupported');
});
(0, node_test_1.default)('apply writes one guard on every move into the state, and names the action and the signer', () => {
    const rule = signedRule(authored([whole]));
    strict_1.default.deepEqual(rule.boundOperationIds, [
        accept,
        at('operation.custom_order_form_action_accept_at_once'),
    ]);
    strict_1.default.deepEqual(rule.predicate, {
        schemaVersion: formula_validation_js_1.VALIDATION_NODE_VERSION,
        kind: 'required',
        operand: {
            schemaVersion: formula_validation_js_1.VALIDATION_NODE_VERSION,
            kind: 'field',
            fieldId: slotId,
            select: 'value',
        },
    });
    strict_1.default.equal(rule.message, "Accept waits for the customer's signature on this version. If it was signed before the last change or move, void that signature, make a new PDF and ask again.");
    // The rule schema holds 240 characters; very long names keep the first half.
    const long = (0, guard_move_js_1.signedMoveDefaultMessage)('A'.repeat(80), 'B'.repeat(80));
    strict_1.default.ok(long.length <= 240 && long.endsWith('signature on this version.'));
});
const states = (...names) => names.map((name) => at('state.custom_order_form_' + name));
/** The states a record is edited in; null when it is edited in all. */
const editedIn = (d) => {
    const limit = (0, signed_terms_js_1.editLimitOf)(operation(d, update).precondition);
    return limit.kind === 'none' ? null : (limit.states ?? []);
};
const ruleIds = (d) => rows(d, 'formulaRules')
    .filter((r) => r.targetId === order)
    .map((r) => String(r.ruleId));
const retireSlot = (retireRules) => ({
    kind: 'retireSignatureSlot',
    schemaVersion: 'northstar.signature-slot-retire/v1',
    fieldId: slotId,
    ...(retireRules && { retireRules }),
});
const closing = {
    kind: 'extendLifecycle',
    entity: order,
    states: [{ label: 'Closed' }, { label: 'Checked' }],
    transitions: [
        { label: 'Close', from: 'Accepted', to: 'Closed' },
        { label: 'Check', from: 'Quote', to: 'Checked' },
    ],
};
(0, node_test_1.default)('a signature slot alone changes nothing about editing (B1)', () => {
    strict_1.default.equal(editedIn(authored([unguarded])), null, 'a slot froze the record');
});
(0, node_test_1.default)('the waiting rule stops edits where its move lands, whichever came first', () => {
    for (const chain of [
        [whole],
        [unguarded, guard],
        // The stages came after the slot.
        [set(members[0], members[1], template, slot), set(members[2]), guard],
    ])
        strict_1.default.deepEqual(editedIn(authored(chain)), states('quote', 'offered'), 'the terms can change after the signed move');
});
(0, node_test_1.default)('the limit goes when the slot and its rule are retired, and a rule left behind is refused', () => {
    const live = authored([whole]);
    const off = authored([whole, retireSlot(ruleIds(live))]);
    strict_1.default.equal(editedIn(off), null, 'the record stayed frozen');
    strict_1.default.deepEqual(ruleIds(off), []);
    strict_1.default.equal(refused(retireSlot(), [whole]), 'A move waits for the signature slot “Customer signature”; retire that rule in the same change.');
    strict_1.default.equal('message' in
        ((0, documents_js_1.compileDocuments)(normalized([whole, retireSlot(ruleIds(live))])) ?? {}), false);
    strict_1.default.equal(refused(retireSlot([at('rule.other')]), [whole]), 'Choose only rules on an action that wait for this signature slot.');
    // The service names the rules itself, as it names the contact links.
    const slots = (0, index_js_2.customizationTargets)(live).signatureSlots ?? [];
    strict_1.default.deepEqual((0, signature_slot_draft_js_1.draftSlotRetire)(live, slots, slotId), retireSlot(ruleIds(live)));
});
(0, node_test_1.default)('a state added after the signed one is fixed too; one added before it is not', () => {
    strict_1.default.deepEqual(editedIn(authored([whole, closing])), states('quote', 'offered', 'checked'), 'a later stage can still be edited');
});
(0, node_test_1.default)('an edit rule the record has for another reason is kept', () => {
    const lines = {
        kind: 'addLineTable',
        entity: order,
        label: 'Lines',
        fields: [{ label: 'Description', type: 'text', required: true }],
    };
    const lined = [set(...members, lines, template, slot)];
    const only = states('quote');
    strict_1.default.deepEqual(editedIn(authored(lined)), only);
    const guarded = authored([...lined, guard]);
    strict_1.default.deepEqual(editedIn(guarded), only);
    const off = retireSlot(ruleIds(guarded));
    strict_1.default.deepEqual(editedIn(authored([...lined, guard, off])), only, 'retiring a slot lifted another rule');
});
(0, node_test_1.default)('each refusal is one sentence', () => {
    strict_1.default.equal(refused({
        ...guard,
        requires: { kind: 'signed', field: at('field.other') },
    }), 'Order Form has no signature slot "northstar.app:field.other". Its signature slots are: Customer signature.');
    strict_1.default.equal(refused(guard, [set(...members, template)]), 'Order Form has no signature slot, so a move cannot wait for a signature. Add one first.');
    strict_1.default.match(refused({ ...guard, action: 'Revise' }), /"Revise" returns Order Form to “Quote”, where it can still be edited/u);
    strict_1.default.match(refused(guard, [whole]), /"Accept" on Order Form already waits for “Customer signature”/u);
});
(0, node_test_1.default)('the compiler allows a slot in a move guard only, and only where the terms are locked', () => {
    const elsewhere = 'A signature slot cannot be used by a formula, rule, workflow, template or other field.';
    strict_1.default.equal(documentsRefusal(() => undefined), null);
    // The same check on an edit, not on a move.
    strict_1.default.equal(documentsRefusal((d) => {
        signedRule(d).boundOperationIds = [update];
    }), elsewhere);
    // "Not signed" is not the one use.
    strict_1.default.equal(documentsRefusal((d) => {
        const rule = signedRule(d);
        rule.predicate = {
            schemaVersion: formula_validation_js_1.VALIDATION_NODE_VERSION,
            kind: 'not',
            term: rule.predicate,
        };
    }), elsewhere);
    strict_1.default.match(documentsRefusal((d) => {
        delete operation(d, update).precondition;
    }) ?? 'admitted', /“Accept” waits for the signature “Customer signature”, so it must lead to a state where the record can no longer be edited/u);
    strict_1.default.match(documentsRefusal((d) => {
        rows(d, 'documentFields').find((f) => f.fieldId === slotId).lifecycle =
            'retired';
    }) ?? 'admitted', /A move waits for the signature slot “Customer signature”, so the slot cannot be retired/u);
});
(0, node_test_1.default)('a signed move cannot write values asked for with its approval', () => {
    const approval = (argumentFields) => ({
        kind: 'requireApproval',
        entity: order,
        action: 'Accept',
        ...(argumentFields && { argumentFields }),
    });
    const compiled = (chain) => (0, documents_js_1.compileDocuments)(normalized(chain))
        .message ?? 'admitted';
    const asked = approval([at('field.custom_order_form_name')]);
    const sentence = /“Accept” waits for the signature “Customer signature”, so it cannot also change fields of the record/u;
    strict_1.default.match(compiled([whole, asked]), sentence);
    // The other order: the approval was there first.
    strict_1.default.match(compiled([unguarded, asked, guard]), sentence);
    // An approval that asks for no values stays allowed.
    strict_1.default.equal(compiled([whole, approval()]), 'admitted');
});
(0, node_test_1.default)('the binder reads a slot as signature evidence of a move guard, never of an edit or once retired', () => {
    const definition = normalized([whole]);
    const rule = signedRule(definition);
    const bound = (0, formula_validation_bindings_js_1.bindLiteralValidation)(rule, definition);
    strict_1.default.equal(bound.status, 'bound', JSON.stringify(bound));
    const { evidence, resultPolicy } = bound.binding;
    strict_1.default.deepEqual(evidence, [{ kind: 'signature', fieldId: slotId }]);
    strict_1.default.equal(resultPolicy, 'trueOnly');
    strict_1.default.equal((0, formula_validation_bindings_js_1.bindLiteralValidation)({ ...rule, boundOperationIds: [update] }, definition).status, 'refused');
    const retired = structuredClone(definition);
    rows(retired, 'documentFields').find((f) => f.fieldId === slotId).lifecycle =
        'retired';
    strict_1.default.equal((0, formula_validation_bindings_js_1.bindLiteralValidation)(rule, retired).status, 'refused');
});
(0, node_test_1.default)('type, stages, document, slot and guard compile in one change set, above every older reader', async () => {
    // With the contact link that asks for the signature, as one design has it.
    const link = (0, customer_link_js_1.draftCustomerLink)((0, index_js_2.customizationTargets)(normalized([unguarded]))
        .customerLinkTargets ?? [], {
        kind: 'declareCustomerLink',
        revisionId: String(template.revisionId),
        label: 'Send for signature',
        contactRelationId: at('relation.custom_order_form_customer'),
        maximumLifetimeHours: 2,
        signatureFieldId: slotId,
    });
    const oneDesign = set(...members, template, slot, link, guard);
    strict_1.default.equal((0, index_js_2.parseCustomizationPatch)(oneDesign).status, 'parsed');
    const tip = (0, composed_application_runtime_js_1.parseCompiledApplication)((0, compiled_release_files_js_1.readCompiledRelease)((0, node_path_1.resolve)('apps/web/release/app.compiled'))).application;
    const compiled = await (0, index_js_2.compileInSandbox)({
        acknowledgement: (0, unbound_permission_acknowledgement_js_1.readUnboundPermissionAcknowledgementFor)(authoredPath, 'northstar.app:package.application'),
        base,
        chain: [oneDesign],
        tip: (0, index_js_2.serializeRelease)(tip),
    });
    strict_1.default.equal(compiled.status, 'compiled', JSON.stringify(compiled).slice(0, 600));
    strict_1.default.equal((0, formula_validation_bindings_js_1.declaresSignedMove)(normalized([unguarded])), false);
    strict_1.default.equal((0, formula_validation_bindings_js_1.declaresSignedMove)(normalized([whole])), true);
    strict_1.default.ok(Math.max(...(0, document_posting_engines_js_1.postingOperationReaderFloors)(normalized([whole]))) >=
        formula_validation_bindings_js_1.SIGNED_MOVE_OPERATION_READER, 'an older program would serve a move that waits for a signature');
    strict_1.default.ok(reader_rungs_js_1.OPERATION_READER_MAXIMUM >= formula_validation_bindings_js_1.SIGNED_MOVE_OPERATION_READER);
});
const diffText = (from, to) => (0, index_js_2.renderReleaseDiff)({
    diff: { changes: [] },
    from: normalized(from),
    to: normalized(to),
    storage: [],
}).text;
const STOPS = 'Order Form can no longer be edited while it is “Accepted”. That includes records already there. In its other stages, editing stays as it is.';
(0, node_test_1.default)('the reviewer reads what waits, for whom, and where edits stop', () => {
    const plain = [set(...members, template)];
    strict_1.default.doesNotMatch(diffText(plain, [unguarded]), /edited/u);
    const guarded = [unguarded, guard];
    const text = diffText([unguarded], guarded);
    strict_1.default.ok(text.includes('Accept and Accept at once on Order Form will be refused until “Customer signature” is signed by the customer on a document made from the record as it is then. A voided signature does not count. After a change to the record itself or to lines the document prints, or after another action on it, it must be signed again.'), text);
    strict_1.default.ok(text.includes(STOPS), 'the approver is not told edits stop');
    // A later stage says only what it adds.
    strict_1.default.match(diffText(guarded, [...guarded, closing]), /Order Form can no longer be edited while it is “Closed”\./u, 'the approver is not told of the later stage');
    const off = diffText(guarded, [
        ...guarded,
        retireSlot(ruleIds(authored(guarded))),
    ]);
    strict_1.default.match(off, /“Accept” and “Accept at once” on Order Form no longer wait for “Customer signature”: a person can press them with no signature\./u);
    strict_1.default.match(off, /Order Form can be edited again while it is “Accepted”\./u, 'the approver is not told edits return');
});
// BATCH-254: with APPROVAL-FORM-2 one action can wait for both.
(0, node_test_1.default)('the reviewer reads the order when one action waits for a signature and an approval', () => {
    const approval = { kind: 'requireApproval', entity: order, action: 'Accept' };
    const sentence = /Order Form "Accept": it waits for a signature and for an approval\. Get the signature first, then ask for the approval: a document made after the approval ends it/gu;
    const said = (from, to) => diffText([set(...from)], [set(...to)]).match(sentence)?.length ?? 0;
    const signed = [...members, template, slot, guard];
    const approved = [...members, approval, template, slot];
    strict_1.default.equal(said(signed, [...signed, approval]), 1, 'the approver is not told to sign before asking');
    strict_1.default.equal(said(approved, [...approved, guard]), 1, 'signature rule added');
    strict_1.default.equal(said([...signed, approval], [...signed, approval]), 0);
    strict_1.default.equal(said(members, [...members, approval]), 0);
});
(0, node_test_1.default)('the drafter and the form choose the listed slot and draft the same member', async () => {
    const offers = (0, index_js_2.customizationTargets)(authored([unguarded]));
    const model = (input) => {
        const answers = [
            {
                name: index_js_2.CHOOSE_CUSTOMIZATION_KINDS_TOOL,
                input: { kinds: ['guardMove'] },
            },
            { name: index_js_2.DRAFT_CUSTOMIZATION_TOOL, input },
        ];
        let index = 0;
        return {
            modelId: 'signed-move-scripted',
            next() {
                const answer = answers[index++];
                return Promise.resolve({
                    text: answer ? '' : 'no tool',
                    toolCalls: answer ? [{ id: `c${String(index)}`, ...answer }] : [],
                });
            },
        };
    };
    const choice = {
        kind: 'guardMove',
        entity: order,
        action: accept,
        signature: slotId,
    };
    const draft = (input) => (0, index_js_2.draftPatchFromRequest)(model(input), 'Accept on an Order Form waits until the customer has signed', offers);
    const proposal = await draft(choice);
    strict_1.default.equal(proposal.status, 'parsed', JSON.stringify(proposal));
    strict_1.default.deepEqual(proposal.patch, guard);
    for (const wrong of [
        { ...choice, signature: at('field.other') },
        { ...choice, states: [at('state.custom_order_form_quote')] },
    ])
        strict_1.default.notEqual((await draft(wrong)).status, 'parsed');
    const drafts = [];
    const service = {
        status: () => Promise.resolve({
            rollbackAvailable: false,
            activeChain: [],
            activeFence: 2,
            upgrades: [],
            upgradeRefusal: null,
            activeReleaseId: 'r',
            activeReleaseRoot: 'a'.repeat(64),
            patches: [],
        }),
        targets: () => Promise.resolve(offers),
        draft: (patch) => {
            drafts.push(patch);
            return Promise.resolve({ status: 'refused', message: 'stop here' });
        },
    };
    const overview = await (0, customize_screen_js_1.renderCustomizeScreen)(service, '/?customize', null);
    strict_1.default.match(overview.html, /Rule on an action: Order Form waits for “Customer signature”/u);
    strict_1.default.match(overview.html, /in which stages Order Form can then no longer be edited/u);
    // The preview page names the stage, not only the reviewer's text.
    strict_1.default.equal(offers.guardMoves
        ?.find((t) => t.entityId === order)
        ?.moves.find((m) => m.operationId === accept)?.signedTerms, STOPS, 'the preview does not say where edits stop');
    await (0, customize_screen_js_1.renderCustomizeScreen)(service, '/?customize', {
        action: 'draft',
        kind: 'guardMove',
        entityId: order,
        signature: slotId,
        operationId: accept,
        message: '',
    });
    strict_1.default.deepEqual(drafts, [guard]);
    // The retire form says which actions stop waiting.
    strict_1.default.match((0, customize_screen_js_1.consentChangeForms)((0, index_js_2.customizationTargets)(authored([whole]))), /“Accept” and “Accept at once” on Order Form no longer wait/u);
});
