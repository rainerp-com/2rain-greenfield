"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.SURFACE_GRAMMAR_FIXTURE_IDS = void 0;
exports.authoredSurfaceGrammarFixture = authoredSurfaceGrammarFixture;
const node_fs_1 = require("node:fs");
const node_path_1 = require("node:path");
const namespace = 'northstar.shell';
const moduleId = `${namespace}:module.workspace`;
const queryId = `${namespace}:query.workspace_get`;
const componentId = 'northstar.shell:component.setup_checklist';
const languageVersion = 'v0-experimental';
const archetypes = ['home', 'list', 'record', 'task', 'builder'];
const slotsByArchetype = Object.freeze({
    builder: [
        'modeSwitch',
        'selection',
        'properties',
        'draftBanner',
        'publishDiff',
    ],
    home: ['exceptions', 'setupChecklist'],
    list: ['title', 'savedViews', 'dataGrid', 'bulkActions'],
    record: [
        'breadcrumb',
        'titleStatus',
        'commandBar',
        'keyFacts',
        'sections',
        'childTables',
        'activity',
    ],
    task: ['decision', 'scanInput', 'primaryAction'],
});
exports.SURFACE_GRAMMAR_FIXTURE_IDS = Object.freeze({
    componentId,
    surfaceIds: Object.freeze(Object.fromEntries(archetypes.map((archetype) => [
        archetype,
        `${namespace}:surface.grammar_${archetype}`,
    ]))),
});
function authoredSurfaceGrammarFixture(options = {}) {
    const definition = JSON.parse((0, node_fs_1.readFileSync)((0, node_path_1.resolve)(process.cwd(), 'apps/web/release/shell.authored.json'), 'utf8'));
    definition.surfaces = archetypes.map((archetype, index) => {
        const slots = slotsByArchetype[archetype]
            .filter((slot) => options.omitSlot?.archetype !== archetype ||
            options.omitSlot.slot !== slot)
            .map((slot, slotIndex) => ({
            content: reference('opaqueSurfaceContentReference', componentId),
            kind: 'surfaceSlot',
            orderKey: (slotIndex + 1) * 10,
            schemaVersion: languageVersion,
            slot,
            slotId: `${namespace}:slot.grammar_${archetype}_${snakeCase(slot)}`,
        }));
        return {
            archetype,
            dataSource: reference('queryReference', queryId),
            kind: 'surfaceDefinition',
            label: `${archetype.slice(0, 1).toUpperCase()}${archetype.slice(1)}`,
            module: reference('moduleReference', moduleId),
            schemaVersion: languageVersion,
            slots,
            statusRoles: archetype === 'builder'
                ? ['success', 'attention', 'blocked', 'inProgress']
                : [['success', 'attention', 'blocked', 'inProgress'][index % 4]],
            surfaceId: exports.SURFACE_GRAMMAR_FIXTURE_IDS.surfaceIds[archetype],
        };
    });
    return definition;
}
function reference(kind, targetId) {
    return { kind, schemaVersion: languageVersion, targetId };
}
function snakeCase(value) {
    return value.replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`);
}
