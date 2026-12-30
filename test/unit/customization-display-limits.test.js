"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/customization/src/index.js");
const apply_js_1 = require("../../packages/customization/src/apply.js");
const node_fs_1 = require("node:fs");
const node_path_1 = require("node:path");
const unbound_permission_acknowledgement_js_1 = require("../../apps/web/scripts/unbound-permission-acknowledgement.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
// X10: link and column counts are display rules, not storage rules.
const entity = 'northstar.app:entity.custom_work_order';
const parse = (input) => {
    const parsed = index_js_1.CustomizationPatchSchema.safeParse(input);
    if (!parsed.success)
        throw new Error(JSON.stringify(parsed.error.issues));
    return parsed.data;
};
(0, node_test_1.default)('a record type with 10 links and 40 fields compiles and its default list shows the first 16 columns', async () => {
    const field = (index) => ({
        label: index === 0 ? 'Name' : `Detail ${index}`,
        type: 'text',
    });
    const targets = ['party', 'item', 'location'];
    const type = parse({
        fields: Array.from({ length: 24 }, (_, index) => field(index)),
        kind: 'addRecordType',
        label: 'Work order',
    });
    const links = Array.from({ length: 10 }, (_, index) => parse({
        entity,
        kind: 'addLink',
        label: `Link ${index + 1}`,
        target: `northstar.app:entity.${targets[index % targets.length]}`,
    }));
    const added = Array.from({ length: 16 }, (_, index) => parse({
        entity,
        field: field(24 + index),
        kind: 'addField',
        screens: 'record',
    }));
    const authoredPath = (0, node_path_1.resolve)('apps/web/release/app.authored.json');
    const base = JSON.parse((0, node_fs_1.readFileSync)(authoredPath, 'utf8'));
    const tip = (0, composed_application_runtime_js_1.parseCompiledApplication)((0, compiled_release_files_js_1.readCompiledRelease)((0, node_path_1.resolve)('apps/web/release/app.compiled'))).application;
    const result = await (0, index_js_1.compileInSandbox)({
        acknowledgement: (0, unbound_permission_acknowledgement_js_1.readUnboundPermissionAcknowledgementFor)(authoredPath, 'northstar.app:package.application'),
        base,
        chain: [
            parse({
                kind: 'changeSet',
                patches: [type, ...links, ...added.slice(0, 5)],
            }),
            parse({ kind: 'changeSet', patches: added.slice(5) }),
        ],
        tip: (0, index_js_2.serializeRelease)(tip),
    });
    strict_1.default.equal(result.status, 'compiled', JSON.stringify(result.status === 'compiled' ? [] : result));
    if (result.status !== 'compiled')
        return;
    const compiled = (0, index_js_1.parseSerializedRelease)(result.steps.at(-1).release);
    const definition = JSON.parse(new TextDecoder().decode(compiled.normalizedDefinitionBytes));
    // Storage holds everything.
    strict_1.default.equal(definition.fields.filter((f) => f.entity.targetId === entity).length, 40);
    strict_1.default.equal(definition.relations.filter((r) => r.sourceEntity.targetId === entity)
        .length, 10);
    // The default list shows a bounded set; the rest stays available.
    const list = definition.surfaces.find((surface) => surface.surfaceId === `${entity.replace('entity.', 'surface.')}_list`).list;
    strict_1.default.equal(list.columns.length, apply_js_1.LIST_COLUMN_DISPLAY_LIMIT);
    strict_1.default.equal(list.columns[0].role, 'title');
    // It renders: the compiled surface manifest carries the same list.
    const manifest = result.steps
        .at(-1)
        .release.artifacts.map((artifact) => JSON.parse(Buffer.from(String(artifact.canonicalBytesBase64), 'base64').toString('utf8')))
        .find((artifact) => artifact.kind === 'surfaceManifestPayload');
    const surface = manifest.surfaces.find((s) => s.surfaceId === `${entity.replace('entity.', 'surface.')}_list`);
    strict_1.default.equal(surface.list.columns.length, apply_js_1.LIST_COLUMN_DISPLAY_LIMIT);
    const detail = definition.surfaces.find((s) => s.surfaceId === `${entity.replace('entity.', 'surface.')}_detail`);
    strict_1.default.ok(detail.composition.fields.length <= apply_js_1.RECORD_FIELD_DISPLAY_LIMIT);
    strict_1.default.equal(detail.composition.fields.filter((column) => column.reference).length, apply_js_1.RECORD_RELATED_DISPLAY_LIMIT);
});
