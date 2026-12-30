"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-472 (estimate 201 s)
/**
 * JOB-RIGHT-1 on PostgreSQL: a stored record's link cannot take what was agreed
 * away from its job, nor add to it. Customize offers no such action yet, so it
 * is placed as design data beside the owner's rule.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
const apply_js_1 = require("../../packages/customization/src/apply.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const application_before_stock_count_workflow_js_1 = require("../helpers/application-before-stock-count-workflow.js");
const part_pairs_company_js_1 = require("../helpers/part-pairs-company.js");
const kept_records_fixture_js_1 = require("../helpers/kept-records-fixture.js");
const proof_hire_stock_js_1 = require("../helpers/proof-hire-stock.js");
const proof_world_js_1 = require("../helpers/proof-world.js");
const three_in_one_setup_js_1 = require("../helpers/three-in-one-setup.js");
const time_clock_world_js_1 = require("../helpers/time-clock-world.js");
const SET_JOB = `${kept_records_fixture_js_1.SECTIONS}_set_job`;
const KEEPS = /MODULE_RECORD_KEPT.*While its Jobs is Agreed or Closed it stays as it was agreed, with its lines\. Nothing was changed\. To change it, first use “Back to quote” on the Jobs\./su;
const JOINS = /MODULE_RECORD_KEPT.*While a Jobs is Agreed or Closed, no Sections record joins it or leaves it\. Nothing was changed\./su;
(0, node_test_1.default)('no section is linked away from an agreed job, or to one', async () => {
    const { authored } = (0, three_in_one_setup_js_1.composeSteps)([...kept_records_fixture_js_1.KEPT_SETUP, ...kept_records_fixture_js_1.KEPT_RULES]);
    authored.package = (0, part_pairs_company_js_1.shipped)().package;
    // Design data no change kind writes yet: a link set on a stored record,
    // without the stage an edit asks for, so that the rule alone has to answer.
    const operations = authored.operations;
    const update = {
        ...operations.find((o) => o.operationId === `${proof_world_js_1.N}operation.${kept_records_fixture_js_1.SECTIONS}_update`),
    };
    delete update.precondition;
    operations.push({
        ...update,
        operationId: `${proof_world_js_1.N}operation.${SET_JOB}`,
        label: 'Set the job',
        confirmation: 'humanRequired',
        effect: {
            ...update.effect,
            kind: 'setRelationEffect',
            relationId: (0, proof_world_js_1.relation)(`${kept_records_fixture_js_1.SECTIONS}_job`),
        },
    });
    const release = (0, application_before_stock_count_workflow_js_1.nextPlatformRelease)((0, compiled_release_files_js_1.readCompiledRelease)('apps/web/release/app.compiled'), authored, (0, apply_js_1.customPermissionBindings)(authored));
    const { world } = await (0, time_clock_world_js_1.timeWorld)('kept-links', release);
    const press = (operation, id, more = {}) => (0, proof_hire_stock_js_1.refusal)(world.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, async (view) => {
        const operationId = `${proof_world_js_1.N}operation.${operation}`;
        const input = {
            recordId: id,
            expectedRevision: (await world.read(operation.startsWith(kept_records_fixture_js_1.SECTIONS) ? kept_records_fixture_js_1.SECTIONS : kept_records_fixture_js_1.JOBS, id)).revision,
            ...more,
        };
        return world.runtime.operationGateway.invoke(view, {
            schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
            operationId,
            input,
            idempotencyKey: (0, node_crypto_1.randomUUID)(),
            confirmationGrant: world.runtime.operationMediation.issueConfirmationGrant(view, operationId, input),
        }, world.runtime.operationMediation.issueInvocation(view, 'UI', agent_world_js_1.COMPANY));
    }));
    const job = async (agreed) => {
        const { recordId } = await world.create(kept_records_fixture_js_1.JOBS, { name: 'Gate' });
        if (agreed)
            strict_1.default.equal(await press(`${kept_records_fixture_js_1.JOBS}_action_agree`, recordId), 'done');
        return recordId;
    };
    const section = async (of, included) => {
        const { recordId } = await world.create(kept_records_fixture_js_1.SECTIONS, { name: 'North', amount: '10000' }, of ? { job: of } : {});
        if (included)
            strict_1.default.equal(await press(`${kept_records_fixture_js_1.SECTIONS}_action_include`, recordId), 'done');
        return recordId;
    };
    const quote = await job(false);
    const agreed = await job(true);
    const later = await job(false);
    const north = await section(later, true);
    const waiting = await section(later, false);
    const free = await section(null, false);
    const chosen = await section(quote, true);
    strict_1.default.equal(await press(`${kept_records_fixture_js_1.JOBS}_action_agree`, later), 'done');
    for (const [what, id, target, says] of [
        ['an agreed section to a quote', north, quote, KEEPS],
        ['an agreed section to nothing', north, null, KEEPS],
        ['a waiting section away', waiting, quote, JOINS],
        ['a new section to an agreed job', free, agreed, JOINS],
        ['a section of a quote to an agreed job', chosen, agreed, KEEPS],
    ])
        strict_1.default.match(await press(SET_JOB, id, { target }), says, what);
    // Undo: back to a quote, and it moves.
    strict_1.default.equal(await press(`${kept_records_fixture_js_1.JOBS}_action_back_to_quote`, later), 'done');
    strict_1.default.equal(await press(SET_JOB, north, { target: quote }), 'done');
});
