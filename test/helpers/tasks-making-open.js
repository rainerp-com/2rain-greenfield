"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.openBlank = openBlank;
/**
 * TASKS-MAKING: a company with nothing entered in it (`blank`), and its design
 * saved, approved and made live by the Customize service from the drafts of its
 * forms. Two changes hold the whole of it: one change takes 100 members.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const tasks_making_drafts_js_1 = require("./tasks-making-drafts.js");
const proof_names_js_1 = require("./proof-names.js");
async function openBlank({ connection, pool }, slug) {
    const made = (0, tasks_making_drafts_js_1.forkedDrafts)();
    // Asked for only once the application stands; a refusal is told there.
    made.catch(() => undefined);
    const options = {
        databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
        tenantSlug: slug,
    };
    const app = await (0, composition_root_js_1.startComposedApplication)({
        ...options,
        port: 0,
        seedProfile: 'blank',
    });
    const opened = await (0, composition_root_js_1.openCustomizeService)(options);
    const close = async () => {
        await opened.close();
        await app.close();
    };
    try {
        const { drafts, authored } = await made;
        const save = async (patches) => {
            const change = await opened.service.draft({ kind: 'changeSet', patches }, 'visualBuilder');
            strict_1.default.ok(change.status === 'drafted', JSON.stringify(change));
            await opened.service.approve(change.patchId);
            const live = await opened.service.activate(change.patchId);
            strict_1.default.equal(live.status, 'activated', JSON.stringify(live));
        };
        let together = [];
        for (const patch of drafts) {
            const members = (patch.kind === 'changeSet' ? patch.patches : [patch]);
            if (together.length + members.length > 100) {
                await save(together);
                together = [];
            }
            together.push(...members);
        }
        await save(together);
        const world = (0, agent_world_js_1.worldOver)(app.runtime, String(connection.database));
        const onRecord = async (type, recordId, args) => ({
            recordId,
            expectedRevision: (await world.read(type, recordId)).revision,
            ...(args && { arguments: args }),
        });
        const urlOf = (type, recordId) => {
            const url = new URL('/', app.baseUrl);
            url.searchParams.set('surface', `${proof_names_js_1.N}surface.${type}_detail`);
            url.searchParams.set('record', recordId);
            url.searchParams.set(`${proof_names_js_1.N}parameter.${type}_get_legal_entity_scope`, agent_world_js_1.COMPANY);
            return url;
        };
        const state = async (type, recordId) => {
            const { values } = await world.read(type, recordId);
            return String(values[`${proof_names_js_1.N}derived_state_field.machine.${type}`]).split(`state.${type}_`)[1];
        };
        return {
            app,
            pool,
            world,
            service: opened.service,
            authored,
            onRecord,
            urlOf,
            state,
            close,
        };
    }
    catch (error) {
        await close();
        throw error;
    }
}
