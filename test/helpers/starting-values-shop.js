"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.FROM = exports.N = void 0;
exports.openStartingShop = openStartingShop;
/**
 * LOOKUP-KEEP-1: jobs, parts and mark-ups in two companies, with two people.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_fs_1 = require("node:fs");
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
const apply_js_1 = require("../../packages/customization/src/apply.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const application_before_stock_count_workflow_js_1 = require("./application-before-stock-count-workflow.js");
const starting_values_fixture_js_1 = require("./starting-values-fixture.js");
const starting_values_world_js_1 = require("./starting-values-world.js");
const three_in_one_setup_js_1 = require("./three-in-one-setup.js");
const time_clock_world_js_1 = require("./time-clock-world.js");
exports.N = 'northstar.app:';
const SET = (link) => `${starting_values_fixture_js_1.JOBS}_set_${link}`;
exports.FROM = 'Hourly price of Customer';
/** `setLink`: with the actions, written by hand, that change the customer or
 * the payer of a saved job. No page can show a release that holds one yet. */
async function openStartingShop(slug, setLink) {
    const { authored } = (0, three_in_one_setup_js_1.composeSteps)([
        ...starting_values_fixture_js_1.STARTING_SETUP,
        ...starting_values_fixture_js_1.STARTING_RULES,
        ...starting_values_fixture_js_1.ITEM_STEPS,
        starting_values_fixture_js_1.DEAR_ITEMS,
        ...(setLink ? starting_values_fixture_js_1.PAYER_STEPS : []),
    ]);
    authored.package = JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8')).package;
    if (setLink) {
        // Design data no change kind writes yet: the link of a saved job is set.
        const operations = authored.operations;
        const update = operations.find((o) => o.operationId === `${exports.N}operation.${starting_values_fixture_js_1.JOBS}_update`);
        for (const link of ['customer', 'payer'])
            operations.push({
                ...update,
                operationId: `${exports.N}operation.${SET(link)}`,
                label: `Set the ${link}`,
                confirmation: 'humanRequired',
                effect: {
                    ...update.effect,
                    kind: 'setRelationEffect',
                    relationId: (0, starting_values_fixture_js_1.relation)(`${starting_values_fixture_js_1.JOBS}_${link}`),
                },
            });
    }
    const release = (0, application_before_stock_count_workflow_js_1.nextPlatformRelease)((0, compiled_release_files_js_1.readCompiledRelease)('apps/web/release/app.compiled'), authored, (0, apply_js_1.customPermissionBindings)(authored));
    const w = await (0, time_clock_world_js_1.timeWorld)(slug, release);
    const invoke = (who, operation, input, company = agent_world_js_1.COMPANY) => w.run(who.actor, async (view) => {
        const operationId = `${exports.N}operation.${operation}`;
        return w.world.runtime.operationGateway.invoke(view, {
            schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
            operationId,
            input: input,
            idempotencyKey: (0, node_crypto_1.randomUUID)(),
            ...([SET('customer'), SET('payer')].includes(operation)
                ? {
                    confirmationGrant: w.world.runtime.operationMediation.issueConfirmationGrant(view, operationId, input),
                }
                : { confirmationGrant: null }),
        }, w.world.runtime.operationMediation.issueInvocation(view, 'UI', company));
    });
    const create = async (type, values, links = {}, company = agent_world_js_1.COMPANY, who = w.ana) => {
        const recordId = (0, node_crypto_1.randomUUID)();
        const done = await invoke(who, `${type}_create`, {
            recordId,
            ...(['party', 'item'].includes(type) ? {} : { legalEntityId: company }),
            values: (0, starting_values_world_js_1.typed)(Object.fromEntries(Object.entries(values).map(([key, value]) => [
                key.includes(':') ? key : (0, starting_values_fixture_js_1.field)(`${type}_${key}`),
                value,
            ]))),
            relations: Object.fromEntries(Object.entries(links).map(([key, id]) => [
                (0, starting_values_fixture_js_1.relation)(`${type}_${key}`),
                id,
            ])),
        }, company);
        strict_1.default.equal(done.outcome, 'succeeded', JSON.stringify(done));
        return { recordId, readBack: done.readBack };
    };
    // A mark-up table of its own in each of two companies.
    await create(starting_values_fixture_js_1.BANDS, { name: 'Ours', percent: '60' });
    await create(starting_values_fixture_js_1.BANDS, { name: 'Theirs', percent: '10' }, {}, w.companyB);
    const read = async (who, type, id, company = agent_world_js_1.COMPANY) => (await w.run(who.actor, (view) => w.world.runtime.queryGateway.invoke(view, {
        schemaVersion: 'northstar.semantic-query-request/v1',
        queryId: `${exports.N}query.${type}_get`,
        arguments: {
            recordId: id,
            ...(['party', 'item'].includes(type)
                ? {}
                : { [(0, time_clock_world_js_1.SCOPE)(type)]: company }),
        },
    }))).records[0];
    const shown = async (id, of = starting_values_fixture_js_1.HOURLY) => {
        const { values } = await read(w.ana, starting_values_fixture_js_1.JOBS, id);
        const at = (suffix) => values[`${of}${suffix}`] ?? null;
        return [
            at('') === null ? null : Number(at('')),
            at('_looked_up') === null ? null : Number(at('_looked_up')),
            at('_comes_from'),
        ];
    };
    const relink = async (id, target, link = 'customer') => {
        const { revision } = await read(w.ana, starting_values_fixture_js_1.JOBS, id);
        return invoke(w.ana, SET(link), {
            recordId: id,
            expectedRevision: revision,
            target,
        });
    };
    let parties = 0;
    const customer = (price) => {
        parties += 1;
        return create('party', {
            number: `S-${String(parties)}`,
            name: `Account S${String(parties)}`,
            ...(price === undefined ? {} : { [starting_values_fixture_js_1.OWN_PRICE]: price }),
        });
    };
    return { w, release, invoke, create, read, shown, relink, customer };
}
