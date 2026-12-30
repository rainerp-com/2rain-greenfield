"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.pageOf = void 0;
exports.flowPage = flowPage;
/**
 * CODE-FLOW-1: what an owner puts on the pages of the made-up trades with the
 * blocks Customize has: the parts "Proposed by a workflow" and "What your
 * workflows did", and the buttons beside their rows. No page of its own.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const popup_actions_js_1 = require("../../packages/canonical-model/src/popup-actions.js");
const workflow_sources_js_1 = require("../../packages/canonical-model/src/workflow-sources.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const known_for_page_js_1 = require("../../packages/customization/src/known-for-page.js");
const layout_revision_js_1 = require("../../packages/customization/src/layout-revision.js");
const popup_revision_js_1 = require("../../packages/customization/src/popup-revision.js");
const workflow_flow_world_js_1 = require("./workflow-flow-world.js");
const pageOf = (type) => `northstar.app:surface.custom_${type}_detail`;
exports.pageOf = pageOf;
const after = (authored, patch) => {
    const outcome = (0, index_js_1.applyCustomizationPatches)(authored, [
        index_js_1.CustomizationPatchSchema.parse(patch),
    ]);
    strict_1.default.equal(outcome.status, 'applied', JSON.stringify(outcome).slice(0, 900));
    return outcome.authored;
};
const { act, says, since, what, who, stands } = workflow_sources_js_1.WORKFLOW_COLUMN;
const PARTS = {
    open: {
        source: workflow_sources_js_1.WORKFLOW_OPEN_SOURCE,
        label: 'Waits for you',
        columns: [act, says, since],
    },
    runs: {
        source: workflow_sources_js_1.WORKFLOW_RUNS_SOURCE,
        label: 'What our workflows did',
        columns: [what, who, stands],
    },
};
/** The changes that put these parts and buttons on the page of a type. */
function flowPage(saved, type, parts, buttons) {
    let authored = (0, workflow_flow_world_js_1.flowRelease)([saved]).authored;
    const changes = [];
    const add = (change) => {
        changes.push(change);
        authored = after(authored, change);
    };
    for (const one of parts) {
        const definition = authored;
        const surface = definition.surfaces.find(({ surfaceId }) => surfaceId === (0, exports.pageOf)(type));
        const { source, label, columns } = PARTS[one];
        const target = {
            ...(0, layout_revision_js_1.currentLayout)(definition, surface, 'detail'),
            known: (0, known_for_page_js_1.knownForPages)(definition)(surface),
        };
        add((0, layout_revision_js_1.layoutCommand)(target, {
            action: 'addPart',
            part: {
                label,
                entries: [
                    {
                        source,
                        show: 'table',
                        columns: columns.map((columnId) => ({ columnId })),
                    },
                ],
            },
        }));
    }
    for (const [kind, label] of Object.entries(buttons)) {
        const option = (0, popup_actions_js_1.allPopupOptions)(authored).find(({ surface, engine }) => surface === (0, exports.pageOf)(type) && engine?.kind === kind);
        strict_1.default.ok(option, `${kind} is not offered on the page of ${type}`);
        add((0, popup_revision_js_1.popupCommand)([option], {
            option: (0, popup_revision_js_1.popupOptionId)(option),
            label,
            inputs: option.fields.map(({ id }) => ({
                binding: id,
                source: 'entry',
            })),
        }));
    }
    return changes;
}
