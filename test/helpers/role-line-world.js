"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.COMPANY = exports.hiddenPriceRule = exports.ownJobRule = exports.lineChanges = exports.BASE_UNIT = exports.PLAN = exports.QUOTE = exports.GRADING = exports.BOOK = exports.GRADE = exports.OFFER = exports.PACKED = exports.PACKING = exports.PARCEL = exports.SHIPMENT = exports.PLACING = exports.CALL = exports.GOODS = exports.ARRIVAL = void 0;
exports.saidOf = saidOf;
exports.lineWorld = lineWorld;
/**
 * ROLE-LINE-1: a shop whose records link to the shared lists, each with a rule
 * that compares what is typed with a field of the linked record. Ana may do
 * everything; Ben holds roles of single companies, which see a shared list by
 * a tick only. Test words: no runtime code knows them.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const document_generation_draft_js_1 = require("../../packages/customization/src/document-generation-draft.js");
const targets_js_1 = require("../../packages/customization/src/targets.js");
const validation_draft_js_1 = require("../../packages/customization/src/validation-draft.js");
const agent_world_js_1 = require("../agent/agent-world.js");
Object.defineProperty(exports, "COMPANY", { enumerable: true, get: function () { return agent_world_js_1.COMPANY; } });
const role_reads_fixture_js_1 = require("./role-reads-fixture.js");
const role_reads_world_js_1 = require("./role-reads-world.js");
exports.ARRIVAL = 'custom_arrivals';
exports.GOODS = `${exports.ARRIVAL}_lines`;
exports.CALL = 'custom_calls';
exports.PLACING = 'custom_placings';
exports.SHIPMENT = 'custom_shipments';
exports.PARCEL = `${exports.SHIPMENT}_lines`;
exports.PACKING = 'custom_packings';
exports.PACKED = `${exports.PACKING}_lines`;
exports.OFFER = 'custom_offers';
/** A field the company added to items itself. */
exports.GRADE = 'custom_item_grade';
exports.BOOK = 'custom_price_books';
exports.GRADING = 'custom_gradings';
exports.QUOTE = 'custom_quotes';
exports.PLAN = 'custom_plans';
/** The words of F1's rule, for a wrong unit or quantity. */
exports.BASE_UNIT = "Enter a positive quantity in the selected item's base unit.";
const text = (label) => ({ label, type: 'text' });
const type = (label, fields = [], companyOwnership = 'entityOwned') => ({
    kind: 'addRecordType',
    label,
    companyOwnership,
    fields: [{ label: 'Name', type: 'text', required: true }, ...fields],
});
const link = (from, label, to, required = false) => ({
    kind: 'addLink',
    entity: (0, role_reads_fixture_js_1.entity)(from),
    label,
    target: (0, role_reads_fixture_js_1.entity)(to),
    required,
});
const lines = (local, label) => ({
    kind: 'addLineTable',
    entity: (0, role_reads_fixture_js_1.entity)(local),
    label,
    fields: [text('Item said')],
});
const cad = (label) => ({
    label,
    type: 'money',
    currency: { kind: 'fixed', code: 'CAD' },
});
const targetOf = (authored, local) => {
    const target = (0, targets_js_1.customizationTargets)((0, document_generation_draft_js_1.catalogDefinition)(authored)).validationTargets?.find((one) => one.entityId === (0, role_reads_fixture_js_1.entity)(local));
    strict_1.default.ok(target, local);
    return target;
};
/** Never a unique field of the linked record: the go-live check cannot make its
 * examples of such a rule. What is typed in `from` stands against a field of the linked record. */
