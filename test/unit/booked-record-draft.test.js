"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * RENTAL-FORMS-1: the two signed-in Builder forms (a record type with a
 * booked period, and a price rule on a record type the owner built) as pure
 * drafting: what each writes, the refusals in words, the AI drafter's same
 * bytes, and the rebuild the staff worker admits a saved change by.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_fs_1 = require("node:fs");
const node_path_1 = require("node:path");
const node_test_1 = __importDefault(require("node:test"));
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
const unbound_permission_acknowledgement_js_1 = require("../../apps/web/scripts/unbound-permission-acknowledgement.js");
const staff_design_screen_js_1 = require("../../apps/web/src/staff-design-screen.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const charge_stages_js_1 = require("../../packages/canonical-model/src/charge-stages.js");
const locked_stages_js_1 = require("../../packages/canonical-model/src/locked-stages.js");
const document_posting_engines_js_1 = require("../../packages/canonical-model/src/document-posting-engines.js");
const render_js_1 = require("../../packages/customization/src/render.js");
const booking_states_js_1 = require("../../packages/customization/src/booking-states.js");
const signed_terms_js_1 = require("../../packages/customization/src/signed-terms.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const NS = 'northstar.app:';
const ORDERS = NS + 'entity.custom_service_visits';
const ROOMS = NS + 'entity.custom_rooms';
const NOTE = NS + 'entity.custom_visit_invoice';
const PARTY = NS + 'entity.party';
const RENTAL_FORMS_DIGEST = '1134fa0518a16bcfc7b77508d050433407290ef813342cddd01be49f7251695c';
const base = JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8'));
const booked = {
    label: 'Service visits',
    customer: { target: PARTY, label: 'Customer' },
    booked: { newLabel: 'Rooms' },
};
/** As the service stores it: recorded IDs and pinned postings. */
const stored = (authored, change) => {
    const recorded = (0, index_js_2.preparePatchForRecording)(change);
    const result = (0, index_js_2.applyCustomizationPatches)(authored, [recorded], undefined, true);
    strict_1.default.ok(result.status === 'applied', JSON.stringify(result).slice(0, 800));
    const pinned = (0, index_js_2.pinCompiledPostings)(recorded, (0, index_js_1.normalizeApplicationPackage)(result.authored));
    strict_1.default.ok(pinned);
    return { patch: pinned, authored: result.authored };
};
const first = stored(base, (0, index_js_2.draftBookedRecord)(base, booked));
const rule = (over = {}) => ({
    record: ORDERS,
    name: 'Daily rate',
    unit: 'day',
    schedule: 'end',
    currency: 'CAD',
    customer: NS + 'relation.custom_service_visits_customer',
    currencyField: NS + 'field.custom_service_visits_currency',
    start: NS + 'field.custom_service_visits_starts_at',
    end: NS + 'field.custom_service_visits_ends_at',
    zone: 'America/Edmonton',
    slot: NS + 'slot.custom_service_visits_rooms',
    early: 'actualEnd',
    invoice: { newLabel: 'Visit invoice', prefix: 'VI' },
    ...over,
});
const second = stored(first.authored, (0, index_js_2.draftPriceRule)(first.authored, rule()));
const fee = (over = {}) => rule({
    name: 'Cleaning fee',
    unit: 'atEnd',
    invoice: { target: NOTE },
    ...over,
});
const third = stored(second.authored, (0, index_js_2.draftPriceRule)(second.authored, fee()));
const members = (patch) => patch.patches;
const kinds = (patch) => members(patch).map((m) => m.kind);
(0, node_test_1.default)('a booked record is ordinary members: two record types, a customer, two dates and one tracked booking', () => {
    strict_1.default.deepEqual(kinds(first.patch), [
        'addRecordType',
        'addRecordType',
        'addLink',
        'addDateTimeField',
        'addDateTimeField',
        'declareBookableResource',
        'declareBookingSlot',
    ]);
    const sentences = (0, index_js_2.bookedRecordSentences)(base, booked).join(' ');
    strict_1.default.match(sentences, /Create Service visits\./u);
    strict_1.default.match(sentences, /does not set a price/u);
});
(0, node_test_1.default)('an existing record type can be booked by a second one', () => {
    const again = (0, index_js_2.preparePatchForRecording)((0, index_js_2.draftBookedRecord)(first.authored, {
        label: 'Inspections',
        customer: { target: PARTY, label: 'Customer' },
        booked: { target: ROOMS },
    }));
    strict_1.default.deepEqual(kinds(again), [
        'addRecordType',
        'addLink',
        'addDateTimeField',
        'addDateTimeField',
        'declareBookingSlot',
    ]);
    // The first change made it bookable: the whole chain applies.
    strict_1.default.equal((0, index_js_2.applyCustomizationPatches)(base, [first.patch, again], undefined, true)
        .status, 'applied');
    strict_1.default.ok((0, index_js_2.matchesBookedRecord)(first.authored, again));
});
(0, node_test_1.default)('a price rule adds its plan and its named binding, and a new invoice only when asked', () => {
    strict_1.default.deepEqual(kinds(second.patch).slice(-2), [
        'addRatePlanVersion',
        'bindRatePlan',
    ]);
    strict_1.default.equal(members(second.patch).length, 8);
    strict_1.default.deepEqual(kinds(third.patch), ['addRatePlanVersion', 'bindRatePlan']);
    const target = (0, index_js_2.priceRuleTargets)(third.authored, new Set([ORDERS, PARTY, ROOMS, NOTE]));
    strict_1.default.equal(target.length, 1);
    strict_1.default.deepEqual(target[0].rules, ['Cleaning fee', 'Daily rate']);
    strict_1.default.deepEqual(target[0].invoices.map((i) => i.target), [NOTE]);
});
(0, node_test_1.default)('a record type, customer or invoice the person cannot read is not offered', () => {
    strict_1.default.deepEqual((0, index_js_2.priceRuleTargets)(third.authored, new Set([PARTY])), []);
    strict_1.default.deepEqual((0, index_js_2.priceRuleTargets)(third.authored, new Set([ORDERS])), []);
});
(0, node_test_1.default)('every price unit and schedule becomes a valid plan with one price, and the unit reads back', () => {
    for (const [unit, schedule] of [
        ...index_js_2.PRICE_UNITS.map((unit) => [unit, 'end']),
        // One price has no cheapest combination to reach (BILL-AT-CAP-1).
        // Time has bills of its own to go with (FEE-AT-28-1).
        ...index_js_2.PRICE_SCHEDULES.filter((s) => s !== 'days28Reached' && s !== 'withTime').map((schedule) => ['day', schedule]),
        ['atStart', 'withTime'],
    ]) {
        const choice = rule({ unit, schedule });
        const drafted = stored(first.authored, (0, index_js_2.draftPriceRule)(first.authored, choice));
        strict_1.default.ok((0, index_js_2.matchesPriceRule)(first.authored, drafted.patch), unit);
        strict_1.default.equal((0, index_js_2.planPriceUnit)((0, index_js_2.pricePlan)(choice)), unit, 'the unit shown beside the amount is the unit the plan charges');
    }
});
(0, node_test_1.default)('the preview says what is charged, for which time and when, and that it sets no price', () => {
    const words = (0, index_js_2.priceRuleSentences)(first.authored, rule()).join('\n');
    strict_1.default.match(words, /one CAD price per day on each of the Service visits/u);
    strict_1.default.match(words, /each hand-over to its return of Rooms/u);
    strict_1.default.match(words, /charge only until it is returned/u);
    strict_1.default.match(words, /This sets no price\. .* on one of the records\.$/u);
    strict_1.default.match((0, index_js_2.priceRuleSentences)(first.authored, rule({ early: 'agreedEnd' })).join('\n'), /charge until the agreed end/u);
});
(0, node_test_1.default)('refusals are the engine’s own words', () => {
    const refused = (over) => {
        try {
            (0, index_js_2.draftPriceRule)(second.authored, fee(over));
        }
        catch (error) {
            return error.message;
        }
        return 'drafted';
    };
    strict_1.default.match(refused({ name: 'Weekly rate', unit: 'week' }), /Service visits's time is already billed by rate plan Daily rate; a second time charge would bill the same days twice/u);
    strict_1.default.match(refused({ name: 'daily rate' }), /exists already/u);
    strict_1.default.match(refused({ name: 'A name far too long for one rule' }), /at most 23 letters/u);
    strict_1.default.match(refused({ currency: 'USD' }), /one invoice in one currency; its other binding charges in CAD/u);
    strict_1.default.match(refused({ zone: 'Edmonton' }), /full name/u);
    strict_1.default.match(refused({ end: NS + 'field.custom_service_visits_starts_at' }), /different start and end/u);
    strict_1.default.match(refused({ slot: NS + 'slot.custom_service_visits_other' }), /tracked booking role/u);
    strict_1.default.throws(() => (0, index_js_2.draftPriceRule)(first.authored, rule({ invoice: { newLabel: 'Visit invoice', prefix: 'vi' } })), /number prefix/u);
    strict_1.default.throws(() => (0, index_js_2.draftBookedRecord)(first.authored, booked), /already|exists/iu);
});
(0, node_test_1.default)('the staff worker’s rebuild admits what the forms produce and nothing else', () => {
    strict_1.default.ok((0, index_js_2.matchesBookedRecord)(base, first.patch));
    strict_1.default.ok((0, index_js_2.matchesPriceRule)(first.authored, second.patch));
    strict_1.default.ok((0, index_js_2.matchesPriceRule)(second.authored, third.patch));
    const edited = (patch, change) => {
        const copy = structuredClone(patch);
        change(copy.patches);
        return copy;
    };
    const cases = [
        [
            'a member the form never adds',
            first.authored,
            edited(second.patch, (set) => set.unshift({
                kind: 'addField',
                entity: PARTY,
                field: { label: 'Extra', type: 'text' },
                screens: 'record',
            })),
        ],
        [
            'a second price component',
            second.authored,
            edited(third.patch, (set) => {
                const plan = set[0].ratePlan;
                plan.components.push({ ...plan.components[0], id: 'more' });
            }),
        ],
        [
            'an invoice posted to another role',
            first.authored,
            edited(second.patch, (set) => {
                const posting = set.find((m) => m.kind === 'declareOpenItemPosting');
                posting.defaultRoleId = 'northstar.ledger:role.expense';
                posting.allowedRoleIds = ['northstar.ledger:role.expense'];
            }),
        ],
        [
            'permission IDs of another record type',
            second.authored,
            edited(third.patch, (set) => {
                set[1].ids.termsPermissionId =
                    NS + 'permission.custom_service_visits_update';
            }),
        ],
    ];
    for (const [name, authored, change] of cases)
        strict_1.default.equal((0, index_js_2.matchesPriceRule)(authored, change), false, name);
    strict_1.default.equal((0, index_js_2.matchesBookedRecord)(base, edited(first.patch, (set) => {
        set[0].companyOwnership = 'tenantShared';
    })), false);
    // These parse, so only the rebuild can refuse them.
    for (const [name, change] of [
        [
            'an agreed start that may be left blank',
            (set) => {
                set.find((m) => m.kind === 'addDateTimeField').required = false;
            },
        ],
        [
            'a second link the form never adds',
            (set) => {
                const at = set.findIndex((m) => m.kind === 'addLink');
                set.splice(at + 1, 0, { ...set[at], label: 'Other party' });
            },
        ],
    ]) {
        const altered = edited(first.patch, change);
        strict_1.default.equal((0, index_js_2.parseCustomizationPatch)(altered).status, 'parsed', name);
        strict_1.default.equal((0, index_js_2.matchesBookedRecord)(base, altered), false, `a booked record the form never makes was admitted: ${name}`);
    }
    // The form offers only a record type the owner built; a built-in one that
    // drafts and applies all the same is refused by the worker too.
    const builtIn = (0, index_js_2.preparePatchForRecording)((0, index_js_2.draftBookedRecord)(base, {
        ...booked,
        booked: { target: NS + 'entity.item' },
    }));
    strict_1.default.equal((0, index_js_2.matchesBookedRecord)(base, builtIn), false, 'a built-in record type was admitted as booked');
    strict_1.default.equal((0, index_js_2.matchesPriceRule)(base, first.patch), false);
    strict_1.default.equal((0, index_js_2.matchesBookedRecord)(first.authored, second.patch), false);
});
(0, node_test_1.default)('the posted controls round-trip, and a form with any other control is refused', () => {
    for (const choice of [
        { kind: 'bookedRecord', ...booked },
        { kind: 'priceRule', ...rule() },
        { kind: 'priceRule', ...fee({ early: 'agreedEnd' }) },
    ]) {
        const form = {
            previewBase: 'a'.repeat(64),
            ...Object.fromEntries((0, staff_design_screen_js_1.staffDesignControls)(choice)),
        };
        strict_1.default.deepEqual((0, staff_design_screen_js_1.staffDesignChoice)(form), choice);
        strict_1.default.equal((0, staff_design_screen_js_1.staffDesignChoice)({ ...form, previewType: 'text' }), null);
        strict_1.default.equal((0, staff_design_screen_js_1.staffDesignChoice)({ ...form, previewLabel: ' ' }), null);
    }
});
// ------------------------------------ BOOKED-STAGES-1: stock, stages, amounts
const full = {
    ...booked,
    stock: { itemLink: 'Stock item', homeLink: 'Kept at', outLink: 'Out at' },
    stages: true,
    amounts: ['Agreed price', 'Fee', 'Deposit'],
};
const staged = stored(base, (0, index_js_2.draftBookedRecord)(base, full));
(0, node_test_1.default)('a design without the new boxes is the same members as before, and an empty stages part is never written', () => {
    strict_1.default.deepEqual(kinds((0, index_js_2.draftBookedRecord)(base, booked)), kinds(first.patch));
    strict_1.default.deepEqual((0, index_js_2.preparePatchForRecording)((0, index_js_2.draftBookedRecord)(base, { ...booked, amounts: [] })), (0, index_js_2.preparePatchForRecording)((0, index_js_2.draftBookedRecord)(base, booked)));
    // The bytes RENTAL-FORMS-1 wrote for this design, before this packet.
    strict_1.default.equal((0, node_crypto_1.createHash)('sha256')
        .update((0, index_js_1.canonicalize)((0, index_js_2.preparePatchForRecording)((0, index_js_2.draftBookedRecord)(base, booked))))
        .digest('hex'), RENTAL_FORMS_DIGEST);
});
(0, node_test_1.default)('one design carries stock, stages, an approval, the booking limit and amounts, in ordinary members', () => {
    strict_1.default.deepEqual(kinds(staged.patch), [
        'addRecordType',
        'addLink',
        'addLink',
        'addLink',
        'addRecordType',
        'addLink',
        'addDateTimeField',
        'addDateTimeField',
        'declareBookableResource',
        'declareBookingSlot',
        'addBookingSlotTasks',
        'declareLifecycle',
        'requireApproval',
        'limitBookingStates',
    ]);
    const operations = staged.authored.operations;
    const limited = operations.filter((o) => o.booking?.bindingVersion ===
        'booking.commitment/v1' &&
        o.booking.ownerEntity === ORDERS &&
        JSON.stringify(o.precondition ?? null).includes('_contracted'));
    strict_1.default.deepEqual(limited.map((o) => o.booking.operation).sort(), [
        'changeInterval',
        'confirm',
        'hold',
    ]);
    const hold = limited.find((o) => o.booking.operation === 'hold');
    strict_1.default.equal(hold.booking.releaseOutsideStates, true);
    const words = (0, index_js_2.bookedRecordSentences)(base, full).join('\n');
    strict_1.default.match(words, /only while the record is Contracted/u);
    strict_1.default.match(words, /can be edited only while it is a Quote\. .* press Revise/u);
    strict_1.default.doesNotMatch(words, /can still be edited/u);
    strict_1.default.match(words, /To change a contracted one, press Change the contract: .* refused while Rooms is held, confirmed or out\./u);
    strict_1.default.match(words, /while time is not billed yet or a deposit is still held/u);
    // A price is published only where the record can be edited.
    strict_1.default.match((0, index_js_2.priceRuleSentences)(staged.authored, rule()).join('\n'), /publish the price on one of the records that is still “Quote”; in its other stages no price can be published from it\./u);
    strict_1.default.match(words, /Hand over moves one from the first place/u);
    // BATCH-258 (LOT-SERIAL-2): the form draws the Name as the unit's number.
    strict_1.default.match(words, /followed by lot or serial number moves under the Name of the Rooms/u);
    strict_1.default.match(words, /Agreed price, Fee, Deposit/u);
    strict_1.default.doesNotMatch(words, /does not move stock/u);
});
const generateOf = (d) => d.operations.filter((o) => (0, charge_stages_js_1.isGenerateCharges)(o));
(0, node_test_1.default)('review B2: charges are generated only where the unit is booked, and once it is closed', () => {
    const billed = stored(staged.authored, (0, index_js_2.draftPriceRule)(staged.authored, rule()));
    const [generate, ...others] = generateOf(billed.authored);
    strict_1.default.ok(generate && !others.length);
    strict_1.default.deepEqual((0, charge_stages_js_1.chargeStagesOf)(generate.precondition)?.states.map((s) => s.split('service_visits_')[1]), ['contracted', 'closed'], 'charges can be generated in other stages');
    // An older program would ignore the limit, so it refuses the release, also
    // when no stage is locked.
    const unlocked = structuredClone((0, index_js_1.normalizeApplicationPackage)(billed.authored));
    for (const machine of unlocked.stateMachines)
        for (const state of machine.states)
            delete state.editing;
    strict_1.default.ok((0, document_posting_engines_js_1.postingOperationReaderFloors)(unlocked).includes(locked_stages_js_1.LOCKED_STAGE_OPERATION_READER), 'an older program would charge in every stage');
    const said = /“Generate charges” works only while a Service visits is “Contracted” or “Closed”; while it is “Quote” or “Approved” or “Cancelled” it is refused\./u;
    strict_1.default.match((0, index_js_2.priceRuleSentences)(staged.authored, rule()).join('\n'), said, 'the author is not told');
    strict_1.default.match((0, render_js_1.renderReleaseDiff)({
        diff: { changes: [] },
        from: (0, index_js_1.normalizeApplicationPackage)(staged.authored),
        to: (0, index_js_1.normalizeApplicationPackage)(billed.authored),
        storage: [],
    }).text, said, 'the approver is not told');
    // The staff worker refuses the same rule with the limit left out, or
    // with another stage in it.
    strict_1.default.ok((0, index_js_2.matchesPriceRule)(staged.authored, billed.patch));
    for (const change of [
        (m) => delete m.stages,
        (m) => m.stages.states.pop(),
    ]) {
        const open = structuredClone(billed.patch);
        change(members(open).at(-1));
        strict_1.default.ok(!(0, index_js_2.matchesPriceRule)(staged.authored, open), 'a rule without the limit is admitted');
    }
    // A second rule joins the one Generate and leaves its limit.
    const joined = stored(billed.authored, (0, index_js_2.draftPriceRule)(billed.authored, fee()));
    strict_1.default.deepEqual(generateOf(joined.authored)[0]?.precondition, generate.precondition);
    strict_1.default.equal(generateOf(joined.authored).length, 1);
});
(0, node_test_1.default)('a booking limit set after a price rule says that the charges do not follow it', () => {
    const [limit, lifecycle] = ['limitBookingStates', 'declareLifecycle'].map((kind) => members(staged.patch).find((m) => m.kind === kind));
    const limited = (0, index_js_2.applyCustomizationPatches)(second.authored, [{ kind: 'changeSet', patches: [lifecycle, limit] }], undefined, true);
    strict_1.default.ok(limited.status === 'applied', JSON.stringify(limited));
    const said = (from, to) => (0, booking_states_js_1.bookingStatesChangeSentences)(from, to).join('\n');
    strict_1.default.match(said(second.authored, limited.authored), /“Generate charges” keeps working in every stage until a price rule is drafted again\./u);
    // A new price rule brings the limit; then there is nothing to say.
    const again = stored(limited.authored, (0, index_js_2.draftPriceRule)(limited.authored, fee()));
    strict_1.default.equal((0, charge_stages_js_1.chargeStagesOf)(generateOf(again.authored)[0].precondition)?.states.length, 2);
    strict_1.default.doesNotMatch(said(second.authored, again.authored), /until a price rule is drafted again/u);
    strict_1.default.doesNotMatch(said(base, staged.authored), /Generate charges/u);
});
(0, node_test_1.default)('without stages a price rule limits nothing and keeps its bytes', () => {
    const [generate] = generateOf(second.authored);
    strict_1.default.ok(generate && !('precondition' in generate), 'a rule on a record without stages is limited');
    strict_1.default.equal((0, charge_stages_js_1.declaresChargeStages)(second.authored), false);
    strict_1.default.ok(!('stages' in members(second.patch).at(-1)));
    strict_1.default.doesNotMatch((0, index_js_2.priceRuleSentences)(first.authored, rule()).join('\n'), /works only while/u);
});
(0, node_test_1.default)('each choice stands alone and in every combination, and is admitted by the rebuild', () => {
    for (const stock of [undefined, full.stock])
        for (const stages of [undefined, true])
            for (const amounts of [undefined, ['Deposit']]) {
                const choice = {
                    ...booked,
                    ...(stock && { stock }),
                    ...(stages && { stages }),
                    ...(amounts && { amounts }),
                };
                const { patch } = stored(base, (0, index_js_2.draftBookedRecord)(base, choice));
                strict_1.default.ok((0, index_js_2.matchesBookedRecord)(base, patch), JSON.stringify(choice));
            }
    // Stages and amounts also go on a record type made bookable earlier.
    const again = (0, index_js_2.preparePatchForRecording)((0, index_js_2.draftBookedRecord)(first.authored, {
        label: 'Inspections',
        customer: { target: PARTY, label: 'Customer' },
        booked: { target: ROOMS },
        stages: true,
        amounts: ['Fee'],
    }));
    strict_1.default.equal((0, index_js_2.applyCustomizationPatches)(base, [first.patch, again], undefined, true)
        .status, 'applied');
    strict_1.default.ok((0, index_js_2.matchesBookedRecord)(first.authored, again));
});
(0, node_test_1.default)('the rebuild refuses a design whose stages, approval, limit, stock or amounts were changed', () => {
    strict_1.default.ok((0, index_js_2.matchesBookedRecord)(base, staged.patch));
    const changed = (kind, change) => {
        const copy = structuredClone(staged.patch);
        change(copy.patches.find((m) => m.kind === kind), copy.patches);
        return (0, index_js_2.matchesBookedRecord)(base, copy);
    };
    const drop = (member, set) => set.splice(set.indexOf(member), 1);
    strict_1.default.equal(changed('declareLifecycle', (m) => {
        m.transitions.push({
            label: 'Skip',
            from: 'Quote',
            to: 'Contracted',
        });
    }), false, 'a changed stage list is not admitted');
    strict_1.default.equal(changed('requireApproval', drop), false, 'no approval');
    strict_1.default.equal(changed('requireApproval', (m) => {
        m.approver = { kind: 'role', roleKey: 'nobody-made-this' };
    }), false, 'an approver this design cannot name');
    strict_1.default.equal(changed('requireApproval', (m) => {
        m.action = 'Close';
    }), false, 'an approval of another action');
    strict_1.default.equal(changed('limitBookingStates', drop), false, 'no booking limit');
    strict_1.default.equal(changed('addBookingSlotTasks', drop), false, 'no stock');
    strict_1.default.equal(changed('addRecordType', (_, set) => {
        const owner = set.filter((m) => m.kind === 'addRecordType')[1];
        owner.fields.at(-1).currency = {
            kind: 'fixed',
            code: 'USD',
        };
    }), false, 'an amount in another currency');
});
(0, node_test_1.default)('the new choices are refused in words', () => {
    const refused = (authored, over, from = full) => {
        try {
            (0, index_js_2.draftBookedRecord)(authored, { ...from, ...over });
        }
        catch (error) {
            return error.message;
        }
        return 'drafted';
    };
    const other = { label: 'Inspections', booked: { target: ROOMS } };
    strict_1.default.match(refused(first.authored, other), /only with a new record type/u);
    strict_1.default.match(refused(staged.authored, other, booked), /already moves stock/u);
    strict_1.default.match(refused(base, {
        stock: { itemLink: 'Stock item', homeLink: 'Depot', outLink: 'Depot' },
    }), /already has a link with that name/u);
    strict_1.default.match(refused(base, { amounts: ['a', 'b', 'c', 'd'] }), /at most 3/u);
    strict_1.default.match(refused(base, { amounts: ['Currency'] }), /name|label|distinct/iu);
});
(0, node_test_1.default)('who approves the quote is the owner’s choice, and by default never the person who asks', () => {
    const approvalOf = (choice) => members((0, index_js_2.draftBookedRecord)(base, choice)).find((m) => m.kind === 'requireApproval');
    const plain = {
        kind: 'requireApproval',
        entity: ORDERS,
        action: 'Approve',
    };
    const approver = { kind: 'role', roleKey: 'admin' };
    const words = (choice) => (0, index_js_2.bookedRecordSentences)(base, choice).join('\n');
    for (const [approval, member, says] of [
        [undefined, plain, /asked for by one person and given by another/u],
        [
            { roleKey: 'admin' },
            { ...plain, approver },
            /given by somebody in the staff role “Admin”\. The person who asks cannot give it\..*unless the owner is the only person who may approve/u,
        ],
        [
            { requesterMayDecide: true },
            { ...plain, requesterMayDecide: true },
            /The person who asks may give it to themself, so no second person/u,
        ],
        [
            { roleKey: 'admin', requesterMayDecide: true },
            { ...plain, approver, requesterMayDecide: true },
            /may give it to themself, if they hold that role/u,
        ],
    ]) {
        const choice = {
            ...full,
            ...(approval && { approval }),
        };
        strict_1.default.deepEqual(approvalOf(choice), member);
        strict_1.default.match(words(choice), says);
        // The staff worker rebuilds the same choice and admits it.
        const { patch } = stored(base, (0, index_js_2.draftBookedRecord)(base, choice));
        strict_1.default.ok((0, index_js_2.matchesBookedRecord)(base, patch));
        const form = {
            previewBase: 'a'.repeat(64),
            ...Object.fromEntries((0, staff_design_screen_js_1.staffDesignControls)({ kind: 'bookedRecord', ...choice })),
        };
        strict_1.default.deepEqual((0, staff_design_screen_js_1.staffDesignChoice)(form), {
            kind: 'bookedRecord',
            ...choice,
        });
        strict_1.default.equal((0, staff_design_screen_js_1.staffDesignChoice)({ ...form, designAsker: 'maybe' }), null);
    }
    // A role that lists its permissions cannot hold those of a new type: the
    // compiler would refuse the design, so it is not offered or drafted.
    strict_1.default.deepEqual((0, index_js_2.bookedApproverRoles)(base), [
        { roleKey: 'admin', label: 'Admin' },
    ]);
    for (const roleKey of ['mechanic-driver', 'another'])
        strict_1.default.throws(() => (0, index_js_2.draftBookedRecord)(base, { ...full, approval: { roleKey } }), /Choose a listed staff role.*“Approval of a move”/u);
    strict_1.default.throws(() => (0, index_js_2.draftBookedRecord)(base, {
        ...booked,
        approval: { requesterMayDecide: true },
    }), /part of the stages/u);
});
(0, node_test_1.default)('the new controls round-trip, and a form drawn before them still reads', () => {
    const choice = { kind: 'bookedRecord', ...full };
    const form = {
        previewBase: 'a'.repeat(64),
        ...Object.fromEntries((0, staff_design_screen_js_1.staffDesignControls)(choice)),
    };
    strict_1.default.deepEqual((0, staff_design_screen_js_1.staffDesignChoice)(form), choice);
    strict_1.default.equal((0, staff_design_screen_js_1.staffDesignChoice)({ ...form, designStages: 'maybe' }), null);
    strict_1.default.equal((0, staff_design_screen_js_1.staffDesignChoice)({ ...form, designStock: 'maybe' }), null);
    strict_1.default.equal((0, staff_design_screen_js_1.staffDesignChoice)({ ...form, designAmount4: 'More' }), null);
});
// ------------------------------------------------ the contract to sign
const signed = {
    ...full,
    contract: {
        title: 'Service agreement',
        text: 'We provide what is named here.\nIt stays ours.',
        fields: ['Name', 'Currency', 'Starts at', 'Ends at', 'Agreed price'],
        number: 'Name',
        signsAs: 'Customer',
        slotName: 'Customer signature',
        consentTitle: 'Service agreement consent',
        consentText: 'I agree to the terms of this service agreement.',
        action: 'Contract',
    },
};
const agreement = stored(base, (0, index_js_2.draftBookedRecord)(base, signed, 3));
const named = stored(base, (0, index_js_2.draftBookedRecord)(base, { ...signed, approval: { roleKey: 'admin' } }, 3));
(0, node_test_1.default)('a contract joins the same change: the customer signs it, and Contract waits', () => {
    strict_1.default.deepEqual(kinds(agreement.patch), [
        ...kinds(staged.patch),
        'addDocumentTemplateRevision',
        'addDocumentField',
        'declareCustomerLink',
        'guardMove',
    ]);
    const guard = members(agreement.patch).at(-1);
    strict_1.default.equal(guard.action, 'Contract');
    const customer = members(agreement.patch).find((m) => m.kind === 'addLink' && m.entity === ORDERS);
    strict_1.default.equal(customer.recipientScope, 'tenantShared');
    // What was approved cannot be edited: only a Quote can.
    const update = agreement.authored.operations.find((o) => o.operationId === `${NS}operation.custom_service_visits_update`);
    strict_1.default.deepEqual(JSON.stringify(update.precondition).match(/state\.[a-z_]+/gu), ['state.custom_service_visits_quote']);
    const words = (0, index_js_2.bookedRecordSentences)(base, signed).join('\n');
    strict_1.default.match(words, /Once Contract is done, the fields .* no longer be/u);
    strict_1.default.doesNotMatch(words, /can still be edited/u);
    strict_1.default.match(words, /Service agreement can be made and sent only while the record is Approved\./u);
    strict_1.default.match(words, /not compared with the published prices/u);
    // The approver reads the same from the compiled change.
    const told = (0, signed_terms_js_1.editLimitChanges)(base, agreement.authored);
    strict_1.default.deepEqual(told, [
        'Service visits cannot be edited while it is “Approved”, “Contracted”, “Closed” or “Cancelled”. To edit it again a person takes it back: “Revise” from “Approved” to “Quote”, “Change the contract” from “Contracted” to “Quote”.',
        'The document for “Customer signature” can be made and sent only while Service visits is “Approved”.',
    ]);
});
(0, node_test_1.default)('the whole design, with stock, stages, a named approver, amounts and contract, compiles in one change set', async () => {
    const path = (0, node_path_1.resolve)('apps/web/release/app.authored.json');
    const compiled = await (0, index_js_2.compileInSandbox)({
        acknowledgement: (0, unbound_permission_acknowledgement_js_1.readUnboundPermissionAcknowledgementFor)(path, 'northstar.app:package.application'),
        base,
        chain: [named.patch],
        tip: (0, index_js_2.serializeRelease)((0, composed_application_runtime_js_1.parseCompiledApplication)((0, compiled_release_files_js_1.readCompiledRelease)((0, node_path_1.resolve)('apps/web/release/app.compiled'))).application),
    });
    strict_1.default.equal(compiled.status, 'compiled', JSON.stringify(compiled).slice(0, 800));
});
(0, node_test_1.default)('a contract is admitted only as drafted, and needs its stages and a consent revision', () => {
    strict_1.default.ok((0, index_js_2.matchesBookedRecord)(base, agreement.patch));
    const changed = (kind, change) => {
        const copy = structuredClone(agreement.patch);
        change(copy.patches.find((m) => m.kind === kind), copy.patches);
        return (0, index_js_2.matchesBookedRecord)(base, copy);
    };
    strict_1.default.equal(changed('guardMove', (m, set) => set.splice(set.indexOf(m), 1)), false, 'a contract nobody has to sign');
    strict_1.default.equal(changed('guardMove', (m) => {
        m.action = 'Close';
    }), false, 'another action waits');
    strict_1.default.equal(changed('declareCustomerLink', (m) => {
        m.maximumLifetimeHours = 24;
    }), false, 'a longer invitation');
    strict_1.default.equal(changed('addDocumentField', (m) => {
        m.consent.text = ` ${String(m.consent.text)}`;
    }), false, 'consent words the form cannot write');
    strict_1.default.equal(changed('addDocumentField', (m) => {
        m.consent.consentId = `${NS}consent.custom_other_words`;
    }), false, 'words kept under another consent');
    strict_1.default.match((0, index_js_2.bookedConsentId)(base, signed), /:consent\.custom_custom_service_visits_/u);
    strict_1.default.equal((0, index_js_2.bookedConsentId)(base, full), null);
    strict_1.default.throws(() => (0, index_js_2.draftBookedRecord)(base, signed), /consent revision/u);
    strict_1.default.throws(() => (0, index_js_2.draftBookedRecord)(base, { ...booked, contract: signed.contract }, 1), /needs the stages/u);
});
(0, node_test_1.default)('the contract controls round-trip, with line breaks as a browser posts them', () => {
    const choice = { kind: 'bookedRecord', ...signed };
    const form = {
        previewBase: 'a'.repeat(64),
        ...Object.fromEntries((0, staff_design_screen_js_1.staffDesignControls)(choice)),
    };
    strict_1.default.deepEqual((0, staff_design_screen_js_1.staffDesignChoice)(form), choice);
    const posted = Object.fromEntries(Object.entries(form).map(([k, v]) => [k, v.replaceAll('\n', '\r\n')]));
    strict_1.default.deepEqual((0, staff_design_screen_js_1.staffDesignChoice)(posted), choice);
    strict_1.default.equal((0, staff_design_screen_js_1.staffDesignChoice)({ ...form, designContract: 'no' }), null);
});
// ------------------------------------------------------- the AI drafter
function scripted(input) {
    const answers = [
        {
            name: index_js_2.CHOOSE_CUSTOMIZATION_KINDS_TOOL,
            input: {
                kinds: [...new Set((0, index_js_2.drafterKindsOf)(input))].filter((kind) => kind !== 'changeSet'),
            },
        },
        { name: index_js_2.DRAFT_CUSTOMIZATION_TOOL, input },
    ];
    let index = 0;
    return {
        modelId: 'rental-forms-scripted',
        next(request) {
            const answer = answers[index++];
            // A third question means the drafter refused the change: say why.
            if (!answer)
                throw new Error(JSON.stringify(request.conversation.at(-1)));
            return Promise.resolve({
                text: '',
                toolCalls: [{ id: `c${String(index)}`, ...answer }],
            });
        },
    };
}
/** What a model writes for a member: no hidden key, no assigned version. */
const asDrafted = (member) => {
    const shown = { ...member };
    delete shown.companyAccessIndex;
    if (member.kind === 'bindRatePlan') {
        delete shown.schemaVersion;
        // Worked out from the record's booking limit, never typed.
        delete shown.stages;
    }
    return shown;
};
/** Both as they are stored: the hidden key and the IDs assigned on Save. */
const asRecorded = (change) => (0, index_js_2.preparePatchForRecording)(change);
const drafted = async (authored, patches) => {
    const result = await (0, index_js_2.draftPatchFromRequest)(scripted({ kind: 'changeSet', patches }), 'Make the change the owner asked for', (0, index_js_2.customizationTargets)((0, index_js_1.normalizeApplicationPackage)(authored)), { definition: authored });
    strict_1.default.ok('status' in result && result.status === 'parsed', JSON.stringify(result).slice(0, 900));
    return result.patch;
};
(0, node_test_1.default)('parity: the AI drafter drafts the same booked record', async () => {
    const form = (0, index_js_2.draftBookedRecord)(base, booked);
    const ai = await drafted(base, [
        ...members(form).slice(0, 5).map(asDrafted),
        {
            kind: 'declareBookableResource',
            bookableResource: { action: 'declare', entityId: ROOMS },
        },
        {
            kind: 'declareBookingSlot',
            bookingSlot: {
                action: 'declare',
                ownerEntityId: ORDERS,
                resourceEntityId: ROOMS,
                role: 'rooms',
                roleLabel: 'Rooms',
                fulfilment: 'tracked',
                maxBackdateDays: 2,
            },
        },
    ]);
    strict_1.default.deepEqual(asRecorded(ai), asRecorded(form));
});
(0, node_test_1.default)('parity: the AI drafter drafts the same booked record with stock, stages, its approver and amounts', async () => {
    const form = (0, index_js_2.draftBookedRecord)(base, {
        ...full,
        approval: { roleKey: 'admin', requesterMayDecide: true },
    });
    const relation = (name) => `${NS}relation.custom_rooms_${name}`;
    const slotId = `${NS}slot.custom_service_visits_rooms`;
    // Each member after the booking is the drafter's own input for its kind.
    const own = {
        declareBookableResource: {
            bookableResource: { action: 'declare', entityId: ROOMS },
        },
        declareBookingSlot: {
            bookingSlot: {
                action: 'declare',
                ownerEntityId: ORDERS,
                resourceEntityId: ROOMS,
                role: 'rooms',
                roleLabel: 'Rooms',
                fulfilment: 'tracked',
                maxBackdateDays: 2,
            },
        },
        addBookingSlotTasks: {
            bookingSlotTasks: {
                action: 'linkStock',
                slotId,
                item: relation('stock_item'),
                location: relation('kept_at'),
                outLocation: relation('out_at'),
            },
        },
        limitBookingStates: {
            bookingStates: {
                action: 'limit',
                slotId,
                states: ['Contracted'],
                release: true,
            },
        },
    };
    const ai = await drafted(base, members(form).map((member) => {
        const input = own[String(member.kind)];
        return input ? { kind: member.kind, ...input } : asDrafted(member);
    }));
    strict_1.default.deepEqual(asRecorded(ai), asRecorded(form));
});
(0, node_test_1.default)('parity: the AI drafter drafts the same price rules, with the same settings', async () => {
    for (const [authored, choice] of [
        [first.authored, rule()],
        [first.authored, rule({ unit: 'hour', also: ['day', 'week', 'month'] })],
        [second.authored, fee()],
        [second.authored, fee({ early: 'agreedEnd', schedule: 'days28' })],
        [staged.authored, rule()],
    ]) {
        const form = (0, index_js_2.draftPriceRule)(authored, choice);
        const ai = await drafted(authored, members(form).map(asDrafted));
        strict_1.default.deepEqual(asRecorded(ai), asRecorded(form));
    }
});
(0, node_test_1.default)('BILL-AT-CAP-1: a 4-week price beside others is billed as soon as it is reached, and only then', () => {
    const { authored } = first;
    strict_1.default.throws(() => (0, index_js_2.draftPriceRule)(authored, rule({ schedule: 'days28Reached' })), /beside another time price/u);
    // Several prices without one for 28 days: no such price can be reached.
    strict_1.default.throws(() => (0, index_js_2.draftPriceRule)(authored, rule({ also: ['week', 'month'], schedule: 'days28Reached' })), /needs a price per 4 weeks \(28 days\)/u);
    const several = rule({
        also: ['week', 'fourWeek'],
        schedule: 'days28Reached',
    });
    strict_1.default.throws(() => (0, index_js_2.draftPriceRule)(authored, { ...several, eachPeriod: true }), /priced as one stretch/u);
    const drafted = (0, index_js_2.draftPriceRule)(authored, several);
    strict_1.default.ok((0, index_js_2.matchesPriceRule)(authored, stored(authored, drafted).patch));
    strict_1.default.match(JSON.stringify(drafted), /"days":28,"orWhen":"priceReached"/u);
    const words = (0, index_js_2.priceRuleSentences)(authored, several).join('\n');
    strict_1.default.match(words, /at least every 28 days, and as soon as the 28-day price/u);
    strict_1.default.match(words, /gives nothing back/u);
    strict_1.default.match(words, /billed then instead of at its end, also before an agreed end/u);
    strict_1.default.match(words, /a late hand-over does not hold its price back/u);
    strict_1.default.equal((0, index_js_2.usualPriceSchedule)(several), 'days28Reached');
    strict_1.default.equal((0, index_js_2.usualPriceSchedule)({ ...several, eachPeriod: true }), 'end');
    strict_1.default.equal((0, index_js_2.usualPriceSchedule)(rule({ also: ['week', 'month'] })), 'end');
    strict_1.default.equal((0, index_js_2.usualPriceSchedule)(rule()), 'end');
});
const WITH_PERCENTAGES = {
    also: ['week', 'fourWeek'],
    schedule: 'days28Reached',
    percentages: ['Waiver', 'Eco fee'],
};
(0, node_test_1.default)('FEE-28-1: the form takes percentages of the time, reads them back and says them', () => {
    const { authored } = first;
    const choice = rule(WITH_PERCENTAGES);
    const drafted = (0, index_js_2.draftPriceRule)(authored, choice);
    strict_1.default.ok((0, index_js_2.matchesPriceRule)(authored, stored(authored, drafted).patch));
    const words = (0, index_js_2.priceRuleSentences)(authored, choice).join('\n');
    strict_1.default.match(words, /Beside the time it charges percentages of it: Waiver, Eco fee\. Each is charged on the time this rule charges, on the same invoice, and on nothing else on it\./u);
    strict_1.default.match(words, /It counts as income in the same place as the time\./u);
    // Also when it is made again without any.
    for (const said of [
        words,
        (0, index_js_2.priceRuleSentences)(authored, rule({ ...WITH_PERCENTAGES, percentages: [] })).join('\n'),
    ])
        strict_1.default.match(said, /void those invoices first, or bill the rest/u);
    strict_1.default.match(words, /The same words are written into/u);
    const form = {
        previewBase: 'a'.repeat(64),
        ...Object.fromEntries((0, staff_design_screen_js_1.staffDesignControls)({ kind: 'priceRule', ...choice })),
    };
    strict_1.default.deepEqual((0, staff_design_screen_js_1.staffDesignChoice)(form), { kind: 'priceRule', ...choice });
    // An empty name is none, and a form drawn before them is read as before.
    strict_1.default.deepEqual((0, staff_design_screen_js_1.staffDesignChoice)({
        ...form,
        designPercentage1: '',
        designPercentage2: ' ',
        designPercentage3: '',
    }), {
        kind: 'priceRule',
        ...rule({ also: ['week', 'fourWeek'], schedule: 'days28Reached' }),
    });
    strict_1.default.equal((0, staff_design_screen_js_1.staffDesignChoice)({ ...form, designPercentage4: 'x' }), null);
});
(0, node_test_1.default)('FEE-28-1: percentages the form cannot hold are refused in words', () => {
    const { authored } = first;
    for (const [over, why] of [
        [
            { schedule: 'end' },
            /only for prices that are billed at least every 28 days/u,
        ],
        [{ percentages: ['a', 'b', 'c', 'd'] }, /at most 3 percentages/u],
        [{ percentages: ['Waiver', 'waiver'] }, /different names/u],
        [{ percentages: [rule().name] }, /different names/u],
        [{ percentages: ['12 percent'] }, /starting with a letter/u],
        [{ percentages: ['Caf\u00e9'] }, /letters from A to Z/u],
    ])
        strict_1.default.throws(() => (0, index_js_2.draftPriceRule)(authored, rule({ ...WITH_PERCENTAGES, ...over })), why);
    // Another rule is what it was before they existed.
    strict_1.default.deepEqual((0, index_js_2.draftPriceRule)(authored, rule({ percentages: [] })), (0, index_js_2.draftPriceRule)(authored, rule()));
});
(0, node_test_1.default)('FEE-28-1: parity: the AI drafter drafts the same rule with percentages, and is refused in words', async () => {
    const { authored } = first;
    const form = (0, index_js_2.draftPriceRule)(authored, rule(WITH_PERCENTAGES));
    const asked = members(form).map(asDrafted);
    strict_1.default.deepEqual(asRecorded(await drafted(authored, asked)), asRecorded(form));
    const plan = asked.find((m) => m.kind === 'addRatePlanVersion');
    const ratePlan = plan.ratePlan;
    for (const [over, why] of [
        [
            { minimumMoney: 'day' },
            /holds no minimumMoney: a minimum could bill it/u,
        ],
        [
            { base: { componentId: 'waiver', stage: 'gross' } },
            /names one non-percentage component as its base/u,
        ],
    ]) {
        await strict_1.default.rejects(drafted(authored, asked.map((member) => member === plan
            ? {
                ...plan,
                ratePlan: {
                    ...ratePlan,
                    components: ratePlan.components.map((c) => c.id === 'eco_fee' ? { ...c, ...over } : c),
                },
            }
            : member)), why);
    }
});
(0, node_test_1.default)('FEE-28-1: on a taxed invoice a percentage needs a tax code of its own, never the one of the time', () => {
    const { authored } = first;
    const drafted = members((0, index_js_2.draftPriceRule)(authored, rule(WITH_PERCENTAGES)));
    const made = stored(authored, {
        kind: 'changeSet',
        patches: drafted.slice(0, -1),
    }).authored;
    const bind = drafted.at(-1);
    const targets = (0, index_js_2.ratePlanBindingTargets)(made);
    const { schemaVersion: _version, stages: _stages, ...choice } = bind;
    void [_version, _stages];
    const componentIds = ['time', 'waiver', 'eco_fee'].map((id) => id === 'time' ? targets.plans[0].components[0] : id);
    const withCodes = (count) => (0, index_js_2.draftRatePlanBinding)({
        ...targets,
        invoices: targets.invoices.map((i) => ({ ...i, taxed: true })),
    }, {
        ...choice,
        drafts: {
            ...bind.drafts,
            lines: componentIds
                .slice(0, count)
                .map((componentId) => ({ componentId, taxCode: { code: 'GST' } })),
        },
    });
    // SALES-TAX-T3A: it is left without one, which Issue asks for by the line.
    strict_1.default.deepEqual(withCodes(1).drafts?.lines?.map((line) => line.componentId), [componentIds[0]], 'a percentage takes the tax code of its time');
    strict_1.default.equal(withCodes(3).drafts?.lines?.length, 3);
});
