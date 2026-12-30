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
 * LINK-START-1: every kind of field a person fills in may start from a linked
 * record, as Customize and the compiler see it. What it does on PostgreSQL is
 * in test/postgres/link-start.test.ts.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_path_1 = require("node:path");
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const document_posting_engines_js_1 = require("../../packages/canonical-model/src/document-posting-engines.js");
const line_totals_js_1 = require("../../packages/canonical-model/src/line-totals.js");
const link_start_js_1 = require("../../packages/canonical-model/src/link-start.js");
const record_members_js_1 = require("../../packages/canonical-model/src/record-members.js");
const schemas_js_1 = require("../../packages/canonical-model/src/schemas.js");
const starting_value_schema_js_1 = require("../../packages/canonical-model/src/starting-value-schema.js");
const starting_value_js_1 = require("../../packages/canonical-model/src/starting-value.js");
const customization = __importStar(require("../../packages/customization/src/index.js"));
const index_js_2 = require("../../packages/customization/src/change-kinds/index.js");
const starting_value_offers_js_1 = require("../../packages/customization/src/starting-value-offers.js");
const link_start_fixture_js_1 = require("../helpers/link-start-fixture.js");
const base = JSON.parse((0, node_fs_1.readFileSync)((0, node_path_1.resolve)('apps/web/release/app.authored.json'), 'utf8'));
const parse = (input) => {
    const parsed = customization.parseCustomizationPatch(input);
    strict_1.default.equal(parsed.status, 'parsed', JSON.stringify(parsed));
    return parsed.patch;
};
let typed;
const apply = (...changes) => {
    if (!typed) {
        const made = customization.applyCustomizationPatches(base, [
            parse(link_start_fixture_js_1.CUSTOMER_FIELD),
            parse(link_start_fixture_js_1.LINK_START_TYPES),
        ]);
        strict_1.default.equal(made.status, 'applied', JSON.stringify(made).slice(0, 500));
        typed = made.authored;
    }
    const from = typed;
    return changes.length
        ? customization.applyCustomizationPatches(from, changes.map(parse))
        : { status: 'applied', authored: from };
};
const authored = (...changes) => {
    const applied = apply(...changes);
    strict_1.default.equal(applied.status, 'applied', JSON.stringify(applied).slice(0, 500));
    return applied.authored;
};
const refused = (...changes) => {
    const outcome = apply(...changes);
    strict_1.default.equal(outcome.status, 'refused', 'nothing was refused');
    return outcome.message;
};
const normal = (source) => (0, index_js_1.normalizeApplicationPackage)(structuredClone(source));
const rulesOf = (source, of) => {
    const bound = (0, line_totals_js_1.bindLineTotals)(normal(source));
    strict_1.default.equal(bound.status, 'bound', JSON.stringify(bound).slice(0, 400));
    const { binding } = bound;
    return binding.resolved.get((0, link_start_fixture_js_1.entity)(of)) ?? [];
};
const offerOf = (source, fieldId) => (0, starting_value_offers_js_1.startingValueOffers)(source).find((one) => one.fieldId === fieldId);
/** What each kind of change adds: a field a person fills in, a value nobody
 * types, or no field at all. A new kind is in none of them, and fails here
 * until somebody says which. */
