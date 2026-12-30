"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const canonical_model_1 = require("@north-star/canonical-model");
const index_js_1 = require("../../packages/domain/src/index.js");
const surface_runtime_seam_js_1 = require("../../packages/dev-tooling/src/surface-runtime-seam.js");
const architecture_fixture_js_1 = require("../helpers/architecture-fixture.js");
const requiredPaths = [
    '.agents/skills/ux-grammar/SKILL.md',
    'apps/web/src/app-server.ts',
    'apps/web/src/component-registry.ts',
    'apps/web/src/surface-contract.ts',
    'apps/web/src/surface-runtime.ts',
    'docs/greenfield-north-star-erp-platform-plan.md',
    'packages/canonical-model/src/constants.ts',
];
(0, node_test_1.default)('ux-grammar skill is loadable and pinned to plan, canonical, and runtime vocabulary', () => {
    strict_1.default.deepEqual((0, surface_runtime_seam_js_1.checkUxGrammarPin)(process.cwd()).violations, []);
});
(0, node_test_1.default)('Task dialog presentation retains the Record archetype and explicit page fallback', () => {
    const definition = (0, index_js_1.composedApplicationDefinition)();
    const surface = definition.surfaces.find((surface) => String(surface.surfaceId).endsWith('surface.item_detail'));
    const composition = canonical_model_1.SurfaceCompositionSchema.parse(surface.composition);
    strict_1.default.equal(surface.archetype, 'record');
    strict_1.default.deepEqual(composition.presentation?.task, {
        mode: 'nativeDialog',
        fallback: 'page',
    });
    strict_1.default.deepEqual([...canonical_model_1.SURFACE_ARCHETYPES].sort(), [
        'board',
        'builder',
        'calendar',
        'home',
        'list',
        'map',
        'record',
        'task',
    ]);
    strict_1.default.deepEqual((0, surface_runtime_seam_js_1.checkUxGrammarPin)(process.cwd()).violations, []);
});
(0, node_test_1.default)('an induced skill/code vocabulary mismatch fails with UX003', () => {
    const files = contractFixture();
    const skillPath = '.agents/skills/ux-grammar/SKILL.md';
    const skill = files[skillPath];
    strict_1.default.ok(skill);
    files[skillPath] = skill.replace('"task", "builder"', '"wizard", "builder"');
    strict_1.default.notEqual(files[skillPath], skill);
    const root = (0, architecture_fixture_js_1.createArchitectureFixture)(files);
    try {
        const violations = (0, surface_runtime_seam_js_1.checkUxGrammarPin)(root).violations;
        strict_1.default.ok(violations.some((violation) => violation.file === '.agents/skills/ux-grammar/SKILL.md' &&
            violation.ruleId === 'UX003_VOCABULARY_DRIFT' &&
            violation.message.includes('archetypes')));
    }
    finally {
        (0, architecture_fixture_js_1.removeArchitectureFixture)(root);
    }
});
(0, node_test_1.default)('an induced plan status-vocabulary mismatch fails with UX002', () => {
    const files = contractFixture();
    const planPath = 'docs/greenfield-north-star-erp-platform-plan.md';
    const plan = files[planPath];
    strict_1.default.ok(plan);
    files[planPath] = plan.replace('success, attention, blocked, in progress', 'success, warning, blocked, in progress');
    strict_1.default.notEqual(files[planPath], plan);
    const root = (0, architecture_fixture_js_1.createArchitectureFixture)(files);
    try {
        strict_1.default.ok((0, surface_runtime_seam_js_1.checkUxGrammarPin)(root).violations.some((violation) => violation.file === planPath && violation.ruleId === 'UX002_PLAN_PIN'));
    }
    finally {
        (0, architecture_fixture_js_1.removeArchitectureFixture)(root);
    }
});
(0, node_test_1.default)('removing the stop list from the Map pin reports slot drift', () => {
    const files = contractFixture();
    const path = '.agents/skills/ux-grammar/SKILL.md';
    files[path] = files[path].replace('"mapCanvas", "stopList"', '"mapCanvas"');
    const root = (0, architecture_fixture_js_1.createArchitectureFixture)(files);
    try {
        strict_1.default.ok((0, surface_runtime_seam_js_1.checkUxGrammarPin)(root).violations.some((v) => v.ruleId === 'UX003_VOCABULARY_DRIFT' && v.message.includes('slots')));
    }
    finally {
        (0, architecture_fixture_js_1.removeArchitectureFixture)(root);
    }
});
(0, node_test_1.default)('an induced List-only plan slot mismatch fails with UX002', () => {
    const files = contractFixture();
    const planPath = 'docs/greenfield-north-star-erp-platform-plan.md';
    const plan = files[planPath];
    strict_1.default.ok(plan);
    files[planPath] = plan.replace('| List | title, saved-view tabs,', '| List | heading, saved-view tabs,');
    strict_1.default.notEqual(files[planPath], plan);
    strict_1.default.match(files[planPath], /\| Record \| breadcrumb; title \+ status chip;/);
    const root = (0, architecture_fixture_js_1.createArchitectureFixture)(files);
    try {
        strict_1.default.ok((0, surface_runtime_seam_js_1.checkUxGrammarPin)(root).violations.some((violation) => violation.file === planPath && violation.ruleId === 'UX002_PLAN_PIN'));
    }
    finally {
        (0, architecture_fixture_js_1.removeArchitectureFixture)(root);
    }
});
(0, node_test_1.default)('frontmatter displaced below prose fails the skill loader shape', () => {
    const files = contractFixture();
    const skillPath = '.agents/skills/ux-grammar/SKILL.md';
    const skill = files[skillPath];
    strict_1.default.ok(skill);
    files[skillPath] = `# displaced heading\n\n${skill}`;
    const root = (0, architecture_fixture_js_1.createArchitectureFixture)(files);
    try {
        strict_1.default.ok((0, surface_runtime_seam_js_1.checkUxGrammarPin)(root).violations.some((violation) => violation.file === '.agents/skills/ux-grammar/SKILL.md' &&
            violation.ruleId === 'UX001_SKILL_SHAPE'));
    }
    finally {
        (0, architecture_fixture_js_1.removeArchitectureFixture)(root);
    }
});
function contractFixture() {
    return Object.fromEntries(requiredPaths.map((path) => [path, (0, node_fs_1.readFileSync)(path, 'utf8')]));
}
