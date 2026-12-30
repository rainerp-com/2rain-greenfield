"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const staff_open_kinds_js_1 = require("../../apps/api/src/staff-open-kinds.js");
const staff_services_js_1 = require("../../apps/api/src/staff-services.js");
const patch_js_1 = require("../../packages/customization/src/patch.js");
const staff_review_kinds_js_1 = require("../../packages/postgres-provider/src/staff-review-kinds.js");
const last_function_text_js_1 = require("../helpers/last-function-text.js");
const patch_field_names_js_1 = require("../helpers/patch-field-names.js");
const RULING = "the owner's yes of 2026-12-23, Q1";
const partsClosed = (kind) => Object.values(staff_review_kinds_js_1.STAFF_PARTS_CLOSED).flatMap((kinds) => kinds[kind] ?? []);
(0, node_test_1.default)('every change kind is openable, waits for its own review or is never opened, and SQL holds the same closed list', () => {
    strict_1.default.deepEqual([
        ...staff_review_kinds_js_1.STAFF_KINDS_OPENABLE,
        ...staff_review_kinds_js_1.STAFF_KINDS_AFTER_OWN_REVIEW,
        ...staff_review_kinds_js_1.STAFF_KINDS_NEVER_OPENED,
    ].sort(), [...patch_js_1.CUSTOMIZATION_PATCH_KINDS].sort(), 'a new change kind must be put on one of the three lists');
    const list = /kind=ANY\(ARRAY\[([^\]]*)\]\)\) IS NOT FALSE/u.exec((0, last_function_text_js_1.lastFunctionText)('north_star_internal.staff_kind_never_opened'));
    strict_1.default.deepEqual([...list[1].matchAll(/'(\w+)'/gu)].map((m) => m[1]).sort(), [...staff_review_kinds_js_1.STAFF_KINDS_NEVER_OPENED].sort());
});
(0, node_test_1.default)('every field of every kind that may ever open has an answer, open or closed', () => {
    const answered = JSON.parse((0, node_fs_1.readFileSync)('test/helpers/staff-kind-fields.json', 'utf8'));
    const fields = (0, patch_field_names_js_1.patchFieldNames)();
    const kinds = [...staff_review_kinds_js_1.STAFF_KINDS_OPENABLE, ...staff_review_kinds_js_1.STAFF_KINDS_AFTER_OWN_REVIEW];
    strict_1.default.deepEqual(Object.keys(answered).sort(), [...kinds].sort());
    for (const kind of kinds) {
        const known = [...answered[kind].split(' '), ...partsClosed(kind)];
        const held = fields.get(kind);
        strict_1.default.deepEqual(held.filter((name) => !known.includes(name)), [], `${kind} has a field nobody ruled on. Does it post, move money or stock, book, change who may do what, end or make a customer link, choose a tax, start something by itself or reach the network? Then STAFF_PARTS_CLOSED and staff_member_closed_part; else staff-kind-fields.json`);
        strict_1.default.deepEqual(known.filter((name) => !held.includes(name)), [], `${kind} no longer has a field that was ruled on`);
    }
});
(0, node_test_1.default)('a ready form writes the same kinds in the worker and in SQL, and never a part that waits for its review', () => {
    const body = (0, last_function_text_js_1.lastFunctionText)('north_star_internal.staff_form_set_member');
    const list = /=ANY\(ARRAY\[([^\]]*)\]\)/u.exec(body)[1];
    strict_1.default.deepEqual([...list.matchAll(/'(\w+)'/gu)].map((m) => m[1]).sort(), [...staff_review_kinds_js_1.STAFF_FORM_KINDS].sort());
    strict_1.default.deepEqual([...body.split('ELSE')[0].matchAll(/WHEN '(\w+)'/gu)].map((m) => m[1]), [
        'guardMove',
        'addDocumentField',
        'addBookingSlotTasks',
        'declareStockCosts',
    ], 'SQL asks for the shape of another kind');
    const member = (kind, more = {}) => (0, staff_review_kinds_js_1.readyFormMember)({ kind, ...more });
    const tasks = (choices) => member('addBookingSlotTasks', { choices });
    strict_1.default.equal(tasks({ exchange: {} }), true);
    strict_1.default.equal(tasks({ stock: {} }), true);
    // BATCH-268: each has a tick of its own in Customize, none for a signed-in owner.
    strict_1.default.equal(tasks({ corrections: {} }), false, 'corrections are taken');
    strict_1.default.equal(tasks({ dates: {} }), false, 'dates are taken');
    strict_1.default.equal(tasks({ exchange: null }), false);
    strict_1.default.equal(member('declarePreparedBills', { prepare: 'whenDue' }), false, 'drafts that prepare themselves are taken');
    strict_1.default.equal(member('declareStockCosts'), true);
    strict_1.default.equal(member('declareStockCosts', { billPrice: true }), false, 'a bill at another price is taken');
    strict_1.default.equal(member('guardMove', { requires: { kind: 'signed' } }), true);
    strict_1.default.equal(member('guardMove', { requires: { kind: 'linkedIn' } }), false);
    strict_1.default.equal(member('addDocumentField', { type: 'signature' }), true);
    strict_1.default.equal(member('addDocumentField', { type: 'text' }), false);
    strict_1.default.equal(member('bindRatePlan'), true);
});
(0, node_test_1.default)('prices that differ wait for a name of their own in a price rule set, and what no form writes for none', () => {
    const rule = (more, plan = {}) => ({
        kind: 'changeSet',
        patches: [
            { kind: 'addRatePlanVersion', ratePlan: plan },
            { kind: 'bindRatePlan', ...more },
        ],
    });
    const waits = (change, ...names) => (0, staff_review_kinds_js_1.partWaits)(change, (0, staff_review_kinds_js_1.openedKinds)(names));
    strict_1.default.equal(waits(rule({})), false, 'a price rule without them waits');
    const differs = rule({ pricedBy: { item: {} } });
    strict_1.default.equal(waits(differs), true, 'prices that differ are taken unopened');
    strict_1.default.equal(waits(differs, 'pricedBy'), false);
    const filled = rule({ pricedBy: { item: {}, gaps: 'fromList' } });
    strict_1.default.equal(waits(filled, 'pricedBy'), true, 'a left-out price is filled unopened');
    strict_1.default.equal(waits(filled, 'pricedBy', 'fillGaps'), false);
    // REPEAT-BILL-1 and HIRE-CORRECT-1: no name opens these inside a set.
    const all = ['pricedBy', 'fillGaps', 'approvalStock'];
    strict_1.default.equal(waits(rule({}, { drafts: { prepared: 'whenDue' } }), ...all), true);
    // SEVERAL-UNITS-1: a line billed with its record, whatever else is open.
    strict_1.default.equal(waits(rule({ within: { record: 'r' } }), ...all), true);
    strict_1.default.equal(waits(rule({}, { drafts: { within: {} } }), ...all), true);
    // RHYTHM-CUSTOMER-1: how often is billed as a customer or a record says.
    strict_1.default.equal(waits(rule({ rhythm: {} }), ...all), true);
    strict_1.default.equal(waits(rule({}, { bindings: { rhythm: {} } }), ...all), true);
    strict_1.default.equal(waits(rule({}, { schedule: { closingDay: 5 } }), ...all), true);
    // FEE-AT-28-1: a fee charged once that goes with the first bill of its time.
    strict_1.default.equal(waits(rule({}, { schedule: { orWith: 'firstTimeBill' } }), ...all), true, 'a fee that goes with its time is taken');
    // CLOCK-FIX-1: only "Correct time" writes the credit button of its time.
    // START-UNDO-1: one yes that calls off all that a press made.
    // FACTS-OF-DATES-1: when a button is there.
    // STAGE-BILLS-1: an agreed total, what waits, a difference, a deposit.
    for (const kind of [
        'correctedTime',
        'takeBack',
        'condition',
        'moveLines',
        'rules',
    ])
        strict_1.default.equal(waits({
            kind: 'changeSet',
            patches: [{ kind: 'declareDocumentGeneration', target: { kind } }],
        }, ...all), true, `a button of the kind ${kind} is taken`);
    // SMALL-GAPS-275: what is still to bill of many records, on one list.
    strict_1.default.equal(waits({
        kind: 'changeSet',
        patches: [
            {
                kind: 'declareDocumentGeneration',
                target: { kind: 'ready', button: 'b', states: ['s'] },
            },
        ],
    }, ...all), true, 'the list of what is ready to bill is taken');
    // BATCH-276: a credit that lowers the account each of its lines was billed
    // to; line by line on one account it goes on as before.
    for (const [eachAccount, held] of [
        [{ eachAccount: true }, true],
        [{}, false],
    ])
        strict_1.default.equal(waits({
            kind: 'changeSet',
            patches: [
                {
                    kind: 'declareOpenItem',
                    creditsLines: { invoice: 'i', line: 'l', ...eachAccount },
                },
            ],
        }, ...all), held, 'a credit on the accounts of its lines');
    for (const choice of [
        'corrections',
        'dates',
        'asks',
        'placeChanges',
        'losses',
        'byKind',
    ])
        strict_1.default.equal(waits({
            kind: 'changeSet',
            patches: [
                {
                    kind: 'addBookingSlotTasks',
                    choices: { stock: {}, [choice]: {} },
                },
            ],
        }, ...all), true, `${choice} are taken`);
});
(0, node_test_1.default)('every field of the posting of a ready form has an answer: only months wait', () => {
    // The kind is never opened alone; the ready forms' sets hold it by its kind.
    const OPEN = 'allowedRoleIds costObjectLink creditsInvoiceRelationId defaultRoleId direction entity itemFieldId lineChoosesAccount lineEntityId lineRoleFieldId orderAccountRelationId orderUnitPriceFieldId quantityFieldId receiptComparison receiptLink ruleId shape side stockLines supplierMoney';
    const names = new Set((0, patch_field_names_js_1.patchFieldNames)()
        .get('declareOpenItemPosting')
        .map((name) => name.split('=')[0]));
    const waits = (name) => (0, staff_review_kinds_js_1.partWaits)({
        kind: 'changeSet',
        patches: [{ kind: 'declareOpenItemPosting', [name]: 'x' }],
    }, (0, staff_review_kinds_js_1.openedKinds)(['declareOpenItemPosting', name]));
    strict_1.default.deepEqual([...names].filter(waits).sort(), 
    // BILL-ACCOUNT-1: and lines that say their account. BILL-FIRST-1: a bill
    // compared with its arrival alone has a name of its own, below.
    [
        'arrivalAccountRelationId',
        'lineAccounts',
        'recognizeOverTime',
        'spreadCosts',
    ], 'income or costs over months are taken inside a set');
    strict_1.default.deepEqual([...names].filter((name) => !waits(name)).sort(), OPEN.split(' '), 'the posting has a field nobody ruled on');
    const alone = {
        kind: 'changeSet',
        patches: [
            {
                kind: 'declareOpenItemPosting',
                receiptComparison: { arrivalAccountRelationId: 'x' },
            },
        ],
    };
    strict_1.default.equal((0, staff_review_kinds_js_1.partWaits)(alone, (0, staff_review_kinds_js_1.openedKinds)(['declareOpenItemPosting', 'billArrivalAlone'])), false);
    // BILL-CONTROL-1: a supplier's money opens by its own name, not with the kind.
    strict_1.default.ok((0, staff_review_kinds_js_1.partWaits)({
        kind: 'changeSet',
        patches: [{ kind: 'declareOpenItemPosting', supplierMoney: 'ahead' }],
    }, (0, staff_review_kinds_js_1.openedKinds)(['declareOpenItemPosting'])));
});
(0, node_test_1.default)('the walk reads a second object that looks like the first and differs further down', () => {
    // The parts of a parsed schema that the walk reads.
    const schema = (def) => ({ _zod: { def } });
    const object = (shape) => schema({ type: 'object', shape });
    const inner = (more) => object({ rule: object({ name: schema({ type: 'string' }), ...more }) });
    strict_1.default.deepEqual((0, patch_field_names_js_1.patchFieldNames)(object({
        kind: schema({ type: 'literal', values: ['sample'] }),
        first: inner({}),
        second: schema({
            type: 'array',
            element: inner({
                paysOut: schema({ type: 'enum', entries: { now: 'now' } }),
            }),
        }),
    })).get('sample'), ['first', 'name', 'paysOut', 'paysOut=now', 'rule', 'second']);
});
(0, node_test_1.default)('the worker and SQL close the same parts, at any depth and for every one of them', () => {
    const sql = (0, last_function_text_js_1.lastFunctionText)('north_star_internal.staff_member_closed_part');
    const listed = [
        ...sql.split(') closed(kind,part)')[0].matchAll(/\('(\w+)','([^']+)'\)/gu),
    ].map(([, kind, path]) => `${kind} ${path}`);
    const expected = patch_js_1.CUSTOMIZATION_PATCH_KINDS.flatMap((kind) => partsClosed(kind).map((part) => {
        const [field, value] = part.split('=');
        return `${kind} $.**.${field}${value ? ` ? (@ == "${value}")` : ''}`;
    }));
    strict_1.default.deepEqual(listed.sort(), expected.sort());
    for (const kind of patch_js_1.CUSTOMIZATION_PATCH_KINDS)
        for (const part of partsClosed(kind)) {
            const [field, value] = part.split('=');
            const deep = { kind, a: [{ b: { [field]: value ?? ['x'] } }] };
            const other = { kind, a: [{ b: { [field + '_']: value ?? ['x'] } }] };
            const opened = (0, staff_review_kinds_js_1.openedKinds)([kind]);
            const admits = (change) => (0, staff_review_kinds_js_1.everyKindOpened)(change, opened);
            strict_1.default.equal(admits(deep), false, `${kind} opens with ${part}`);
            strict_1.default.equal(admits({ kind: 'changeSet', patches: [deep] }), false, `a set opens with ${part} in ${kind}`);
            strict_1.default.equal(admits(other), true, kind);
        }
});
(0, node_test_1.default)('what may get round a live approval is told from what cannot', () => {
    const live = {
        entities: [{ entityId: 'hire' }, { entityId: 'visit' }],
        operations: [
            {},
            { changeApproval: { whileIn: [{ targetId: 'quote.sent' }] } },
        ],
        stateMachines: [
            {
                entity: { targetId: 'quote' },
                states: [{ stateId: 'quote.sent' }],
                transitions: [{}],
            },
            { entity: { targetId: 'hire' }, transitions: [{}, { approval: {} }] },
            { entity: { targetId: 'visit' }, transitions: [{}] },
        ],
    };
    const extend = (entity) => ({ kind: 'extendLifecycle', entity });
    const approval = (entity, more) => ({
        kind: 'requireApproval',
        entity,
        ...more,
    });
    const set = (...patches) => ({ kind: 'changeSet', patches });
    for (const [change, asks] of [
        [extend('hire'), true],
        [extend('visit'), false],
        [extend('quote'), true],
        [set({ kind: 'addField' }, extend('hire')), true],
        [set(approval('hire', { required: false })), true],
        [set(approval('hire', { approver: {} })), true],
        [set(approval('hire', {})), false],
        [set(approval('made_here', { approver: {} })), false],
        // Alone, 0235's own clause asks it.
        [approval('hire', { required: false }), false],
    ])
        strict_1.default.equal((0, staff_review_kinds_js_1.mayLoosenApproval)(change, live), asks, JSON.stringify(change));
});
(0, node_test_1.default)('with nothing opened a review admits exactly the kinds it admitted before', () => {
    const nothing = (0, staff_review_kinds_js_1.openedKinds)([]);
    const admitted = (channel) => patch_js_1.CUSTOMIZATION_PATCH_KINDS.filter((kind) => (0, staff_review_kinds_js_1.staffReviewAdmits)({ channel, kind }, nothing)).sort();
    strict_1.default.deepEqual(admitted('visualBuilder'), [
        'addField',
        'changeSet',
        'requireApproval',
        'saveStaffRole',
    ]);
    strict_1.default.deepEqual(admitted('conversationalAi'), [
        'changeSet',
        'requireApproval',
        'saveStaffRole',
    ]);
    strict_1.default.deepEqual(admitted('reviewedCode'), []);
});
(0, node_test_1.default)('an opened kind is admitted, a closed member closes the whole set, and a closed kind stays closed', () => {
    const opened = (0, staff_review_kinds_js_1.openedKinds)(['saveListView', ...staff_review_kinds_js_1.STAFF_KINDS_NEVER_OPENED]);
    strict_1.default.deepEqual([...opened], ['saveListView']);
    const set = (...kinds) => ({
        kind: 'changeSet',
        patches: kinds.map((kind) => ({ kind })),
    });
    strict_1.default.equal((0, staff_review_kinds_js_1.everyKindOpened)(set('saveListView'), opened), true);
    strict_1.default.equal((0, staff_review_kinds_js_1.everyKindOpened)(set('saveListView', 'addField'), opened), false);
    strict_1.default.equal((0, staff_review_kinds_js_1.everyKindOpened)(set('saveListView', 'saveStaffRole'), opened), false);
    strict_1.default.equal((0, staff_review_kinds_js_1.everyKindOpened)(set(), opened), false);
});
(0, node_test_1.default)('the command refuses without a named ruling, an unknown kind and a closed kind, before it opens a database', async () => {
    const refused = (args, words) => strict_1.default.throws(() => (0, staff_open_kinds_js_1.staffKindsRequest)('open-kinds', args), (error) => error instanceof staff_services_js_1.StaffServicesRefusal && words.test(error.message));
    refused(['saveListView'], /needs the owner's ruling by name/u);
    refused(['saveListView', '--ruling'], /needs the owner's ruling by name/u);
    refused(['saveListView', '--ruling', '  yes  '], /needs the owner's ruling by name/u);
    refused(['--ruling', RULING], /at least one change kind/u);
    refused(['--ruling', RULING, 'saveListViews'], /not a change kind/u);
    refused(['--ruling', RULING, 'addLink', 'addLink'], /named twice/u);
    for (const kind of staff_review_kinds_js_1.STAFF_KINDS_NEVER_OPENED)
        refused(['--ruling', RULING, kind], /stays closed/u);
    for (const kind of staff_review_kinds_js_1.STAFF_KINDS_AFTER_OWN_REVIEW)
        refused(['--ruling', RULING, kind], /only after its own full review/u);
    // What is open can always be closed.
    strict_1.default.deepEqual((0, staff_open_kinds_js_1.staffKindsRequest)('close-kinds', ['--ruling', RULING, 'declareLineStock']), { kinds: ['declareLineStock'], ruling: RULING });
    await strict_1.default.rejects((0, staff_open_kinds_js_1.runStaffKindsCommand)('open-kinds', {}, ['addLink'], () => strict_1.default.fail('the database was opened')), staff_services_js_1.StaffServicesRefusal);
    strict_1.default.deepEqual((0, staff_open_kinds_js_1.staffKindsRequest)('open-kinds', [
        '--ruling',
        RULING,
        'saveListView',
        'addMetricCard',
    ]), { kinds: ['saveListView', 'addMetricCard'], ruling: RULING });
    for (const kind of staff_review_kinds_js_1.STAFF_KINDS_OPENABLE)
        strict_1.default.notEqual((0, staff_open_kinds_js_1.kindTitle)(kind), 'Changes ' + kind);
});
(0, node_test_1.default)('only the installer command writes the list: no migration, starter, release or service does', () => {
    const writers = (0, node_fs_1.globSync)([
        'db/migrations/*.sql',
        '{apps,packages,scripts}/**/*.{ts,mjs,js,sh,sql,json}',
    ], { exclude: (path) => String(path).includes('node_modules') }).filter((file) => /(?:INSERT\s+INTO|COPY|UPDATE|MERGE\s+INTO)\s+(?:north_star_internal\.)?staff_change_admissions/iu.test((0, node_fs_1.readFileSync)(file, 'utf8')));
    strict_1.default.deepEqual(writers, ['apps/api/src/staff-open-kinds.ts']);
});