const FILLED = [
    'addField',
    'addRecordType',
    'addLineTable',
    'addLink',
    'addDateTimeField',
    'addAddressField',
];
const NEVER = {
    addDerivedValue: 'a total or a formula',
    addCalculatedDisplayField: 'a formula',
    declareNumbering: 'an automatic number',
    declareLifecycle: 'a stage',
    extendLifecycle: 'a stage',
    addDocumentField: 'a file, or a signature a person gives',
    addUploadCategory: 'files and photos',
    declareStartingValue: 'the evidence of a value that starts',
    addMeterReading: 'a reading of the day it is taken',
    addTimeEntries: 'clocked time',
    addWorkLog: 'the log of one day',
    declareOpenItem: 'a bill, written from what is billed',
    declareOpenItemApplication: 'a payment, written to the books',
    declareOpenItemCarryIn: 'an opening bill',
    declareDocumentTax: 'a tax amount',
    declareLineStock: 'stock',
    bindRatePlan: 'what is billed for a rate',
    declareDueTerms: 'the day a bill is due',
    declareOpenItemPosting: 'the books',
    declareBookingSlot: 'a booking',
};
(0, node_test_1.default)('every kind of field Customize knows starts, or is on the list of never', () => {
    const kinds = JSON.parse((0, node_fs_1.readFileSync)((0, node_path_1.resolve)('test/helpers/kinds-without-fields.json'), 'utf8'));
    const ruled = new Set([...FILLED, ...Object.keys(NEVER), ...kinds]);
    strict_1.default.deepEqual(customization.CUSTOMIZATION_PATCH_KINDS.filter((kind) => !ruled.has(kind)), [], 'a kind of change nobody has ruled on: does it add a field a person fills in?');
    // Each kind of field, in a design that has all of them on two linked types.
    const design = authored();
    const held = new Set(design.fields
        .filter(({ fieldId }) => fieldId.includes(`${link_start_fixture_js_1.CONTRACTS}_`))
        .map(({ fieldType }) => fieldType.kind));
    strict_1.default.deepEqual(schemas_js_1.FieldTypeSchema.options
        .map((one) => one.shape.kind.value)
        .filter((kind) => !held.has(kind)), 
    // The language has them; Customize cannot add them.
    ['moneyFieldType', 'timeFieldType']);
    strict_1.default.equal(link_start_fixture_js_1.EVERY_LOCAL.length, record_members_js_1.CUSTOM_FIELD_TYPES.length + 2);
    for (const local of link_start_fixture_js_1.EVERY_LOCAL) {
        const rule = (0, link_start_fixture_js_1.fromSite)(local);
        const offer = offerOf(design, rule.fieldId);
        strict_1.default.ok(offer?.sources.some(({ value }) => value === rule.from), `${local} is not offered: ${JSON.stringify(offer)}`);
    }
    const all = authored((0, link_start_fixture_js_1.changeSet)([...link_start_fixture_js_1.EVERY_LOCAL.map(link_start_fixture_js_1.fromSite), link_start_fixture_js_1.salesRule]));
    strict_1.default.equal(rulesOf(all, link_start_fixture_js_1.CONTRACTS).length, link_start_fixture_js_1.EVERY_LOCAL.length + 1);
});
(0, node_test_1.default)('a link starts from a link to the same record type', () => {
    const offer = offerOf(authored(), link_start_fixture_js_1.SALESPERSON);
    strict_1.default.deepEqual(offer.sources.map(({ label }) => label), [
        'Salesperson of the Customer',
        'Keyholder of the Site',
        'Salesperson of the Owner of the Site',
    ]);
    strict_1.default.deepEqual((0, index_js_2.changeKindFormInput)(index_js_2.startingValueKind, offer, { from: link_start_fixture_js_1.salesRule.from }), link_start_fixture_js_1.salesRule);
    const [rule] = rulesOf(authored(link_start_fixture_js_1.salesRule), link_start_fixture_js_1.CONTRACTS);
    strict_1.default.equal(rule.linkTo, (0, link_start_fixture_js_1.entity)(link_start_fixture_js_1.PEOPLE));
    strict_1.default.equal(rule.referenceValueFieldId, undefined);
    strict_1.default.deepEqual(rule.places.map(({ name }) => name), ['Salesperson of Customer']);
    strict_1.default.match(refused({
        ...link_start_fixture_js_1.salesRule,
        from: `${(0, link_start_fixture_js_1.relation)(`${link_start_fixture_js_1.CONTRACTS}_site`)} ${(0, link_start_fixture_js_1.relation)(`${link_start_fixture_js_1.SITES}_owner`)}`,
    }), /does not point to the same record type as Salesperson|does not point to the same record type/u);
});
(0, node_test_1.default)('several places in the owner’s order, one of them two links away', () => {
    const design = authored(link_start_fixture_js_1.leadRule);
    const [rule] = rulesOf(design, link_start_fixture_js_1.JOBS);
    strict_1.default.deepEqual(rule.places.map(({ name, through }) => [name, through ?? null]), [
        ['Salesperson of Customer', null],
        ['Keyholder of Site', null],
        ['Salesperson of Owner of Site', (0, link_start_fixture_js_1.relation)(`${link_start_fixture_js_1.SITES}_owner`)],
    ]);
    strict_1.default.match(refused({ ...link_start_fixture_js_1.leadRule, otherwise: link_start_fixture_js_1.leadRule.from }), /is named twice/u);
    const { otherwise: _left, ...without } = link_start_fixture_js_1.leadRule;
    void _left;
    strict_1.default.match(refused(without), /Say first what it starts as/u);
});
(0, node_test_1.default)('a choice fits when the list has every word of the other one', () => {
    const [rule] = rulesOf(authored((0, link_start_fixture_js_1.fromSite)('terms')), link_start_fixture_js_1.CONTRACTS);
    const option = (of, words) => `northstar.app:option.${of}_terms_${words}`;
    strict_1.default.deepEqual(rule.places[0].options, {
        [option(link_start_fixture_js_1.SITES, 'weekly')]: option(link_start_fixture_js_1.CONTRACTS, 'weekly'),
        [option(link_start_fixture_js_1.SITES, 'monthly')]: option(link_start_fixture_js_1.CONTRACTS, 'monthly'),
    });
    const more = {
        kind: 'addChoice',
        enumField: (0, link_start_fixture_js_1.field)(`${link_start_fixture_js_1.SITES}_terms`),
        option: 'Never',
    };
    const wider = customization.applyCustomizationPatches(authored(), [
        parse(more),
        parse((0, link_start_fixture_js_1.fromSite)('terms')),
    ]);
    strict_1.default.equal(wider.status, 'refused');
    strict_1.default.match(wider.message, /Terms does not have the choice “Never” of “Terms of Site”\. Add it to Terms first/u);
});
(0, node_test_1.default)('a link that is more than a name is closed, and says why', () => {
    const customer = (0, link_start_fixture_js_1.relation)(`${link_start_fixture_js_1.JOBS}_customer`);
    const fromOwner = {
        kind: 'declareStartingValue',
        entity: (0, link_start_fixture_js_1.entity)(link_start_fixture_js_1.JOBS),
        fieldId: customer,
        from: `${(0, link_start_fixture_js_1.relation)(`${link_start_fixture_js_1.JOBS}_site`)} ${(0, link_start_fixture_js_1.relation)(`${link_start_fixture_js_1.SITES}_owner`)}`,
    };
    strict_1.default.equal(offerOf(authored(), customer).closed, undefined);
    authored(fromOwner);
    // Whose records a role sees.
    const design = structuredClone(authored());
    design.roleReads = [
        {
            schemaVersion: 'v6',
            roleKey: 'x',
            entityId: (0, link_start_fixture_js_1.entity)(link_start_fixture_js_1.JOBS),
            ownRelationId: link_start_fixture_js_1.LEAD,
        },
    ];
    const offer = offerOf(design, link_start_fixture_js_1.LEAD);
    strict_1.default.equal(offer.onlySuggested, 'it decides whose records a role sees');
    strict_1.default.match(index_js_2.startingValueKind.builder.offerLabel(offer), /^Lead of Jobs: only suggested on the form, because it decides whose/u);
    // The form drafts it as a suggestion, and only so it is taken.
    const drafted = (0, index_js_2.changeKindFormInput)(index_js_2.startingValueKind, offer, {
        from: link_start_fixture_js_1.leadRule.from,
    });
    strict_1.default.equal(drafted.suggest, 'yes');
    const [rule] = rulesOf(authored(drafted), link_start_fixture_js_1.JOBS);
    strict_1.default.equal(rule.suggest, true);
    const kept = structuredClone(authored(drafted));
    kept.dueRules = [{ aboutRelationId: link_start_fixture_js_1.LEAD }];
    strict_1.default.equal((0, link_start_js_1.startedLinkProblem)(kept, () => 'Lead'), null);
    const text = (0, starting_value_offers_js_1.startingValueChangeSentences)(normal(authored()), normal(authored(drafted))).join('\n');
    strict_1.default.match(text, /the form of a new record suggests “Salesperson of Customer”/u);
    strict_1.default.match(text, /Nothing is filled in without a person/u);
    strict_1.default.match(refused({ ...(0, link_start_fixture_js_1.fromSite)('terms'), suggest: 'yes' }), /only a link is suggested on the form/u);
});
(0, node_test_1.default)('each use of a link: only a name, or more than one, and why', () => {
    const relations = [{ relationId: link_start_fixture_js_1.LEAD }, { relationId: 'other' }];
    const why = (definition) => (0, link_start_js_1.linkIsMoreThanAName)({ relations, ...definition }, link_start_fixture_js_1.LEAD);
    const list = (body) => ({ surfaces: [{ list: body }] });
    const move = (kind) => ({
        stateMachines: [
            { transitions: [{ conditions: [{ kind, relationId: link_start_fixture_js_1.LEAD }] }] },
        ],
    });
    const OPEN = {
        'a list column': list({ columns: [{ field: link_start_fixture_js_1.LEAD }] }),
        'a saved view, "mine" too': list({
            views: [{ filters: [{ field: link_start_fixture_js_1.LEAD, op: 'mine' }] }],
        }),
        'a report grouped by it': {
            surfaces: [{ report: { body: { links: [{ via: [link_start_fixture_js_1.LEAD] }] } } }],
        },
        'the filter of another picker': {
            surfaces: [
                {
                    documentEditor: {
                        headerFields: [{ reference: { within: { relationId: link_start_fixture_js_1.LEAD } } }],
                    },
                },
            ],
        },
        'a printed paper': { documentTemplateRevisions: [{ rows: [link_start_fixture_js_1.LEAD] }] },
        'a total': { rollups: [{ relationId: link_start_fixture_js_1.LEAD }] },
        'a check that refuses': {
            formulaRules: [{ predicate: { left: { relationIds: [link_start_fixture_js_1.LEAD] } } }],
        },
        'two links agree': move('linksAgree'),
        'a button copies it to a plain link': {
            documentGenerations: [
                { target: { header: [{ from: link_start_fixture_js_1.LEAD, to: 'other' }] } },
            ],
        },
        'another value starts through it': {
            resolvedValues: [{ relationId: link_start_fixture_js_1.LEAD }],
        },
    };
    for (const [use, definition] of Object.entries(OPEN))
        strict_1.default.equal(why(definition), null, use);
    const CLOSED = {
        'own records': [
            { roleReads: [{ ownRelationId: link_start_fixture_js_1.LEAD }] },
            /whose records a role sees/u,
        ],
        'own work': [move('ownWork'), /what a person may see or do/u],
        'who a sign-in is linked to, also by a filter': [
            { staffRoles: [{ eligibility: { relationId: link_start_fixture_js_1.LEAD } }] },
            /what a person may see or do/u,
        ],
        'an approval': [
            { operations: [{ approval: { byRelationId: link_start_fixture_js_1.LEAD } }] },
            /who approves/u,
        ],
        'who signs': [
            { customerLinks: [{ contactRelationId: link_start_fixture_js_1.LEAD }] },
            /who is sent something/u,
        ],
        'who is mailed': [
            { documentEmails: [{ customerRelationId: link_start_fixture_js_1.LEAD }] },
            /who is sent something/u,
        ],
        'a booking': [
            { operations: [{ booking: { of: link_start_fixture_js_1.LEAD } }] },
            /bookings are made/u,
        ],
        stock: [{ operations: [{ lineStock: { from: link_start_fixture_js_1.LEAD } }] }, /stock/u],
        'the billed customer': [
            { openItems: [{ counterpartyRelationId: link_start_fixture_js_1.LEAD }] },
            /bills or the books/u,
        ],
        'a shop that marks the books': [
            { ledgerDimensions: [{ goodsLinks: [link_start_fixture_js_1.LEAD] }] },
            /bills or the books/u,
        ],
        'an ordered cost': [
            { orderedCosts: [{ relationId: link_start_fixture_js_1.LEAD }] },
            /costs, limits/u,
        ],
        'a follower': [
            { recordFollowers: [{ above: { relationId: link_start_fixture_js_1.LEAD } }] },
            /costs, limits or what is due/u,
        ],
        'a due rule': [{ dueRules: [{ aboutRelationId: link_start_fixture_js_1.LEAD }] }, /what is due/u],
        'a stored formula': [
            { derivedDecimals: [{ expression: { relationId: link_start_fixture_js_1.LEAD } }] },
            /a calculation reads through it/u,
        ],
        'an hour rate of a bill button': [
            {
                documentGenerations: [
                    { target: { lines: { rate: { relationId: link_start_fixture_js_1.LEAD } } } },
                ],
            },
            /prices and bills are made by it/u,
        ],
        'a button copies it to the billed customer': [
            {
                documentGenerations: [
                    { target: { header: [{ from: link_start_fixture_js_1.LEAD, to: 'other' }] } },
                ],
                openItems: [{ counterpartyRelationId: 'other' }],
            },
            /copies it into a link of which this holds: bills or the books/u,
        ],
        'a credit limit': [move('creditLimit'), /another part|costs, limits/u],
        'something new': [
            { somethingNew: [{ by: link_start_fixture_js_1.LEAD }] },
            /another part of the application works by it/u,
        ],
    };
    for (const [use, [definition, words]] of Object.entries(CLOSED))
        strict_1.default.match(why(definition) ?? 'open', words, use);
});
(0, node_test_1.default)('a use added after the rule is refused, and both ways out are named', () => {
    const design = structuredClone(authored(link_start_fixture_js_1.leadRule));
    design.customerLinks = [{ contactRelationId: link_start_fixture_js_1.LEAD }];
    const said = (0, link_start_js_1.startedLinkProblem)(design, () => 'Lead');
    strict_1.default.match(said, /“Lead” cannot be filled in by itself/u);
    strict_1.default.match(said, /because it decides who is sent something/u);
    strict_1.default.match(said, /Take that rule off .* or let it only suggest a value/u);
    strict_1.default.match(said, /or leave this change out/u);
    // The compiler says the same of a design that holds both.
    delete design.customerLinks;
    const both = normal(design);
    const bound = (0, line_totals_js_1.bindLineTotals)({
        ...both,
        dueRules: [{ aboutRelationId: link_start_fixture_js_1.LEAD }],
    });
    strict_1.default.equal(bound.status, 'refused');
    strict_1.default.match(JSON.stringify(bound), /what is due are worked out by it/u);
});
(0, node_test_1.default)('a use of a field added after the rule names the ways out too', () => {
    const NOTE = (0, link_start_fixture_js_1.fromSite)('access_note');
    const both = normal(authored(NOTE));
    const bound = (0, line_totals_js_1.bindLineTotals)({
        ...both,
        meterReadings: [{ readsFieldId: NOTE.fieldId }],
    });
    strict_1.default.equal(bound.status, 'refused');
    strict_1.default.match(JSON.stringify(bound), /Access note, which starts as Access note of Site, .*Take that rule off .*or leave this change out/u);
});
(0, node_test_1.default)('a line starts from the record it stands on, and from one link further', () => {
    const LINES = `${link_start_fixture_js_1.CONTRACTS}_lines`;
    const lines = {
        kind: 'addLineTable',
        entity: (0, link_start_fixture_js_1.entity)(link_start_fixture_js_1.CONTRACTS),
        label: 'Units',
        fields: [
            { label: 'What', type: 'text' },
            { label: 'Discount', type: 'decimal', scale: 2 },
        ],
    };
    const parent = (0, link_start_fixture_js_1.relation)(`${LINES}_parent`);
    const design = authored(lines);
    const what = offerOf(design, (0, link_start_fixture_js_1.field)(`${LINES}_what`));
    strict_1.default.ok(what.sources.some(({ value }) => value === `${parent} ${(0, link_start_fixture_js_1.field)(`${link_start_fixture_js_1.CONTRACTS}_access_note`)}`), JSON.stringify(what));
    const discount = {
        kind: 'declareStartingValue',
        entity: (0, link_start_fixture_js_1.entity)(LINES),
        fieldId: (0, link_start_fixture_js_1.field)(`${LINES}_discount`),
        from: `${parent} ${(0, link_start_fixture_js_1.field)(`${link_start_fixture_js_1.CONTRACTS}_discount`)}`,
    };
    const far = {
        ...discount,
        fieldId: (0, link_start_fixture_js_1.field)(`${LINES}_what`),
        from: `${parent} ${(0, link_start_fixture_js_1.relation)(`${link_start_fixture_js_1.CONTRACTS}_site`)} ${(0, link_start_fixture_js_1.field)(`${link_start_fixture_js_1.SITES}_access_note`)}`,
    };
    strict_1.default.equal(rulesOf(authored(lines, discount), LINES)[0].places, undefined, 'an amount from the record of the line needs no new reader');
    strict_1.default.equal(rulesOf(authored(lines, far), LINES).length, 1);
});
(0, node_test_1.default)('a circle of links, a unique text and a picked record are refused in words', () => {
    const site = {
        kind: 'declareStartingValue',
        entity: (0, link_start_fixture_js_1.entity)(link_start_fixture_js_1.JOBS),
        fieldId: (0, link_start_fixture_js_1.relation)(`${link_start_fixture_js_1.JOBS}_site`),
        from: `${(0, link_start_fixture_js_1.relation)(`${link_start_fixture_js_1.JOBS}_customer`)} ${(0, link_start_fixture_js_1.relation)('custom_party_main_site')}`,
    };
    const customer = {
        ...site,
        fieldId: (0, link_start_fixture_js_1.relation)(`${link_start_fixture_js_1.JOBS}_customer`),
        from: `${(0, link_start_fixture_js_1.relation)(`${link_start_fixture_js_1.JOBS}_site`)} ${(0, link_start_fixture_js_1.relation)(`${link_start_fixture_js_1.SITES}_owner`)}`,
    };
    const shop = (0, link_start_fixture_js_1.changeSet)([
        { ...type('Shops'), companyOwnership: 'tenantShared' },
        (0, link_start_fixture_js_1.link)('custom_shops', 'party', 'Runs for'),
        (0, link_start_fixture_js_1.link)('party', 'custom_shops', 'Main site'),
        (0, link_start_fixture_js_1.link)(link_start_fixture_js_1.JOBS, 'custom_shops', 'Shop'),
    ]);
    const shopRule = {
        ...site,
        fieldId: (0, link_start_fixture_js_1.relation)(`${link_start_fixture_js_1.JOBS}_shop`),
    };
    authored(shop, shopRule);
    strict_1.default.match(refused(shop, shopRule, {
        ...customer,
        from: `${(0, link_start_fixture_js_1.relation)(`${link_start_fixture_js_1.JOBS}_shop`)} ${(0, link_start_fixture_js_1.relation)('custom_shops_runs_for')}`,
    }), /round in a circle/u);
    const unique = {
        kind: 'addField',
        entity: (0, link_start_fixture_js_1.entity)(link_start_fixture_js_1.CONTRACTS),
        field: { label: 'Reference', type: 'text', unique: 'company' },
    };
    strict_1.default.match(refused(unique, {
        ...(0, link_start_fixture_js_1.fromSite)('access_note'),
        fieldId: (0, link_start_fixture_js_1.field)(`${link_start_fixture_js_1.CONTRACTS}_reference`),
    }), /must be different on every record/u);
});
const type = (label) => ({
    kind: 'addRecordType',
    label,
    fields: [{ label: 'Name', type: 'text', required: true }],
});
(0, node_test_1.default)('the rule asks for its own reader; one that existed keeps its own', () => {
    const reader = (...changes) => Math.max(0, ...(0, document_posting_engines_js_1.postingOperationReaderFloors)(normal(authored(...changes))));
    strict_1.default.ok(reader(link_start_fixture_js_1.salesRule) >= starting_value_schema_js_1.START_PLACES_OPERATION_READER);
    strict_1.default.ok(reader((0, link_start_fixture_js_1.fromSite)('access_note')) >= starting_value_schema_js_1.START_PLACES_OPERATION_READER);
    strict_1.default.ok(reader((0, link_start_fixture_js_1.fromSite)('day_price')) < starting_value_schema_js_1.START_PLACES_OPERATION_READER);
    strict_1.default.equal(rulesOf(authored((0, link_start_fixture_js_1.fromSite)('day_price')), link_start_fixture_js_1.CONTRACTS)[0].places, undefined);
});
(0, node_test_1.default)('a currency is looked up once, when the record is made', () => {
    const [rule] = rulesOf(authored((0, link_start_fixture_js_1.fromSite)('paid_in')), link_start_fixture_js_1.CONTRACTS);
    strict_1.default.equal(rule.once, true);
});
(0, node_test_1.default)('the approver reads the places, what stays and what a link may not become', () => {
    const text = (0, starting_value_offers_js_1.startingValueChangeSentences)(normal(authored()), normal(authored(link_start_fixture_js_1.leadRule))).join('\n');
    strict_1.default.match(text, /“Lead” on Jobs starts as “Salesperson of Customer”; where there is none, “Keyholder of Site”; where there is none, “Salesperson of Owner of Site”\. It is filled in/u);
    // Only an amount is filled in on a record that was saved before.
    strict_1.default.match(text, /when a record is made with it empty\. A record saved before this change gets nothing\./u);
    strict_1.default.match(text, /what they chose stays/u);
    strict_1.default.match(text, /the page says so without naming the record/u);
    strict_1.default.match(text, /it cannot be made to decide what somebody sees/u);
});
(0, node_test_1.default)('what the evidence says decides who chose it, and names no record', () => {
    const names = ['Salesperson of Customer'];
    const chosen = (0, starting_value_js_1.chosenByPerson)(names[0], names);
    strict_1.default.equal(chosen, 'Chosen by a person, not “Salesperson of Customer”');
    for (const said of [chosen, (0, starting_value_js_1.chosenByPerson)(null, []), starting_value_js_1.LEFT_EMPTY])
        strict_1.default.ok((0, starting_value_js_1.saysChosen)(said), said);
    for (const said of [names[0], 'Nothing in “Salesperson of Customer”', null])
        strict_1.default.ok(!(0, starting_value_js_1.saysChosen)(said), String(said));
    strict_1.default.equal((0, starting_value_js_1.nothingInPlaces)([{ name: names[0], why: 'unseen' }], names), 'Not filled in: “Salesperson of Customer” is not shown to you');
    strict_1.default.equal((0, starting_value_js_1.nothingInPlaces)([{ name: 'A' }, { name: 'B' }], []), 'Nothing in “A” or “B”');
    strict_1.default.ok((0, starting_value_js_1.nothingInPlaces)([{ name: 'x'.repeat(170) }, { name: 'y'.repeat(170) }], ['x'.repeat(170), 'y'.repeat(170)]).length <= 240);
    strict_1.default.ok((0, starting_value_js_1.samePlaceValue)({ revision: '1', a: { b: 1, c: 2 } }, { a: { c: 2, b: 1 }, revision: '2' }));
    strict_1.default.ok(!(0, starting_value_js_1.samePlaceValue)({ a: 1 }, { a: 2 }));
    strict_1.default.ok(!(0, starting_value_js_1.samePlaceValue)({ a: 1 }, null));
});
(0, node_test_1.default)('the assistant makes the same rule from one sentence, a suggestion included', async () => {
    const draft = async (design, sentence, wanted) => {
        const targets = customization.customizationTargets(normal(design));
        const offers = customization.changeKindOffers(index_js_2.startingValueKind, targets);
        const offer = offers.find((one) => one.fieldId === wanted.fieldId);
        strict_1.default.ok(offer, 'the form offers it');
        const { kind: _kind, entity: _entity, fieldId: _field, ...typedIn } = wanted;
        void [_kind, _entity, _field];
        const input = customization.changeKindFormInput(index_js_2.startingValueKind, offer, typedIn);
        strict_1.default.deepEqual(input, wanted);
        const [built] = customization.changeKindMembers(index_js_2.startingValueKind, input, targets);
        const answers = [
            {
                name: customization.CHOOSE_CUSTOMIZATION_KINDS_TOOL,
                input: { kinds: ['declareStartingValue'] },
            },
            { name: customization.DRAFT_CUSTOMIZATION_TOOL, input },
        ];
        let turn = 0;
        const model = {
            modelId: 'link-start',
            next() {
                const answer = answers[turn];
                turn += 1;
                return Promise.resolve({
                    text: answer ? '' : 'no tool',
                    toolCalls: answer ? [{ id: `c${String(turn)}`, ...answer }] : [],
                });
            },
        };
        const result = await customization.draftPatchFromRequest(model, sentence, targets, { maximumRepairs: 0 });
        strict_1.default.ok('status' in result && result.status === 'parsed', JSON.stringify(result).slice(0, 400));
        strict_1.default.deepEqual(result.patch, built);
    };
    await draft(authored(), 'A contract gets the salesperson of its customer', link_start_fixture_js_1.salesRule);
    await draft(authored(), 'The lead of a job is the salesperson of its customer, otherwise the keyholder of the site, otherwise the salesperson of the owner of the site', link_start_fixture_js_1.leadRule);
    await draft(authored(), 'Suggest the salesperson of the customer as the lead of a job, but let a person save it', { ...link_start_fixture_js_1.leadRule, suggest: 'yes' });
});
(0, node_test_1.default)('two further links to one record type keep their own names', () => {
    const more = (0, link_start_fixture_js_1.changeSet)(['First help', 'Second help'].map((label) => (0, link_start_fixture_js_1.link)(link_start_fixture_js_1.CONTRACTS, link_start_fixture_js_1.PEOPLE, label)));
    const labels = (0, starting_value_offers_js_1.startingValueOffers)(authored(more))
        .map(({ label }) => label)
        .filter((label) => /help of Contracts/u.test(label));
    strict_1.default.deepEqual(labels, [
        'First help of Contracts',
        'Second help of Contracts',
    ]);
});
(0, node_test_1.default)('a value that could not follow, or has to be filled in, says that it stays', () => {
    const [refused, required] = [
        (0, starting_value_js_1.couldNotFollow)('Gate of Site', []),
        (0, starting_value_js_1.staysFilled)('Nothing in “Salesperson of Customer”', []),
    ];
    strict_1.default.equal(refused, 'Stays as it was: “Gate of Site” could not be filled in here');
    strict_1.default.equal(required, 'Stays as it was: it must be filled in. Nothing in “Salesperson of Customer”');
    // An amount is named; who may not see it reads none of these words.
    const amount = (0, starting_value_js_1.staysFilled)('Nothing in “Day price of Site”', [], { decimal: { precision: 12, scale: 2 } }, '85');
    strict_1.default.equal(amount, 'Stays at 85.00: it must be filled in. Nothing in “Day price of Site”');
    // Nobody chose it, so with the next link it follows again.
    for (const one of [refused, required, amount])
        strict_1.default.deepEqual([(0, starting_value_js_1.saysStays)(one), (0, starting_value_js_1.saysChosen)(one)], [true, false]);
    strict_1.default.ok((0, starting_value_js_1.couldNotFollow)('x'.repeat(300), ['x'.repeat(300)]).length <= 240);
});
