"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.N = void 0;
exports.openLinkStartShop = openLinkStartShop;
/**
 * LINK-START-1 on PostgreSQL: contracts, jobs, sites, customers and people in
 * two companies. Ana may read everything; Ben is given less by each test. The
 * links of a saved record are set by actions written into the design by hand:
 * no change kind writes them yet.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_fs_1 = require("node:fs");
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const apply_js_1 = require("../../packages/customization/src/apply.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const application_before_stock_count_workflow_js_1 = require("./application-before-stock-count-workflow.js");
const link_start_fixture_js_1 = require("./link-start-fixture.js");
const three_in_one_setup_js_1 = require("./three-in-one-setup.js");
const time_clock_world_js_1 = require("./time-clock-world.js");
exports.N = 'northstar.app:';
const SHARED = ['party', link_start_fixture_js_1.PEOPLE, 'custom_depots'];
/** The links of a contract and of a job that an action changes. */
const SETS = [
    [link_start_fixture_js_1.CONTRACTS, 'customer'],
    [link_start_fixture_js_1.CONTRACTS, 'site'],
    [link_start_fixture_js_1.CONTRACTS, 'salesperson'],
    [link_start_fixture_js_1.JOBS, 'customer'],
    [link_start_fixture_js_1.JOBS, 'site'],
];
/** `custom_…`: the whole name of a link the design did not name itself. */
const named = (type, link) => link.startsWith('custom_') ? link : `${type}_${link}`;
async function openLinkStartShop(slug, changes, 
/** More links an action changes: the type, and the link's own words. */
also = []) {
    const releaseOf = (previous, design) => {
        const { authored } = (0, three_in_one_setup_js_1.composeSteps)([link_start_fixture_js_1.CUSTOMER_FIELD, link_start_fixture_js_1.LINK_START_TYPES, ...design].map((change, at) => ({
            name: `Step ${String(at + 1)}`,
            draft: () => change,
        })));
        authored.package = JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8')).package;
        const operations = authored.operations;
        for (const [type, link] of [...SETS, ...also]) {
            const update = operations.find((o) => o.operationId === `${exports.N}operation.${type}_update`);
            operations.push({
                ...update,
                operationId: `${exports.N}operation.${type}_set_${link}`,
                label: `Set the ${link}`,
                confirmation: 'humanRequired',
                effect: {
                    ...update.effect,
                    kind: 'setRelationEffect',
                    relationId: (0, link_start_fixture_js_1.relation)(named(type, link)),
                },
            });
        }
        return (0, application_before_stock_count_workflow_js_1.nextPlatformRelease)(previous, authored, (0, apply_js_1.customPermissionBindings)(authored));
    };
    let release = releaseOf((0, compiled_release_files_js_1.readCompiledRelease)('apps/web/release/app.compiled'), changes);
    const w = await (0, time_clock_world_js_1.timeWorld)(slug, release);
    const invoke = (who, operation, input, company = agent_world_js_1.COMPANY) => w.run(who.actor, async (view) => {
        const operationId = `${exports.N}operation.${operation}`;
        const { operationMediation, operationGateway } = w.world.runtime;
        return operationGateway.invoke(view, {
            schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
            operationId,
            input: input,
            idempotencyKey: (0, node_crypto_1.randomUUID)(),
            confirmationGrant: /_set_|_archive$/u.test(operation)
                ? operationMediation.issueConfirmationGrant(view, operationId, input)
                : null,
        }, operationMediation.issueInvocation(view, 'UI', company));
    });
    const input = (type, values, links, company, leftEmpty) => ({
        recordId: (0, node_crypto_1.randomUUID)(),
        ...(SHARED.includes(type) ? {} : { legalEntityId: company }),
        values: Object.fromEntries(Object.entries(values).map(([key, value]) => [
            (0, link_start_fixture_js_1.field)(key.startsWith('custom_') ? key : `${type}_${key}`),
            value,
        ])),
        relations: Object.fromEntries(Object.entries(links).map(([key, id]) => [
            (0, link_start_fixture_js_1.relation)(key.startsWith('custom_') ? key : `${type}_${key}`),
            id,
        ])),
        ...(leftEmpty.length ? { leftEmpty } : {}),
    });
    const create = async (type, values = {}, links = {}, { who = w.ana, company = agent_world_js_1.COMPANY, leftEmpty = [], } = {}) => {
        const asked = input(type, {
            ...(type === 'party' || type.endsWith('_lines')
                ? {}
                : { name: 'Test' }),
            ...values,
        }, links, company, leftEmpty);
        const done = await invoke(who, `${type}_create`, asked, company);
        strict_1.default.equal(done.outcome, 'succeeded', JSON.stringify(done));
        return asked.recordId;
    };
    const read = async (type, id, { who = w.ana, company = agent_world_js_1.COMPANY } = {}) => (await w.run(who.actor, (view) => w.world.runtime.queryGateway.invoke(view, {
        schemaVersion: 'northstar.semantic-query-request/v1',
        queryId: `${exports.N}query.${type}_get`,
        arguments: {
            recordId: id,
            ...(SHARED.includes(type) ? {} : { [(0, time_clock_world_js_1.SCOPE)(type)]: company }),
        },
    }))).records[0];
    /** Where a link is stored, from the storage plan of the live release. */
    const plan = (await w.admin.query(`SELECT convert_from(blob.canonical_bytes, 'UTF8')::jsonb AS plan
         FROM platform.active_release_pointers p
         JOIN platform.tenant_release_projection_links projection USING (tenant_id, environment_id, release_id)
         JOIN platform.tenant_release_chunk_links chunk USING (tenant_id, environment_id, release_id, projection_instance_id)
         JOIN platform.release_artifact_blobs blob ON blob.content_hash = chunk.chunk_hash
          AND blob.artifact_kind = 'projectionChunk'
        WHERE p.tenant_id = $1
          AND projection.projection_family_id = 'northstar.compiler:projection-family.storage-target'`, [w.tenant])).rows[0].plan;
    const tableOf = (type) => plan.entities.find(({ entityId }) => entityId === (0, link_start_fixture_js_1.entity)(type))
        .physicalTableName;
    const columnOf = (relationId) => plan.relations.find((one) => one.relationId === relationId).relationColumn
        .physicalName;
    /** The link as it is stored, and what the page says of it. */
    const linkOf = async (type, id, link, at = {}) => {
        const { rows } = await w.admin.query(`SELECT "${columnOf((0, link_start_fixture_js_1.relation)(named(type, link)))}"::text AS id FROM north_star_module."${tableOf(type)}" WHERE record_id = $1`, [id]);
        const { values } = await read(type, id, at);
        return [
            rows[0].id,
            (values[(0, link_start_fixture_js_1.field)(`${type}_${link}_comes_from`)] ?? null),
        ];
    };
    const edit = async (type, id, values, who = w.ana) => {
        const { revision } = await read(type, id);
        const done = await invoke(who, `${type}_update`, {
            recordId: id,
            expectedRevision: revision,
            patch: Object.fromEntries(Object.entries(values).map(([key, value]) => [
                (0, link_start_fixture_js_1.field)(key.startsWith('custom_') ? key : `${type}_${key}`),
                value,
            ])),
        });
        strict_1.default.equal(done.outcome, 'succeeded', JSON.stringify(done));
        return done;
    };
    const relink = async (type, id, link, target, who = w.ana) => {
        const { revision } = await read(type, id);
        const done = await invoke(who, `${type}_set_${link}`, {
            recordId: id,
            expectedRevision: revision,
            target,
        });
        strict_1.default.equal(done.outcome, 'succeeded', JSON.stringify(done));
        return done;
    };
    /** Archived behind every check, as a race would leave it. */
    const archived = (type, id) => w.admin.query(`UPDATE north_star_module."${tableOf(type)}" SET archived_at = clock_timestamp() WHERE record_id = $1`, [id]);
    const act = async (type, verb, id) => invoke(w.ana, `${type}_${verb}`, {
        recordId: id,
        expectedRevision: (await read(type, id)).revision,
    });
    /** The next release, with these changes instead of the first ones. */
    const ship = async (instead) => {
        release = releaseOf(release, instead);
        const next = await (0, composition_root_js_1.openComposedApplicationRuntime)({
            compiledApplication: release,
            databaseUrl: w.world.databaseUrl,
            tenantSlug: 'agent-world',
        });
        await next.close();
    };
    let parties = 0;
    const person = (name) => create(link_start_fixture_js_1.PEOPLE, { name });
    const customer = (salesperson) => {
        parties += 1;
        return create('party', { number: `L-${String(parties)}`, name: `Account L${String(parties)}` }, salesperson ? { custom_party_salesperson: salesperson } : {});
    };
    const site = (values = {}, links = {}, company = agent_world_js_1.COMPANY) => create(link_start_fixture_js_1.SITES, values, links, { company });
    return {
        w,
        invoke,
        create,
        read,
        linkOf,
        edit,
        relink,
        act,
        archived,
        ship,
        tableOf,
        person,
        customer,
        site,
    };
}
