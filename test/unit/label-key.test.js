"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// FIELD-ID-CHOICE-1: an owner may use the same label again with another type.
// The change carries an optional key; without one it means byte for byte what
// it meant before. The authoring rule (`chooseLabelKeys`) fills the key only
// when the label's identity is taken by storage of another shape that no live
// item holds, and never chooses anything that exists physically.
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const main_lines_js_1 = require("../../packages/canonical-model/src/main-lines.js");
const index_js_2 = require("../../packages/compiler/src/index.js");
const index_js_3 = require("../../packages/customization/src/index.js");
const price_source_fixture_js_1 = require("../helpers/price-source-fixture.js");
const ns = 'northstar.app';
const base = JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8'));
const list = (authored, family) => authored[family];
function parsed(input) {
    const outcome = (0, index_js_3.parseCustomizationPatch)(input);
    strict_1.default.equal(outcome.status, 'parsed', JSON.stringify(outcome));
    return outcome.patch;
}
function applied(...changes) {
    const outcome = (0, index_js_3.applyCustomizationPatches)(base, changes.map(parsed));
    strict_1.default.equal(outcome.status, 'applied', JSON.stringify(outcome));
    return outcome.authored;
}
const asset = {
    kind: 'addRecordType',
    label: 'Asset',
    fields: [
        { label: 'Name', type: 'text' },
        { label: 'Amount', type: 'text' },
    ],
};
const assetId = `${ns}:entity.custom_asset`;
const decimalAmount = {
    kind: 'addField',
    entity: assetId,
    field: { label: 'Amount', type: 'decimal', scale: 2 },
};
(0, node_test_1.default)('a change without a key means byte for byte what it meant before', () => {
    const input = {
        kind: 'addField',
        entity: `${ns}:entity.item`,
        field: { label: 'Amount', type: 'text' },
        screens: 'record',
    };
    strict_1.default.equal((0, index_js_1.canonicalize)(parsed(input)), (0, index_js_1.canonicalize)(input));
    const fields = list(applied(input), 'fields');
    strict_1.default.ok(fields.some((f) => f.fieldId === `${ns}:field.custom_item_amount`), "without a key the field's identity is its label's");
    strict_1.default.equal((0, index_js_3.addedFieldId)(ns, `${ns}:entity.item`, 'amount'), `${ns}:field.custom_item_amount`);
});
(0, node_test_1.default)('a key gives the field its identity; the label stays what the owner typed', () => {
    const authored = applied({ ...asset, fields: [{ label: 'Name', type: 'text' }] }, {
        kind: 'changeSet',
        patches: [
            { ...decimalAmount, key: 'amount_2' },
            {
                kind: 'addField',
                entity: assetId,
                key: 'state_2',
                field: {
                    label: 'State',
                    type: 'choice',
                    options: ['Open', 'On hold'],
                },
            },
        ],
    });
    const amount = list(authored, 'fields').find((f) => f.fieldId === `${ns}:field.custom_asset_amount_2`);
    strict_1.default.ok(amount, 'the key gives the field its identity');
    strict_1.default.equal(amount.label, 'Amount');
    strict_1.default.equal((0, index_js_3.addedFieldId)(ns, assetId, 'amount_2'), amount.fieldId, 'the authoring rule and the apply derive the same identity');
    strict_1.default.ok(!list(authored, 'fields').some((f) => f.fieldId === `${ns}:field.custom_asset_amount`));
    // Generated names follow the identity: the list column and the options.
    const text = JSON.stringify(authored);
    strict_1.default.match(text, /list_column\.custom_asset_list_amount_2"/u);
    strict_1.default.match(text, /option\.custom_asset_state_2_on_hold"/u);
    strict_1.default.doesNotMatch(text, /custom_asset_state_on_hold/u);
});
(0, node_test_1.default)('a key gives a record type its identity and every name generated from it', () => {
    const authored = applied({
        kind: 'addRecordType',
        label: 'Vehicle',
        key: 'vehicle_2',
        fields: [
            { label: 'Name', type: 'text' },
            { label: 'Plate', type: 'number' },
        ],
    });
    const entity = list(authored, 'entities').find((e) => e.entityId === `${ns}:entity.custom_vehicle_2`);
    strict_1.default.ok(entity, 'the key gives the record type its identity');
    strict_1.default.ok(list(authored, 'fields').some((f) => f.fieldId === `${ns}:field.custom_vehicle_2_plate`));
    const text = JSON.stringify(authored);
    strict_1.default.match(text, /operation\.custom_vehicle_2_create"/u);
    strict_1.default.match(text, /permission\.custom_vehicle_2_/u);
    strict_1.default.doesNotMatch(text, /[.:]custom_vehicle_(?!2)/u);
    strict_1.default.equal(list(authored, 'modules').find((m) => String(m.moduleId).endsWith('custom_vehicle_2'))?.label, 'Vehicle');
});
(0, node_test_1.default)("a key is only the label's own identity with a number from 2 to 99", () => {
    for (const key of [
        'price_2',
        'amount_1',
        'amount_100',
        'amount',
        'amount_02',
    ])
        strict_1.default.equal((0, index_js_3.parseCustomizationPatch)({ ...decimalAmount, key }).status, 'invalid', key);
    strict_1.default.equal((0, index_js_3.parseCustomizationPatch)({ ...asset, key: 'asset_99' }).status, 'parsed');
    strict_1.default.equal((0, index_js_3.parseCustomizationPatch)({ ...asset, key: 'vehicle_2' }).status, 'invalid');
});
(0, node_test_1.default)('a live field with the same label on the same record is still refused, with or without a key', () => {
    for (const change of [decimalAmount, { ...decimalAmount, key: 'amount_2' }]) {
        const outcome = (0, index_js_3.applyCustomizationPatches)(base, [
            parsed(asset),
            parsed(change),
        ]);
        strict_1.default.equal(outcome.status, 'refused', JSON.stringify(change));
        strict_1.default.equal(outcome.message, 'Asset already has a field called "Amount".');
    }
});
(0, node_test_1.default)('the same key replays to the same identity on another base (an upgrade)', () => {
    const stored = (0, index_js_1.canonicalize)(parsed({ ...decimalAmount, key: 'amount_2' }));
    const upgraded = structuredClone(base);
    // A later platform release with one more first-party field.
    upgraded.fields.push({
        ...upgraded.fields[0],
        fieldId: `${ns}:field.platform_added_later`,
        label: 'Added later',
        orderKey: 99_999,
    });
    const ids = [base, upgraded].map((root) => {
        const outcome = (0, index_js_3.applyCustomizationPatches)(root, [
            parsed({ ...asset, fields: [{ label: 'Name', type: 'text' }] }),
            parsed(JSON.parse(stored)),
        ]);
        strict_1.default.equal(outcome.status, 'applied', JSON.stringify(outcome));
        return list(outcome.authored, 'fields')
            .filter((f) => f.label === 'Amount' && f.entity.targetId === assetId)
            .map((f) => f.fieldId);
    });
    strict_1.default.deepEqual(ids[0], [`${ns}:field.custom_asset_amount_2`]);
    strict_1.default.deepEqual(ids[1], ids[0]);
});
// The rule itself, over a stated physical catalog.
const table = (0, index_js_2.physicalNameFor)('table', assetId);
const column = (id) => (0, index_js_2.physicalNameFor)('column', id);
const amountId = `${ns}:field.custom_asset_amount`;
const candidateAsset = {
    entityId: assetId,
    physicalTableName: table,
    columns: [
        {
            canonicalFieldId: amountId,
            physicalName: column(amountId),
            postgresqlType: 'numeric(18,2)',
        },
    ],
};
const liveAsset = { ...candidateAsset, columns: [] };
function input(change, physical, overrides = {}) {
    return {
        change: parsed(change),
        namespace: ns,
        candidate: [candidateAsset],
        live: [liveAsset],
        declaredIds: new Set(),
        physical: new Map(Object.entries(physical).map(([name, columns]) => [
            name,
            new Map(Object.entries(columns)),
        ])),
        ...overrides,
    };
}
(0, node_test_1.default)('a label whose identity is taken by abandoned storage of another type gets the next free number', () => {
    const outcome = (0, index_js_3.chooseLabelKeys)(input(decimalAmount, { [table]: { [column(amountId)]: 'text' } }));
    strict_1.default.equal(outcome.status, 'keyed');
    strict_1.default.equal((0, index_js_1.canonicalize)(outcome.change), (0, index_js_1.canonicalize)({ ...decimalAmount, key: 'amount_2' }));
});
(0, node_test_1.default)('an abandoned item of the same shape keeps its identity', () => {
    strict_1.default.deepEqual((0, index_js_3.chooseLabelKeys)(input(decimalAmount, {
        [table]: { [column(amountId)]: 'numeric(18,2)' },
    })), { status: 'unchanged' });
});
(0, node_test_1.default)('a column the live release holds is never re-keyed', () => {
    strict_1.default.deepEqual((0, index_js_3.chooseLabelKeys)(input(decimalAmount, { [table]: { [column(amountId)]: 'text' } }, { live: [candidateAsset] })), { status: 'unchanged' });
});
(0, node_test_1.default)('nothing of another type is chosen: a numbered identity taken by another type is skipped', () => {
    const second = `${amountId}_2`;
    const outcome = (0, index_js_3.chooseLabelKeys)(input(decimalAmount, {
        [table]: {
            [column(amountId)]: 'text',
            [column(second)]: 'character varying(240)',
        },
    }));
    strict_1.default.equal(outcome.status, 'keyed');
    strict_1.default.equal(outcome.change.key, 'amount_3', 'a numbered column of another type is never chosen as an identity');
    const declared = (0, index_js_3.chooseLabelKeys)(input(decimalAmount, { [table]: { [column(amountId)]: 'text' } }, { declaredIds: new Set([second]) }));
    strict_1.default.equal(declared.change.key, 'amount_3', 'an identity the definition declares is never chosen');
});
// Review F2: a numbered column of the same type is the same identity, as the
// unnumbered one is: a lapse and a redraft, a replay after prepare and a
// second company all get the same number.
(0, node_test_1.default)('a numbered column of the same type is taken, as the unnumbered one is', () => {
    const physical = {
        [table]: {
            [column(amountId)]: 'text',
            [column(`${amountId}_2`)]: 'numeric(18,2)',
        },
    };
    const outcome = (0, index_js_3.chooseLabelKeys)(input(decimalAmount, physical));
    strict_1.default.equal(outcome.status, 'keyed');
    strict_1.default.equal(outcome.change.key, 'amount_2', 'a numbered column of the same type is shared, never skipped');
    strict_1.default.deepEqual((0, index_js_3.chooseLabelKeys)(input(decimalAmount, physical)), outcome, 'the same catalog gives the same number again (replay after prepare)');
});
(0, node_test_1.default)('when every number is taken the owner is asked for another name', () => {
    const columns = { [column(amountId)]: 'text' };
    for (let n = 2; n <= 99; n += 1)
        columns[column(`${amountId}_${n}`)] = 'text';
    strict_1.default.deepEqual((0, index_js_3.chooseLabelKeys)(input(decimalAmount, { [table]: columns })), {
        status: 'exhausted',
        label: 'Amount',
    });
});
(0, node_test_1.default)('a record type whose table is taken by another shape gets a numbered identity', () => {
    const vehicleId = `${ns}:entity.custom_vehicle`;
    const plateId = `${ns}:field.custom_vehicle_plate`;
    const vehicle = {
        entityId: vehicleId,
        physicalTableName: (0, index_js_2.physicalNameFor)('table', vehicleId),
        columns: [
            {
                canonicalFieldId: plateId,
                physicalName: column(plateId),
                postgresqlType: 'bigint',
            },
        ],
    };
    const addVehicle = {
        kind: 'addRecordType',
        label: 'Vehicle',
        fields: [
            { label: 'Name', type: 'text' },
            { label: 'Plate', type: 'number' },
        ],
    };
    const keyed = (0, index_js_3.chooseLabelKeys)(input(addVehicle, { [vehicle.physicalTableName]: { [column(plateId)]: 'text' } }, { candidate: [candidateAsset, vehicle] }));
    strict_1.default.equal(keyed.status, 'keyed');
    strict_1.default.equal((0, index_js_1.canonicalize)(keyed.change), (0, index_js_1.canonicalize)({ ...addVehicle, key: 'vehicle_2' }));
    strict_1.default.deepEqual((0, index_js_3.chooseLabelKeys)(input(addVehicle, { [vehicle.physicalTableName]: { [column(plateId)]: 'bigint' } }, { candidate: [candidateAsset, vehicle] })), { status: 'unchanged' }, 'a never-live table of the same shape keeps its identity (it is converged)');
    // A numbered table that exists is compared with the record type compiled
    // under that number (review F2).
    const secondId = `${vehicleId}_2`;
    const secondPlate = `${ns}:field.custom_vehicle_2_plate`;
    const secondTable = (0, index_js_2.physicalNameFor)('table', secondId);
    const physical = (secondType) => ({
        [vehicle.physicalTableName]: { [column(plateId)]: 'text' },
        [secondTable]: { tenant_id: 'uuid', [column(secondPlate)]: secondType },
    });
    const compiledSecond = {
        entityId: secondId,
        physicalTableName: secondTable,
        columns: [
            {
                canonicalFieldId: secondPlate,
                physicalName: column(secondPlate),
                postgresqlType: 'bigint',
            },
        ],
    };
    const ask = (0, index_js_3.chooseLabelKeys)(input(addVehicle, physical('text'), {
        candidate: [candidateAsset, vehicle],
    }));
    strict_1.default.equal(ask.status, 'compile', 'an existing numbered table is compiled');
    strict_1.default.equal((0, index_js_1.canonicalize)(ask.change), (0, index_js_1.canonicalize)({ ...addVehicle, key: 'vehicle_2' }));
    strict_1.default.equal(ask.entityId, secondId);
    const third = (0, index_js_3.chooseLabelKeys)(input(addVehicle, physical('text'), {
        candidate: [candidateAsset, vehicle],
        numbered: new Map([[secondId, compiledSecond]]),
    }));
    strict_1.default.equal(third.change.key, 'vehicle_3', 'a numbered table with a column of another type is never chosen');
    const shared = (0, index_js_3.chooseLabelKeys)(input(addVehicle, physical('bigint'), {
        candidate: [candidateAsset, vehicle],
        numbered: new Map([[secondId, compiledSecond]]),
    }));
    strict_1.default.equal(shared.change.key, 'vehicle_2', 'a numbered table of the same shape is taken, as the unnumbered one is');
});
// Review F4: a member that needs a fresh identity in a change whose other
// members name it by its label's identity is refused with one sentence.
(0, node_test_1.default)('a keyed member with other members in the same change asks for two steps', () => {
    const vehicleId = `${ns}:entity.custom_vehicle`;
    const plateId = `${ns}:field.custom_vehicle_plate`;
    const vehicle = {
        entityId: vehicleId,
        physicalTableName: (0, index_js_2.physicalNameFor)('table', vehicleId),
        columns: [
            {
                canonicalFieldId: plateId,
                physicalName: column(plateId),
                postgresqlType: 'bigint',
            },
        ],
    };
    const addVehicle = {
        kind: 'addRecordType',
        label: 'Vehicle',
        fields: [
            { label: 'Name', type: 'text' },
            { label: 'Plate', type: 'number' },
        ],
    };
    const taken = { [vehicle.physicalTableName]: { [column(plateId)]: 'text' } };
    const withSet = (...others) => (0, index_js_3.chooseLabelKeys)(input({ kind: 'changeSet', patches: [addVehicle, ...others] }, taken, {
        candidate: [candidateAsset, vehicle],
    }));
    for (const [what, other] of [
        [
            'a field on the record type (shared by another member)',
            {
                kind: 'addField',
                entity: vehicleId,
                field: { label: 'Colour', type: 'text' },
            },
        ],
        ['another field elsewhere', decimalAmount],
    ])
        strict_1.default.deepEqual(withSet(other), { status: 'twoSteps', label: 'Vehicle' }, what);
    // A keyed field in a set is refused the same way.
    strict_1.default.deepEqual((0, index_js_3.chooseLabelKeys)(input({
        kind: 'changeSet',
        patches: [
            decimalAmount,
            { ...decimalAmount, field: { label: 'Price', type: 'text' } },
        ],
    }, { [table]: { [column(amountId)]: 'text' } })), { status: 'twoSteps', label: 'Amount' });
    // Nothing to key: a set is unchanged, whatever its size.
    strict_1.default.deepEqual((0, index_js_3.chooseLabelKeys)(input({ kind: 'changeSet', patches: [addVehicle, decimalAmount] }, {}, {
        candidate: [candidateAsset, vehicle],
    })), { status: 'unchanged' });
});
// Review F4: a priced record type with a key builds its line table and price
// rule on the key, as every other record type does.
(0, node_test_1.default)('a keyed priced record type builds its line table on the key', () => {
    const authored = applied({ ...(0, price_source_fixture_js_1.pricedVisitPatch)(), key: 'site_visit_2' });
    const entities = list(authored, 'entities').map((e) => String(e.entityId));
    strict_1.default.ok(entities.includes(`${ns}:entity.custom_site_visit_2`), 'the priced record type follows the key');
    strict_1.default.ok(entities.includes(`${ns}:entity.custom_site_visit_2_lines`), 'the line table follows the key');
    strict_1.default.ok(!JSON.stringify(authored).includes('custom_site_visit_lines'), 'nothing is built on the unkeyed identity');
});
(0, node_test_1.default)('EXT-FIELDS-1: an amount never comes back as another currency, wherever the owner added it', () => {
    const CAD = { kind: 'fixed', code: 'CAD' };
    const USD = { kind: 'fixed', code: 'USD' };
    const own = { kind: 'stored', fieldLabel: 'Currency' };
    const money = (label, currency) => ({
        label,
        type: 'money',
        currency,
    });
    const release = (...changes) => (0, index_js_1.normalizeApplicationPackage)(applied(...changes));
    const live = release();
    const onCustomer = (field) => ({
        kind: 'addField',
        entity: `${ns}:entity.party`,
        field,
    });
    const onType = (currency) => ({
        kind: 'addRecordType',
        label: 'Asset',
        fields: [
            { label: 'Name', type: 'text' },
            { label: 'Currency', type: 'currency' },
            money('Fee', currency),
        ],
    });
    const onLines = (currency) => ({
        kind: 'changeSet',
        patches: [
            asset,
            {
                kind: 'addLineTable',
                entity: assetId,
                label: 'Parts',
                fields: [{ label: 'Part', type: 'text' }, money('Fee', currency)],
            },
        ],
    });
    for (const made of [
        (currency) => onCustomer(money('Fee', currency)),
        onType,
        onLines,
    ]) {
        const before = [live, release(made(CAD))];
        strict_1.default.equal((0, index_js_3.returnedAmountProblem)(live, release(made(USD)), before), '"Fee" held amounts in CAD before it was taken away, and they would come back as amounts in USD. Choose another name.', 'amounts typed in CAD come back in USD');
        // The same measure returns, as it always did; a new name never asks.
        strict_1.default.equal((0, index_js_3.returnedAmountProblem)(live, release(made(CAD)), before), null);
        strict_1.default.equal((0, index_js_3.returnedAmountProblem)(live, release(made(USD)), [live]), null);
        // A field that is live is not coming back.
        const now = release(made(CAD));
        strict_1.default.equal((0, index_js_3.returnedAmountProblem)(now, now, before), null);
    }
    strict_1.default.match((0, index_js_3.returnedAmountProblem)(live, release(onType(own)), [release(onType(CAD))]) ??
        '', /held amounts in CAD .* come back as amounts in the currency each record names/u);
    // A plain number reads as an amount in the record's currency when billed.
    const plain = release(onCustomer({ label: 'Fee', type: 'decimal', scale: 2 }));
    const cad = release(onCustomer(money('Fee', CAD)));
    strict_1.default.match((0, index_js_3.returnedAmountProblem)(live, plain, [cad]) ?? '', /plain numbers/u);
    strict_1.default.match((0, index_js_3.returnedAmountProblem)(live, cad, [plain]) ?? '', /plain numbers/u);
    // BATCH-265: a quantity is stored in the same column type: 85.00 h never
    // comes back as CAD 85.00, nor 85.00 kg as hours.
    const quantity = (unit) => release(onCustomer({ label: 'Fee', type: 'quantity', scale: 2, unit }));
    strict_1.default.equal((0, index_js_3.returnedAmountProblem)(live, cad, [quantity('h')]), '"Fee" held quantities in h before it was taken away, and they would come back as amounts in CAD. Choose another name.', 'hours come back as money');
    strict_1.default.equal((0, index_js_3.returnedAmountProblem)(live, quantity('h'), [quantity('kg')]), '"Fee" held quantities in kg before it was taken away, and they would come back as quantities in h. Choose another name.', 'kilograms come back as hours');
    strict_1.default.equal((0, index_js_3.returnedAmountProblem)(live, quantity('h'), [live, quantity('h')]), null);
});
// ROLLBACK-DRIFT-2 slice 4: an ID is the letters and digits of a name, so two
// names can share one; what was kept under the first never reads as the second.
(0, node_test_1.default)('what comes back with old values is named once and stored beside the change', () => {
    const release = (...changes) => (0, index_js_1.normalizeApplicationPackage)(applied(...changes));
    const field = (label, more = { type: 'text' }) => ({
        kind: 'addField',
        entity: `${ns}:entity.party`,
        field: { label, ...more },
    });
    const grade = (...options) => field('Grade', { type: 'choice', options });
    const type = {
        kind: 'addRecordType',
        label: 'Plate',
        fields: [{ label: 'Name', type: 'text' }],
    };
    const live = release();
    strict_1.default.deepEqual((0, index_js_3.returningNames)(live, release(type, field('Memo'), field('New')), [
        live,
        release(type, field('Memo')),
    ]), ['“Plate”', '“Memo” on Party']);
    strict_1.default.deepEqual((0, index_js_3.returningNames)(release(grade('A')), release(grade('A', 'B', 'C')), [
        release(grade('A', 'B')),
    ]), ['“B” in “Grade”']);
    // What is live is not coming back, and a new name never was here.
    const now = release(field('Memo'));
    strict_1.default.deepEqual((0, index_js_3.returningNames)(now, now, [now]), []);
    strict_1.default.deepEqual((0, index_js_3.returningNames)(live, now, [live]), []);
    // Stored beside the change; the change itself reads as it was sent.
    const change = field('Memo');
    const stored = (0, index_js_3.withReturning)(change, ['“Memo” on Party']);
    strict_1.default.deepEqual((0, index_js_3.storedReturning)(stored), ['“Memo” on Party']);
    strict_1.default.equal((0, index_js_3.withReturning)(change, []), change);
    strict_1.default.deepEqual((0, index_js_3.parseCustomizationPatch)(stored), (0, index_js_3.parseCustomizationPatch)(change));
    strict_1.default.equal((0, index_js_3.withReturningSentence)('Text', (0, index_js_3.storedReturning)(stored)), 'Text\n\nWhat was typed before comes back, because this was here and was taken away: “Memo” on Party.');
});
(0, node_test_1.default)('a field, a choice or a stage never comes back under another name', () => {
    const release = (...changes) => (0, index_js_1.normalizeApplicationPackage)(applied(...changes));
    const grade = (...options) => ({
        kind: 'addField',
        entity: `${ns}:entity.party`,
        field: { label: 'Grade', type: 'choice', options },
    });
    const text = (label) => ({
        kind: 'addField',
        entity: `${ns}:entity.party`,
        field: { label, type: 'text' },
    });
    const plate = (...states) => ({
        kind: 'changeSet',
        patches: [
            {
                kind: 'addRecordType',
                label: 'Plate',
                fields: [{ label: 'Name', type: 'text' }],
            },
            {
                kind: 'declareLifecycle',
                entity: `${ns}:entity.custom_plate`,
                initial: 'Open',
                states: ['Open', ...states].map((label) => ({ label })),
                transitions: states.map((label) => ({
                    label: `To ${label.replaceAll(/[^A-Z0-9]/giu, '')}`,
                    from: 'Open',
                    to: label,
                })),
            },
        ],
    });
    const live = release();
    const asked = (now, ...before) => (0, index_js_3.returnedNameProblem)(live, release(now), before.map((one) => release(one)));
    strict_1.default.equal(asked(grade('A+', 'B'), grade('A-', 'B')), 'Records kept with "A-" in "Grade", from before that was taken away, would read "A+". Choose another name for it.', 'a choice kept as A- reads A+');
    strict_1.default.equal(asked(text('Weight +'), text('Weight -')), '"Weight +" would show what was typed in "Weight -" before that was taken away. Choose another name.', 'what was typed in one field shows under another name');
    strict_1.default.match(asked(plate('Held!'), plate('Held?')) ?? '', /^Records kept with "Held\?" .* would read "Held!"/u);
    // A choice added to a list that is live.
    strict_1.default.match((0, index_js_3.returnedNameProblem)(release(grade('B')), release(grade('B', 'A+')), [
        release(grade('B', 'A-')),
    ]) ?? '', /would read "A\+"/u);
    // The same name returns, however its words are joined; a new one never asks.
    strict_1.default.equal(asked(grade('On hold', 'B'), grade('on-hold', 'B')), null);
    strict_1.default.equal(asked(text('Weight +'), text('Weight +')), null);
    strict_1.default.equal(asked(text('Weight +')), null);
    // A word of ours that we changed since (the ID stays) is no other field.
    const reworded = structuredClone(release(text('Weight')));
    reworded.fields.find((field) => field.label === 'Weight').label = 'Mass';
    strict_1.default.equal((0, index_js_3.returnedNameProblem)(live, release(text('Weight')), [reworded]), null);
    // Renamed while it was live: either name returns.
    strict_1.default.equal(asked(grade('A+', 'B'), grade('A+', 'B'), grade('A-', 'B')), null);
});
// ROLLBACK-DRIFT-2 (code review): the first lines of a record type have the ID
// <type>_lines whatever their name. Lines taken back never return as others,
// and never keep others from going live.
const part = { label: 'Description', type: 'text' };
const linesOf = (label, fields = [part]) => ({
    kind: 'addLineTable',
    entity: assetId,
    label,
    fields,
});
const lineIds = (authored) => list(authored, 'relations')
    .filter((r) => r.ownership === 'parentScopedChild')
    .map((r) => String(r.sourceEntity.targetId))
    .filter((id) => id.startsWith(`${assetId}_`));
(0, node_test_1.default)('lines without a key keep their ID; a stored key is their ID, on every base', () => {
    const plain = linesOf('Parts');
    strict_1.default.equal((0, index_js_1.canonicalize)(parsed(plain)), (0, index_js_1.canonicalize)(plain));
    strict_1.default.deepEqual(lineIds(applied(asset, plain)), [`${assetId}_lines`]);
    strict_1.default.deepEqual(lineIds(applied(asset, plain, linesOf('Labour'))), [
        `${assetId}_lines`,
        `${assetId}_labour`,
    ]);
    const keyed = { ...linesOf('Labour'), key: 'labour' };
    const authored = applied(asset, keyed);
    strict_1.default.deepEqual(lineIds(authored), [`${assetId}_labour`]);
    strict_1.default.equal((0, main_lines_js_1.mainLinesOf)(authored, assetId), `${assetId}_labour`);
    const text = JSON.stringify(authored);
    strict_1.default.match(text, /field\.custom_asset_labour_description"/u);
    strict_1.default.match(text, /operation\.custom_asset_labour_create"/u);
    strict_1.default.doesNotMatch(text, /custom_asset_lines/u);
    // Lines added after them are further lines, and a link can start at a line.
    const more = applied(asset, keyed, linesOf('Parts'), {
        kind: 'addLink',
        entity: `${assetId}_labour`,
        label: 'Item',
        target: `${ns}:entity.item`,
    });
    strict_1.default.deepEqual(lineIds(more), [`${assetId}_labour`, `${assetId}_parts`]);
    strict_1.default.equal((0, main_lines_js_1.mainLinesOf)(more, assetId), `${assetId}_labour`);
    strict_1.default.equal((0, main_lines_js_1.mainLinesOf)(applied(asset, plain, linesOf('Labour')), assetId), `${assetId}_lines`);
    // Later lines that are given the usual ID do not take the first ones' place.
    const later = applied(asset, keyed, linesOf('Lines'));
    strict_1.default.deepEqual(lineIds(later), [`${assetId}_labour`, `${assetId}_lines`]);
    strict_1.default.equal((0, main_lines_js_1.mainLinesOf)(later, assetId), `${assetId}_labour`);
    for (const key of ['parts', 'labour_1', 'labour_100', 'lines', 'Labour'])
        strict_1.default.equal((0, index_js_3.parseCustomizationPatch)({ ...linesOf('Labour'), key }).status, 'invalid', key);
    strict_1.default.equal((0, index_js_3.parseCustomizationPatch)({ ...linesOf('Labour'), key: 'labour_2' }).status, 'parsed');
});
(0, node_test_1.default)('new lines get an ID of their own name when other lines had <type>_lines', () => {
    const usual = `${assetId}_lines`;
    const own = (key) => `${assetId}_${key}`;
    const tableOf = (id) => (0, index_js_2.physicalNameFor)('table', id);
    const columns = (...names) => names.map((name) => ({
        name,
        postgresqlType: 'text',
        nullable: name !== 'id',
    }));
    const wanted = columns('id', 'description');
    const compiled = (id) => ({
        entityId: id,
        physicalTableName: tableOf(id),
        columns: [],
    });
    const ask = (change, tables, facts = {}, candidates = [usual]) => (0, index_js_3.chooseLabelKeys)(input(change, Object.fromEntries(Object.entries(tables).map(([id, names]) => [
        tableOf(id),
        Object.fromEntries(names.map((name) => [name, 'text'])),
    ])), {
        candidate: candidates.map(compiled),
        live: [liveAsset],
        lines: {
            headers: new Set(facts.headers),
            expected: new Map([usual, ...(facts.expected ?? [])].map((id) => [id, wanted])),
            required: new Map(Object.entries(facts.required ?? {}).map(([id, names]) => [
                tableOf(id),
                new Set(names),
            ])),
            used: new Set((facts.used ?? []).map(tableOf)),
            earlier: new Map(Object.entries(facts.earlier ?? {})),
        },
    }));
    const keyOf = (outcome) => outcome.change?.key;
    const same = { [usual]: ['id', 'description'] };
    const labour = linesOf('Labour');
    strict_1.default.deepEqual(ask(labour, {}), { status: 'unchanged' });
    strict_1.default.deepEqual(ask(labour, same), { status: 'unchanged' }, 'lines of the same shape in another company are the same table');
    strict_1.default.deepEqual(ask(labour, same, { earlier: { [usual]: ['labour'] } }), { status: 'unchanged' }, 'the same lines return');
    strict_1.default.equal(keyOf(ask(labour, same, { earlier: { [usual]: ['Parts'] } })), 'labour', 'lines typed as Parts come back as Labour');
    strict_1.default.equal(keyOf(ask(labour, { [usual]: ['id', 'price'] })), 'labour', 'lines of another shape can never go live');
    const taller = { [usual]: ['id', 'description', 'price'] };
    strict_1.default.deepEqual(ask(labour, taller, { required: { [usual]: ['id'] } }), {
        status: 'unchanged',
    });
    strict_1.default.equal(keyOf(ask(labour, taller, { required: { [usual]: ['id', 'price'] } })), 'labour', 'a column that may not be empty would refuse every new line');
    // Its own name was taken too: by others, or by lines of another shape.
    const parts = {
        earlier: { [usual]: ['Parts'], [own('labour')]: ['Labour'] },
    };
    const twice = { ...same, [own('labour')]: ['id', 'task'] };
    const compile = ask(labour, twice, parts);
    strict_1.default.equal(compile.status, 'compile');
    strict_1.default.equal(compile.entityId, own('labour'));
    strict_1.default.equal(keyOf(ask(labour, twice, { ...parts, expected: [own('labour')] })), 'labour_2');
    strict_1.default.equal(keyOf(ask(labour, { ...same, [own('labour')]: ['id', 'description'] }, { ...parts, expected: [own('labour')] })), 'labour', 'the same lines return under the ID they got');
    // The name "Lines" gives the taken ID again; a script without Latin letters
    // gives one ID to every name.
    strict_1.default.equal(keyOf(ask(linesOf('Lines'), same, { earlier: { [usual]: ['Parts'] } })), 'lines_2');
    strict_1.default.equal(keyOf(ask(linesOf('\u0420\u0430\u0431\u043e\u0442\u0430'), { ...same, [own('field')]: ['id', 'description'] }, {
        earlier: {
            [usual]: ['Parts'],
            [own('field')]: ['\u0414\u0435\u0442\u0430\u043b\u0438'],
        },
    })), 'field_2');
    // Only the first lines of a type have that ID.
    strict_1.default.deepEqual(ask(labour, same, { headers: [assetId], earlier: { [usual]: ['Parts'] } }, [
        own('labour'),
    ]), { status: 'unchanged' });
    const both = {
        kind: 'changeSet',
        patches: [labour, linesOf('Parts')],
    };
    strict_1.default.deepEqual(ask(both, same, { earlier: { [usual]: ['Old'] } }).change.patches.map((one) => one.key), ['labour', undefined]);
    // Another part of the change names the lines: refused in words that help.
    const named = {
        kind: 'changeSet',
        patches: [
            labour,
            {
                kind: 'addLink',
                entity: usual,
                label: 'Item',
                target: `${ns}:entity.item`,
            },
        ],
    };
    const refused = { status: 'linesTwoSteps', label: 'Labour' };
    strict_1.default.deepEqual(ask(named, same, { earlier: { [usual]: ['Parts'] } }), refused);
    strict_1.default.deepEqual(ask(named, { [usual]: ['id'] }, { used: [usual] }), refused);
    strict_1.default.deepEqual(ask(named, { [usual]: ['id'] }), { status: 'unchanged' }, 'empty lines that were never live are brought up to date, as before');
});
(0, node_test_1.default)('a record type or its lines never come back under another name', () => {
    const release = (...changes) => (0, index_js_1.normalizeApplicationPackage)(applied(...changes));
    const type = (label) => ({ ...asset, label });
    strict_1.default.equal((0, index_js_3.returnedNameProblem)(release(), release(type('Grade A+')), [
        release(type('Grade A-')),
    ]), '"Grade A+" would show the records of "Grade A-" from before that was taken away. Choose another name.', 'records of one type are listed in another');
    strict_1.default.equal((0, index_js_3.returnedNameProblem)(release(), release(type('Grade A+')), [
        release(type('grade a+')),
    ]), null);
    const live = release(asset);
    const lines = (...changes) => release(asset, ...changes);
    // A change saved before the other lines were live carries no key.
    strict_1.default.equal((0, index_js_3.returnedNameProblem)(live, lines(linesOf('Labour')), [
        lines(linesOf('Parts')),
    ]), '"Labour" would show the lines of "Parts" from before those were taken away. Make this change again: the new lines are then kept apart.', 'lines typed as Parts read Labour');
    strict_1.default.equal((0, index_js_3.returnedNameProblem)(live, lines({ ...linesOf('Labour'), key: 'labour' }), [
        lines(linesOf('Parts')),
    ]), null);
    strict_1.default.equal((0, index_js_3.returnedNameProblem)(release(), release(asset, linesOf('Labour')), [
        release(asset, linesOf('Parts')),
    ]), '"Labour" would show the lines of "Parts" from before those were taken away. Give "Asset" another name.');
    const further = lines(linesOf('Parts'));
    strict_1.default.equal((0, index_js_3.returnedNameProblem)(further, lines(linesOf('Parts'), linesOf('Class A+')), [
        lines(linesOf('Parts'), linesOf('Class A-')),
    ]), '"Class A+" would show the lines of "Class A-" from before those were taken away. Choose another name.');
});
