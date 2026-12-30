"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * CANCEL-EFFECTS-1, effect 1 (bookings) without PostgreSQL: the compiled
 * fact (`cancels: true` on a marked move only), the runtime's admission of
 * it, the reader rung, the single state writer's refusal (one read, only for
 * a marked move on a record type with booking roles), the Customize states a
 * role may be booked in, and the owner's sentence, which says what a
 * cancelling move does not do yet.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const cancel_effects_js_1 = require("../../packages/canonical-model/src/cancel-effects.js");
const document_posting_engines_js_1 = require("../../packages/canonical-model/src/document-posting-engines.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const documents_js_1 = require("../../packages/compiler/src/documents.js");
const customer_link_js_1 = require("../../packages/customization/src/customer-link.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const move_kind_js_1 = require("../../packages/customization/src/move-kind.js");
const refusal_sentences_js_1 = require("../../packages/runtime/src/refusal-sentences.js");
const booking_rule_fixture_js_1 = require("../helpers/booking-rule-fixture.js");
const line_stock_fixture_js_1 = require("../helpers/line-stock-fixture.js");
const booking_states_fixture_js_1 = require("../helpers/booking-states-fixture.js");
const move_meaning_js_1 = require("../../packages/customization/src/apply/move-meaning.js");
const record_state_move_js_1 = require("../../packages/postgres-provider/src/record-state-move.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const cancel_effects_fixture_js_1 = require("../helpers/cancel-effects-fixture.js");
const NS = 'northstar.app';
const VISIT = `${NS}:entity.custom_visit`;
const STATE_FIELD = `${NS}:derived_state_field.machine.custom_visit`;
const SLOT = `${NS}:slot.custom_visit_equipment`;
/** The released operation catalog payload of the fixture. */
function catalogPayload() {
    const app = (0, cancel_effects_fixture_js_1.cancellingBookingRelease)().applications.at(-1);
    for (const artifact of app.artifacts) {
        const text = Buffer.from(artifact.canonicalBytesBase64, 'base64').toString('utf8');
        if (text.startsWith('{"kind":"operationCatalogPayload'))
            return JSON.parse(text);
    }
    throw new Error('no operation catalog');
}
const payload = catalogPayload();
const operations = () => structuredClone(payload.operations);
const opOf = (catalog, verb) => catalog.find((o) => o.operationId === `${NS}:operation.custom_visit_action_${verb}`);
(0, node_test_1.default)('the compiled move carries cancels only when the owner marked it', () => {
    const catalog = (0, semantic_operation_gateway_js_1.parsePinnedOperationCatalog)(payload);
    const drop = opOf(catalog, 'drop');
    const reopen = opOf(catalog, 'reopen');
    strict_1.default.equal(drop.effect.kind, 'transitionStateEffect');
    strict_1.default.equal(drop.effect.cancels, true);
    // Absent stays absent: an unmarked move keeps its bytes.
    strict_1.default.equal(Object.hasOwn(reopen.effect, 'cancels'), false);
});
(0, node_test_1.default)('the runtime admits cancels only as the literal true', () => {
    for (const value of [false, 'true', 1]) {
        const ops = operations();
        const drop = ops.find((o) => String(o.operationId).endsWith('custom_visit_action_drop'));
        drop.effect.cancels = value;
        strict_1.default.throws(() => (0, semantic_operation_gateway_js_1.parsePinnedOperationCatalog)({ ...payload, operations: ops }), /a cancelling move is malformed/u);
    }
});
(0, node_test_1.default)('a release with a cancelling move declares the reader rung; one without does not', () => {
    const marked = (0, cancel_effects_fixture_js_1.cancellingAuthored)();
    strict_1.default.equal((0, cancel_effects_js_1.declaresCancellingMoves)(marked), true);
    strict_1.default.ok((0, document_posting_engines_js_1.postingOperationReaderFloors)(marked).includes(cancel_effects_js_1.CANCELLING_MOVE_OPERATION_READER));
    const unmarked = structuredClone(marked);
    for (const m of unmarked.stateMachines)
        for (const t of m.transitions)
            delete t.meaning;
    strict_1.default.equal((0, cancel_effects_js_1.declaresCancellingMoves)(unmarked), false);
    strict_1.default.equal((0, document_posting_engines_js_1.postingOperationReaderFloors)(unmarked).includes(cancel_effects_js_1.CANCELLING_MOVE_OPERATION_READER), false);
});
/** A writer client that answers the one blocking read with `open`. */
function client(open, named = true) {
    const queries = [];
    const params = [];
    /** HAS-NOW-1: the finishing record's own question, counted apart. */
    const finishing = [];
    return {
        queries,
        params,
        finishing,
        client: {
            async query(sql, values = []) {
                if (sql.includes('current_user'))
                    return { rows: [{ role: 'login' }] };
                if (sql.includes('record_holds_of')) {
                    finishing.push(values);
                    return {
                        rows: [{ now: { who: [], has: [], waiting: 0, zone: null } }],
                    };
                }
                queries.push(sql);
                params.push(values);
                if (sql.includes('booking_move_open'))
                    return { rows: [{ blocked: { open, named } }] };
                throw new Error(`unexpected query ${sql}`);
            },
        },
    };
}
const PRINCIPAL = '00000000-0000-4000-8000-0000000000aa';
const view = {
    release: { releaseId: '00000000-0000-4000-8000-0000000000bb' },
    principalId: PRINCIPAL,
    projections: {
        operation: { payload },
        query: { payload: { queries: [] } },
        surface: { payload: {} },
    },
};
const edge = (from, to) => ({
    entityId: VISIT,
    stateFieldId: STATE_FIELD,
    fromStateId: (0, cancel_effects_fixture_js_1.CANCEL_STATE)(from),
    toStateId: (0, cancel_effects_fixture_js_1.CANCEL_STATE)(to),
    recordId: '00000000-0000-4000-8000-000000000001',
    legalEntityId: null,
});
(0, node_test_1.default)('the writer refuses a cancelling move while a booking is open, by role and state, to a person who may see bookings', async () => {
    const catalog = (0, semantic_operation_gateway_js_1.parsePinnedOperationCatalog)(payload);
    const c = client([
        { slotId: SLOT, entityId: VISIT, state: 'hold' },
        { slotId: SLOT, entityId: VISIT, state: 'inUse' },
    ]);
    await strict_1.default.rejects((0, record_state_move_js_1.assertRecordStateMove)(c.client, view, opOf(catalog, 'drop'), edge('contract', 'dropped')), (error) => {
        strict_1.default.equal(error.code, cancel_effects_js_1.MOVE_BOOKINGS_OPEN);
        strict_1.default.equal(error.message, 'Drop cannot go ahead while this record has open bookings: Equipment (held), Equipment (in use). Cancel or return the bookings first (a booking in use is returned, not cancelled), then Drop again. Nothing was changed.');
        // RESOURCE-ALLOCATION-1's details are kept: one rule, one refusal.
        strict_1.default.deepEqual({ ...error.details }, { reason: 'bookingReleaseRequired', slotId: SLOT, slotIds: SLOT });
        return true;
    });
    strict_1.default.equal(c.queries.length, 1);
    // One read: the record, the move, the cancelling trigger, the person.
    strict_1.default.deepEqual(c.params[0].slice(1, 8), [
        VISIT,
        edge('contract', 'dropped').recordId,
        STATE_FIELD,
        (0, cancel_effects_fixture_js_1.CANCEL_STATE)('dropped'),
        true,
        PRINCIPAL,
        null,
    ]);
});
(0, node_test_1.default)('ruling 7: someone who may not see bookings learns only that an open booking blocks the move', async () => {
    const catalog = (0, semantic_operation_gateway_js_1.parsePinnedOperationCatalog)(payload);
    const c = client([{ slotId: SLOT, entityId: VISIT, state: 'confirmed' }], false);
    await strict_1.default.rejects((0, record_state_move_js_1.assertRecordStateMove)(c.client, view, opOf(catalog, 'drop'), edge('contract', 'dropped')), (error) => {
        strict_1.default.equal(error.code, cancel_effects_js_1.MOVE_BOOKINGS_OPEN);
        strict_1.default.equal(error.message, "Drop cannot go ahead while this record has an open booking. Cancel or return the booking first, or ask someone who can see the record's bookings to do it, then Drop again. Nothing was changed.");
        strict_1.default.ok(!error.message.includes('Equipment'));
        return true;
    });
});
(0, node_test_1.default)('the writer lets a cancelling move with no open booking through', async () => {
    const catalog = (0, semantic_operation_gateway_js_1.parsePinnedOperationCatalog)(payload);
    const c = client([]);
    await (0, record_state_move_js_1.assertRecordStateMove)(c.client, view, opOf(catalog, 'drop'), edge('contract', 'dropped'));
    strict_1.default.equal(c.queries.length, 1);
    // And it is asked once what the record still has, about this very record.
    strict_1.default.deepEqual(c.finishing.map((values) => values.slice(1)), [[VISIT, edge('contract', 'dropped').recordId]]);
});
(0, node_test_1.default)('an unmarked move is never checked, whatever the record has booked', async () => {
    const catalog = (0, semantic_operation_gateway_js_1.parsePinnedOperationCatalog)(payload);
    const c = client([{ slotId: SLOT, entityId: VISIT, state: 'confirmed' }]);
    await (0, record_state_move_js_1.assertRecordStateMove)(c.client, view, opOf(catalog, 'reopen'), edge('contract', 'quote'));
    strict_1.default.deepEqual(c.queries, []);
});
(0, node_test_1.default)('ruling 3: a released role and a cancelling move share the one read and the one refusal', async () => {
    const catalog = structuredClone(payload);
    // The Equipment role limited to Quote/Order/Contract with release.
    for (const op of catalog.operations) {
        const b = op.booking;
        if (b?.slotId !== SLOT || b.operation !== 'hold')
            continue;
        b.releaseOutsideStates = true;
        op.precondition = {
            kind: 'anyPredicate',
            schemaVersion: 'v6',
            terms: ['quote', 'order', 'contract'].map((s) => ({
                kind: 'fieldComparisonPredicate',
                schemaVersion: 'v6',
                field: {
                    kind: 'fieldReference',
                    schemaVersion: 'v6',
                    targetId: STATE_FIELD,
                },
                operator: 'equals',
                value: {
                    kind: 'textValue',
                    schemaVersion: 'v6',
                    value: (0, cancel_effects_fixture_js_1.CANCEL_STATE)(s),
                },
            })),
        };
    }
    const released = {
        ...view,
        projections: { ...view.projections, operation: { payload: catalog } },
    };
    const ops = (0, semantic_operation_gateway_js_1.parsePinnedOperationCatalog)(catalog);
    // An unmarked move out of the released states asks the same read, with
    // the cancelling trigger off, and refuses with the same code.
    const c = client([{ slotId: SLOT, entityId: VISIT, state: 'confirmed' }]);
    const unmarked = { ...opOf(ops, 'drop') };
    unmarked.effect = {
        ...unmarked.effect,
    };
    delete unmarked.effect.cancels;
    await strict_1.default.rejects((0, record_state_move_js_1.assertRecordStateMove)(c.client, released, unmarked, edge('contract', 'dropped')), { code: cancel_effects_js_1.MOVE_BOOKINGS_OPEN });
    strict_1.default.equal(c.params[0][5], false);
    // A move back into the released states is not asked at all.
    const back = client([{ slotId: SLOT, entityId: VISIT, state: 'confirmed' }]);
    await (0, record_state_move_js_1.assertRecordStateMove)(back.client, released, opOf(ops, 'reopen'), edge('contract', 'quote'));
    strict_1.default.deepEqual(back.queries, []);
});
(0, node_test_1.default)('the runtime reads cancelled-only states and the see-bookings permissions from the pinned catalogs', () => {
    strict_1.default.equal((0, cancel_effects_js_1.compiledStateField)(payload, VISIT), STATE_FIELD);
    strict_1.default.deepEqual([...(0, cancel_effects_js_1.cancelledOnlyStates)(payload, VISIT, STATE_FIELD)], [(0, cancel_effects_fixture_js_1.CANCEL_STATE)('dropped')]);
    strict_1.default.deepEqual((0, cancel_effects_js_1.bookingSeePermissions)({
        queries: [
            {
                queryId: 'q1',
                lifecycle: 'active',
                sourceEntity: { targetId: VISIT },
                permission: { targetId: 'see.visit' },
                readModel: { binding: 'northstar.booking:protocol.owner_usage_v1' },
            },
            {
                queryId: 'q2',
                lifecycle: 'retired',
                sourceEntity: { targetId: VISIT },
                permission: { targetId: 'old' },
                readModel: { binding: 'northstar.booking:protocol.owner_usage_v1' },
            },
            {
                queryId: 'q3',
                sourceEntity: { targetId: VISIT },
                permission: { targetId: 'read' },
            },
        ],
    }), { [VISIT]: ['see.visit'] });
});
(0, node_test_1.default)('a state reached only by cancelling is not offered to book in, and is refused by name', () => {
    const authored = (0, cancel_effects_fixture_js_1.cancellingAuthored)();
    const target = (0, index_js_2.bookingStatesTargets)(authored).find((t) => t.slotId === SLOT);
    strict_1.default.deepEqual(target.states.map((s) => s.label), ['Quote', 'Order', 'Contract']);
    strict_1.default.deepEqual(target.cancelledOnly, ['Dropped']);
    strict_1.default.equal((0, index_js_2.bookingStatesSentence)(target), 'Equipment can be booked in every state of a Visit, even Dropped, which only a cancelling move reaches. Choose the states in which it may be held, confirmed and moved; Cancel is always allowed.');
    strict_1.default.throws(() => (0, index_js_2.draftBookingStates)((0, index_js_2.bookingStatesTargets)(authored), {
        kind: 'limitBookingStates',
        bookingStates: {
            action: 'limit',
            slotId: SLOT,
            states: ['Contract', 'Dropped'],
        },
    }), {
        message: 'Dropped is reached only by a move that cancels the Visit, so Equipment cannot be booked there. Choose from: Quote, Order, Contract.',
    });
});
(0, node_test_1.default)('review M2: an existing limit naming a now cancelled-only state is listed to be taken out, and draft refuses keeping it as apply does', () => {
    const authored = (0, cancel_effects_fixture_js_1.cancellingAuthored)();
    const target = (0, index_js_2.bookingStatesTargets)(authored).find((t) => t.slotId === SLOT);
    // An older limit (written before Drop was marked) that names Dropped.
    const limited = {
        ...target,
        current: [(0, cancel_effects_fixture_js_1.CANCEL_STATE)('contract'), (0, cancel_effects_fixture_js_1.CANCEL_STATE)('dropped')],
        states: [
            ...target.states,
            { stateId: (0, cancel_effects_fixture_js_1.CANCEL_STATE)('dropped'), label: 'Dropped' },
        ],
    };
    strict_1.default.throws(() => (0, index_js_2.draftBookingStates)([limited], {
        kind: 'limitBookingStates',
        bookingStates: {
            action: 'limit',
            slotId: SLOT,
            states: ['Contract', 'Dropped'],
        },
    }), {
        message: 'Dropped is reached only by a move that cancels the Visit, so Equipment cannot be booked there. Untick Dropped and keep the others: Quote, Order, Contract.',
    });
    // Unticked, the draft opens the old limit and sets the new one.
    strict_1.default.deepEqual((0, index_js_2.draftBookingStates)([limited], {
        kind: 'limitBookingStates',
        bookingStates: { action: 'limit', slotId: SLOT, states: ['Contract'] },
    }).map((p) => p.choices?.states ?? null), [null, [(0, cancel_effects_fixture_js_1.CANCEL_STATE)('contract')]]);
});
(0, node_test_1.default)('the owner sentence says what a cancelling move does to bookings and what it does not do yet', () => {
    strict_1.default.ok(move_meaning_js_1.MOVE_KIND_SENTENCES.cancels.includes(cancel_effects_js_1.CANCEL_EFFECT_SENTENCES.bookings));
    strict_1.default.ok(move_meaning_js_1.MOVE_KIND_SENTENCES.cancels.includes(cancel_effects_js_1.CANCEL_EFFECT_SENTENCES.notYet));
    // CANCELLED-CHARGES-1: it stops the charges now, and says so.
    strict_1.default.ok(move_meaning_js_1.MOVE_KIND_SENTENCES.cancels.includes(cancel_effects_js_1.CANCEL_EFFECT_SENTENCES.charges));
    strict_1.default.match(cancel_effects_js_1.CANCEL_EFFECT_SENTENCES.charges, /stop at that moment/u);
    for (const word of ['draft invoices', 'linked move', 'wait', 'Reopening'])
        strict_1.default.ok(cancel_effects_js_1.CANCEL_EFFECT_SENTENCES.notYet.includes(word), word);
});
// ---- Review B1 / ruling 4: a customer's decision on a link ----
const PARTY = `${NS}:entity.party`;
const decideBase = (cancels) => {
    const base = JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8'));
    return (0, booking_states_fixture_js_1.applied)(base, [
        ...(0, booking_rule_fixture_js_1.bookingRuleChain)(base),
        {
            kind: 'addLink',
            entity: VISIT,
            target: PARTY,
            recipientScope: 'tenantShared',
            label: 'Customer',
            required: false,
        },
        {
            kind: 'declareLifecycle',
            entity: VISIT,
            initial: 'Draft',
            states: ['Draft', 'Awaiting', 'Accepted', 'Declined'].map((label) => ({
                label,
            })),
            transitions: [
                { label: 'Send', from: 'Draft', to: 'Awaiting' },
                { label: 'Accept', from: 'Awaiting', to: 'Accepted' },
                {
                    label: 'Decline',
                    from: 'Awaiting',
                    to: 'Declined',
                    ...(cancels ? { cancels: true } : {}),
                },
            ],
        },
        {
            kind: 'addDocumentTemplateRevision',
            schemaVersion: 'northstar.document-template-revision/v1',
            templateId: `${NS}:template.custom_visit`,
            revisionId: `${NS}:revision.custom_visit_1`,
            previousRevisionId: null,
            entityId: VISIT,
            label: 'Visit for decision',
            documentKind: 'workOrder',
            headerQueryId: `${NS}:query.custom_visit_get`,
            identityFieldId: `${NS}:field.custom_visit_name`,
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
                { kind: 'heading', text: 'Visit' },
                {
                    kind: 'field',
                    label: 'Reference',
                    fieldId: `${NS}:field.custom_visit_name`,
                },
            ],
            pageNumbers: true,
        },
    ]);
};
/** The decide link as the Customize form drafts it (Accept / Decline). */
const draftDecideLink = (authored) => {
    const offers = (0, index_js_2.customizationTargets)((0, index_js_1.normalizeApplicationPackage)(authored));
    const target = offers.customerLinkTargets?.find((t) => t.revisionId === `${NS}:revision.custom_visit_1`);
    strict_1.default.ok(target?.moves, 'the visit offers its moves');
    const op = (label) => target.moves.find((m) => m.label === label).operationId;
    return (0, customer_link_js_1.draftCustomerLink)(offers.customerLinkTargets ?? [], {
        kind: 'declareCustomerLink',
        label: 'Visit decision',
        revisionId: `${NS}:revision.custom_visit_1`,
        contactRelationId: `${NS}:relation.custom_visit_customer`,
        maximumLifetimeHours: 8,
        approveOperationId: op('Accept'),
        declineOperationId: op('Decline'),
    });
};
const decideLink = draftDecideLink(decideBase(false));
const decidePair = (() => {
    const purpose = decideLink.purpose;
    return [purpose.approveOperationId, purpose.declineOperationId];
})();
const applyOne = (authored, patch) => (0, index_js_2.applyCustomizationPatches)(authored, [patch]);
const CUSTOMER_CANCELS = 'A customer decision cannot use Decline: it cancels the record, and this record type has booking roles a customer cannot cancel. Leave Decline unmarked, or let staff make it.';
(0, node_test_1.default)('ruling 4: a decide link on a cancelling move is refused in Customize, and compile refuses it on its own clause', () => {
    // Apply: the link names Decline, which cancels; Visit has the Equipment role.
    const marked = (0, index_js_2.applyCustomizationPatches)(decideBase(true), [decideLink]);
    strict_1.default.equal(marked.status, 'refused');
    strict_1.default.ok(JSON.stringify(marked).includes(CUSTOMER_CANCELS));
    // Unmarked, the same link is admitted and compiles.
    const unmarked = applyOne(decideBase(false), decideLink);
    strict_1.default.equal(unmarked.status, 'applied', JSON.stringify(unmarked));
    const authored = unmarked.authored;
    const released = (0, documents_js_1.compileDocuments)((0, index_js_1.normalizeApplicationPackage)(authored));
    strict_1.default.ok(released && 'payload' in released, JSON.stringify(released));
    // Compile: the move marked afterwards (any route) is refused by name.
    const v6 = structuredClone((0, index_js_1.normalizeApplicationPackage)(authored));
    for (const m of v6.stateMachines)
        for (const t of m.transitions)
            if (t.label === 'Decline')
                t.meaning = 'cancels';
    const refused = (0, documents_js_1.compileDocuments)(v6);
    strict_1.default.deepEqual(refused, {
        subjectId: decideLink.definitionId,
        message: CUSTOMER_CANCELS,
    });
    // The pure rule names the same sentence; no booking role, no refusal.
    strict_1.default.equal((0, cancel_effects_js_1.customerDecisionBookingRefusal)(v6, VISIT, decidePair), CUSTOMER_CANCELS);
    const unbooked = structuredClone(v6);
    unbooked.operations = unbooked.operations.filter((o) => !o.booking);
    strict_1.default.equal((0, cancel_effects_js_1.customerDecisionBookingRefusal)(unbooked, VISIT, decidePair), null);
});
(0, node_test_1.default)('ruling 4: marking a move a decide link names is refused in the form draft and in apply', () => {
    const linked = applyOne(decideBase(false), decideLink)
        .authored;
    const target = (0, move_kind_js_1.moveKindTargets)(linked).find((t) => t.entity === VISIT);
    strict_1.default.equal(target.moves.find((m) => m.label === 'Decline').blocked, CUSTOMER_CANCELS);
    strict_1.default.equal(target.moves.find((m) => m.label === 'Send').blocked, undefined);
    strict_1.default.throws(() => (0, move_kind_js_1.draftMoveKinds)([target], VISIT, ['Decline']), {
        message: CUSTOMER_CANCELS,
    });
    const result = applyOne(linked, {
        kind: 'extendLifecycle',
        entity: VISIT,
        states: [],
        transitions: [],
        meanings: [{ action: 'Decline', cancels: true }],
    });
    strict_1.default.equal(result.status, 'refused');
    strict_1.default.ok(JSON.stringify(result).includes(CUSTOMER_CANCELS));
});
(0, node_test_1.default)("ruling 4: a decide link out of a released role's states is refused at apply (the limit) and at compile", () => {
    const linked = applyOne(decideBase(false), decideLink)
        .authored;
    const targets = (0, index_js_2.bookingStatesTargets)(linked);
    const drafted = (0, index_js_2.draftBookingStates)(targets, {
        kind: 'limitBookingStates',
        bookingStates: {
            action: 'limit',
            slotId: SLOT,
            states: ['Draft', 'Awaiting'],
            release: true,
        },
    });
    const result = (0, index_js_2.applyCustomizationPatches)(linked, drafted);
    strict_1.default.equal(result.status, 'refused');
    const sentence = 'A customer decision cannot use Accept: it takes the record out of the states Equipment must be given back before leaving, and a customer cannot cancel or return that booking. Let staff make Accept.';
    strict_1.default.ok(JSON.stringify(result).includes(sentence), JSON.stringify(result));
    // Compile, the same release written any other way.
    const v6 = structuredClone((0, index_js_1.normalizeApplicationPackage)(linked));
    const state = (label) => String(v6.stateMachines.find((m) => m.entity.targetId === VISIT).states.find((s) => s.label === label).stateId);
    for (const op of v6.operations) {
        const b = op.booking;
        if (b?.operation !== 'hold' || b.slotId !== SLOT)
            continue;
        b.releaseOutsideStates = true;
        op.precondition = {
            kind: 'anyPredicate',
            schemaVersion: 'v6',
            terms: ['Draft', 'Awaiting'].map((label) => ({
                kind: 'fieldComparisonPredicate',
                schemaVersion: 'v6',
                field: {
                    kind: 'fieldReference',
                    schemaVersion: 'v6',
                    targetId: STATE_FIELD,
                },
                operator: 'equals',
                value: { kind: 'textValue', schemaVersion: 'v6', value: state(label) },
            })),
        };
    }
    strict_1.default.deepEqual((0, documents_js_1.compileDocuments)(v6), {
        subjectId: decideLink.definitionId,
        message: sentence,
    });
});
(0, node_test_1.default)("ruling 6: marking a move is refused in the form draft and in apply while a role's limit names a state only cancelling would reach", () => {
    const base = JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8'));
    const unmarked = structuredClone(cancel_effects_fixture_js_1.cancellingLifecycle);
    for (const t of unmarked.transitions)
        delete t.cancels;
    let authored = (0, booking_states_fixture_js_1.applied)(base, [
        ...(0, booking_rule_fixture_js_1.bookingRuleChain)(base),
        unmarked,
    ]);
    // Equipment may be booked in Contract and Dropped (Drop not yet marked).
    authored = (0, index_js_2.applyCustomizationPatches)(authored, (0, index_js_2.draftBookingStates)((0, index_js_2.bookingStatesTargets)(authored), {
        kind: 'limitBookingStates',
        bookingStates: {
            action: 'limit',
            slotId: SLOT,
            states: ['Contract', 'Dropped'],
        },
    })).authored;
    const sentence = "Equipment may be booked while a Visit is Dropped, which only a move that cancels the Visit would then reach. Take Dropped out of Equipment's booking states first, then mark the move.";
    const target = (0, move_kind_js_1.moveKindTargets)(authored).find((t) => t.entity === VISIT);
    strict_1.default.equal(target.moves.find((m) => m.label === 'Drop').blocked, sentence);
    strict_1.default.throws(() => (0, move_kind_js_1.draftMoveKinds)([target], VISIT, ['Drop']), {
        message: sentence,
    });
    const result = applyOne(authored, {
        kind: 'extendLifecycle',
        entity: VISIT,
        states: [],
        transitions: [],
        meanings: [{ action: 'Drop', cancels: true }],
    });
    strict_1.default.equal(result.status, 'refused');
    strict_1.default.ok(JSON.stringify(result).includes(sentence));
});
/** Visit with Drop unmarked and Equipment limited to Contract and `extra`. */
function limitedVisit(extra, voided = false) {
    const base = JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8'));
    const unmarked = structuredClone(cancel_effects_fixture_js_1.cancellingLifecycle);
    for (const t of unmarked.transitions)
        delete t.cancels;
    let authored = (0, booking_states_fixture_js_1.applied)(base, [
        ...(0, booking_rule_fixture_js_1.bookingRuleChain)(base),
        unmarked,
    ]);
    if (voided)
        authored = applyOne(authored, {
            kind: 'extendLifecycle',
            entity: VISIT,
            states: [{ label: 'Voided' }],
            transitions: [],
        }).authored;
    return (0, index_js_2.applyCustomizationPatches)(authored, (0, index_js_2.draftBookingStates)((0, index_js_2.bookingStatesTargets)(authored), {
        kind: 'limitBookingStates',
        bookingStates: {
            action: 'limit',
            slotId: SLOT,
            states: ['Contract', extra],
        },
    })).authored;
}
(0, node_test_1.default)('BATCH-249A I3: marking a move as cancelling with a stock answer in the same change still meets the booking limit', () => {
    const authored = limitedVisit('Dropped');
    const sentence = move_meaning_js_1.MOVE_KIND_SENTENCES.limitNamesCancelled('Equipment', 'Visit', 'Dropped');
    const result = applyOne(authored, {
        kind: 'extendLifecycle',
        entity: VISIT,
        states: [],
        transitions: [],
        meanings: [{ action: 'Drop', cancels: true }],
        stock: {
            lines: `${NS}:relation.custom_visit_lines`,
            moves: [{ action: 'Drop', does: 'releases' }],
        },
    });
    strict_1.default.equal(result.status, 'refused');
    strict_1.default.ok(JSON.stringify(result).includes(sentence), JSON.stringify(result));
});
(0, node_test_1.default)('BATCH-249A I4: a new cancelling action into a state a booking limit names is refused at apply', () => {
    const authored = limitedVisit('Voided', true);
    const sentence = move_meaning_js_1.MOVE_KIND_SENTENCES.limitNamesCancelled('Equipment', 'Visit', 'Voided');
    const result = applyOne(authored, {
        kind: 'extendLifecycle',
        entity: VISIT,
        states: [],
        transitions: [
            { label: 'Void', from: 'Contract', to: 'Voided', cancels: true },
        ],
    });
    strict_1.default.equal(result.status, 'refused');
    strict_1.default.ok(JSON.stringify(result).includes(sentence), JSON.stringify(result));
    // The same action unmarked is applied: the refusal is the booking check.
    const plain = applyOne(authored, {
        kind: 'extendLifecycle',
        entity: VISIT,
        states: [],
        transitions: [{ label: 'Void', from: 'Contract', to: 'Voided' }],
    });
    strict_1.default.notEqual(plain.status, 'refused', JSON.stringify(plain));
});
// ---- Review B2 / ruling 5: the sentence reaches the page ----
(0, node_test_1.default)('review B2: the page shows the open-booking sentence, escaped, with the code as reference', async () => {
    const { moveRefusalOf } = await import('../../apps/web/src/validation-refusal.js');
    const { moveRefusalHtml } = await import('../../apps/web/src/component-registry.js');
    const { ModuleRuntimeInterpreterError } = await import('../../packages/postgres-provider/src/module-runtime-interpreter.js');
    const sentence = 'Drop cannot go ahead while this record has an open booking: Equipment (held). Cancel or return the booking first, then Drop again. Nothing was changed.';
    const refusal = moveRefusalOf(new ModuleRuntimeInterpreterError(cancel_effects_js_1.MOVE_BOOKINGS_OPEN, sentence));
    strict_1.default.deepEqual(refusal, { code: cancel_effects_js_1.MOVE_BOOKINGS_OPEN, message: sentence });
    const html = moveRefusalHtml({ refusal: refusal });
    strict_1.default.ok(html.includes(`<p data-move-refusal-sentence>${sentence}</p>`));
    strict_1.default.ok(html.includes(`Reference: <code>${cancel_effects_js_1.MOVE_BOOKINGS_OPEN}</code>`));
});
(0, node_test_1.default)("ruling 6: the booking executor's refusal on a cancelled record reads as a sentence", () => {
    strict_1.default.equal((0, refusal_sentences_js_1.bookingRefusal)(cancel_effects_js_1.BOOKING_OWNER_CANCELLED, 'hold', {
        unit: 'U-7',
        owner: 'Visit',
        role: 'Equipment',
        zone: null,
        pinnedDeadline: null,
        verb: 'Hold',
    }, Date.now())?.sentence, 'This Visit is in a state that only a move cancelling it reaches, so nothing can be held, confirmed or moved on it. Reopen it first; Cancel stays allowed.');
});
/** limitedVisit('Dropped') whose lines take stock, held from Contract. */
function stockedLimitedVisit() {
    const visitLines = `${NS}:entity.custom_visit_lines`;
    const chain = [
        {
            kind: 'addLink',
            entity: VISIT,
            label: 'Take from',
            target: `${NS}:entity.location`,
        },
        {
            kind: 'addLineTable',
            entity: VISIT,
            label: 'Lines',
            fields: [
                { label: 'Description', type: 'text' },
                { label: 'Qty', type: 'decimal', scale: 2 },
            ],
        },
        {
            kind: 'addLink',
            entity: visitLines,
            label: 'Item',
            target: `${NS}:entity.item`,
        },
        {
            kind: 'declareLineStock',
            schemaVersion: 'v6',
            recordType: VISIT,
            lines: `${NS}:relation.custom_visit_lines_parent`,
            item: `${NS}:relation.custom_visit_lines_item`,
            quantity: `${NS}:field.custom_visit_lines_qty`,
            location: { on: 'header', link: `${NS}:relation.custom_visit_take_from` },
            take: { when: 'button', inStates: [`${NS}:state.custom_visit_contract`] },
            hold: {
                on: [`${NS}:operation.custom_visit_action_sign`],
                releaseOn: [
                    `${NS}:operation.custom_visit_action_reopen`,
                    `${NS}:operation.custom_visit_action_drop`,
                ],
            },
            costing: 'quantityOnly',
        },
    ];
    let authored = limitedVisit('Dropped');
    for (const patch of chain) {
        const result = applyOne(authored, (0, line_stock_fixture_js_1.parse)(patch));
        strict_1.default.equal(result.status, 'applied', JSON.stringify(result));
        authored = result.authored;
    }
    return authored;
}
(0, node_test_1.default)('BATCH-249 (249A review N2): on a type whose lines take stock, marking a move as cancelling with a stock answer is still refused by the booking limit', () => {
    const authored = stockedLimitedVisit();
    const sentence = move_meaning_js_1.MOVE_KIND_SENTENCES.limitNamesCancelled('Equipment', 'Visit', 'Dropped');
    const result = applyOne(authored, (0, line_stock_fixture_js_1.parse)({
        kind: 'extendLifecycle',
        entity: VISIT,
        states: [],
        transitions: [],
        meanings: [{ action: 'Drop', cancels: true }],
        stock: {
            lines: `${NS}:relation.custom_visit_lines_parent`,
            moves: [{ action: 'Drop', does: 'releases' }],
        },
    }));
    strict_1.default.equal(result.status, 'refused');
    strict_1.default.ok(JSON.stringify(result).includes(sentence), JSON.stringify(result));
});