const against = (local, from, operator, through, other, message) => (authored) => (0, validation_draft_js_1.fieldComparisonValidationDraft)(targetOf(authored, local), {
    fieldId: (0, role_reads_fixture_js_1.field)(`${local}_${from}`),
    operator,
    relationId: (0, role_reads_fixture_js_1.relation)(`${local}_${through}`),
    otherFieldId: (0, role_reads_fixture_js_1.field)(other),
    message,
});
/** F1's rule: the unit is the item's, and the quantity is above nothing. */
const baseUnit = (authored) => {
    const unit = against(exports.GOODS, 'unit', 'equal', 'product', 'item_base_unit', exports.BASE_UNIT)(authored);
    const above = (0, validation_draft_js_1.literalValidationDraft)(targetOf(authored, exports.GOODS), {
        fieldId: (0, role_reads_fixture_js_1.field)(`${exports.GOODS}_received`),
        check: 'minimum',
        limit: '0',
        message: exports.BASE_UNIT,
    }).rule.predicate;
    return {
        ...unit,
        rule: {
            ...unit.rule,
            fieldAnchors: [(0, role_reads_fixture_js_1.field)(`${exports.GOODS}_unit`), (0, role_reads_fixture_js_1.field)(`${exports.GOODS}_received`)],
            predicate: {
                kind: 'all',
                schemaVersion: unit.rule.schemaVersion,
                terms: [
                    unit.rule.predicate,
                    { ...above, operator: 'greaterThan' },
                ],
            },
        },
    };
};
exports.lineChanges = [
    {
        kind: 'changeSet',
        patches: [
            type('Arrivals'),
            {
                kind: 'addLineTable',
                entity: (0, role_reads_fixture_js_1.entity)(exports.ARRIVAL),
                label: 'Goods',
                fields: [
                    { label: 'Received', type: 'decimal', scale: 2, required: true },
                    { label: 'Unit', type: 'text', required: true },
                ],
            },
            link(exports.GOODS, 'Product', 'item', true),
            type('Calls', [text('Name said')]),
            link(exports.CALL, 'Customer', 'party'),
            type('Placings', [text('Name said')]),
            link(exports.PLACING, 'Place', 'location'),
            type('Offers', [text('Item said'), cad('Price')]),
            link(exports.OFFER, 'Product', 'item'),
            type('Gradings', [text('Grade said')]),
            link(exports.GRADING, 'Product', 'item'),
            type('Quotes', [cad('At least')]),
            link(exports.QUOTE, 'Offer', exports.OFFER),
            // A button on a shipment packs its parcels: the lines are made by it.
            type('Shipments'),
            lines(exports.SHIPMENT, 'Parcels'),
            link(exports.PARCEL, 'Product', 'item'),
            type('Packings'),
            link(exports.PACKING, 'Shipment', exports.SHIPMENT),
            lines(exports.PACKING, 'Packed'),
            link(exports.PACKED, 'Product', 'item'),
            // A field the company added to items itself: no tick shows it.
            { kind: 'addField', entity: (0, role_reads_fixture_js_1.entity)('item'), field: text('Grade') },
            type('Price books', [text('Code')], 'tenantShared'),
            type('Plans', [text('Code said')]),
            link(exports.PLAN, 'Price book', exports.BOOK),
            {
                kind: 'addField',
                entity: (0, role_reads_fixture_js_1.entity)(role_reads_fixture_js_1.VISIT),
                field: { label: 'Worth', type: 'decimal', scale: 2 },
            },
        ],
    },
    baseUnit,
    against(exports.CALL, 'name_said', 'equal', 'customer', 'party_name', 'That is not the name of this customer.'),
    against(exports.PLACING, 'name_said', 'equal', 'place', 'location_name', 'That is not the name of this place.'),
    against(exports.OFFER, 'item_said', 'equal', 'product', 'item_name', 'That is not the name of this product.'),
    against(exports.GRADING, 'grade_said', 'equal', 'product', exports.GRADE, 'That is not the grade of this product.'),
    against(exports.PLAN, 'code_said', 'equal', 'price_book', `${exports.BOOK}_code`, 'That is not the code of this price book.'),
    against(exports.PACKED, 'item_said', 'equal', 'product', 'item_name', 'That is not the name of this product.'),
    {
        kind: 'declareDocumentGeneration',
        schemaVersion: 'v6',
        label: 'Pack',
        source: (0, role_reads_fixture_js_1.entity)(exports.SHIPMENT),
        target: {
            kind: 'create',
            entity: (0, role_reads_fixture_js_1.entity)(exports.PACKING),
            backLink: (0, role_reads_fixture_js_1.relation)(`${exports.PACKING}_shipment`),
            header: [
                { from: (0, role_reads_fixture_js_1.field)(`${exports.SHIPMENT}_name`), to: (0, role_reads_fixture_js_1.field)(`${exports.PACKING}_name`) },
            ],
            lines: {
                from: (0, role_reads_fixture_js_1.relation)(`${exports.PARCEL}_parent`),
                to: (0, role_reads_fixture_js_1.relation)(`${exports.PACKED}_parent`),
                map: [
                    {
                        from: (0, role_reads_fixture_js_1.field)(`${exports.PARCEL}_item_said`),
                        to: (0, role_reads_fixture_js_1.field)(`${exports.PACKED}_item_said`),
                    },
                    {
                        from: (0, role_reads_fixture_js_1.relation)(`${exports.PARCEL}_product`),
                        to: (0, role_reads_fixture_js_1.relation)(`${exports.PACKED}_product`),
                    },
                ],
            },
            repeat: 'eachPress',
        },
    },
    // The price of an offer starts from what the product costs, so who may not
    // read costs is not shown it (LOOKUP-KEEP-1).
    {
        kind: 'declareStartingValue',
        entity: (0, role_reads_fixture_js_1.entity)(exports.OFFER),
        fieldId: (0, role_reads_fixture_js_1.field)(`${exports.OFFER}_price`),
        from: `${(0, role_reads_fixture_js_1.relation)(`${exports.OFFER}_product`)} ${(0, role_reads_fixture_js_1.field)('item_standard_cost_cad')}`,
    },
    against(exports.QUOTE, 'at_least', 'lessThanOrEqual', 'offer', `${exports.OFFER}_price`, 'The offer is lower than that.'),
];
/** Rules that read what READ-SCOPE-1 can keep from a role. */
exports.ownJobRule = against(role_reads_fixture_js_1.VISIT, 'worth', 'lessThanOrEqual', 'job', `${role_reads_fixture_js_1.JOB}_value`, 'A visit is worth no more than its job.');
exports.hiddenPriceRule = against(role_reads_fixture_js_1.JOB, 'value', 'lessThanOrEqual', 'machine', `${role_reads_fixture_js_1.MACHINE}_purchase_price`, 'A job is worth no more than its machine.');
/** Everything a person of the shop is not shown by the reads of a role. */
const SHARED = [
    'item',
    'item_alias',
    'party',
    'party_address',
    'party_role',
    'location',
    exports.BOOK,
];
/** 'succeeded', or the code and the words of the refusal. */
async function saidOf(work) {
    try {
        await work;
        return 'succeeded';
    }
    catch (error) {
        const { code, message } = error;
        return `${String(code)} ${message}`;
    }
}
async function lineWorld(name, more = []) {
    const w = await (0, role_reads_world_js_1.roleReadsWorldOf)(name, (0, role_reads_fixture_js_1.installed)((authored) => authored, [...exports.lineChanges, ...more]));
    const at = [w.tenant, w.environment];
    const grantsOfAna = (await w.admin.query(`SELECT DISTINCT g.permission_id AS permission, g.resource_id AS resource
         FROM platform.current_policy_permission_grants g
         JOIN platform.current_policy_memberships m USING (tenant_id, environment_id, role_id)
        WHERE tenant_id = $1 AND environment_id = $2 AND m.principal_id = $3
          AND m.revoked_at IS NULL AND g.revoked_at IS NULL`, [...at, w.ana.principal])).rows;
    const definition = {
        entities: SHARED.map((one) => ({ entityId: (0, role_reads_fixture_js_1.entity)(one) })),
    };
    /** Ben holds these roles and no other: all that Ana may do but read the
     * shared lists, each in one company, with its ticks. */
    const benHolds = async (...roles) => {
        await w.admin.query(`UPDATE platform.current_policy_memberships SET revoked_at = clock_timestamp()
        WHERE (tenant_id, environment_id, principal_id) = ($1, $2, $3) AND revoked_at IS NULL`, [...at, w.ben.principal]);
        for (const { company, ticks = [], names = [], costs = true } of roles) {
            const kept = [
                ...SHARED.filter((one) => !names.includes(one)),
                ...(costs ? [] : ['vendor_bill']),
            ].map((one) => `${agent_world_js_1.NS}:permission.${one}_read`);
            const grants = [
                ...grantsOfAna
                    .filter(({ permission }) => !kept.includes(permission))
                    .map(({ permission, resource }) => [permission, resource]),
                ...(0, index_js_1.roleChoiceGrants)(definition, {
                    applicationPermissions: [],
                    choices: ticks,
                }),
            ];
            const role = (0, node_crypto_1.randomUUID)();
            await w.admin.query(`INSERT INTO platform.current_policy_roles (tenant_id, environment_id, role_id, role_key)
         VALUES ($1, $2, $3::uuid, 'staff-business:desk:' || $3::text)`, [...at, role]);
            await w.admin.query(`INSERT INTO platform.current_policy_permission_grants (tenant_id, environment_id, role_id, permission_id, resource_id)
         SELECT $1, $2, $3, * FROM unnest($4::text[], $5::text[])`, [
                ...at,
                role,
                grants.map(([permission]) => permission),
                grants.map(([, resource]) => resource),
            ]);
            await w.admin.query(`INSERT INTO platform.current_policy_memberships
           (tenant_id, environment_id, membership_id, principal_id, role_id, legal_entity_id)
         VALUES ($1, $2, gen_random_uuid(), $3, $4, $5)`, [...at, w.ben.principal, role, company]);
        }
    };
    /** The save of a new record by Ben, said: 'succeeded' or CODE sentence. */
    const benSaves = async (local, values, links = {}, company = agent_world_js_1.COMPANY) => saidOf(w.made(local, values, links, w.ben, company));
    /** A record every company shares, made by Ana. */
    const sharedOne = async (local, values) => {
        const recordId = (0, node_crypto_1.randomUUID)();
        const result = await w.invokeAs(w.ana, `${local}_create`, {
            recordId,
            values: Object.fromEntries(Object.entries(values).map(([key, value]) => [(0, role_reads_fixture_js_1.field)(key), value])),
            relations: {},
        });
        strict_1.default.equal(result.outcome, 'succeeded', JSON.stringify(result));
        return recordId;
    };
    const pump = await sharedOne('item', {
        item_sku: 'PUMP-7',
        item_name: 'Fuel pump',
        item_base_unit: 'EA',
        item_standard_cost_cad: '52',
    });
    await w.invokeAs(w.ana, 'item_update', {
        recordId: pump,
        expectedRevision: 1,
        patch: { [(0, role_reads_fixture_js_1.field)(exports.GRADE)]: 'A2' },
    });
    return { ...w, benHolds, benSaves, sharedOne, pump };
}
