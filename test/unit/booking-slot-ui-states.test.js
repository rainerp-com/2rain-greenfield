"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * BOOKING-SLOT-UI slice 3 (docs/design-notes/BOOKING-SLOT-UI.md §3.6, §3.7, §4):
 * `limitBookingStates`, the business's rule for when a booking role may be
 * booked. Unit: the member's apply (C1, C2, C6), the compiler's admission (C3,
 * a limit on Cancel), the reader floor, the screen form and the AI drafter
 * drafting the same member, the preview sentences, the refusal sentence and
 * T5 over the frozen design (C4). The writer's enforcement is in
 * test/postgres/booking-slot-ui-states.test.ts.
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_path_1 = require("node:path");
const node_test_1 = __importDefault(require("node:test"));
const unbound_permission_acknowledgement_js_1 = require("../../apps/web/scripts/unbound-permission-acknowledgement.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const document_posting_engines_js_1 = require("../../packages/canonical-model/src/document-posting-engines.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const popup_revision_js_1 = require("../../packages/customization/src/popup-revision.js");
const ai_draft_js_1 = require("../../packages/customization/src/ai-draft.js");
const refusal_sentences_js_1 = require("../../packages/runtime/src/refusal-sentences.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const customize_screen_js_1 = require("../../apps/web/src/customize-screen.js");
const surface_composition_js_1 = require("../../apps/web/src/surface-composition.js");
const request_context_js_1 = require("../../packages/runtime/src/request-context.js");
const request_runtime_view_js_1 = require("../../packages/runtime/src/request-runtime-view.js");
const semantic_operation_gateway_js_2 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const booking_set_fixture_js_1 = require("../helpers/booking-set-fixture.js");
const resource_rows_fixture_js_1 = require("../helpers/resource-rows-fixture.js");
const drafting_kind_choice_js_1 = require("../helpers/drafting-kind-choice.js");
const booking_rule_fixture_js_1 = require("../helpers/booking-rule-fixture.js");
const booking_states_fixture_js_1 = require("../helpers/booking-states-fixture.js");
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
const NS = 'northstar.app';
const authoredPath = (0, node_path_1.resolve)('apps/web/release/app.authored.json');
const base = JSON.parse((0, node_fs_1.readFileSync)(authoredPath, 'utf8'));
const compiled = (0, compiled_release_files_js_1.readCompiledRelease)((0, node_path_1.resolve)('apps/web/release/app.compiled'));
const tip = (0, composed_application_runtime_js_1.parseCompiledApplication)(compiled).application;
const acknowledgement = (0, unbound_permission_acknowledgement_js_1.readUnboundPermissionAcknowledgementFor)(authoredPath, 'northstar.app:package.application');
const f = (0, booking_states_fixture_js_1.statesFixture)(base);
const limited = (0, booking_states_fixture_js_1.applied)(base, [...f.chain, f.limit]);
const op = (d, verb) => d.operations.find((o) => o.booking?.slotId === booking_states_fixture_js_1.SLOT &&
    o.booking.operation === verb);
/** An authored booking operation carries no precondition until a limit is set. */
const limitOf = (precondition) => precondition === undefined ? null : (0, index_js_1.bookingStateLimit)(precondition);
const normalized = (d) => (0, index_js_1.normalizeApplicationPackage)(d);
(0, node_test_1.default)('limitBookingStates writes the limit on Hold, Confirm and Change hours, never on Cancel', () => {
    for (const verb of ['hold', 'confirm', 'changeInterval'])
        strict_1.default.deepEqual((0, index_js_1.bookingStateLimit)(op(limited, verb).precondition), {
            fieldId: `${NS}:derived_state_field.machine.custom_visit`,
            states: [(0, booking_states_fixture_js_1.STATE)('contract')],
        });
    // C1: Cancel is never limited.
    strict_1.default.equal(limitOf(op(limited, 'cancel').precondition), null);
    // The role's own revision never carries the rule (§3.6).
    strict_1.default.equal(op(limited, 'hold').booking.slotRevision, op(f.typed, 'hold').booking.slotRevision);
    // Nothing changes until the owner sets a limit: no member, no precondition.
    strict_1.default.equal(limitOf(op(f.typed, 'hold').precondition), null);
});
(0, node_test_1.default)('after the limit is opened every booking command is open again', () => {
    const [open] = (0, booking_states_fixture_js_1.openAgain)(limited);
    const reopened = (0, booking_states_fixture_js_1.applied)(base, [...f.chain, f.limit, open]);
    for (const verb of ['hold', 'confirm', 'changeInterval', 'cancel'])
        strict_1.default.equal(limitOf(op(reopened, verb).precondition), null, verb);
    // Normalized bytes of the reopened release equal those before any limit.
    strict_1.default.deepEqual(normalized(reopened).operations, normalized(f.typed).operations);
});
(0, node_test_1.default)('a second limit needs the first opened in the same change; the drafter drafts both', () => {
    const twice = (0, index_js_2.applyCustomizationPatches)(base, [
        ...f.chain,
        f.limit,
        (0, booking_states_fixture_js_1.limitTo)(f.typed, ['Order', 'Contract'])[0],
    ]);
    strict_1.default.equal(twice.status, 'refused');
    strict_1.default.equal(twice.code, 'CUSTOMIZE_BOOKING_STATES_CONFLICT');
    strict_1.default.match(twice.message, /already has a booking rule/u);
    const both = (0, booking_states_fixture_js_1.limitTo)(limited, ['Order', 'Contract']);
    strict_1.default.deepEqual(both.map((p) => p.choices?.states ?? null), [null, [(0, booking_states_fixture_js_1.STATE)('order'), (0, booking_states_fixture_js_1.STATE)('contract')]]);
    const changed = (0, booking_states_fixture_js_1.applied)(base, [
        ...f.chain,
        f.limit,
        { kind: 'changeSet', patches: both },
    ]);
    strict_1.default.deepEqual((0, index_js_1.bookingStateLimit)(op(changed, 'hold').precondition)?.states, [(0, booking_states_fixture_js_1.STATE)('order'), (0, booking_states_fixture_js_1.STATE)('contract')]);
});
/** A limit member with its own fresh revision, so the cause under test is
 * reached (never pre-empted by the revision check). */
const fresh = (slotId, stateField, states) => {
    const choices = { stateField, states };
    return {
        kind: 'limitBookingStates',
        slotId,
        revision: (0, index_js_2.bookingStatesRevision)(slotId, choices),
        choices,
    };
};
const refusedWith = (chain) => {
    const result = (0, index_js_2.applyCustomizationPatches)(base, chain);
    strict_1.default.equal(result.status, 'refused', JSON.stringify(result).slice(0, 400));
    return result.message;
};
const FIELD = `${NS}:derived_state_field.machine.custom_visit`;
(0, node_test_1.default)('each refusal cause is reached with a fresh revision and says its own reason', () => {
    // A role that is not declared.
    const ghost = `${NS}:slot.custom_visit_ghost`;
    strict_1.default.equal(refusedWith([...f.chain, fresh(ghost, FIELD, [(0, booking_states_fixture_js_1.STATE)('contract')])]), `This booking role is not declared; declare it first. (${ghost})`);
    // An owner without a lifecycle (the form does not offer the role either).
    const noLifecycle = f.chain.slice(0, -1);
    strict_1.default.deepEqual((0, index_js_2.bookingStatesTargets)((0, booking_states_fixture_js_1.applied)(base, noLifecycle)), []);
    strict_1.default.equal(refusedWith([...noLifecycle, fresh(booking_states_fixture_js_1.SLOT, FIELD, [(0, booking_states_fixture_js_1.STATE)('contract')])]), `Visit needs one set of states before booking can be limited to some of them. (${NS}:entity.custom_visit)`);
    // Another field than the owner's lifecycle.
    const zone = `${NS}:field.custom_visit_zone`;
    strict_1.default.equal(refusedWith([...f.chain, fresh(booking_states_fixture_js_1.SLOT, zone, [(0, booking_states_fixture_js_1.STATE)('contract')])]), `The booking rule must use the states of Visit; draft it again. (${zone})`);
    // A state the owner does not have: a plain sentence naming its states.
    strict_1.default.equal(refusedWith([
        ...f.chain,
        fresh(booking_states_fixture_js_1.SLOT, FIELD, [`${NS}:state.custom_visit_lost`]),
    ]), 'The Equipment booking rule lists a state Visit does not have. Choose from its states: Quote, Order or Contract.');
    // A stale revision is refused as such.
    const stale = { ...f.limit, revision: `${NS}:revision.bst_stale` };
    strict_1.default.equal(refusedWith([...f.chain, stale]), `This change was drafted against an older version of this booking rule; draft it again. (${NS}:revision.bst_stale)`);
    // Opening a role that has no limit.
    strict_1.default.equal(refusedWith([...f.chain, { ...f.limit, choices: null }]), `Equipment has no booking rule to open. (${booking_states_fixture_js_1.SLOT})`);
    // The drafter refuses a word that is not a state, listing the states.
    strict_1.default.throws(() => (0, booking_states_fixture_js_1.limitTo)(f.typed, ['Lost']), /^Error: Lost is not a state of Visit\. Choose from: Quote, Order, Contract\.$/u);
});
(0, node_test_1.default)('rule listing a retired state is refused, naming the rule', () => {
    // C3: no member retires a state. A limit replayed onto an owner whose
    // lifecycle lacks one of its states (Contract became Signed) is refused in
    // a plain sentence naming the states it has, never a code or a bare ID.
    const signed = {
        ...booking_states_fixture_js_1.lifecycle,
        states: ['Quote', 'Order', 'Signed'].map((label) => ({ label })),
        transitions: [
            ['Accept', 'Quote', 'Order'],
            ['Sign', 'Order', 'Signed'],
            ['Reopen', 'Signed', 'Quote'],
        ].map(([label, from, to]) => ({ label, from, to })),
    };
    const message = refusedWith([...f.chain.slice(0, -1), signed, f.limit]);
    strict_1.default.equal(message, 'The Equipment booking rule lists a state Visit does not have. Choose from its states: Quote, Order or Signed.');
    strict_1.default.doesNotMatch(message, /CANON_|northstar\.app:/u);
    // The compiler's admission refuses it too, should a package reach it
    // without Customize.
    const pkg = normalized(limited);
    strict_1.default.equal((0, index_js_1.bookingDeclarationProblem)(pkg), undefined);
    const pkg2 = structuredClone(pkg);
    const m2 = pkg2.stateMachines.find((m) => m.entity.targetId === `${NS}:entity.custom_visit`);
    m2.states = m2.states.filter((x) => x.stateId !== (0, booking_states_fixture_js_1.STATE)('contract'));
    strict_1.default.ok(['hold', 'confirm', 'changeInterval'].some((verb) => (0, index_js_1.bookingDeclarationProblem)(pkg2) ===
        String(op(limited, verb).operationId)));
});
(0, node_test_1.default)('the compiler admits a limit on Hold, Confirm and Change hours only', () => {
    const onCancel = structuredClone(limited);
    op(onCancel, 'cancel').precondition = op(limited, 'hold').precondition;
    strict_1.default.equal((0, index_js_1.bookingDeclarationProblem)(normalized(onCancel)), String(op(limited, 'cancel').operationId));
    // Fix round 1: a pool (and a class) role is limited like a unit role; the
    // writer checks every kind (0141).
    const pool = structuredClone(normalized(limited));
    for (const o of pool.operations)
        if (o.booking?.slotId === booking_states_fixture_js_1.SLOT)
            o.booking.kind = 'pool';
    strict_1.default.equal((0, index_js_1.bookingDeclarationProblem)(pool), undefined);
    const otherField = structuredClone(limited);
    const pre = op(otherField, 'hold').precondition;
    pre.terms[0].field.targetId =
        `${NS}:field.custom_visit_zone`;
    strict_1.default.equal((0, index_js_1.bookingDeclarationProblem)(normalized(otherField)), String(op(limited, 'hold').operationId));
});
(0, node_test_1.default)('a limited release needs the booking-precondition reader (floor 3) and compiles', async () => {
    strict_1.default.deepEqual((0, document_posting_engines_js_1.postingOperationReaderFloors)(normalized(f.typed)), []);
    strict_1.default.deepEqual((0, document_posting_engines_js_1.postingOperationReaderFloors)(normalized(limited)), [
        index_js_1.BOOKING_STATE_LIMIT_OPERATION_READER,
    ]);
    const result = await (0, index_js_2.compileInSandbox)({
        acknowledgement,
        base,
        chain: [...f.chain, f.limit],
        tip: (0, index_js_2.serializeRelease)(tip),
    });
    strict_1.default.equal(result.status, 'compiled', JSON.stringify(result).slice(0, 1500));
    const last = result.steps.at(-1);
    strict_1.default.match(last.rendered.text, /Equipment can be held, confirmed and moved only while a Visit is Contract\. Cancel is always allowed\./u);
    strict_1.default.match(last.rendered.text, /Equipment already booked stays booked/u);
});
(0, node_test_1.default)('limitBookingStates with a placed Hold popup is refused naming the button', () => {
    const options = (0, index_js_2.customizationTargets)(normalized(f.typed)).popupActions ?? [];
    const option = options.find((o) => o.target.kind === 'operation' &&
        o.target.operationId === booking_rule_fixture_js_1.holdId &&
        o.label === 'Hold Equipment');
    strict_1.default.ok(option);
    const button = (0, popup_revision_js_1.popupCommand)([option], {
        option: (0, popup_revision_js_1.popupOptionId)(option),
        label: 'Reserve excavator',
        inputs: ['hold_when', 'hold_resource'].map((input) => ({
            binding: `${NS}:input.custom_visit_equipment_${input}`,
            source: 'entry',
        })),
    });
    const refused = (0, index_js_2.applyCustomizationPatches)(base, [
        ...f.chain,
        button,
        f.limit,
    ]);
    strict_1.default.equal(refused.status, 'refused');
    strict_1.default.match(refused.message, /The “Reserve excavator” button uses Hold Equipment\. Remove or re-place it after this change\./u);
});
(0, node_test_1.default)('the preview says when it can be booked, that Cancel always can, and that a booking made earlier stays', () => {
    strict_1.default.deepEqual((0, index_js_2.bookingStatesChangeSentences)(f.typed, limited), [
        'Equipment can be held, confirmed and moved only while a Visit is Contract. Cancel is always allowed.',
        'Equipment already booked stays booked if the Visit moves to another state: it can still be cancelled, and it can be confirmed or moved only while the Visit is Contract.',
    ]);
    const [open] = (0, booking_states_fixture_js_1.openAgain)(limited);
    strict_1.default.deepEqual((0, index_js_2.bookingStatesChangeSentences)(limited, (0, booking_states_fixture_js_1.applied)(base, [...f.chain, f.limit, open])), [
        'Equipment can be held, confirmed and moved in every state of a Visit again.',
    ]);
});
(0, node_test_1.default)('the refused hold names the states in which it may be booked', () => {
    const words = {
        unit: 'U-7',
        owner: 'Visit',
        role: 'Equipment',
        zone: null,
        pinnedDeadline: null,
        verb: 'hold',
    };
    strict_1.default.deepEqual((0, refusal_sentences_js_1.bookingRefusal)('booking.ownerStateNotAllowed', 'hold', { ...words, states: 'Order or Contract' }, 0), {
        sentence: 'Equipment can be booked only while this Visit is Order or Contract.',
        returnsToEntry: false,
    });
});
// ---- the screen form and the AI drafter draft the same member ----
function scripted(inputs) {
    let index = 0;
    return {
        modelId: 'scripted',
        next(request) {
            if ((0, drafting_kind_choice_js_1.choosesKinds)(request))
                return Promise.resolve((0, drafting_kind_choice_js_1.kindChoice)(inputs.slice(index)));
            const input = inputs[index++];
            return Promise.resolve({
                text: '',
                toolCalls: [{ id: 'call-1', input, name: ai_draft_js_1.DRAFT_CUSTOMIZATION_TOOL }],
            });
        },
    };
}
(0, node_test_1.default)('the screen form and the AI drafter draft the same limitBookingStates member (BS06)', async () => {
    const targets = (0, index_js_2.customizationTargets)(normalized(f.typed));
    strict_1.default.deepEqual(targets.bookingStates?.map((t) => [
        t.slotId,
        t.states.map((s) => s.label),
        t.current,
    ]), [[booking_states_fixture_js_1.SLOT, ['Quote', 'Order', 'Contract'], null]]);
    // "Equipment is booked only once the visit is under contract."
    const fromModel = await (0, index_js_2.draftPatchFromRequest)(scripted([
        {
            kind: 'limitBookingStates',
            bookingStates: { action: 'limit', slotId: booking_states_fixture_js_1.SLOT, states: ['Contract'] },
        },
    ]), 'Equipment is booked only once the visit is under contract.', targets);
    strict_1.default.equal(fromModel.status, 'parsed', JSON.stringify(fromModel).slice(0, 800));
    const drafted = [];
    const service = {
        draft(patch) {
            drafted.push(patch);
            return Promise.reject(new Error('stop after the draft'));
        },
        targets: () => Promise.resolve(targets),
    };
    // The form, as rendered on the overview, with Contract ticked.
    const overview = await (0, customize_screen_js_1.renderCustomizeScreen)({
        ...service,
        status: () => Promise.reject(new Error('no status')),
    }, 'http://local/?customize', null).catch((error) => ({ html: String(error) }));
    void overview;
    await (0, customize_screen_js_1.renderCustomizeScreen)(service, 'http://local/?customize', {
        action: 'draft',
        kind: 'limitBookingStates',
        slotId: booking_states_fixture_js_1.SLOT,
        bookingAction: 'limit',
        [`state:${(0, booking_states_fixture_js_1.STATE)('contract')}`]: 'on',
    }).catch(() => undefined);
    strict_1.default.deepEqual(drafted, [f.limit]);
    strict_1.default.deepEqual(fromModel.patch, f.limit);
});
// ---- T5 over the frozen design (C4): its pages have the most Tasks ----
(0, node_test_1.default)('every Task offered on the frozen design’s record pages before T5 is offered after', () => {
    // T5 evaluates only step 1, only when it runs on the page's own record and
    // reads back the page's type. Over the frozen design every such guard is
    // one the bare command already carried, and evaluates on a record image
    // (never "unsupported", which would withhold the Task); later steps, such as
    // a counter sale's reserve and ship, are never evaluated.
    const app = compiled.application;
    const d = JSON.parse(Buffer.from(app.normalizedDefinitionBytesBase64, 'base64').toString());
    const queries = new Map(d.queries.map((q) => [
        q.queryId,
        String(q.sourceEntity.targetId),
    ]));
    const ops = new Map(d.operations.map((o) => [o.operationId, o]));
    const guarded = [];
    const laterGuarded = [];
    for (const surface of d.surfaces) {
        const composition = surface.composition;
        if (surface.surfaceRole !== 'record' || !composition)
            continue;
        const entity = queries.get(surface.dataSource.targetId);
        for (const action of composition.actions) {
            const steps = action.steps;
            const [first, ...rest] = steps;
            if (!first)
                continue;
            const onRecord = first.bindings.some((b) => b.path.join() === 'recordId' &&
                b.value.source === 'record' &&
                b.value.field === 'recordId');
            const operation = ops.get(first.operation.targetId);
            const pre = operation.precondition;
            if (rest.some((s) => ops.get(s.operation.targetId).precondition
                .kind !== 'booleanPredicate'))
                laterGuarded.push(String(action.label));
            if (!onRecord ||
                queries.get(operation.readBack.targetId) !== entity ||
                (pre.kind === 'booleanPredicate' && pre.value === true))
                continue;
            guarded.push(String(action.label));
            const comparisons = [];
            const walk = (p) => {
                if (p.kind === 'fieldComparisonPredicate')
                    comparisons.push(p);
                for (const t of p.terms ?? [])
                    walk(t);
                if (p.term)
                    walk(p.term);
            };
            walk(pre);
            const image = Object.fromEntries(comparisons.map((c) => [
                String(c.field.targetId),
                (c.value.value ?? null),
            ]));
            strict_1.default.notEqual((0, semantic_operation_gateway_js_1.evaluateRegisteredOperationPrecondition)(pre, image).outcome, 'unsupported', String(action.label));
        }
    }
    // A Task whose later steps are guarded but whose first step is not (Ship,
    // Invoice, Bill, Record payment) is never withheld by T5.
    for (const label of ['Ship', 'Invoice', 'Bill', 'Record payment']) {
        strict_1.default.ok(laterGuarded.includes(label), label);
        strict_1.default.ok(!guarded.includes(label), label);
    }
    // Those T5 does evaluate are guarded by their first step's own record state,
    // as the bare command was (Place order, Post, Void, the counter sale's confirm).
    strict_1.default.ok(guarded.includes('Place order'));
});
// ---- fix round 1 ----
(0, node_test_1.default)('the form sentence says moved when the role has Change hours, as the preview does', () => {
    const [open] = (0, index_js_2.bookingStatesTargets)(f.typed);
    strict_1.default.equal(open.moves, true);
    strict_1.default.equal((0, index_js_2.bookingStatesSentence)(open), 'Equipment can be booked in every state of a Visit. Choose the states in which it may be held, confirmed and moved; Cancel is always allowed.');
    const [now] = (0, index_js_2.bookingStatesTargets)(limited);
    strict_1.default.equal((0, index_js_2.bookingStatesSentence)(now), (0, index_js_2.bookingStatesChangeSentences)(f.typed, limited)[0]);
    // Without Change hours the sentence does not promise moving.
    const unmovable = structuredClone(limited);
    op(unmovable, 'changeInterval').lifecycle = 'retired';
    const [still] = (0, index_js_2.bookingStatesTargets)(unmovable);
    strict_1.default.equal((0, index_js_2.bookingStatesSentence)(still), 'Equipment can be held and confirmed only while a Visit is Contract. Cancel is always allowed.');
});
(0, node_test_1.default)('set declared before the limit: the set root stays open and each member carries its own limit', () => {
    const s = (0, booking_set_fixture_js_1.setFixture)();
    const roles = [
        ...s.chain,
        s.calendar,
        s.crew,
        {
            ...booking_states_fixture_js_1.lifecycle,
            entity: resource_rows_fixture_js_1.DELIVERY,
        },
    ];
    const typed = (0, booking_states_fixture_js_1.applied)(s.base, roles);
    const [truck] = (0, index_js_2.draftBookingStates)((0, index_js_2.bookingStatesTargets)(typed), {
        kind: 'limitBookingStates',
        bookingStates: {
            action: 'limit',
            slotId: booking_set_fixture_js_1.TRUCK_SLOT,
            states: ['Contract'],
        },
    });
    const after = (0, booking_states_fixture_js_1.applied)(s.base, [...roles, truck]);
    const ops = after.operations;
    const ids = (0, index_js_2.bookingSetIds)(resource_rows_fixture_js_1.DELIVERY, 'crew');
    const root = ops.find((o) => o.operationId === ids.operationIds.hold);
    strict_1.default.equal(limitOf(root.precondition), null);
    const members = root.booking.memberOperations;
    const limits = members.map((id) => limitOf(ops.find((o) => o.operationId === id).precondition));
    strict_1.default.deepEqual(limits.map((l) => l?.states ?? null), [[`${NS}:state.custom_delivery_work_order_contract`], null]);
    // The same release, limit first and set after, carries the same limits.
    const limitFirst = (0, booking_states_fixture_js_1.applied)(s.base, [
        ...s.chain,
        s.calendar,
        { ...booking_states_fixture_js_1.lifecycle, entity: resource_rows_fixture_js_1.DELIVERY },
        truck,
        s.crew,
    ]);
    const memberLimits = (d) => d.operations
        .filter((o) => o.booking?.slotId === booking_set_fixture_js_1.TRUCK_SLOT)
        .map((o) => [o.operationId, limitOf(o.precondition)]);
    strict_1.default.deepEqual(memberLimits(after), memberLimits(limitFirst));
});
/** A view issued over the shipped release's own projections (no database). */
async function shippedView() {
    const app = compiled.application;
    const bytes = (hash) => JSON.parse(Buffer.from(app.artifacts.find((a) => a.contentHash === hash).canonicalBytesBase64, 'base64').toString('utf8'));
    const projection = (familyId) => {
        const reference = app.releaseManifest.projections.find((p) => p.familyId === familyId);
        const manifest = bytes(reference.artifactRoot);
        return { ...reference, payload: bytes(manifest.chunks[0].contentHash) };
    };
    const family = request_runtime_view_js_1.REQUEST_RUNTIME_PROJECTION_FAMILIES;
    const identity = Object.freeze({
        environmentId: 'c2000000-0000-4000-8000-000000000002',
        principalId: 'c3000000-0000-4000-8000-000000000003',
        tenantId: 'c1000000-0000-4000-8000-000000000001',
    });
    const definition = {
        environmentId: identity.environmentId,
        pointer: { fence: 1, pointerId: 'c7000000-0000-4000-8000-000000000007' },
        projections: Object.fromEntries(['agent', 'catalog', 'operation', 'query', 'surface'].map((key) => [key, projection(family[key])])),
        release: {
            contentHash: 'b'.repeat(64),
            releaseId: 'c8000000-0000-4000-8000-000000000008',
        },
        tenantId: identity.tenantId,
    };
    const entry = new request_runtime_view_js_1.AuthenticatedRequestRuntimeEntryAdapter(new request_context_js_1.AuthenticatedRequestEntryAdapter(async () => identity), { load: async () => definition }, {
        authorize: async () => ({
            decision: 'DENY',
            decisionVersion: request_runtime_view_js_1.CURRENT_POLICY_DECISION_VERSION,
            policyVersion: 'v',
        }),
        readCurrentVersion: async () => ({ policyVersion: 'v' }),
    });
    let issued;
    await entry.run({}, (value) => {
        issued = value;
    });
    return issued;
}
(0, node_test_1.default)('T5: a Task is withheld only when its first step provably fails on the record image', async () => {
    const view = await shippedView();
    const surfaces = view.projections.surface.payload.surfaces;
    const operations = (0, semantic_operation_gateway_js_2.parsePinnedOperationCatalog)(view.projections.operation.payload);
    // The shipped "Place order": step 1 runs on the page's own record, guarded
    // by that record's state.
    let found;
    for (const surface of surfaces)
        for (const action of surface.composition?.actions ?? [])
            if (action.label === 'Place order' && surface.surfaceRole === 'record')
                found ??= {
                    surface,
                    action,
                    pre: operations.find((o) => o.operationId === action.steps[0].operation.targetId).precondition,
                };
    strict_1.default.ok(found, 'the shipped Place order Task');
    const comparisons = [];
    const walk = (p) => {
        if (p.kind === 'fieldComparisonPredicate')
            comparisons.push(p);
        for (const t of p.terms ?? [])
            walk(t);
        if (p.term)
            walk(p.term);
    };
    walk(found.pre);
    strict_1.default.ok(comparisons.length > 0);
    const image = (value) => ({
        recordId: 'r-1',
        values: Object.fromEntries(comparisons.map((c) => [String(c.field.targetId), value(c)])),
    });
    const holds = (record) => (0, surface_composition_js_1.firstStepGuardHolds)(view, found.surface, record, found.action);
    // Holds on the record: offered.
    strict_1.default.equal(holds(image((c) => c.value.value ?? null)), true, 'offered while it holds');
    // Provably fails (another state): withheld.
    strict_1.default.equal(holds(image(() => 'northstar.app:state.not_this_one')), false, 'withheld while it provably fails');
    // The state is absent from the page image: unevaluable, so offered (fail open).
    strict_1.default.equal(holds({ values: {} }), true, 'absent value withholds the Task');
    strict_1.default.equal(holds(image(() => null)), true, 'a null value withholds the Task');
});
