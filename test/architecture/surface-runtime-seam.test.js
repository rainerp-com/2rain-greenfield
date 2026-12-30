"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const surface_runtime_seam_js_1 = require("../../packages/dev-tooling/src/surface-runtime-seam.js");
const architecture_fixture_js_1 = require("../helpers/architecture-fixture.js");
const seamPaths = [
    '.agents/skills/ux-grammar/SKILL.md',
    'apps/web/src/app-server.ts',
    'apps/web/src/component-registry.ts',
    'apps/web/src/document-editor.ts',
    'apps/web/src/editor-controls.ts',
    'apps/web/src/surface-runtime.ts',
    'apps/web/src/workspace-entry.ts',
];
(0, node_test_1.default)('G1 browser surfaces have one compiled issued-view SurfaceRuntime seam', () => {
    strict_1.default.deepEqual((0, surface_runtime_seam_js_1.checkSurfaceRuntimeSeam)(process.cwd()).violations, []);
});
(0, node_test_1.default)('an induced hardcoded screen outside SurfaceRuntime fails with SURF001', () => {
    const files = seamFixture();
    files['apps/web/src/hardcoded-screen.ts'] =
        "export const hardcodedScreen = () => '<html><body><header><h1>Orders</h1></header><form><button>Post</button></form></body></html>';";
    const appServerPath = 'apps/web/src/app-server.ts';
    const appServer = files[appServerPath];
    strict_1.default.ok(appServer);
    files[appServerPath] = [
        "import { hardcodedScreen } from './hardcoded-screen.js';",
        appServer.replace("  if (url.pathname !== '/') {", [
            "  if (url.pathname === '/orders') {",
            '    response.end(hardcodedScreen());',
            '    return;',
            '  }',
            '',
            "  if (url.pathname !== '/') {",
        ].join('\n')),
    ].join('\n');
    strict_1.default.notEqual(files[appServerPath], appServer);
    const root = (0, architecture_fixture_js_1.createArchitectureFixture)(files);
    try {
        const violations = (0, surface_runtime_seam_js_1.checkSurfaceRuntimeSeam)(root).violations;
        strict_1.default.ok(violations.some((violation) => violation.file === 'apps/web/src/hardcoded-screen.ts' &&
            violation.ruleId === 'SURF001_RUNTIME_BYPASS'));
    }
    finally {
        (0, architecture_fixture_js_1.removeArchitectureFixture)(root);
    }
});
(0, node_test_1.default)('an induced computed registry key fails closed with SURF002', () => {
    const files = seamFixture();
    const registryPath = 'apps/web/src/component-registry.ts';
    const registry = files[registryPath];
    strict_1.default.ok(registry);
    files[registryPath] = registry
        .replace('type SurfaceComponentRenderer =', "const bespokeComponentId = 'northstar.shell:component.bespoke_screen';\n\ntype SurfaceComponentRenderer =")
        .replace("    'northstar.shell:component.error_probe': renderBoundaryProbe,", [
        '    [bespokeComponentId]: renderBoundaryProbe,',
        "    'northstar.shell:component.error_probe': renderBoundaryProbe,",
    ].join('\n'));
    strict_1.default.notEqual(files[registryPath], registry);
    const root = (0, architecture_fixture_js_1.createArchitectureFixture)(files);
    try {
        strict_1.default.ok((0, surface_runtime_seam_js_1.checkSurfaceRuntimeSeam)(root).violations.some((violation) => violation.file === registryPath &&
            violation.ruleId === 'SURF002_COMPONENT_VOCABULARY'));
    }
    finally {
        (0, architecture_fixture_js_1.removeArchitectureFixture)(root);
    }
});
(0, node_test_1.default)('an induced out-of-vocabulary registry entry fails with SURF002', () => {
    const files = seamFixture();
    const registryPath = 'apps/web/src/component-registry.ts';
    const registry = files[registryPath];
    strict_1.default.ok(registry);
    files[registryPath] = registry.replace("    'northstar.shell:component.error_probe': renderBoundaryProbe,", [
        "    'northstar.shell:component.bespoke_screen': renderBoundaryProbe,",
        "    'northstar.shell:component.error_probe': renderBoundaryProbe,",
    ].join('\n'));
    strict_1.default.notEqual(files[registryPath], registry);
    const root = (0, architecture_fixture_js_1.createArchitectureFixture)(files);
    try {
        strict_1.default.ok((0, surface_runtime_seam_js_1.checkSurfaceRuntimeSeam)(root).violations.some((violation) => violation.file === registryPath &&
            violation.ruleId === 'SURF002_COMPONENT_VOCABULARY'));
    }
    finally {
        (0, architecture_fixture_js_1.removeArchitectureFixture)(root);
    }
});
(0, node_test_1.default)('application-domain selection in generic SurfaceRuntime fails with SURF001', () => {
    const files = seamFixture();
    const runtimePath = 'apps/web/src/surface-runtime.ts';
    files[runtimePath] +=
        "\nconst domainBranch = ':surface.goods_receipt_detail';\n";
    const root = (0, architecture_fixture_js_1.createArchitectureFixture)(files);
    try {
        strict_1.default.ok((0, surface_runtime_seam_js_1.checkSurfaceRuntimeSeam)(root).violations.some((violation) => violation.file === runtimePath &&
            violation.ruleId === 'SURF001_RUNTIME_BYPASS' &&
            violation.message.includes('application-domain')));
    }
    finally {
        (0, architecture_fixture_js_1.removeArchitectureFixture)(root);
    }
});
(0, node_test_1.default)('the generic document editor may consume SurfaceRuntime types only', () => {
    const files = seamFixture();
    const editorPath = 'apps/web/src/document-editor.ts';
    const editor = files[editorPath];
    strict_1.default.ok(editor);
    files[editorPath] = editor.replace('import type {\n  SurfaceRuntimeGateways,', 'import {\n  SurfaceRuntimeGateways,');
    strict_1.default.notEqual(files[editorPath], editor);
    const root = (0, architecture_fixture_js_1.createArchitectureFixture)(files);
    try {
        strict_1.default.ok((0, surface_runtime_seam_js_1.checkSurfaceRuntimeSeam)(root).violations.some((violation) => violation.file === editorPath &&
            violation.ruleId === 'SURF001_RUNTIME_BYPASS' &&
            violation.message.includes('issued-view app server')));
    }
    finally {
        (0, architecture_fixture_js_1.removeArchitectureFixture)(root);
    }
});
(0, node_test_1.default)('editor controls are reachable only through the generic document editor', () => {
    const files = seamFixture();
    const appServerPath = 'apps/web/src/app-server.ts';
    files[appServerPath] =
        "import { renderReferenceControl } from './editor-controls.js';\n" +
            files[appServerPath];
    const root = (0, architecture_fixture_js_1.createArchitectureFixture)(files);
    try {
        strict_1.default.ok((0, surface_runtime_seam_js_1.checkSurfaceRuntimeSeam)(root).violations.some((violation) => violation.file === appServerPath &&
            violation.ruleId === 'SURF001_RUNTIME_BYPASS' &&
            violation.message.includes('generic document editor')));
    }
    finally {
        (0, architecture_fixture_js_1.removeArchitectureFixture)(root);
    }
});
function seamFixture() {
    return Object.fromEntries(seamPaths.map((path) => [path, (0, node_fs_1.readFileSync)(path, 'utf8')]));
}
(0, node_test_1.default)('the composition interpreter cannot be called directly by the app server', () => {
    const files = seamFixture();
    files['apps/web/src/app-server.ts'] =
        "import {submitCompositionAction} from './surface-composition.js';\n" +
            files['apps/web/src/app-server.ts'];
    const root = (0, architecture_fixture_js_1.createArchitectureFixture)(files);
    try {
        strict_1.default.ok((0, surface_runtime_seam_js_1.checkSurfaceRuntimeSeam)(root).violations.some((violation) => violation.ruleId === 'SURF001_RUNTIME_BYPASS' &&
            violation.message.includes('delegate')));
    }
    finally {
        (0, architecture_fixture_js_1.removeArchitectureFixture)(root);
    }
});
