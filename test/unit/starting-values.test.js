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
/**
 * LOOKUP-KEEP-1: a field that starts from a linked record, as Customize, the
 * compiler and the exact arithmetic see it. What it does on PostgreSQL is in
 * test/postgres/starting-values.test.ts.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_fs_1 = require("node:fs");
const node_path_1 = require("node:path");
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const line_totals_js_1 = require("../../packages/canonical-model/src/line-totals.js");
const item_costs_js_1 = require("../../packages/canonical-model/src/item-costs.js");
const agreed_prices_js_1 = require("../../packages/runtime/src/agreed-prices.js");
const request_context_js_1 = require("../../packages/runtime/src/request-context.js");
const request_runtime_view_js_1 = require("../../packages/runtime/src/request-runtime-view.js");
const read_right_fixture_js_1 = require("../helpers/read-right-fixture.js");
const document_posting_engines_js_1 = require("../../packages/canonical-model/src/document-posting-engines.js");
const starting_value_schema_js_1 = require("../../packages/canonical-model/src/starting-value-schema.js");
const starting_value_js_1 = require("../../packages/canonical-model/src/starting-value.js");
const customization = __importStar(require("../../packages/customization/src/index.js"));
const index_js_2 = require("../../packages/customization/src/change-kinds/index.js");
const starting_value_offers_js_1 = require("../../packages/customization/src/starting-value-offers.js");
const starting_values_fixture_js_1 = require("../helpers/starting-values-fixture.js");
const base = JSON.parse((0, node_fs_1.readFileSync)((0, node_path_1.resolve)('apps/web/release/app.authored.json'), 'utf8'));
const parse = (input) => {
    const parsed = customization.parseCustomizationPatch(input);
    strict_1.default.equal(parsed.status, 'parsed', JSON.stringify(parsed));
    return parsed.patch;
};
const TYPES = (0, starting_values_fixture_js_1.changeSet)((0, starting_values_fixture_js_1.startingPatches)());
const apply = (...changes) => customization.applyCustomizationPatches(base, [TYPES, ...changes].map(parse));
const authored = (...changes) => {
    const applied = apply(...changes);
    strict_1.default.equal(applied.status, 'applied', JSON.stringify(applied).slice(0, 500));
    return applied.authored;
};
const refused = (...changes) => {
    const outcome = apply(...changes);
    strict_1.default.equal(outcome.status, 'refused');
    return outcome.message;
};
const normal = (source) => (0, index_js_1.normalizeApplicationPackage)(structuredClone(source));
const reader = (source) => Math.max(0, ...(0, document_posting_engines_js_1.postingOperationReaderFloors)(normal(source)));
const NAMES = {
    source: 'Cost of Material',
    otherwise: 'Set amount',
    bands: 'Markups',
    upTo: 'Cost up to',
    atLeast: 'List price of Material',
};
const rule = (over = {}) => ({
    kind: 'start',
    fieldId: 'f',
    relationId: 'r',
    sourceFieldId: 's',
    basisFieldId: 'b',
    referenceValueFieldId: 'k',
    names: NAMES,
    decimal: { precision: 20, scale: 2 },
    ...over,
});
const bands = [
    { upTo: null, percent: '35' },
    { upTo: '50', percent: '60' },
];
const marked = (sources, rows = bands) => (0, starting_value_js_1.startingValueOf)(rule({ bands: { entityId: 't', upToFieldId: 'u', percentFieldId: 'p' } }), { bands: rows, ...sources });
(0, node_test_1.default)('a mark-up by bands, exact to the cent', () => {
    strict_1.default.deepEqual(marked({ source: '20.00' }), {
        value: '32',
        basis: 'Cost of Material 20.00 plus 60 %',
    });
    for (const [cost, sells] of [
        ['50', '80'],
        ['50.00', '80'],
        ['50.01', '67.51'],
        ['100', '135'],
        ['0', '0'],
        ['0.01', '0.02'],
    ])
        strict_1.default.equal(marked({ source: cost }).value, sells, cost);
});
(0, node_test_1.default)('the list price only when it is higher, and alone where no cost is known', () => {
    strict_1.default.equal(marked({ source: '100', atLeast: '134.99' }).value, '135');
    strict_1.default.deepEqual(marked({ source: '100', atLeast: '140' }), {
        value: '140',
        basis: 'List price of Material',
    });
    strict_1.default.equal(marked({ source: '100', atLeast: '135.00' }).value, '135');
    strict_1.default.equal(marked({ source: null, atLeast: '140' }).value, '140');
    strict_1.default.deepEqual(marked({ source: null }), {
        value: null,
        basis: 'Nothing in “Cost of Material”',
    });
});
(0, node_test_1.default)('two rows for one cost, or a row without a percentage, are refused without an amount', () => {
    const twice = [...bands, { upTo: '50.00', percent: '70' }];
    strict_1.default.throws(() => marked({ source: '20' }, twice), (error) => error instanceof starting_value_js_1.StartingValueRefusal &&
        /Two records of “Markups” have the same “Cost up to”, or none/u.test(error.message) &&
        !/\d/u.test(error.message));
    // The same limit twice does not matter for a cost another row covers.
    strict_1.default.equal(marked({ source: '100' }, twice).value, '135');
    strict_1.default.throws(() => marked({ source: '100' }, [bands[0], { upTo: null, percent: '1' }]), /have the same “Cost up to”, or none/u);
    strict_1.default.equal(marked({ source: '9' }, [{ upTo: null, percent: '-100' }]).value, '0');
    for (const source of ['9', '0'])
        strict_1.default.throws(() => marked({ source }, [{ upTo: null, percent: '-100.01' }]), /takes off more than everything/u);
    strict_1.default.throws(() => (0, starting_value_js_1.markUpRowFor)([{ upTo: null, percent: null }], '1', NAMES), starting_value_js_1.StartingValueRefusal);
    strict_1.default.deepEqual(marked({ source: '51' }, [bands[1]]), {
        value: null,
        basis: 'No record of “Markups” covers it',
    });
});
(0, node_test_1.default)('otherwise, an agreed 0.00, and what is too large', () => {
    const plain = (sources) => (0, starting_value_js_1.startingValueOf)(rule(), { otherwise: '95.00', ...sources });
    strict_1.default.deepEqual(plain({ source: null }), {
        value: '95',
        basis: 'Set amount',
    });
    strict_1.default.equal(plain({ source: '0.00' }).value, '0');
    strict_1.default.equal(plain({ source: '85.00' }).basis, 'Cost of Material');
    strict_1.default.throws(() => (0, starting_value_js_1.startingValueOf)(rule({ decimal: { precision: 4, scale: 2 } }), {
        source: '100',
    }), starting_value_js_1.StartingValueRefusal);
});
(0, node_test_1.default)('the same amount is the same, however it is written', () => {
    strict_1.default.ok((0, starting_value_js_1.sameStartingValue)('85', '85.00'));
    strict_1.default.ok(!(0, starting_value_js_1.sameStartingValue)('85', '85.01'));
    strict_1.default.ok(!(0, starting_value_js_1.sameStartingValue)(null, '0'));
    const typed = (0, starting_value_js_1.typedOver)({ value: '85', basis: 'Hourly price of Customer' });
    strict_1.default.equal(typed, 'Typed over: Hourly price of Customer');
    strict_1.default.equal((0, starting_value_js_1.notTypedOver)(typed), 'Hourly price of Customer');
});
(0, node_test_1.default)('the shipped application holds nothing new, and a design without the rule neither', () => {
    strict_1.default.equal((0, starting_value_schema_js_1.declaresStartingValues)(base), false);
    strict_1.default.equal((0, starting_value_schema_js_1.declaresStartingValues)(authored()), false);
    strict_1.default.ok(reader(authored()) < starting_value_schema_js_1.STARTING_VALUE_OPERATION_READER);
});
(0, node_test_1.default)('the rule asks for reader 211, and is taken off again', () => {
    const ruled = authored(starting_values_fixture_js_1.hourlyRule, starting_values_fixture_js_1.sellingRule);
    strict_1.default.equal((0, starting_value_schema_js_1.declaresStartingValues)(ruled), true);
    strict_1.default.ok(reader(ruled) >= starting_value_schema_js_1.STARTING_VALUE_OPERATION_READER);
    const off = authored(starting_values_fixture_js_1.hourlyRule, {
        kind: 'declareStartingValue',
        entity: starting_values_fixture_js_1.hourlyRule.entity,
        fieldId: starting_values_fixture_js_1.HOURLY,
        remove: 'yes',
    });
    strict_1.default.equal((0, starting_value_schema_js_1.declaresStartingValues)(off), false);
    // Set again: the two evidence fields are found where they were.
    strict_1.default.equal((0, starting_value_schema_js_1.declaresStartingValues)(authored(starting_values_fixture_js_1.hourlyRule, {
        kind: 'declareStartingValue',
        entity: starting_values_fixture_js_1.hourlyRule.entity,
        fieldId: starting_values_fixture_js_1.HOURLY,
        remove: 'yes',
    }, starting_values_fixture_js_1.hourlyRule)), true);
});
(0, node_test_1.default)('a yes/no starts from the yes/no of a linked record', () => {
    const urgent = { label: 'Urgent', type: 'yesNo' };
    const fields = (0, starting_values_fixture_js_1.changeSet)([(0, starting_values_fixture_js_1.entity)('party'), (0, starting_values_fixture_js_1.entity)(starting_values_fixture_js_1.JOBS)].map((on) => ({
        kind: 'addField',
        entity: on,
        field: urgent,
    })));
    const starts = {
        kind: 'declareStartingValue',
        entity: (0, starting_values_fixture_js_1.entity)(starting_values_fixture_js_1.JOBS),
        fieldId: (0, starting_values_fixture_js_1.field)(`${starting_values_fixture_js_1.JOBS}_urgent`),
        from: `${(0, starting_values_fixture_js_1.relation)(`${starting_values_fixture_js_1.JOBS}_customer`)} ${(0, starting_values_fixture_js_1.field)('custom_party_urgent')}`,
    };
    const offer = (0, starting_value_offers_js_1.startingValueOffers)(authored(fields)).find(({ fieldId }) => fieldId === starts.fieldId);
    strict_1.default.ok(offer?.sources.some(({ value }) => value === starts.from));
    const ruled = authored(fields, starts);
    const kind = (id) => ruled.fields.find(({ fieldId }) => fieldId === id)
        ?.fieldType?.kind;
    strict_1.default.equal(kind(starts.fieldId), 'booleanFieldType');
    strict_1.default.equal(kind(`${starts.fieldId}_looked_up`), 'booleanFieldType');
    strict_1.default.equal(kind(`${starts.fieldId}_comes_from`), 'textFieldType');
});
(0, node_test_1.default)('the evidence is on the page, and on no form and in no list', () => {
    const ruled = authored(starting_values_fixture_js_1.hourlyRule, starting_values_fixture_js_1.sellingRule);
    const surfaces = ruled.surfaces;
    const evidence = /_(?:looked_up|comes_from)"/u;
    for (const surface of surfaces) {
        if (!String(surface.surfaceId).includes(`${starting_values_fixture_js_1.JOBS}_`))
            continue;
        const { form, list, documentEditor, composition } = surface;
        strict_1.default.doesNotMatch(JSON.stringify([form ?? 0, documentEditor ?? 0, list?.columns ?? 0]), evidence, String(surface.surfaceId));
        if (String(surface.surfaceId).endsWith(`${starting_values_fixture_js_1.JOBS}_detail`))
            strict_1.default.match(JSON.stringify(composition), evidence);
    }
});
(0, node_test_1.default)('what cannot hold is refused in words', () => {
    strict_1.default.match(refused({
        ...starting_values_fixture_js_1.hourlyRule,
        from: `${(0, starting_values_fixture_js_1.relation)(`${starting_values_fixture_js_1.JOBS}_customer`)} ${starting_values_fixture_js_1.HOURLY}`,
    }), /is not a field of the record this link points to/u);
    strict_1.default.match(refused({ ...starting_values_fixture_js_1.hourlyRule, from: `${(0, starting_values_fixture_js_1.relation)(`${starting_values_fixture_js_1.JOBS}_customer`)} none` }), /Choose from the listed fields/u);
    strict_1.default.match(refused({ ...starting_values_fixture_js_1.sellingRule, atLeast: starting_values_fixture_js_1.hourlyRule.from }), /another field of the same linked record/u);
    strict_1.default.match(refused({ ...starting_values_fixture_js_1.hourlyRule, otherwise: starting_values_fixture_js_1.hourlyRule.from }), /not both/u);
    strict_1.default.match(refused(starting_values_fixture_js_1.hourlyRule, starting_values_fixture_js_1.hourlyRule), /already starts as this/u);
    strict_1.default.match(refused(starting_values_fixture_js_1.LABOUR, { ...starting_values_fixture_js_1.hourlyRule, fieldId: starting_values_fixture_js_1.LABOUR.value.fieldId }), /not also computed/u);
    const usd = {
        kind: 'addField',
        entity: 'northstar.app:entity.party',
        field: {
            label: 'Price in dollars',
            type: 'money',
            currency: { kind: 'fixed', code: 'USD' },
        },
    };
    strict_1.default.match(refused(usd, {
        ...starting_values_fixture_js_1.hourlyRule,
        from: `${(0, starting_values_fixture_js_1.relation)(`${starting_values_fixture_js_1.JOBS}_customer`)} northstar.app:field.custom_party_price_in_dollars`,
    }), /not in the currency or unit of Hourly price; nothing is converted/u);
});
(0, node_test_1.default)('a role that reads the job and not its customer stops the rule, in words', () => {
    const jobs = authored(starting_values_fixture_js_1.LABOUR, starting_values_fixture_js_1.hourlyRule);
    const read = jobs.queries.find(({ queryId }) => queryId.endsWith(`query.${starting_values_fixture_js_1.JOBS}_get`)).permission.targetId;
    const bound = (role) => {
        const copy = structuredClone(jobs);
        if (role)
            copy.staffRoles.push({
                ...structuredClone(copy.staffRoles[0]),
                roleKey: 'job-reader',
                label: 'Job reader',
                applicationPermissions: [...role].sort(),
            });
        return (0, line_totals_js_1.bindLineTotals)(normal(copy));
    };
    strict_1.default.equal(bound(null).status, 'bound');
    const refusal = bound([read]);
    strict_1.default.equal(refusal.status, 'refused');
    strict_1.default.match(JSON.stringify(refusal), /Everyone who can see Hourly price must be able to see Hourly price on/u);
});
(0, node_test_1.default)('a total of started prices may stand on the job, and a formula reads one', () => {
    const ruled = authored(starting_values_fixture_js_1.LABOUR, starting_values_fixture_js_1.AMOUNT, starting_values_fixture_js_1.hourlyRule, starting_values_fixture_js_1.sellingRule, starting_values_fixture_js_1.PARTS_TOTAL);
    strict_1.default.equal((0, starting_value_schema_js_1.declaresStartingValues)(ruled), true);
});
(0, node_test_1.default)('the form and the assistant draft the same member', () => {
    const targets = customization.customizationTargets(normal(authored()));
    const offers = targets.startingValueOffers ?? [];
    const offer = offers.find((one) => one.fieldId === starting_values_fixture_js_1.HOURLY);
    strict_1.default.ok(offer);
    strict_1.default.deepEqual(offer.sources.map(({ value }) => value), 
    // MARKUP-1: beside the linked record, another amount of the job itself.
    [starting_values_fixture_js_1.hourlyRule.from, `this ${starting_values_fixture_js_1.LABOUR.value.fieldId}`]);
    strict_1.default.deepEqual((0, index_js_2.changeKindFormInput)(index_js_2.startingValueKind, offer, {
        from: starting_values_fixture_js_1.hourlyRule.from,
        otherwiseAmount: '95.00',
    }), starting_values_fixture_js_1.hourlyRule);
    const selling = offers.find((one) => one.fieldId === starting_values_fixture_js_1.SELLING);
    strict_1.default.ok(selling.sources.some(({ value }) => value === starting_values_fixture_js_1.sellingRule.from));
    strict_1.default.deepEqual(selling.markUps.map(({ value }) => value), [starting_values_fixture_js_1.sellingRule.markUp]);
    strict_1.default.ok(selling.markUps[0].label.startsWith('Markups: '));
    strict_1.default.ok(starting_values_fixture_js_1.BANDS && starting_values_fixture_js_1.OWN_PRICE);
});
(0, node_test_1.default)('the approver reads what it starts as, and that it then stays', () => {
    const before = normal(authored());
    const after = normal(authored(starting_values_fixture_js_1.hourlyRule, starting_values_fixture_js_1.sellingRule));
    const text = (0, starting_value_offers_js_1.startingValueChangeSentences)(before, after).join('\n');
    strict_1.default.match(text, /“Hourly price” on Jobs starts as “Hourly price of Customer”; where there is none, 95\.00\. It is filled in when a record is saved with the field empty/u);
    strict_1.default.match(text, /“Selling price” on Parts starts as “Cost of Material” with the mark-up of “Markups” .*, or “List price of Material” if higher\./u);
    strict_1.default.match(text, /changes no saved record/u);
    strict_1.default.deepEqual((0, starting_value_offers_js_1.startingValueChangeSentences)(after, after), []);
});
(0, node_test_1.default)('whoever takes the rule off reads what stays hidden', () => {
    const on = (one) => normal(authored(one));
    const off = (one) => (0, starting_value_offers_js_1.startingValueChangeSentences)(on(one), normal(authored())).join('\n');
    // A price agreed with a customer guards the amount itself.
    strict_1.default.match(off(starting_values_fixture_js_1.hourlyRule), /“Hourly price” on Jobs no longer starts as .* Saved records keep their values\. What it started as until now stays hidden: .* sees neither this field nor what shows where it came from, on new records too\./u);
    // What was looked up on a type the company built guards what tells it.
    strict_1.default.match(off(starting_values_fixture_js_1.sellingRule), /What shows where a saved value came from stays hidden from a person who may not read the records it was looked up in\. The value itself is shown/u);
});
(0, node_test_1.default)('a sum of the amounts, and a count of the lines above one, are guarded as the amount is', () => {
    const N = 'northstar.app:';
    const item = `${N}entity.item`;
    const cost = (0, item_costs_js_1.standardCostFieldIds)(item)[0];
    const view = {
        projections: {
            query: {
                payload: {
                    queries: [
                        { sourceEntityId: item },
                        {
                            rollups: [
                                {
                                    fieldId: 'dear',
                                    operator: 'count',
                                    filter: { left: { kind: 'field', fieldId: 'f' } },
                                },
                                { fieldId: 'sum', operator: 'sum', aggregandFieldId: 'f' },
                                { fieldId: 'all', operator: 'count' },
                            ],
                        },
                    ],
                },
            },
            operation: {
                payload: {
                    operations: [
                        {
                            inputContract: {
                                resolvedValues: [rule({ sourceFieldId: cost })],
                            },
                        },
                    ],
                },
            },
            surface: { payload: {} },
        },
    };
    const guarded = (0, agreed_prices_js_1.guardedFieldIds)(view);
    for (const id of ['f', 'b', 'k', 'sum', 'dear'])
        strict_1.default.ok(guarded.has(id), id);
    strict_1.default.ok(!guarded.has('all'));
});
(0, node_test_1.default)('where a value came from is asked of the right that reads that record, not its bookings', async () => {
    // A Visit with a calendar has a second single-record read, for its bookings,
    // that stands first and asks a right of its own.
    const pinned = (0, read_right_fixture_js_1.pinnedViewOf)((0, read_right_fixture_js_1.readRightRelease)()).projections;
    const digest = 'a'.repeat(64);
    const family = (familyId, payload) => ({
        artifactRoot: digest,
        familyId,
        instanceId: 'one',
        payload,
        payloadSchemaVersion: 'v1',
        semanticDigest: digest,
    });
    const identity = {
        tenantId: (0, node_crypto_1.randomUUID)(),
        environmentId: (0, node_crypto_1.randomUUID)(),
        principalId: (0, node_crypto_1.randomUUID)(),
    };
    const told = async (rights) => {
        const policy = {
            readCurrentVersion: async () => ({ policyVersion: '1' }),
            authorize: async ({ permissionId }) => ({
                decision: rights.includes(permissionId) ? 'ALLOW' : 'DENY',
                decisionVersion: request_runtime_view_js_1.CURRENT_POLICY_DECISION_VERSION,
                policyVersion: '1',
            }),
        };
        const entry = new request_runtime_view_js_1.AuthenticatedRequestRuntimeEntryAdapter(new request_context_js_1.AuthenticatedRequestEntryAdapter(async () => identity), {
            load: async () => ({
                ...identity,
                pointer: { fence: 1, pointerId: (0, node_crypto_1.randomUUID)() },
                release: { contentHash: digest, releaseId: (0, node_crypto_1.randomUUID)() },
                projections: {
                    agent: family(request_runtime_view_js_1.REQUEST_RUNTIME_PROJECTION_FAMILIES.agent, {}),
                    catalog: family(request_runtime_view_js_1.REQUEST_RUNTIME_PROJECTION_FAMILIES.catalog, {}),
                    operation: family(request_runtime_view_js_1.REQUEST_RUNTIME_PROJECTION_FAMILIES.operation, pinned.operation.payload),
                    query: family(request_runtime_view_js_1.REQUEST_RUNTIME_PROJECTION_FAMILIES.query, pinned.query.payload),
                    surface: family(request_runtime_view_js_1.REQUEST_RUNTIME_PROJECTION_FAMILIES.surface, pinned.surface.payload),
                },
                formerStarts: [
                    {
                        entityId: 'part',
                        fieldId: 'price',
                        basisFieldId: 'comes_from',
                        referenceValueFieldId: 'looked_up',
                        sources: ['northstar.app:entity.custom_visit'],
                        from: ['cost'],
                        copies: [],
                        markUp: [],
                        prices: [],
                    },
                ],
            }),
        }, policy);
        return entry.run({}, async (view) => {
            const hidden = await (0, agreed_prices_js_1.fieldsWithheldFrom)(policy, view, [
                'price',
                'comes_from',
                'looked_up',
            ]);
            return ['price', 'comes_from', 'looked_up'].filter((id) => !hidden.has(id));
        });
    };
    const queries = pinned.query.payload.queries.map(({ queryId }) => queryId);
    strict_1.default.ok(queries.indexOf(read_right_fixture_js_1.VISIT_BOOKING_DETAIL) < queries.indexOf(read_right_fixture_js_1.VISIT_GET));
    strict_1.default.deepEqual(await told([read_right_fixture_js_1.VISIT_BOOKINGS]), ['price']);
    strict_1.default.deepEqual(await told([read_right_fixture_js_1.VISIT_READ]), [
        'price',
        'comes_from',
        'looked_up',
    ]);
});
