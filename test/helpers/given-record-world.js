"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.stalls = exports.kites = exports.withFestival = exports.keepers = exports.KEEPER = exports.bagsProgram = exports.mostPieces = exports.festivalTypes = exports.of = exports.MAKER = exports.STALLS = exports.KITES = exports.FESTIVAL = void 0;
exports.festivalRelease = festivalRelease;
exports.festivalOf = festivalOf;
/**
 * LINES-AT-ONCE-1: a kite festival, which no line of the program names. Its
 * kites and its stalls are two kinds of lines; the price of a kite starts from
 * its maker's own, its amount is worked out, and the festival adds them up.
 * Everything in it was made as Customize makes it. Invented names only.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const storage_js_1 = require("../../packages/compiler/src/storage.js");
const apply_js_1 = require("../../packages/customization/src/apply.js");
const change_history_fixture_js_1 = require("./change-history-fixture.js");
const change_history_world_js_1 = require("./change-history-world.js");
const line_totals_fixture_js_1 = require("./line-totals-fixture.js");
exports.FESTIVAL = `${change_history_fixture_js_1.NS}:entity.custom_kite_festival`;
/** The first kind of lines is always called so; the second by its label. */
exports.KITES = `${exports.FESTIVAL}_lines`;
exports.STALLS = `${exports.FESTIVAL}_stalls`;
exports.MAKER = `${change_history_fixture_js_1.NS}:entity.custom_kite_maker`;
const of = (entity, kind, name) => `${entity.replace(':entity.', `:${kind}.`)}_${name}`;
exports.of = of;
const cad = { type: 'money', currency: { kind: 'fixed', code: 'CAD' } };
const type = (label, fields) => ({
    kind: 'addRecordType',
    label,
    companyOwnership: 'entityOwned',
    fields,
});
const festivalTypes = () => [
    type('Kite maker', [
        { label: 'Name', type: 'text', required: true },
        { label: 'Code', type: 'text', unique: 'company' },
        { label: 'Usual price', ...cad },
        { label: 'Most pieces', type: 'decimal', scale: 2 },
    ]),
    type('Kite festival', [
        { label: 'Name', type: 'text', required: true },
        { label: 'Held on', type: 'date' },
    ]),
    {
        kind: 'addLineTable',
        entity: exports.FESTIVAL,
        label: 'Kites',
        fields: [
            { label: 'Description', type: 'text' },
            { label: 'Pieces', type: 'decimal', scale: 2, required: true },
            { label: 'Price', ...cad },
            { label: 'Amount', ...cad },
            { label: 'Bags', type: 'number' },
        ],
    },
    {
        kind: 'addLineTable',
        entity: exports.FESTIVAL,
        label: 'Stalls',
        fields: [
            { label: 'Description', type: 'text', required: true },
            { label: 'Metres', type: 'decimal', scale: 1 },
        ],
    },
    {
        kind: 'addLink',
        entity: exports.KITES,
        label: 'Maker',
        target: exports.MAKER,
        required: false,
    },
    {
        kind: 'declareStartingValue',
        entity: exports.KITES,
        fieldId: (0, exports.of)(exports.KITES, 'field', 'price'),
        from: `${(0, exports.of)(exports.KITES, 'relation', 'maker')} ${(0, exports.of)(exports.MAKER, 'field', 'usual_price')}`,
    },
    {
        kind: 'addDerivedValue',
        schemaVersion: 'v6',
        entity: exports.KITES,
        value: {
            kind: 'derived',
            fieldId: (0, exports.of)(exports.KITES, 'field', 'amount'),
            expression: {
                kind: 'arithmetic',
                operator: 'multiply',
                left: { kind: 'field', fieldId: (0, exports.of)(exports.KITES, 'field', 'pieces') },
                right: { kind: 'field', fieldId: (0, exports.of)(exports.KITES, 'field', 'price') },
            },
        },
    },
    {
        kind: 'addDerivedValue',
        schemaVersion: 'v6',
        entity: exports.FESTIVAL,
        value: {
            kind: 'total',
            label: 'Total',
            relationId: (0, exports.of)(exports.KITES, 'relation', 'parent'),
            operator: 'sum',
            aggregandFieldId: (0, exports.of)(exports.KITES, 'field', 'amount'),
        },
    },
];
exports.festivalTypes = festivalTypes;
const v = 'v6';
/** The company's own rule: no kite line has more pieces than its maker makes. */
exports.mostPieces = {
    kind: 'addValidation',
    rule: {
        kind: 'validationRule',
        schemaVersion: v,
        ruleId: 'northstar.app:rule.custom_kite_most_pieces',
        targetId: exports.KITES,
        boundOperationIds: ['create', 'update'].map((does) => `${exports.KITES.replace(':entity.', ':operation.')}_${does}`),
        trigger: { schemaVersion: v, kind: 'afterDefaultsOrChangedFields' },
        absence: { schemaVersion: v, kind: 'validationThreeValued' },
        effect: 'refuse',
        existingRecords: 'grandfather',
        message: 'The maker does not make so many.',
        fieldAnchors: [(0, exports.of)(exports.KITES, 'field', 'pieces')],
        predicate: {
            schemaVersion: v,
            kind: 'comparison',
            operator: 'lessThanOrEqual',
            left: {
                schemaVersion: v,
                kind: 'field',
                fieldId: (0, exports.of)(exports.KITES, 'field', 'pieces'),
                select: 'value',
            },
            right: {
                schemaVersion: v,
                kind: 'path',
                relationIds: [(0, exports.of)(exports.KITES, 'relation', 'maker')],
                fieldId: (0, exports.of)(exports.MAKER, 'field', 'most_pieces'),
            },
        },
    },
};
/** The company's own program: ten pieces to a bag. */
const bagsProgram = () => ({
    kind: 'saveLogicBlock',
    block: {
        logicBlockId: 'kite-bags',
        label: 'Bags of kites',
        description: 'How many bags the pieces of a line need.',
        inputs: [{ key: 'pieces', label: 'Pieces', type: 'integer' }],
        outputs: [{ key: 'bags', label: 'Bags', type: 'integer' }],
        body: 'return { bags: Math.ceil(input.pieces / 1000) };',
        examples: [
            {
                label: 'A few',
                input: { pieces: 100 },
                output: { bags: 1 },
            },
        ],
        uses: [
            {
                entityId: exports.KITES,
                inputs: [
                    {
                        port: 'pieces',
                        fieldId: (0, exports.of)(exports.KITES, 'field', 'pieces'),
                        decimals: 2,
                    },
                ],
                sets: [
                    { port: 'bags', fieldId: (0, exports.of)(exports.KITES, 'field', 'bags'), when: 'always' },
                ],
                guards: [],
            },
        ],
    },
});
exports.bagsProgram = bagsProgram;
exports.KEEPER = `${change_history_fixture_js_1.NS}:entity.custom_kite_keeper`;
/** The host of a festival has a usual keeper, and so has a maker of kites: the
 * festival, each kite and each stall start with it. And a time on the clock of the place. */
