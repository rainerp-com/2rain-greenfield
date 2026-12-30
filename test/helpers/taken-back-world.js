"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.openedBy = exports.field = exports.TINT = exports.ZORBLE = void 0;
exports.twoCompanies = twoCompanies;
/**
 * ROLLBACK-DRIFT-2: two companies on one database, each with the composed
 * application and a made-up record type "Zorble" (no code names it: Name, a
 * choice Tint, a lifecycle), changed through the Customize service a person
 * uses, and its records written and read as the pages do.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const postgres_js_1 = require("./postgres.js");
const record_follows_fixture_js_1 = require("./record-follows-fixture.js");
exports.ZORBLE = (0, record_follows_fixture_js_1.entity)('zorble');
exports.TINT = (0, record_follows_fixture_js_1.id)('field', 'zorble_tint');
const field = (label, more = {}) => ({
    kind: 'addField',
    entity: exports.ZORBLE,
    field: { label, type: 'text', ...more },
});
exports.field = field;
const zorble = {
    kind: 'changeSet',
    patches: [
        {
            kind: 'addRecordType',
            label: 'Zorble',
            companyOwnership: 'entityOwned',
            fields: [
                { label: 'Name', type: 'text', required: true },
                { label: 'Tint', type: 'choice', options: ['Blue', 'Red'] },
            ],
        },
        (0, record_follows_fixture_js_1.life)('zorble', [{ label: 'Open' }, { label: 'Closed' }], [{ label: 'Close', from: 'Open', to: 'Closed' }]),
    ],
};
async function twoCompanies(name, run) {
    await (0, postgres_js_1.withEphemeralPostgres)(name, async ({ connection, pool }) => {
        const database = String(connection.database);
        const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${database}`;
        const a = await companyOf(databaseUrl, database, `${name}-a`);
        try {
            const b = await companyOf(databaseUrl, database, `${name}-b`);
            try {
                await run(a, b, pool);
                const { rows } = await pool.query('SELECT (pg_database_size(current_database())/1048576)::int AS mb');
                console.log(`# database size ${String(rows[0].mb)} MB`);
            }
            finally {
                await b.close();
            }
        }
        finally {
            await a.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
}
/** The same company opened by another version of the product. */
const openedBy = (company, newer) => companyOf(...company.at, newer);
exports.openedBy = openedBy;
async function companyOf(databaseUrl, database, tenantSlug, compiledApplication) {
    const options = {
        databaseUrl,
        tenantSlug,
        ...(compiledApplication !== undefined && { compiledApplication }),
    };
    const runtime = await (0, composition_root_js_1.openComposedApplicationRuntime)(options);
    const world = (0, agent_world_js_1.worldOver)(runtime, database, databaseUrl, tenantSlug);
    const { service, close } = await (0, composition_root_js_1.openCustomizeService)(options);
    /** The change saved, or the sentence that refuses it. */
    const draft = async (change) => {
        const drafted = await service.draft(change, 'visualBuilder');
        return drafted.status === 'drafted'
            ? drafted.patchId
            : 'message' in drafted
                ? drafted.message
                : JSON.stringify(drafted);
    };
    const publish = async (patchId, what) => {
        await service.approve(patchId).catch((error) => {
            strict_1.default.fail(`${what}: ${String(error.message)}`);
        });
        const live = await service.activate(patchId).catch((error) => {
            strict_1.default.fail(`${what}: ${String(error.message)}`);
        });
        strict_1.default.equal(live.status, 'activated', what);
    };
    /** Saved, approved and live; what refuses it fails the test as `what`. */
    const ship = async (change, what) => {
        const patchId = await draft(change);
        strict_1.default.match(patchId, /^[0-9a-f-]{36}$/u, `${what}: ${patchId}`);
        await publish(patchId, what);
    };
    const takeBack = async () => strict_1.default.equal((await service.rollback()).status, 'rolledBack');
    /** Written as a page writes; a refusal comes back as its code and words. */
    const invoke = (operation, input) => world.invoke(operation, input).then((done) => (done.outcome === 'succeeded' ? 'saved' : JSON.stringify(done)), (error) => [error.code, error.message, error.cause?.code, error.cause?.message]
        .filter(Boolean)
        .join(' '));
    const named = (type, values) => Object.fromEntries(Object.entries(values).map(([key, value]) => [
        (0, record_follows_fixture_js_1.id)('field', `${type}_${key}`),
        value,
    ]));
    /** One line of a Zorble, in the lines called `lines` (their own ID). */
    const addLine = async (recordId, lines, at, values) => {
        const said = await invoke(`custom_zorble_${lines}_create`, {
            recordId: (0, node_crypto_1.randomUUID)(),
            legalEntityId: agent_world_js_1.COMPANY,
            values: named(`zorble_${lines}`, {
                line_number: String(at),
                ...values,
            }),
            relations: {
                [(0, record_follows_fixture_js_1.id)('relation', `zorble_${lines}_parent`)]: recordId,
            },
        });
        strict_1.default.equal(said, 'saved', lines);
    };
    /** What stands in those lines, as a person reads them. */
    const linesOf = async (recordId, lines, value) => (await world.list(`${agent_world_js_1.NS}:query.custom_zorble_${lines}_list`, {
        parentScope: {
            recordId,
            relationId: (0, record_follows_fixture_js_1.id)('relation', `zorble_${lines}_parent`),
        },
    }))
        .map((row) => String(row.values[(0, record_follows_fixture_js_1.id)('field', `zorble_${lines}_${value}`)]))
        .toSorted();
    const read = (recordId, type = 'zorble') => world.read(`custom_${type}`, recordId);
    return {
        service,
        world,
        draft,
        publish,
        ship,
        takeBack,
        read,
        addLine,
        linesOf,
        /** The upgrade this start prepared, when it runs a newer product. */
        upgrade: runtime.customizationUpgrade,
        at: [databaseUrl, database, tenantSlug],
        makeZorbles: () => ship(zorble, 'the record type'),
        add: async (values, type = 'zorble') => {
            const recordId = (0, node_crypto_1.randomUUID)();
            const said = await invoke(`custom_${type}_create`, {
                recordId,
                legalEntityId: agent_world_js_1.COMPANY,
                values: named(type, values),
                relations: {},
            });
            strict_1.default.equal(said, 'saved');
            return recordId;
        },
        edit: async (recordId, values, type = 'zorble') => invoke(`custom_${type}_update`, {
            recordId,
            expectedRevision: (await read(recordId, type)).revision,
            patch: named(type, values),
        }),
        move: async (recordId, action) => invoke((0, record_follows_fixture_js_1.act)('zorble', action).split('operation.')[1], {
            recordId,
            expectedRevision: (await read(recordId)).revision,
        }),
        close: async () => {
            await close();
            await runtime.close();
        },
    };
}
