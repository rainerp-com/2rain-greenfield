"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-420 (estimate 302 s)
/**
 * LINE-HOST-1, review round 1: what the owner and the approver read about
 * automations is what happens. One on the lines' own type starts when somebody
 * clocks out on a line; one on their record does not hear it.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
const time_clock_js_1 = require("../../packages/canonical-model/src/time-clock.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const application_before_stock_count_workflow_js_1 = require("../helpers/application-before-stock-count-workflow.js");
const happened_world_js_1 = require("../helpers/happened-world.js");
const line_host_fixture_js_1 = require("../helpers/line-host-fixture.js");
const time_clock_world_js_1 = require("../helpers/time-clock-world.js");
const time_totals_fixture_js_1 = require("../helpers/time-totals-fixture.js");
const { clockedIn, clockedOut } = time_clock_js_1.TIME_CLOCK_VALUES;
const FOLLOW_UP = `${agent_world_js_1.NS}:entity.custom_follow_up`;
function release() {
    const base = (0, time_totals_fixture_js_1.readApp)();
    const chain = [
        ...(0, line_host_fixture_js_1.withClocks)(base, line_host_fixture_js_1.lineTypes, [line_host_fixture_js_1.TASK_ID, line_host_fixture_js_1.JOB_ID]),
        (0, line_host_fixture_js_1.patch)({
            kind: 'addRecordType',
            label: 'Follow up',
            companyOwnership: 'entityOwned',
            fields: [{ label: 'Name', type: 'text' }],
        }),
    ];
    const authored = (0, line_host_fixture_js_1.applied)(base, chain);
    authored.package = base.package;
    return (0, application_before_stock_count_workflow_js_1.nextPlatformRelease)((0, compiled_release_files_js_1.readCompiledRelease)('apps/web/release/app.compiled'), authored, (0, index_js_1.customPermissionBindings)(authored));
}
(0, node_test_1.default)('an automation on the lines starts when somebody clocks out on a line, and their record is told of no such clock', async () => {
    // The sentence this file holds to be true.
    strict_1.default.equal(index_js_1.LINE_HOURS_SENTENCES.heard('Tasks', 'Job'), 'An automation on Job does not hear these clocks. One on Tasks does.');
    const compiledApplication = release();
    const w = await (0, time_clock_world_js_1.timeWorld)('line-host-automation', compiledApplication);
    try {
        await w.link(w.ana);
        const customize = await (0, composition_root_js_1.openCustomizeService)({
            databaseUrl: w.world.databaseUrl,
            tenantSlug: w.world.tenantSlug,
            compiledApplication,
        });
        // One go-live here: each takes a minute and a half.
        const desk = await (0, happened_world_js_1.automationDesk)(w.admin, w.world.databaseUrl, w.world.runtime.identity, customize.service, [agent_world_js_1.COMPANY], {
            entity: FOLLOW_UP,
            name: `${agent_world_js_1.NS}:field.custom_follow_up_name`,
            link: '',
            source: line_host_fixture_js_1.TASK_ID,
        });
        try {
            await desk.automate({
                workflowId: 'clocked-on-a-task',
                trigger: {
                    kind: 'engineFactChanged',
                    triggerVersion: 'v1',
                    factId: time_clock_js_1.TIME_CLOCK_STATE_FACT,
                    recordTypeId: line_host_fixture_js_1.TASK_ID,
                    fromValueId: clockedIn,
                    toValueId: clockedOut,
                },
                name: 'Check the hours',
                key: 'subjectId',
            });
            const job = await w.record(line_host_fixture_js_1.JOB, 'Repair the gate');
            const line = (0, node_crypto_1.randomUUID)();
            const made = await w.world.invoke(`${line_host_fixture_js_1.TASK}_create`, {
                recordId: line,
                legalEntityId: agent_world_js_1.COMPANY,
                values: {
                    [`${agent_world_js_1.NS}:field.${line_host_fixture_js_1.TASK}_line_number`]: '1',
                    [`${agent_world_js_1.NS}:field.${line_host_fixture_js_1.TASK}_description`]: 'Paint the frame',
                },
                relations: { [line_host_fixture_js_1.TASK_PARENT]: job },
            });
            strict_1.default.equal(made.outcome, 'succeeded', JSON.stringify(made));
            const clock = async (local, record) => {
                const { entryId } = await w.clockIn(w.ana, local, record);
                await w.clockOut(w.ana, local, record, String(entryId), 1);
                await desk.work();
                await desk.work();
                return String(entryId);
            };
            const onLine = await clock(line_host_fixture_js_1.TASK, line);
            const ran = [['clocked-on-a-task', 'COMPLETED', agent_world_js_1.COMPANY]];
            strict_1.default.deepEqual(await desk.runs(line), ran, 'the automation on the lines did not hear a clock on a line');
            strict_1.default.deepEqual(await desk.followUps(), [[onLine, agent_world_js_1.COMPANY]]);
            // Nothing is said about the record, so nothing on it can start; its own
            // clock is said, and is none of the lines' automation.
            strict_1.default.deepEqual(await desk.facts(job), []);
            await clock(line_host_fixture_js_1.JOB, job);
            strict_1.default.equal((await desk.facts(job)).length, 2);
            strict_1.default.deepEqual(await desk.runs(job), []);
            strict_1.default.deepEqual(await desk.runs(line), ran);
        }
        finally {
            await desk.close();
            await customize.close();
        }
    }
    finally {
        await w.close();
    }
});