const keepers = () => {
    const link = (entity, target, label, required = false) => ({
        kind: 'addLink',
        entity,
        target,
        label,
        required,
    });
    const starts = (entity, from) => ({
        kind: 'declareStartingValue',
        entity,
        fieldId: (0, exports.of)(entity, 'relation', 'keeper'),
        from: `${(0, exports.of)(entity, 'relation', from)} ${(0, exports.of)(exports.MAKER, 'relation', 'usual_keeper')}`,
    });
    return [
        type('Kite keeper', [{ label: 'Name', type: 'text', required: true }]),
        link(exports.MAKER, exports.KEEPER, 'Usual keeper'),
        link(exports.FESTIVAL, exports.MAKER, 'Host'),
        link(exports.FESTIVAL, exports.KEEPER, 'Keeper'),
        link(exports.KITES, exports.KEEPER, 'Keeper'),
        starts(exports.FESTIVAL, 'host'),
        starts(exports.KITES, 'maker'),
        // A stall cannot stand without one.
        link(exports.STALLS, exports.MAKER, 'Host'),
        link(exports.STALLS, exports.KEEPER, 'Keeper', true),
        starts(exports.STALLS, 'host'),
        {
            kind: 'addDateTimeField',
            schemaVersion: 'northstar.date-time-field/v1',
            target: { kind: 'tenantRecordType', recordTypeId: exports.FESTIVAL },
            fieldId: (0, exports.of)(exports.FESTIVAL, 'field', 'opens'),
            label: 'Opens',
            required: false,
            zoneSource: { kind: 'companyBusinessCalendar', version: 'v1' },
        },
    ];
};
exports.keepers = keepers;
function festivalRelease(more = []) {
    const authored = (0, change_history_fixture_js_1.authoredWith)([...(0, exports.festivalTypes)(), ...more]);
    authored.package = (0, change_history_fixture_js_1.baseAuthored)().package;
    return (0, line_totals_fixture_js_1.rentalApplication)(authored, (0, apply_js_1.customPermissionBindings)(authored));
}
const withFestival = (run, release = festivalRelease()) => (0, change_history_world_js_1.withHistoryWorld)((w) => run({ ...w, ...festivalOf(w) }), release);
exports.withFestival = withFestival;
/** Twenty kites and ten stalls: 1.00 of the first, 2.00 of the second, … */
const kites = (count = 20) => Array.from({ length: count }, (_, i) => ({
    values: {
        [(0, exports.of)(exports.KITES, 'field', 'description')]: `Kite ${String(i + 1)}`,
        [(0, exports.of)(exports.KITES, 'field', 'pieces')]: String(i + 1),
        [(0, exports.of)(exports.KITES, 'field', 'price')]: '10.00',
    },
    links: {},
}));
exports.kites = kites;
const stalls = (count = 10) => Array.from({ length: count }, (_, i) => ({
    values: {
        [(0, exports.of)(exports.STALLS, 'field', 'description')]: `Stall ${String(i + 1)}`,
        [(0, exports.of)(exports.STALLS, 'field', 'metres')]: '2.5',
    },
}));
exports.stalls = stalls;
function festivalOf(w) {
    const { runtime } = w.f.app;
    const as = (actor, read) => runtime.entry.run({ headers: { cookie: `northstar-demo-actor=${actor}` } }, read);
    const ask = (more = {}) => ({
        entityId: exports.FESTIVAL,
        company: w.f.scope,
        key: (0, node_crypto_1.randomUUID)(),
        channel: 'UI',
        values: { [(0, exports.of)(exports.FESTIVAL, 'field', 'name')]: 'Harbour kites' },
        lines: [
            { entityId: exports.KITES, rows: (0, exports.kites)() },
            { entityId: exports.STALLS, rows: (0, exports.stalls)() },
        ],
        ...more,
    });
    const look = (request, actor = 'manager') => as(actor, (view) => runtime.recordWithLines.look(view, request));
    const make = (request, seen, actor = 'manager') => as(actor, (view) => runtime.recordWithLines.make(view, request, seen));
    /** How many rows of each type stand in the database, whoever asks. */
    const count = async (entityId) => Number((await w.f.pool.query(`SELECT count(*) AS n FROM platform.trust_business_change_documents
            WHERE record_type = $1 AND revision = 1 AND invocation_outcome = 'SUCCEEDED'`, [entityId])).rows[0].n);
    const all = async () => [
        await count(exports.FESTIVAL),
        await count(exports.KITES),
        await count(exports.STALLS),
    ];
    /** Since the first question: the release's own proof left rows of history. */
    let first;
    const counts = async () => {
        const now = await all();
        first ??= now;
        return now.map((n, i) => n - first[i]);
    };
    /** What the table of a type holds that is not archived. */
    const live = async (entityId) => {
        const { tenantId, environmentId } = w.f.app.runtime.identity;
        const { rows } = await w.f.pool.query(`SELECT * FROM north_star_module.${(0, storage_js_1.physicalNameFor)('table', entityId)}
        WHERE tenant_id=$1 AND environment_id=$2 AND archived_at IS NULL`, [tenantId, environmentId]);
        return rows;
    };
    /** A second server on the same database, with a queue of its own. */
    const secondHost = async (release = festivalRelease()) => {
        const { user, host, port, database } = w.f.pool.options;
        const other = await (0, composition_root_js_1.openComposedApplicationRuntime)({
            compiledApplication: release,
            databaseUrl: `postgresql://${String(user)}@${String(host)}:${String(port)}/${String(database)}`,
            tenantSlug: 'order-entry',
        });
        const as = (read) => other.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, read);
        return {
            look: (request) => as((view) => other.recordWithLines.look(view, request)),
            make: (request, seen) => as((view) => other.recordWithLines.make(view, request, seen)),
            close: () => other.close(),
        };
    };
    const secondCompany = async () => {
        const recordId = (0, node_crypto_1.randomUUID)();
        const made = await w.f.invoke('legal_entity_create', {
            recordId,
            relations: {},
            values: {
                [`${change_history_fixture_js_1.NS}:field.legal_entity_name`]: 'Second company',
                [`${change_history_fixture_js_1.NS}:field.legal_entity_code`]: 'SECOND',
                [`${change_history_fixture_js_1.NS}:field.legal_entity_is_default`]: false,
                [`${change_history_fixture_js_1.NS}:field.legal_entity_status`]: `${change_history_fixture_js_1.NS}:option.legal_entity_status_active`,
            },
        });
        strict_1.default.equal(made.outcome, 'succeeded');
        return recordId;
    };
    return { as, ask, look, make, counts, live, secondCompany, secondHost };
}
