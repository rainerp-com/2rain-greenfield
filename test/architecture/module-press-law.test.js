"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_child_process_1 = require("node:child_process");
const node_crypto_1 = require("node:crypto");
const node_fs_1 = require("node:fs");
const node_path_1 = require("node:path");
const node_test_1 = __importDefault(require("node:test"));
const module_press_law_js_1 = require("../../packages/dev-tooling/src/module-press-law.js");
const new_document_names_js_1 = require("../../packages/dev-tooling/src/new-document-names.js");
const architecture_fixture_js_1 = require("../helpers/architecture-fixture.js");
function routedIdentityDebt(file, moduleDirectory, identity, sourceLine, occurrence = 1) {
    return {
        file,
        message: `generic press references ${moduleDirectory} identity ${identity}`,
        moduleDirectory,
        occurrence,
        ruleId: 'PRESS006_MODULE_ID_IN_PRESS',
        sourceLine,
    };
}
/**
 * Re-express a reported violation by WHAT it sits on rather than WHERE. Refuses
 * rather than guessing when the line cannot be read, so a stale or out-of-range
 * report fails closed instead of silently comparing `undefined`.
 */
function locatedByContent(root) {
    return (violation) => locateIn(root, violation);
}
function locateIn(root, violation) {
    const lines = (0, node_fs_1.readFileSync)((0, node_path_1.join)(root, violation.file), 'utf8').split('\n');
    const text = lines[violation.line - 1];
    strict_1.default.ok(text !== undefined, `press-law reported ${violation.file}:${String(violation.line)}, which that file does not have`);
    const trimmed = text.trim();
    const occurrence = lines
        .slice(0, violation.line)
        .filter((candidate) => candidate.trim() === trimmed).length;
    return {
        file: violation.file,
        message: violation.message,
        moduleDirectory: violation.moduleDirectory,
        occurrence,
        ruleId: violation.ruleId,
        sourceLine: trimmed,
    };
}
// Keeping every routed observation exact is a two-way ratchet: another branch
// fails, and resolving one also fails until its owning row deliberately removes
// it from this record.
//
// Row 1e-2 owns the accepted G3-P1a compiler-conformance identities; row
// press-law-evasion owns the posting provider's frozen identity, whose
// retirement path is not adjudicated.
const routedPressLawDebt = [
    {
        file: 'packages/compiler/src/conformance.ts',
        message: 'generic press references inventory identity northstar.inventory',
        moduleDirectory: 'inventory',
        occurrence: 1,
        ruleId: 'PRESS006_MODULE_ID_IN_PRESS',
        sourceLine: "'northstar.inventory:capability.posting',",
    },
    {
        file: 'packages/compiler/src/conformance.ts',
        message: 'generic press references inventory identity northstar.inventory',
        moduleDirectory: 'inventory',
        occurrence: 1,
        ruleId: 'PRESS006_MODULE_ID_IN_PRESS',
        sourceLine: "'northstar.inventory:operation.re_baseline',",
    },
    {
        file: 'packages/compiler/src/conformance.ts',
        message: 'generic press references inventory identity northstar.inventory',
        moduleDirectory: 'inventory',
        occurrence: 2,
        ruleId: 'PRESS006_MODULE_ID_IN_PRESS',
        sourceLine: "'northstar.inventory:capability.posting',",
    },
    {
        file: 'packages/compiler/src/conformance.ts',
        message: 'generic press references inventory identity northstar.inventory',
        moduleDirectory: 'inventory',
        occurrence: 1,
        ruleId: 'PRESS006_MODULE_ID_IN_PRESS',
        sourceLine: "'northstar.inventory:operation.advance_period_lock',",
    },
    {
        file: 'packages/compiler/src/conformance.ts',
        message: 'generic press references inventory identity northstar.inventory',
        moduleDirectory: 'inventory',
        occurrence: 1,
        ruleId: 'PRESS006_MODULE_ID_IN_PRESS',
        sourceLine: "'northstar.inventory:permission.advance_period_lock',",
    },
    {
        file: 'packages/compiler/src/conformance.ts',
        message: 'generic press references inventory identity northstar.inventory',
        moduleDirectory: 'inventory',
        occurrence: 1,
        ruleId: 'PRESS006_MODULE_ID_IN_PRESS',
        sourceLine: "'northstar.inventory:operation.reopen_period',",
    },
    {
        file: 'packages/compiler/src/conformance.ts',
        message: 'generic press references inventory identity northstar.inventory',
        moduleDirectory: 'inventory',
        occurrence: 1,
        ruleId: 'PRESS006_MODULE_ID_IN_PRESS',
        sourceLine: "'northstar.inventory:permission.reopen_period',",
    },
    {
        file: 'packages/compiler/src/conformance.ts',
        message: 'generic press references inventory identity northstar.inventory',
        moduleDirectory: 'inventory',
        occurrence: 3,
        ruleId: 'PRESS006_MODULE_ID_IN_PRESS',
        sourceLine: "'northstar.inventory:capability.posting',",
    },
    {
        file: 'packages/postgres-provider/src/inventory-posting-service.ts',
        message: 'generic press references inventory identity northstar.inventory',
        moduleDirectory: 'inventory',
        occurrence: 1,
        ruleId: 'PRESS006_MODULE_ID_IN_PRESS',
        sourceLine: "'northstar.inventory:capability.posting' as const;",
    },
    {
        file: 'packages/postgres-provider/src/saved-filter-executor.ts',
        message: 'generic press contains platform-specific PostgresSavedFilterExecutor',
        moduleDirectory: 'platform',
        occurrence: 1,
        ruleId: 'PRESS007_MODULE_GLUE_IN_PRESS',
        sourceLine: 'export class PostgresSavedFilterExecutor',
    },
    {
        file: 'packages/postgres-provider/src/saved-filter-executor.ts',
        message: 'generic press references platform identity northstar.platform',
        moduleDirectory: 'platform',
        occurrence: 1,
        ruleId: 'PRESS006_MODULE_ID_IN_PRESS',
        sourceLine: "eventType: 'northstar.platform:event.saved_filter_changed',",
    },
    routedIdentityDebt('scripts/reconcile-inventory.ts', 'inventory', 'inventory_movement_on_hand', 'aggregateQueryId: `${namespace}:query.inventory_movement_on_hand`,'),
];
(0, node_test_1.default)('one auto-discovered guard covers every definition-backed product module', () => {
    const result = (0, module_press_law_js_1.checkModulePressLaw)(process.cwd());
    console.log((0, module_press_law_js_1.formatModulePressLaw)(result));
    strict_1.default.deepEqual(result.moduleDirectories, [
        'bookkeeping',
        'catalog',
        'integrations',
        'inventory',
        'location',
        'party',
        'platform',
    ]);
    strict_1.default.equal(result.modulesRead, 7);
    strict_1.default.ok(result.productionFilesRead > 0, 'press-law guard read zero production files');
    strict_1.default.ok(result.scannedFiles > 0, 'press-law guard read zero files');
    strict_1.default.deepEqual(result.violations.map(locatedByContent(process.cwd())), routedPressLawDebt);
});
(0, node_test_1.default)('consolidated guard red: the previously omitted Platform module is observed', () => {
    const result = (0, module_press_law_js_1.checkModulePressLaw)(process.cwd());
    const platformViolations = result.violations
        .map(locatedByContent(process.cwd()))
        .filter((violation) => violation.moduleDirectory === 'platform');
    strict_1.default.deepEqual(platformViolations, routedPressLawDebt.filter((violation) => violation.moduleDirectory === 'platform'));
    strict_1.default.ok(platformViolations.some((violation) => violation.ruleId === 'PRESS006_MODULE_ID_IN_PRESS'));
    strict_1.default.ok(platformViolations.some((violation) => violation.ruleId === 'PRESS007_MODULE_GLUE_IN_PRESS'));
});
(0, node_test_1.default)('consolidated guard red: an absent module corpus cannot pass vacuously', () => {
    const root = (0, architecture_fixture_js_1.createArchitectureFixture)({
        'apps/web/src/app.ts': 'export const app = true;\n',
    });
    try {
        strict_1.default.deepEqual((0, module_press_law_js_1.checkModulePressLaw)(root).violations.map((violation) => violation.ruleId), ['PRESS001_NO_MODULES']);
    }
    finally {
        (0, architecture_fixture_js_1.removeArchitectureFixture)(root);
    }
});
(0, node_test_1.default)('consolidated guard red: an absent production press cannot pass vacuously', () => {
    const root = (0, architecture_fixture_js_1.createArchitectureFixture)({
        'packages/domain/src/widget/definition.ts': "export const WIDGET_NAMESPACE = 'northstar.widget';\n",
    });
    try {
        const result = (0, module_press_law_js_1.checkModulePressLaw)(root);
        strict_1.default.equal(result.modulesRead, 1);
        strict_1.default.equal(result.productionFilesRead, 0);
        strict_1.default.deepEqual(result.violations.map((violation) => violation.ruleId), ['PRESS009_NO_PRODUCTION_PRESS']);
    }
    finally {
        (0, architecture_fixture_js_1.removeArchitectureFixture)(root);
    }
});
(0, node_test_1.default)('consolidated guard derives generated query and operation local IDs', () => {
    const root = (0, architecture_fixture_js_1.createArchitectureFixture)({
        'apps/api/src/generic.ts': "export const queryId = 'widget_list';\n",
        'packages/domain/src/widget/definition.ts': [
            "export const WIDGET_NAMESPACE = 'northstar.widget';",
            'const entityId = `${WIDGET_NAMESPACE}:entity.widget`;',
        ].join('\n'),
    });
    try {
        strict_1.default.deepEqual((0, module_press_law_js_1.checkModulePressLaw)(root).violations, [
            {
                file: 'apps/api/src/generic.ts',
                line: 1,
                message: 'generic press references widget identity widget_list',
                moduleDirectory: 'widget',
                ruleId: 'PRESS006_MODULE_ID_IN_PRESS',
            },
        ]);
    }
    finally {
        (0, architecture_fixture_js_1.removeArchitectureFixture)(root);
    }
});
(0, node_test_1.default)('consolidated guard distinguishes a module namespace from a longer contract namespace', () => {
    const root = (0, architecture_fixture_js_1.createArchitectureFixture)({
        'apps/api/src/generic.ts': "export const schema = 'northstar.widget-contract/v1';\n",
        'packages/domain/src/widget/definition.ts': [
            "export const WIDGET_NAMESPACE = 'northstar.widget';",
            'const entityId = `${WIDGET_NAMESPACE}:entity.widget`;',
        ].join('\n'),
    });
    try {
        strict_1.default.deepEqual((0, module_press_law_js_1.checkModulePressLaw)(root).violations, []);
    }
    finally {
        (0, architecture_fixture_js_1.removeArchitectureFixture)(root);
    }
});
(0, node_test_1.default)('consolidated guard red: a statically interpolated module identity cannot hide from PRESS006', () => {
    const root = (0, architecture_fixture_js_1.createArchitectureFixture)({
        'apps/api/src/generic.ts': [
            "export const unrelated = 'ordinary' + '-value';",
            'export const capabilityId =',
            "  `${'northstar'}.${'widget'}:capability.posting`;",
        ].join('\n'),
        'packages/domain/src/widget/definition.ts': [
            "export const WIDGET_NAMESPACE = 'northstar.widget';",
            'const entityId = `${WIDGET_NAMESPACE}:entity.widget`;',
        ].join('\n'),
    });
    try {
        strict_1.default.deepEqual((0, module_press_law_js_1.checkModulePressLaw)(root).violations, [
            {
                file: 'apps/api/src/generic.ts',
                line: 3,
                message: 'generic press references widget identity northstar.widget',
                moduleDirectory: 'widget',
                ruleId: 'PRESS006_MODULE_ID_IN_PRESS',
            },
        ]);
    }
    finally {
        (0, architecture_fixture_js_1.removeArchitectureFixture)(root);
    }
});
(0, node_test_1.default)('consolidated guard red: a statically concatenated module identity cannot hide from PRESS006', () => {
    const root = (0, architecture_fixture_js_1.createArchitectureFixture)({
        'apps/api/src/generic.ts': "export const capabilityId = 'northstar' + '.' + 'widget' + ':capability.posting';\n",
        'packages/domain/src/widget/definition.ts': [
            "export const WIDGET_NAMESPACE = 'northstar.widget';",
            'const entityId = `${WIDGET_NAMESPACE}:entity.widget`;',
        ].join('\n'),
    });
    try {
        strict_1.default.deepEqual((0, module_press_law_js_1.checkModulePressLaw)(root).violations, [
            {
                file: 'apps/api/src/generic.ts',
                line: 1,
                message: 'generic press references widget identity northstar.widget',
                moduleDirectory: 'widget',
                ruleId: 'PRESS006_MODULE_ID_IN_PRESS',
            },
        ]);
    }
    finally {
        (0, architecture_fixture_js_1.removeArchitectureFixture)(root);
    }
});
(0, node_test_1.default)('consolidated guard red: direct and later constructed identities are additive in one file', () => {
    const root = (0, architecture_fixture_js_1.createArchitectureFixture)({
        'apps/api/src/generic.ts': [
            "export const routed = 'northstar.widget:capability.routed';",
            'export const later =',
            "  `${'northstar'}.${'widget'}:capability.later`;",
        ].join('\n'),
        'packages/domain/src/widget/definition.ts': [
            "export const WIDGET_NAMESPACE = 'northstar.widget';",
            'const entityId = `${WIDGET_NAMESPACE}:entity.widget`;',
        ].join('\n'),
    });
    try {
        strict_1.default.deepEqual((0, module_press_law_js_1.checkModulePressLaw)(root).violations, [
            {
                file: 'apps/api/src/generic.ts',
                line: 1,
                message: 'generic press references widget identity northstar.widget',
                moduleDirectory: 'widget',
                ruleId: 'PRESS006_MODULE_ID_IN_PRESS',
            },
            {
                file: 'apps/api/src/generic.ts',
                line: 3,
                message: 'generic press references widget identity northstar.widget',
                moduleDirectory: 'widget',
                ruleId: 'PRESS006_MODULE_ID_IN_PRESS',
            },
        ]);
    }
    finally {
        (0, architecture_fixture_js_1.removeArchitectureFixture)(root);
    }
});
(0, node_test_1.default)('consolidated guard red: every completed constructed identity in one file is observed', () => {
    const root = (0, architecture_fixture_js_1.createArchitectureFixture)({
        'apps/api/src/generic.ts': [
            "export const first = `${'northstar'}.${'widget'}:capability.first`;",
            "export const second = 'northstar' + '.' + 'widget' + ':capability.second';",
        ].join('\n'),
        'packages/domain/src/widget/definition.ts': [
            "export const WIDGET_NAMESPACE = 'northstar.widget';",
            'const entityId = `${WIDGET_NAMESPACE}:entity.widget`;',
        ].join('\n'),
    });
    try {
        strict_1.default.deepEqual((0, module_press_law_js_1.checkModulePressLaw)(root).violations, [
            {
                file: 'apps/api/src/generic.ts',
                line: 1,
                message: 'generic press references widget identity northstar.widget',
                moduleDirectory: 'widget',
                ruleId: 'PRESS006_MODULE_ID_IN_PRESS',
            },
            {
                file: 'apps/api/src/generic.ts',
                line: 2,
                message: 'generic press references widget identity northstar.widget',
                moduleDirectory: 'widget',
                ruleId: 'PRESS006_MODULE_ID_IN_PRESS',
            },
        ]);
    }
    finally {
        (0, architecture_fixture_js_1.removeArchitectureFixture)(root);
    }
});
(0, node_test_1.default)('consolidated guard red: every identity in one completed construction is observed', () => {
    const root = (0, architecture_fixture_js_1.createArchitectureFixture)({
        'apps/api/src/generic.ts': "export const identities = 'northstar.widget:first ' + 'northstar.widget:second';\n",
        'packages/domain/src/widget/definition.ts': [
            "export const WIDGET_NAMESPACE = 'northstar.widget';",
            'const entityId = `${WIDGET_NAMESPACE}:entity.widget`;',
        ].join('\n'),
    });
    try {
        const expectedViolation = {
            file: 'apps/api/src/generic.ts',
            line: 1,
            message: 'generic press references widget identity northstar.widget',
            moduleDirectory: 'widget',
            ruleId: 'PRESS006_MODULE_ID_IN_PRESS',
        };
        strict_1.default.deepEqual((0, module_press_law_js_1.checkModulePressLaw)(root).violations, [
            expectedViolation,
            { ...expectedViolation },
        ]);
    }
    finally {
        (0, architecture_fixture_js_1.removeArchitectureFixture)(root);
    }
});
(0, node_test_1.default)('consolidated guard records one observation when direct and constructed matches describe the same construction', () => {
    const root = (0, architecture_fixture_js_1.createArchitectureFixture)({
        'apps/api/src/generic.ts': "export const routed = 'northstar.widget' + ':capability.routed';\n",
        'packages/domain/src/widget/definition.ts': [
            "export const WIDGET_NAMESPACE = 'northstar.widget';",
            'const entityId = `${WIDGET_NAMESPACE}:entity.widget`;',
        ].join('\n'),
    });
    try {
        strict_1.default.deepEqual((0, module_press_law_js_1.checkModulePressLaw)(root).violations, [
            {
                file: 'apps/api/src/generic.ts',
                line: 1,
                message: 'generic press references widget identity northstar.widget',
                moduleDirectory: 'widget',
                ruleId: 'PRESS006_MODULE_ID_IN_PRESS',
            },
        ]);
    }
    finally {
        (0, architecture_fixture_js_1.removeArchitectureFixture)(root);
    }
});
(0, node_test_1.default)('consolidated guard keeps unrelated direct and constructed identities on one line', () => {
    const root = (0, architecture_fixture_js_1.createArchitectureFixture)({
        'apps/api/src/generic.ts': "export const values = ['northstar.widget:capability.direct', `${'northstar'}.${'widget'}:capability.constructed`];\n",
        'packages/domain/src/widget/definition.ts': [
            "export const WIDGET_NAMESPACE = 'northstar.widget';",
            'const entityId = `${WIDGET_NAMESPACE}:entity.widget`;',
        ].join('\n'),
    });
    try {
        const expectedViolation = {
            file: 'apps/api/src/generic.ts',
            line: 1,
            message: 'generic press references widget identity northstar.widget',
            moduleDirectory: 'widget',
            ruleId: 'PRESS006_MODULE_ID_IN_PRESS',
        };
        strict_1.default.deepEqual((0, module_press_law_js_1.checkModulePressLaw)(root).violations, [
            expectedViolation,
            { ...expectedViolation },
        ]);
    }
    finally {
        (0, architecture_fixture_js_1.removeArchitectureFixture)(root);
    }
});
(0, node_test_1.default)('consolidated guard red: the routed Inventory literal cannot mask a later live-comparison splice', () => {
    const providerPath = 'packages/postgres-provider/src/inventory-posting-service.ts';
    const providerSource = (0, node_fs_1.readFileSync)(providerPath, 'utf8');
    const inventoryDefinition = (0, node_fs_1.readFileSync)('packages/domain/src/inventory/definition.ts', 'utf8');
    strict_1.default.match(providerSource, /export const INVENTORY_POSTING_CAPABILITY_ID =\n {2}'northstar\.inventory:capability\.posting' as const;/u);
    const mutatedProvider = providerSource.replace('registration.capabilityId === INVENTORY_POSTING_CAPABILITY_ID', "registration.capabilityId ===\n        `${'northstar'}.${'inventory'}:capability.posting`");
    strict_1.default.notEqual(mutatedProvider, providerSource);
    const root = (0, architecture_fixture_js_1.createArchitectureFixture)({
        [providerPath]: mutatedProvider,
        'packages/domain/src/inventory/definition.ts': inventoryDefinition,
    });
    try {
        strict_1.default.deepEqual((0, module_press_law_js_1.checkModulePressLaw)(root)
            .violations.filter((violation) => violation.ruleId === 'PRESS006_MODULE_ID_IN_PRESS' &&
            violation.message ===
                'generic press references inventory identity northstar.inventory')
            .map(locatedByContent(root)), [
            {
                file: providerPath,
                message: 'generic press references inventory identity northstar.inventory',
                moduleDirectory: 'inventory',
                occurrence: 1,
                ruleId: 'PRESS006_MODULE_ID_IN_PRESS',
                sourceLine: "'northstar.inventory:capability.posting' as const;",
            },
            {
                file: providerPath,
                // PUR-2a. Read from `checkModulePressLaw`, not arithmetic -- the same
                // instruction the routed-debt block above carries. This coordinate is
                // the spliced `registration.capabilityId` comparison, and it moves for
                // ANY packet that adds a line above `validateRegistration`. Locating
                // it by content instead of by integer would make this control immune;
                // filed as `press-law-splice-control-pinned-by-line-number`.
                //
                // Note it is the line AFTER the comparison starts: the splice is two
                // lines, so the identity lands on the second. Deriving this from a
                // grep of the unmutated source is wrong -- which is what the
                // routed-debt comment above means by "arithmetic".
                //
                // This coordinate moved EIGHT times inside `PUR-2a` alone: 866, then
                // 1112, 1115, 1116, 1118, 1125, 1132, 1193. Two moves were caused
                // purely by adding COMMENTS above `validateRegistration`; the others
                // by an argument list, a call, a struct field, and -- the last, and
                // the largest jump -- two interface declarations and a nullable
                // binding. **Every single edit this packet made to the upper half of
                // a 4,000-line file moved it, without exception, across eight
                // rounds.** That is the measurement behind
                // `press-law-splice-control-pinned-by-line-number`. Eight moves in
                // one packet is not an argument for a stronger reminder to update the
                // integer; it is an argument that the integer is the wrong locator
                // and the splice should be found by CONTENT.
                //
                // **DONE, 2026-08-31, after an ELEVENTH move settled it.** The
                // writer-inventory work moved this coordinate 1193 -> 1278. A bridge
                // was requested to change the one integer, and **by the time the
                // grant came back the answer was 1311**: closing a review finding had
                // added a type alias in the upper half of the same file. The integer
                // went stale INSIDE the round trip that existed solely to update it.
                // A locator that cannot survive the latency of its own repair is not
                // a locator, so there is no longer an integer here to go stale.
                //
                // This entry is the SPLICED line the mutation above introduces, which
                // is why its text is a template literal rather than the frozen
                // constant.
                message: 'generic press references inventory identity northstar.inventory',
                moduleDirectory: 'inventory',
                occurrence: 1,
                sourceLine: "`${'northstar'}.${'inventory'}:capability.posting` &&",
                ruleId: 'PRESS006_MODULE_ID_IN_PRESS',
            },
        ]);
    }
    finally {
        (0, architecture_fixture_js_1.removeArchitectureFixture)(root);
    }
});
(0, node_test_1.default)('consolidated guard admission: completed static constructions may name a longer contract namespace', () => {
    const root = (0, architecture_fixture_js_1.createArchitectureFixture)({
        'apps/api/src/generic.ts': [
            "export const concatenated = 'northstar' + '.' + 'widget' + '-contract/v1';",
            "export const interpolated = `${'northstar'}.${'widget'}-contract/v1`;",
        ].join('\n'),
        'packages/domain/src/widget/definition.ts': [
            "export const WIDGET_NAMESPACE = 'northstar.widget';",
            'const entityId = `${WIDGET_NAMESPACE}:entity.widget`;',
        ].join('\n'),
    });
    try {
        strict_1.default.deepEqual((0, module_press_law_js_1.checkModulePressLaw)(root).violations, []);
    }
    finally {
        (0, architecture_fixture_js_1.removeArchitectureFixture)(root);
    }
});
(0, node_test_1.default)('consolidated guard admission: completed values own direct literal-token boundaries', () => {
    const root = (0, architecture_fixture_js_1.createArchitectureFixture)({
        'apps/api/src/generic.ts': [
            "export const local = 'widget_list' + 'er';",
            "export const symbol = 'WIDGET_IDS' + '_EXTENSION';",
            "export const namespace = 'northstar.widget' + '-contract/v1';",
        ].join('\n'),
        'packages/domain/src/widget/definition.ts': [
            "export const WIDGET_NAMESPACE = 'northstar.widget';",
            'const entityId = `${WIDGET_NAMESPACE}:entity.widget`;',
        ].join('\n'),
    });
    try {
        strict_1.default.deepEqual((0, module_press_law_js_1.checkModulePressLaw)(root).violations, []);
    }
    finally {
        (0, architecture_fixture_js_1.removeArchitectureFixture)(root);
    }
});
(0, node_test_1.default)('consolidated guard red: type-literal ownership is unchanged by an empty runtime concatenation', () => {
    const root = (0, architecture_fixture_js_1.createArchitectureFixture)({
        'apps/api/src/generic.ts': [
            'export const direct =',
            "  'ordinary' satisfies 'ordinary' | 'northstar.widget';",
            'export const constructed =',
            "  ('ordinary' satisfies 'ordinary' | 'northstar.widget') + '';",
        ].join('\n'),
        'packages/domain/src/widget/definition.ts': [
            "export const WIDGET_NAMESPACE = 'northstar.widget';",
            'const entityId = `${WIDGET_NAMESPACE}:entity.widget`;',
        ].join('\n'),
    });
    try {
        const expectedViolation = {
            file: 'apps/api/src/generic.ts',
            line: 2,
            message: 'generic press references widget identity northstar.widget',
            moduleDirectory: 'widget',
            ruleId: 'PRESS006_MODULE_ID_IN_PRESS',
        };
        strict_1.default.deepEqual((0, module_press_law_js_1.checkModulePressLaw)(root).violations, [
            expectedViolation,
            { ...expectedViolation, line: 4 },
        ]);
    }
    finally {
        (0, architecture_fixture_js_1.removeArchitectureFixture)(root);
    }
});
(0, node_test_1.default)('consolidated guard red: runtime construction and independent type literal retain separate ownership', () => {
    const root = (0, architecture_fixture_js_1.createArchitectureFixture)({
        'apps/api/src/generic.ts': [
            'export const value =',
            "  ('northstar.widget:capability.runtime' satisfies",
            "    string | 'northstar.widget:capability.type') +",
            "  '';",
        ].join('\n'),
        'packages/domain/src/widget/definition.ts': [
            "export const WIDGET_NAMESPACE = 'northstar.widget';",
            'const entityId = `${WIDGET_NAMESPACE}:entity.widget`;',
        ].join('\n'),
    });
    try {
        const expectedViolation = {
            file: 'apps/api/src/generic.ts',
            line: 2,
            message: 'generic press references widget identity northstar.widget',
            moduleDirectory: 'widget',
            ruleId: 'PRESS006_MODULE_ID_IN_PRESS',
        };
        strict_1.default.deepEqual((0, module_press_law_js_1.checkModulePressLaw)(root).violations, [
            expectedViolation,
            { ...expectedViolation, line: 3 },
        ]);
    }
    finally {
        (0, architecture_fixture_js_1.removeArchitectureFixture)(root);
    }
});
(0, node_test_1.default)('consolidated guard red: every transparent wrapper retains a split runtime identity', () => {
    const root = (0, architecture_fixture_js_1.createArchitectureFixture)({
        'apps/api/src/generic.ts': [
            "export const parenthesized = ('northstar') + '.' + 'widget';",
            "export const asserted = ('northstar' as string | 'northstar.widget:capability.as-type') + '.' + 'widget';",
            "export const angleAsserted = (<string | 'northstar.widget:capability.angle-type'>'northstar') + '.' + 'widget';",
            "export const satisfied = ('northstar' satisfies string | 'northstar.widget:capability.satisfies-type') + '.' + 'widget';",
            "export const nonNull = ('northstar'!) + '.' + 'widget';",
        ].join('\n'),
        'packages/domain/src/widget/definition.ts': [
            "export const WIDGET_NAMESPACE = 'northstar.widget';",
            'const entityId = `${WIDGET_NAMESPACE}:entity.widget`;',
        ].join('\n'),
    });
    try {
        const expectedViolation = {
            file: 'apps/api/src/generic.ts',
            line: 1,
            message: 'generic press references widget identity northstar.widget',
            moduleDirectory: 'widget',
            ruleId: 'PRESS006_MODULE_ID_IN_PRESS',
        };
        strict_1.default.deepEqual((0, module_press_law_js_1.checkModulePressLaw)(root).violations, [1, 2, 2, 3, 3, 4, 4, 5].map((line) => ({
            ...expectedViolation,
            line,
        })));
    }
    finally {
        (0, architecture_fixture_js_1.removeArchitectureFixture)(root);
    }
});
(0, node_test_1.default)('consolidated guard observes literal-only template types without refusing longer contract types', () => {
    const root = (0, architecture_fixture_js_1.createArchitectureFixture)({
        'apps/api/src/generic.ts': [
            "export type DirectCapability = 'northstar.widget:capability.direct';",
            'export type SplicedCapability =',
            "  `${'northstar'}.${'widget'}:capability.spliced`;",
            "export type ContractNamespace = `${'northstar'}.${'widget'}-contract/v1`;",
        ].join('\n'),
        'packages/domain/src/widget/definition.ts': [
            "export const WIDGET_NAMESPACE = 'northstar.widget';",
            'const entityId = `${WIDGET_NAMESPACE}:entity.widget`;',
        ].join('\n'),
    });
    try {
        const expectedViolation = {
            file: 'apps/api/src/generic.ts',
            line: 1,
            message: 'generic press references widget identity northstar.widget',
            moduleDirectory: 'widget',
            ruleId: 'PRESS006_MODULE_ID_IN_PRESS',
        };
        strict_1.default.deepEqual((0, module_press_law_js_1.checkModulePressLaw)(root).violations, [
            expectedViolation,
            { ...expectedViolation, line: 3 },
        ]);
    }
    finally {
        (0, architecture_fixture_js_1.removeArchitectureFixture)(root);
    }
});
(0, node_test_1.default)('consolidated guard discovers spliced template types beneath completed typed runtime constructions', () => {
    const root = (0, architecture_fixture_js_1.createArchitectureFixture)({
        'apps/api/src/generic.ts': [
            "export const direct = 'ordinary' satisfies string | `${'northstar'}.${'widget'}:capability.direct-type`;",
            "export const completed = ('ordinary' satisfies string | `${'northstar'}.${'widget'}:capability.completed-type`) + '';",
        ].join('\n'),
        'packages/domain/src/widget/definition.ts': [
            "export const WIDGET_NAMESPACE = 'northstar.widget';",
            'const entityId = `${WIDGET_NAMESPACE}:entity.widget`;',
        ].join('\n'),
    });
    try {
        const expectedViolation = {
            file: 'apps/api/src/generic.ts',
            line: 1,
            message: 'generic press references widget identity northstar.widget',
            moduleDirectory: 'widget',
            ruleId: 'PRESS006_MODULE_ID_IN_PRESS',
        };
        strict_1.default.deepEqual((0, module_press_law_js_1.checkModulePressLaw)(root).violations, [
            expectedViolation,
            { ...expectedViolation, line: 2 },
        ]);
    }
    finally {
        (0, architecture_fixture_js_1.removeArchitectureFixture)(root);
    }
});
(0, node_test_1.default)('consolidated guard preserves unknown right adjacency for contiguous and split template types', () => {
    const root = (0, architecture_fixture_js_1.createArchitectureFixture)({
        'apps/api/src/generic.ts': [
            'type UnknownContiguous<T extends string> = `northstar.widget${T}`;',
            "type UnknownSplit<T extends string> = `${'northstar'}.${'widget'}${T}`;",
            'type BoundedContiguous<T extends string> = `northstar.widget:${T}`;',
            "type BoundedSplit<T extends string> = `${'northstar'}.${'widget'}:${T}`;",
        ].join('\n'),
        'packages/domain/src/widget/definition.ts': [
            "export const WIDGET_NAMESPACE = 'northstar.widget';",
            'const entityId = `${WIDGET_NAMESPACE}:entity.widget`;',
        ].join('\n'),
    });
    try {
        const expectedViolation = {
            file: 'apps/api/src/generic.ts',
            line: 3,
            message: 'generic press references widget identity northstar.widget',
            moduleDirectory: 'widget',
            ruleId: 'PRESS006_MODULE_ID_IN_PRESS',
        };
        strict_1.default.deepEqual((0, module_press_law_js_1.checkModulePressLaw)(root).violations, [
            expectedViolation,
            { ...expectedViolation, line: 4 },
        ]);
    }
    finally {
        (0, architecture_fixture_js_1.removeArchitectureFixture)(root);
    }
});
(0, node_test_1.default)('consolidated guard preserves unknown left adjacency across template type tails and substitutions', () => {
    const root = (0, architecture_fixture_js_1.createArchitectureFixture)({
        'apps/api/src/generic.ts': [
            'type TailUnknown<T extends string> = `${T}widget_list`;',
            "type SubstitutionUnknown<T extends string> = `${T}${'widget_list'}`;",
            'type TailBounded<T extends string> = `${T}:widget_list`;',
            "type SubstitutionBounded<T extends string> = `${T}:${'widget_list'}`;",
            'type SymbolUnknown<T extends string> = `${T}WIDGET_IDS`;',
            'type SymbolBounded<T extends string> = `${T}:WIDGET_IDS`;',
        ].join('\n'),
        'packages/domain/src/widget/definition.ts': [
            "export const WIDGET_NAMESPACE = 'northstar.widget';",
            'const entityId = `${WIDGET_NAMESPACE}:entity.widget`;',
            'const listQueryId = `${WIDGET_NAMESPACE}:query.widget_list`;',
        ].join('\n'),
    });
    try {
        strict_1.default.deepEqual((0, module_press_law_js_1.checkModulePressLaw)(root).violations, [3, 4, 6].map((line) => ({
            file: 'apps/api/src/generic.ts',
            line,
            message: line === 6
                ? 'generic press references widget identity WIDGET_IDS'
                : 'generic press references widget identity widget_list',
            moduleDirectory: 'widget',
            ruleId: 'PRESS006_MODULE_ID_IN_PRESS',
        })));
    }
    finally {
        (0, architecture_fixture_js_1.removeArchitectureFixture)(root);
    }
});
(0, node_test_1.default)('consolidated guard attributes a multiline partial template type to the template node', () => {
    const root = (0, architecture_fixture_js_1.createArchitectureFixture)({
        'apps/api/src/generic.ts': [
            'type Multiline<T extends string> =',
            '  `',
            '${T}',
            ':widget_list`;',
        ].join('\n'),
        'packages/domain/src/widget/definition.ts': [
            "export const WIDGET_NAMESPACE = 'northstar.widget';",
            'const entityId = `${WIDGET_NAMESPACE}:entity.widget`;',
            'const listQueryId = `${WIDGET_NAMESPACE}:query.widget_list`;',
        ].join('\n'),
    });
    try {
        strict_1.default.deepEqual((0, module_press_law_js_1.checkModulePressLaw)(root).violations, [
            {
                file: 'apps/api/src/generic.ts',
                line: 2,
                message: 'generic press references widget identity widget_list',
                moduleDirectory: 'widget',
                ruleId: 'PRESS006_MODULE_ID_IN_PRESS',
            },
        ]);
    }
    finally {
        (0, architecture_fixture_js_1.removeArchitectureFixture)(root);
    }
});
(0, node_test_1.default)('consolidated guard reports every bounded partial run in one unresolved template type', () => {
    const root = (0, architecture_fixture_js_1.createArchitectureFixture)({
        'apps/api/src/generic.ts': [
            'type Three<A extends string, B extends string, C extends string> =',
            "  `${'northstar'}.${'widget'}:${A} ${'northstar'}.${'widget'}:${B} ${'widget'}_${'list'}:${C}`;",
        ].join('\n'),
        'packages/domain/src/widget/definition.ts': [
            "export const WIDGET_NAMESPACE = 'northstar.widget';",
            'const entityId = `${WIDGET_NAMESPACE}:entity.widget`;',
            'const listQueryId = `${WIDGET_NAMESPACE}:query.widget_list`;',
        ].join('\n'),
    });
    try {
        const expectedViolation = {
            file: 'apps/api/src/generic.ts',
            line: 2,
            message: 'generic press references widget identity northstar.widget',
            moduleDirectory: 'widget',
            ruleId: 'PRESS006_MODULE_ID_IN_PRESS',
        };
        strict_1.default.deepEqual((0, module_press_law_js_1.checkModulePressLaw)(root).violations, [
            expectedViolation,
            expectedViolation,
            {
                ...expectedViolation,
                message: 'generic press references widget identity widget_list',
            },
        ]);
    }
    finally {
        (0, architecture_fixture_js_1.removeArchitectureFixture)(root);
    }
});
(0, node_test_1.default)('consolidated guard observes exact primitive and nested template type spans', () => {
    const root = (0, architecture_fixture_js_1.createArchitectureFixture)({
        'apps/api/src/generic.ts': [
            "export type Numeric = `${'northstar.widget'}${1}`;",
            "export type BigInt = `${'widget_phase'}${3n}`;",
            "export type BooleanTrue = `${'widget_flag'}${true}`;",
            "export type BooleanFalse = `${'widget_flag'}${false}`;",
            "export type Null = `${'widget_null'}${null}`;",
            "export type Undefined = `${'widget_undefined'}${undefined}`;",
            "export type Parenthesized = `${('widget')}_${('parenthesized')}`;",
            "export type Nested = `${`${'widget'}_`}nested`;",
            "export type Contract = `${'northstar.widget'}${1}-contract/v1`;",
            "export type SubstitutionContinuation = `${'widget_phase3'}_extension`;",
            "export type TailContinuation = `${'prefix_'}widget_phase3`;",
            "export type HeadContinuation = `widget_phase3${'_extension'}`;",
        ].join('\n'),
        'packages/domain/src/widget/definition.ts': [
            "export const WIDGET_NAMESPACE = 'northstar.widget1';",
            'const entityId = `${WIDGET_NAMESPACE}:entity.widget`;',
            'const primitiveIds = [',
            '  `${WIDGET_NAMESPACE}:query.widget_phase3`,',
            '  `${WIDGET_NAMESPACE}:query.widget_flagtrue`,',
            '  `${WIDGET_NAMESPACE}:query.widget_flagfalse`,',
            '  `${WIDGET_NAMESPACE}:query.widget_nullnull`,',
            '  `${WIDGET_NAMESPACE}:query.widget_undefinedundefined`,',
            '  `${WIDGET_NAMESPACE}:query.widget_parenthesized`,',
            '  `${WIDGET_NAMESPACE}:query.widget_nested`,',
            '];',
        ].join('\n'),
    });
    try {
        const expectedIdentities = [
            'northstar.widget1',
            'widget_phase3',
            'widget_flagtrue',
            'widget_flagfalse',
            'widget_nullnull',
            'widget_undefinedundefined',
            'widget_parenthesized',
            'widget_nested',
        ];
        strict_1.default.deepEqual((0, module_press_law_js_1.checkModulePressLaw)(root).violations, expectedIdentities.map((identity, index) => ({
            file: 'apps/api/src/generic.ts',
            line: index + 1,
            message: `generic press references widget identity ${identity}`,
            moduleDirectory: 'widget',
            ruleId: 'PRESS006_MODULE_ID_IN_PRESS',
        })));
    }
    finally {
        (0, architecture_fixture_js_1.removeArchitectureFixture)(root);
    }
});
(0, node_test_1.default)('consolidated guard discovers an independently exact template type inside a rejected outer type', () => {
    const root = (0, architecture_fixture_js_1.createArchitectureFixture)({
        'apps/api/src/generic.ts': "export type Nested<T extends string> = `${T | `${'northstar'}.${'widget'}:capability.nested`}`;",
        'packages/domain/src/widget/definition.ts': [
            "export const WIDGET_NAMESPACE = 'northstar.widget';",
            'const entityId = `${WIDGET_NAMESPACE}:entity.widget`;',
        ].join('\n'),
    });
    try {
        strict_1.default.deepEqual((0, module_press_law_js_1.checkModulePressLaw)(root).violations, [
            {
                file: 'apps/api/src/generic.ts',
                line: 1,
                message: 'generic press references widget identity northstar.widget',
                moduleDirectory: 'widget',
                ruleId: 'PRESS006_MODULE_ID_IN_PRESS',
            },
        ]);
    }
    finally {
        (0, architecture_fixture_js_1.removeArchitectureFixture)(root);
    }
});
(0, node_test_1.default)('consolidated guard retains raw ownership inside an unresolved template type span', () => {
    const root = (0, architecture_fixture_js_1.createArchitectureFixture)({
        'apps/api/src/generic.ts': [
            'type RawInsideRejectedSpan<T extends string> =',
            "  `prefix:${T | 'northstar.widget:capability.raw'}`;",
        ].join('\n'),
        'packages/domain/src/widget/definition.ts': [
            "export const WIDGET_NAMESPACE = 'northstar.widget';",
            'const entityId = `${WIDGET_NAMESPACE}:entity.widget`;',
        ].join('\n'),
    });
    try {
        strict_1.default.deepEqual((0, module_press_law_js_1.checkModulePressLaw)(root).violations, [
            {
                file: 'apps/api/src/generic.ts',
                line: 2,
                message: 'generic press references widget identity northstar.widget',
                moduleDirectory: 'widget',
                ruleId: 'PRESS006_MODULE_ID_IN_PRESS',
            },
        ]);
    }
    finally {
        (0, architecture_fixture_js_1.removeArchitectureFixture)(root);
    }
});
(0, node_test_1.default)('consolidated guard admission: a static prefix beneath a dynamic outer construction is not a completed value', () => {
    const root = (0, architecture_fixture_js_1.createArchitectureFixture)({
        'apps/api/src/generic.ts': [
            "const suffix = '-contract/v1';",
            "export const schema = 'northstar' + '.' + 'widget' + suffix;",
        ].join('\n'),
        'packages/domain/src/widget/definition.ts': [
            "export const WIDGET_NAMESPACE = 'northstar.widget';",
            'const entityId = `${WIDGET_NAMESPACE}:entity.widget`;',
        ].join('\n'),
    });
    try {
        strict_1.default.deepEqual((0, module_press_law_js_1.checkModulePressLaw)(root).violations, []);
    }
    finally {
        (0, architecture_fixture_js_1.removeArchitectureFixture)(root);
    }
});
(0, node_test_1.default)('consolidated guard red: a statically bounded identity cannot hide inside a dynamic outer construction', () => {
    const root = (0, architecture_fixture_js_1.createArchitectureFixture)({
        'apps/api/src/generic.ts': [
            'declare const tenantId: string;',
            'declare const version: string;',
            'export const message =',
            "  `${'northstar'}.${'widget'}:capability.posting denied for ${tenantId}`;",
            'export const route =',
            "  'northstar.' + 'widget:capability.posting/' + version;",
            'export const suffix =',
            "  `${tenantId}: ${'northstar'}.${'widget'}`;",
        ].join('\n'),
        'packages/domain/src/widget/definition.ts': [
            "export const WIDGET_NAMESPACE = 'northstar.widget';",
            'const entityId = `${WIDGET_NAMESPACE}:entity.widget`;',
        ].join('\n'),
    });
    try {
        strict_1.default.deepEqual((0, module_press_law_js_1.checkModulePressLaw)(root).violations, [
            {
                file: 'apps/api/src/generic.ts',
                line: 4,
                message: 'generic press references widget identity northstar.widget',
                moduleDirectory: 'widget',
                ruleId: 'PRESS006_MODULE_ID_IN_PRESS',
            },
            {
                file: 'apps/api/src/generic.ts',
                line: 6,
                message: 'generic press references widget identity northstar.widget',
                moduleDirectory: 'widget',
                ruleId: 'PRESS006_MODULE_ID_IN_PRESS',
            },
            {
                file: 'apps/api/src/generic.ts',
                line: 8,
                message: 'generic press references widget identity northstar.widget',
                moduleDirectory: 'widget',
                ruleId: 'PRESS006_MODULE_ID_IN_PRESS',
            },
        ]);
    }
    finally {
        (0, architecture_fixture_js_1.removeArchitectureFixture)(root);
    }
});
(0, node_test_1.default)('consolidated guard admission: an unbounded static prefix may continue through a runtime value', () => {
    const root = (0, architecture_fixture_js_1.createArchitectureFixture)({
        'apps/api/src/generic.ts': [
            'declare const suffix: string;',
            'export const interpolated =',
            "  `${'northstar'}.${'widget'}${suffix}`;",
            'export const concatenated =',
            "  'northstar' + '.' + 'widget' + suffix;",
        ].join('\n'),
        'packages/domain/src/widget/definition.ts': [
            "export const WIDGET_NAMESPACE = 'northstar.widget';",
            'const entityId = `${WIDGET_NAMESPACE}:entity.widget`;',
        ].join('\n'),
    });
    try {
        strict_1.default.deepEqual((0, module_press_law_js_1.checkModulePressLaw)(root).violations, []);
    }
    finally {
        (0, architecture_fixture_js_1.removeArchitectureFixture)(root);
    }
});
(0, node_test_1.default)('consolidated guard preserves no-substitution template literal boundaries in incomplete concatenations', () => {
    const root = (0, architecture_fixture_js_1.createArchitectureFixture)({
        'apps/api/src/generic.ts': [
            'declare const suffix: string;',
            'export const bounded =',
            '  `northstar.` + `widget:` + suffix;',
            'export const admitted =',
            '  `northstar.` + `widget` + suffix;',
        ].join('\n'),
        'packages/domain/src/widget/definition.ts': [
            "export const WIDGET_NAMESPACE = 'northstar.widget';",
            'const entityId = `${WIDGET_NAMESPACE}:entity.widget`;',
        ].join('\n'),
    });
    try {
        strict_1.default.deepEqual((0, module_press_law_js_1.checkModulePressLaw)(root).violations, [
            {
                file: 'apps/api/src/generic.ts',
                line: 3,
                message: 'generic press references widget identity northstar.widget',
                moduleDirectory: 'widget',
                ruleId: 'PRESS006_MODULE_ID_IN_PRESS',
            },
        ]);
    }
    finally {
        (0, architecture_fixture_js_1.removeArchitectureFixture)(root);
    }
});
(0, node_test_1.default)('consolidated guard admission: contiguous and split literal segments preserve unknown adjacency', () => {
    const root = (0, architecture_fixture_js_1.createArchitectureFixture)({
        'apps/api/src/generic.ts': [
            'declare const prefix: string;',
            'declare const suffix: string;',
            "export const contiguousLocal = prefix + 'widget_list';",
            "export const splitLocal = prefix + 'widget' + '_' + 'list';",
            "export const contiguousSymbol = prefix + 'WIDGET_IDS';",
            "export const splitSymbol = prefix + 'WIDGET' + '_' + 'IDS';",
            "export const contiguousNamespace = 'northstar.widget' + suffix;",
            "export const splitNamespace = 'northstar' + '.' + 'widget' + suffix;",
        ].join('\n'),
        'packages/domain/src/widget/definition.ts': [
            "export const WIDGET_NAMESPACE = 'northstar.widget';",
            'const entityId = `${WIDGET_NAMESPACE}:entity.widget`;',
        ].join('\n'),
    });
    try {
        strict_1.default.deepEqual((0, module_press_law_js_1.checkModulePressLaw)(root).violations, []);
    }
    finally {
        (0, architecture_fixture_js_1.removeArchitectureFixture)(root);
    }
});
(0, node_test_1.default)('consolidated guard red: contiguous and split literal segments retain static boundaries', () => {
    const root = (0, architecture_fixture_js_1.createArchitectureFixture)({
        'apps/api/src/generic.ts': [
            'declare const prefix: string;',
            'declare const suffix: string;',
            "export const contiguousLocal = prefix + ':' + 'widget_list';",
            "export const splitLocal = prefix + ':' + 'widget' + '_' + 'list';",
            "export const contiguousSymbol = prefix + ':' + 'WIDGET_IDS';",
            "export const splitSymbol = prefix + ':' + 'WIDGET' + '_' + 'IDS';",
            "export const contiguousNamespace = 'northstar.widget:' + suffix;",
            "export const splitNamespace = 'northstar' + '.' + 'widget:' + suffix;",
        ].join('\n'),
        'packages/domain/src/widget/definition.ts': [
            "export const WIDGET_NAMESPACE = 'northstar.widget';",
            'const entityId = `${WIDGET_NAMESPACE}:entity.widget`;',
        ].join('\n'),
    });
    try {
        strict_1.default.deepEqual((0, module_press_law_js_1.checkModulePressLaw)(root).violations, [
            {
                file: 'apps/api/src/generic.ts',
                line: 3,
                message: 'generic press references widget identity widget_list',
                moduleDirectory: 'widget',
                ruleId: 'PRESS006_MODULE_ID_IN_PRESS',
            },
            {
                file: 'apps/api/src/generic.ts',
                line: 4,
                message: 'generic press references widget identity widget_list',
                moduleDirectory: 'widget',
                ruleId: 'PRESS006_MODULE_ID_IN_PRESS',
            },
            {
                file: 'apps/api/src/generic.ts',
                line: 5,
                message: 'generic press references widget identity WIDGET_IDS',
                moduleDirectory: 'widget',
                ruleId: 'PRESS006_MODULE_ID_IN_PRESS',
            },
            {
                file: 'apps/api/src/generic.ts',
                line: 6,
                message: 'generic press references widget identity WIDGET_IDS',
                moduleDirectory: 'widget',
                ruleId: 'PRESS006_MODULE_ID_IN_PRESS',
            },
            {
                file: 'apps/api/src/generic.ts',
                line: 7,
                message: 'generic press references widget identity northstar.widget',
                moduleDirectory: 'widget',
                ruleId: 'PRESS006_MODULE_ID_IN_PRESS',
            },
            {
                file: 'apps/api/src/generic.ts',
                line: 8,
                message: 'generic press references widget identity northstar.widget',
                moduleDirectory: 'widget',
                ruleId: 'PRESS006_MODULE_ID_IN_PRESS',
            },
        ]);
    }
    finally {
        (0, architecture_fixture_js_1.removeArchitectureFixture)(root);
    }
});
(0, node_test_1.default)('consolidated guard preserves unknown left adjacency for word-bounded identities', () => {
    const root = (0, architecture_fixture_js_1.createArchitectureFixture)({
        'apps/api/src/generic.ts': [
            'declare const prefix: string;',
            'export const localAdmitted =',
            "  `${prefix}${'widget'}_${'list'}`;",
            'export const localRefused =',
            "  `${prefix}:${'widget'}_${'list'}`;",
            'export const symbolAdmitted =',
            "  `${prefix}${'WIDGET'}_${'IDS'}`;",
            'export const symbolRefused =',
            "  `${prefix}:${'WIDGET'}_${'IDS'}`;",
        ].join('\n'),
        'packages/domain/src/widget/definition.ts': [
            "export const WIDGET_NAMESPACE = 'northstar.widget';",
            'const entityId = `${WIDGET_NAMESPACE}:entity.widget`;',
        ].join('\n'),
    });
    try {
        strict_1.default.deepEqual((0, module_press_law_js_1.checkModulePressLaw)(root).violations, [
            {
                file: 'apps/api/src/generic.ts',
                line: 5,
                message: 'generic press references widget identity widget_list',
                moduleDirectory: 'widget',
                ruleId: 'PRESS006_MODULE_ID_IN_PRESS',
            },
            {
                file: 'apps/api/src/generic.ts',
                line: 9,
                message: 'generic press references widget identity WIDGET_IDS',
                moduleDirectory: 'widget',
                ruleId: 'PRESS006_MODULE_ID_IN_PRESS',
            },
        ]);
    }
    finally {
        (0, architecture_fixture_js_1.removeArchitectureFixture)(root);
    }
});
(0, node_test_1.default)('consolidated guard reports every bounded partial run in one incomplete construction', () => {
    const root = (0, architecture_fixture_js_1.createArchitectureFixture)({
        'apps/api/src/generic.ts': [
            'declare const gap: string;',
            'declare const tail: string;',
            'export const message =',
            "  'northstar.' + 'widget:first ' + gap +",
            "  ' northstar.' + 'widget:second ' + tail;",
        ].join('\n'),
        'packages/domain/src/widget/definition.ts': [
            "export const WIDGET_NAMESPACE = 'northstar.widget';",
            'const entityId = `${WIDGET_NAMESPACE}:entity.widget`;',
        ].join('\n'),
    });
    try {
        strict_1.default.deepEqual((0, module_press_law_js_1.checkModulePressLaw)(root).violations, [
            {
                file: 'apps/api/src/generic.ts',
                line: 4,
                message: 'generic press references widget identity northstar.widget',
                moduleDirectory: 'widget',
                ruleId: 'PRESS006_MODULE_ID_IN_PRESS',
            },
            {
                file: 'apps/api/src/generic.ts',
                line: 5,
                message: 'generic press references widget identity northstar.widget',
                moduleDirectory: 'widget',
                ruleId: 'PRESS006_MODULE_ID_IN_PRESS',
            },
        ]);
    }
    finally {
        (0, architecture_fixture_js_1.removeArchitectureFixture)(root);
    }
});
(0, node_test_1.default)('consolidated guard admission: a tagged template body is not an ordinary completed string', () => {
    const root = (0, architecture_fixture_js_1.createArchitectureFixture)({
        'apps/api/src/generic.ts': [
            'declare const tag: (parts: TemplateStringsArray, ...values: unknown[]) => string;',
            "export const schema = tag`${'northstar'}.${'widget'}:capability.posting`;",
        ].join('\n'),
        'packages/domain/src/widget/definition.ts': [
            "export const WIDGET_NAMESPACE = 'northstar.widget';",
            'const entityId = `${WIDGET_NAMESPACE}:entity.widget`;',
        ].join('\n'),
    });
    try {
        strict_1.default.deepEqual((0, module_press_law_js_1.checkModulePressLaw)(root).violations, []);
    }
    finally {
        (0, architecture_fixture_js_1.removeArchitectureFixture)(root);
    }
});
(0, node_test_1.default)('consolidated guard red: a completed concatenation in a tagged substitution is observed', () => {
    const root = (0, architecture_fixture_js_1.createArchitectureFixture)({
        'apps/api/src/generic.ts': [
            'declare const tag: (parts: TemplateStringsArray, ...values: unknown[]) => string;',
            "export const value = tag`${'northstar' + '.' + 'widget'}`;",
        ].join('\n'),
        'packages/domain/src/widget/definition.ts': [
            "export const WIDGET_NAMESPACE = 'northstar.widget';",
            'const entityId = `${WIDGET_NAMESPACE}:entity.widget`;',
        ].join('\n'),
    });
    try {
        strict_1.default.deepEqual((0, module_press_law_js_1.checkModulePressLaw)(root).violations, [
            {
                file: 'apps/api/src/generic.ts',
                line: 2,
                message: 'generic press references widget identity northstar.widget',
                moduleDirectory: 'widget',
                ruleId: 'PRESS006_MODULE_ID_IN_PRESS',
            },
        ]);
    }
    finally {
        (0, architecture_fixture_js_1.removeArchitectureFixture)(root);
    }
});
(0, node_test_1.default)('consolidated guard admission: a completed tagged substitution may name a longer contract namespace', () => {
    const root = (0, architecture_fixture_js_1.createArchitectureFixture)({
        'apps/api/src/generic.ts': [
            'declare const tag: (parts: TemplateStringsArray, ...values: unknown[]) => string;',
            "export const value = tag`${'northstar' + '.' + 'widget' + '-contract/v1'}`;",
        ].join('\n'),
        'packages/domain/src/widget/definition.ts': [
            "export const WIDGET_NAMESPACE = 'northstar.widget';",
            'const entityId = `${WIDGET_NAMESPACE}:entity.widget`;',
        ].join('\n'),
    });
    try {
        strict_1.default.deepEqual((0, module_press_law_js_1.checkModulePressLaw)(root).violations, []);
    }
    finally {
        (0, architecture_fixture_js_1.removeArchitectureFixture)(root);
    }
});
(0, node_test_1.default)('consolidated guard red: a completed call argument beneath a dynamic concatenation is observed', () => {
    const root = (0, architecture_fixture_js_1.createArchitectureFixture)({
        'apps/api/src/generic.ts': [
            'declare const wrap: (value: string) => string;',
            'declare const suffix: string;',
            "export const value = wrap('northstar' + '.' + 'widget') + suffix;",
        ].join('\n'),
        'packages/domain/src/widget/definition.ts': [
            "export const WIDGET_NAMESPACE = 'northstar.widget';",
            'const entityId = `${WIDGET_NAMESPACE}:entity.widget`;',
        ].join('\n'),
    });
    try {
        strict_1.default.deepEqual((0, module_press_law_js_1.checkModulePressLaw)(root).violations, [
            {
                file: 'apps/api/src/generic.ts',
                line: 3,
                message: 'generic press references widget identity northstar.widget',
                moduleDirectory: 'widget',
                ruleId: 'PRESS006_MODULE_ID_IN_PRESS',
            },
        ]);
    }
    finally {
        (0, architecture_fixture_js_1.removeArchitectureFixture)(root);
    }
});
(0, node_test_1.default)('consolidated guard admission: a completed call argument may name a longer contract namespace', () => {
    const root = (0, architecture_fixture_js_1.createArchitectureFixture)({
        'apps/api/src/generic.ts': [
            'declare const wrap: (value: string) => string;',
            'declare const suffix: string;',
            "export const value = wrap('northstar' + '.' + 'widget' + '-contract/v1') + suffix;",
        ].join('\n'),
        'packages/domain/src/widget/definition.ts': [
            "export const WIDGET_NAMESPACE = 'northstar.widget';",
            'const entityId = `${WIDGET_NAMESPACE}:entity.widget`;',
        ].join('\n'),
    });
    try {
        strict_1.default.deepEqual((0, module_press_law_js_1.checkModulePressLaw)(root).violations, []);
    }
    finally {
        (0, architecture_fixture_js_1.removeArchitectureFixture)(root);
    }
});
(0, node_test_1.default)('consolidated guard admission: a module may spell its own identity in its definition', () => {
    const root = (0, architecture_fixture_js_1.createArchitectureFixture)({
        'apps/api/src/generic.ts': 'export const generic = true;\n',
        'packages/domain/src/widget/definition.ts': [
            "export const WIDGET_NAMESPACE = 'northstar.widget';",
            'const entityId = `${WIDGET_NAMESPACE}:entity.widget`;',
        ].join('\n'),
    });
    try {
        strict_1.default.deepEqual((0, module_press_law_js_1.checkModulePressLaw)(root).violations, []);
    }
    finally {
        (0, architecture_fixture_js_1.removeArchitectureFixture)(root);
    }
});
(0, node_test_1.default)('consolidated guard rejects a structurally copied module assertion', () => {
    const root = (0, architecture_fixture_js_1.createArchitectureFixture)({
        'apps/api/src/generic.ts': 'export const generic = true;\n',
        'packages/domain/src/widget/definition.ts': [
            "export const WIDGET_NAMESPACE = 'northstar.widget';",
            'const entityId = `${WIDGET_NAMESPACE}:entity.widget`;',
        ].join('\n'),
        'test/unit/widget.test.ts': [
            "import assert from 'node:assert/strict';",
            'assert.doesNotMatch(source, /northstar\\.widget|widget_(?:get|list|create)/);',
        ].join('\n'),
    });
    try {
        strict_1.default.deepEqual((0, module_press_law_js_1.checkModulePressLaw)(root).violations, [
            {
                file: 'test/unit/widget.test.ts',
                line: 2,
                message: 'module press law is reimplemented outside the consolidated guard',
                moduleDirectory: null,
                ruleId: 'PRESS008_COPIED_MODULE_GUARD',
            },
        ]);
    }
    finally {
        (0, architecture_fixture_js_1.removeArchitectureFixture)(root);
    }
});
(0, node_test_1.default)('consolidated guard detects every module-specific glue role in identifiers and filenames', () => {
    const files = {
        'packages/domain/src/widget/definition.ts': [
            "export const WIDGET_NAMESPACE = 'northstar.widget';",
            'const entityId = `${WIDGET_NAMESPACE}:entity.widget`;',
        ].join('\n'),
    };
    for (const role of [
        'Handler',
        'Executor',
        'Gateway',
        'Repository',
        'Service',
    ]) {
        files[`apps/api/src/identifier-${role.toLowerCase()}.ts`] =
            `export const widget${role} = true;\n`;
        files[`scripts/widget-${role.toLowerCase()}.ts`] =
            'export const generic = true;\n';
    }
    const root = (0, architecture_fixture_js_1.createArchitectureFixture)(files);
    try {
        const result = (0, module_press_law_js_1.checkModulePressLaw)(root);
        strict_1.default.equal(result.violations.length, 10);
        strict_1.default.deepEqual(result.violations.map((violation) => violation.ruleId), Array.from({ length: 10 }, () => 'PRESS007_MODULE_GLUE_IN_PRESS'));
        for (const role of [
            'handler',
            'executor',
            'gateway',
            'repository',
            'service',
        ]) {
            strict_1.default.ok(result.violations.some((violation) => violation.file === `apps/api/src/identifier-${role}.ts`));
            strict_1.default.ok(result.violations.some((violation) => violation.file === `scripts/widget-${role}.ts`));
        }
    }
    finally {
        (0, architecture_fixture_js_1.removeArchitectureFixture)(root);
    }
});
(0, node_test_1.default)('consolidated guard detects underscore-separated source glue', () => {
    const root = (0, architecture_fixture_js_1.createArchitectureFixture)({
        'apps/api/src/glue.ts': 'export const widget_handler = true;\n',
        'packages/domain/src/widget/definition.ts': [
            "export const WIDGET_NAMESPACE = 'northstar.widget';",
            'const entityId = `${WIDGET_NAMESPACE}:entity.widget`;',
        ].join('\n'),
    });
    try {
        strict_1.default.deepEqual((0, module_press_law_js_1.checkModulePressLaw)(root).violations, [
            {
                file: 'apps/api/src/glue.ts',
                line: 1,
                message: 'generic press contains widget-specific widget_handler',
                moduleDirectory: 'widget',
                ruleId: 'PRESS007_MODULE_GLUE_IN_PRESS',
            },
        ]);
    }
    finally {
        (0, architecture_fixture_js_1.removeArchitectureFixture)(root);
    }
});
(0, node_test_1.default)('consolidated guard detects role-first module glue filenames', () => {
    const root = (0, architecture_fixture_js_1.createArchitectureFixture)({
        'packages/domain/src/widget/definition.ts': [
            "export const WIDGET_NAMESPACE = 'northstar.widget';",
            'const entityId = `${WIDGET_NAMESPACE}:entity.widget`;',
        ].join('\n'),
        'scripts/handler-widget.ts': 'export const generic = true;\n',
    });
    try {
        strict_1.default.deepEqual((0, module_press_law_js_1.checkModulePressLaw)(root).violations, [
            {
                file: 'scripts/handler-widget.ts',
                line: 1,
                message: 'generic press contains widget-specific scripts/handler-widget.ts',
                moduleDirectory: 'widget',
                ruleId: 'PRESS007_MODULE_GLUE_IN_PRESS',
            },
        ]);
    }
    finally {
        (0, architecture_fixture_js_1.removeArchitectureFixture)(root);
    }
});
// ---------------------------------------------------------------------------
// GUARD-WIDEN: the first-party name law. Tests whose names start with
// "GUARD-WIDEN" are the packet's rule 8 set: one red per layer plus the real
// tree. test/evidence/GUARD-WIDEN.expected-red.json runs exactly that set and
// requires each layer's mutation to kill its own red and nothing else in it.
// ---------------------------------------------------------------------------
const firstPartyRelease = {
    capabilityRequirements: [{ capabilityId: 'acme.app:capability.fulfillment' }],
    entities: [
        { entityId: 'acme.app:entity.sales_order' },
        { entityId: 'acme.app:entity.item' },
        { entityId: 'acme.app:entity.legal_entity' },
    ],
    fields: [
        { fieldId: 'acme.app:field.sales_order_number' },
        { fieldId: 'acme.app:field.legal_entity_name' },
    ],
    modules: [{ moduleId: 'acme.app:module.sales' }],
    operations: [{ operationId: 'acme.app:operation.sales_order_close' }],
    package: { namespace: 'acme.app' },
    queries: [{ queryId: 'acme.app:query.sales_order_list' }],
};
const nameLawPolicy = {
    excluded: [],
    externalNames: [],
    moduleWords: ['receiving'],
    ordinaryWords: ['item', 'sales'],
    platformOwned: [{ name: 'legal_entity', reason: 'platform dimension' }],
    requiredNames: ['sales_order'],
    scope: ['packages/postgres-provider/src', 'db/migrations'],
    version: 1,
    vocabularySources: ['apps/web/release/app.authored.json'],
};
const enginesManifest = {
    engines: [
        {
            adr: null,
            businesses: ['rental', 'clinic', 'hotel'],
            files: ['packages/postgres-provider/src/booking-engine.ts'],
            id: 'booking',
            names: ['booking'],
            nameScope: 'exclusive',
        },
        {
            adr: null,
            businesses: ['rental', 'storage', 'subscription'],
            files: ['packages/postgres-provider/src/billing-engine.ts'],
            id: 'billing',
            names: ['billing'],
            nameScope: 'exclusive',
        },
        {
            adr: null,
            businesses: ['rental', 'distribution', 'clinic'],
            files: [],
            id: 'workflow',
            names: ['workflow'],
            nameScope: 'engines-only',
        },
    ],
    version: 1,
};
function nameLawFixture(files, baselineFiles = {}) {
    return (0, architecture_fixture_js_1.createArchitectureFixture)({
        'apps/web/release/app.authored.json': JSON.stringify(firstPartyRelease),
        'db/migrations/0000_fixture.sql': 'SELECT 1;\n',
        'packages/postgres-provider/src/billing-engine.ts': 'export const engine = 1;\n',
        'packages/postgres-provider/src/booking-engine.ts': 'export const engine = 1;\n',
        'test/architecture/engines.manifest.json': JSON.stringify(enginesManifest),
        'test/architecture/first-party-names.baseline.json': JSON.stringify({
            files: baselineFiles,
            measuredOn: 'fixture',
            version: 1,
        }),
        'test/architecture/first-party-names.policy.json': JSON.stringify(nameLawPolicy),
        ...files,
    });
}
function nameLawViolations(result) {
    return result.violations.filter((violation) => (0, module_press_law_js_1.isNameLawRule)(violation.ruleId));
}
function withNameLawFixture(files, observe, baselineFiles) {
    const root = nameLawFixture(files, baselineFiles);
    try {
        return observe((0, module_press_law_js_1.checkModulePressLaw)(root));
    }
    finally {
        (0, architecture_fixture_js_1.removeArchitectureFixture)(root);
    }
}
const genericFile = 'packages/postgres-provider/src/generic.ts';
function nameLawRow(names) {
    return { cluster: 'C8', expires: '2099-01-01', names, owner: 'FIXTURE' };
}
(0, node_test_1.default)('GUARD-WIDEN: the real tree reads the release vocabulary and holds its baseline', () => {
    const result = (0, module_press_law_js_1.checkModulePressLaw)(process.cwd());
    strict_1.default.equal(result.nameLaw.active, true, 'the name law did not run');
    for (const name of [
        'purchase_order',
        'sales_order',
        'shipment',
        'stock_count',
        'customer_invoice',
        'vendor_bill',
    ]) {
        strict_1.default.ok(result.nameLaw.vocabulary.includes(name), `the release vocabulary lacks ${name}`);
    }
    strict_1.default.ok(result.nameLaw.filesRead > 0, 'the name law read no files');
    strict_1.default.deepEqual(nameLawViolations(result).map((violation) => `${violation.file}:${String(violation.line)} [${violation.ruleId}] ${violation.message}`), [], 'the real tree breaks the first-party name baseline; convert the code, never raise the baseline');
});
(0, node_test_1.default)('GUARD-WIDEN red: a new first-party name in a generic file', () => {
    withNameLawFixture({ [genericFile]: "export const id = 'sales_order';\n" }, (result) => {
        strict_1.default.deepEqual(nameLawViolations(result), [
            {
                file: genericFile,
                line: 1,
                message: 'generic code names first-party entity sales_order (name:sales_order x1, not in the baseline)',
                moduleDirectory: null,
                ruleId: 'PRESS011_FIRST_PARTY_NAME',
            },
        ], 'a new first-party name in a generic file must be refused by PRESS011');
    });
});
(0, node_test_1.default)('GUARD-WIDEN red: a new first-party field name in a generic file', () => {
    withNameLawFixture({ [genericFile]: "export const column = 'sales_order_number';\n" }, (result) => {
        strict_1.default.deepEqual(nameLawViolations(result), [
            {
                file: genericFile,
                line: 1,
                message: 'generic code names first-party field sales_order_number (field:sales_order_number x1, not in the baseline)',
                moduleDirectory: null,
                ruleId: 'PRESS012_FIRST_PARTY_FIELD',
            },
        ], 'a new first-party field name in a generic file must be refused by PRESS012');
    });
});
(0, node_test_1.default)('GUARD-WIDEN red: a new import from packages/domain in a generic file', () => {
    withNameLawFixture({
        [genericFile]: "import { terms } from '../../domain/src/widget/terms.js';\nexport const value = terms;\n",
    }, (result) => {
        strict_1.default.deepEqual(nameLawViolations(result), [
            {
                file: genericFile,
                line: 1,
                message: 'generic code imports terms from packages/domain/src/widget/terms (import:packages/domain/src/widget/terms#terms x1, not in the baseline)',
                moduleDirectory: null,
                ruleId: 'PRESS013_DOMAIN_IMPORT',
            },
        ], 'a new import from packages/domain must be refused by PRESS013');
    });
});
(0, node_test_1.default)('GUARD-WIDEN red: one engine naming another', () => {
    withNameLawFixture({
        'packages/postgres-provider/src/billing-engine.ts': "export const source = 'booking';\n",
    }, (result) => {
        strict_1.default.deepEqual(nameLawViolations(result), [
            {
                file: 'packages/postgres-provider/src/billing-engine.ts',
                line: 1,
                message: 'engine billing names engine booking (engine:booking x1, not in the baseline)',
                moduleDirectory: null,
                ruleId: 'PRESS014_ENGINE_NAME',
            },
        ], 'one engine naming another must be refused by PRESS014');
    });
});
(0, node_test_1.default)('GUARD-WIDEN red: a count above its baseline allowance', () => {
    withNameLawFixture({
        [genericFile]: "export const first = 'booking';\nexport const second = 'booking';\n",
    }, (result) => {
        strict_1.default.deepEqual(nameLawViolations(result), [
            {
                file: genericFile,
                line: 1,
                message: 'engine:booking rose from 1 to 2; the baseline only shrinks',
                moduleDirectory: null,
                ruleId: 'PRESS015_BASELINE_RISE',
            },
        ], 'a count above its baseline allowance must be refused by PRESS015');
    }, { [genericFile]: nameLawRow({ 'engine:booking': 1 }) });
});
(0, node_test_1.default)('GUARD-WIDEN red: a new kebab-named file or directory', () => {
    const probe = 'packages/postgres-provider/src/sales-order/sales-order-probe.ts';
    withNameLawFixture({ [probe]: 'export const ok = true;\n' }, (result) => {
        strict_1.default.deepEqual(nameLawViolations(result), [
            {
                file: probe,
                line: 1,
                message: 'generic code names first-party entity sales_order (name:sales_order x2, not in the baseline)',
                moduleDirectory: null,
                ruleId: 'PRESS011_FIRST_PARTY_NAME',
            },
        ], 'a kebab-named file or directory must be refused by PRESS011');
    });
});
(0, node_test_1.default)('GUARD-WIDEN red: a new kebab spelling in a string', () => {
    withNameLawFixture({ [genericFile]: "export const id = 'sales-order';\n" }, (result) => {
        strict_1.default.deepEqual(nameLawViolations(result).map((violation) => violation.message), [
            'generic code names first-party entity sales_order (name:sales_order x1, not in the baseline)',
        ], 'a kebab spelling in a string must be refused by PRESS011');
    });
});
(0, node_test_1.default)('GUARD-WIDEN red: a statically concatenated first-party name', () => {
    withNameLawFixture({ [genericFile]: "export const id = 'sales' + '_order';\n" }, (result) => {
        strict_1.default.deepEqual(nameLawViolations(result).map((violation) => violation.message), [
            'generic code names first-party entity sales_order (name:sales_order x1, not in the baseline)',
        ], 'a statically concatenated name must be refused by PRESS011');
    });
});
(0, node_test_1.default)('GUARD-WIDEN red: widening a baselined domain import', () => {
    withNameLawFixture({
        [genericFile]: "import { terms, rates } from '@north-star/domain/widget/terms';\nexport const value = [terms, rates];\n",
    }, (result) => {
        strict_1.default.deepEqual(nameLawViolations(result).map((violation) => violation.message), [
            'generic code imports rates from @north-star/domain/widget/terms (import:@north-star/domain/widget/terms#rates x1, not in the baseline)',
        ], 'a binding added to a baselined domain import must be refused by PRESS013');
    }, {
        [genericFile]: nameLawRow({
            'import:@north-star/domain/widget/terms#terms': 1,
        }),
    });
});
(0, node_test_1.default)('GUARD-WIDEN red: an unclassified source root', () => {
    withNameLawFixture({ 'packages/zz-new/src/index.ts': 'export const ok = true;\n' }, (result) => {
        strict_1.default.deepEqual(nameLawViolations(result).map((violation) => violation.message), [
            'packages/zz-new/src is neither in the name-law scope nor excluded; classify it in the policy',
        ], 'a source root in neither the scope nor the excluded list must be refused by PRESS010');
    });
});
const appliedMigration = 'db/migrations/0071_applied.sql';
const appliedMigrationSql = "SELECT 'acme.app:role.sales_order';\n";
function frozenMigrationRow(sql, names) {
    return {
        cluster: 'history',
        expires: null,
        names,
        owner: 'HISTORY',
        sha256: (0, node_crypto_1.createHash)('sha256').update(sql).digest('hex'),
    };
}
(0, node_test_1.default)('GUARD-WIDEN red: an edited frozen migration', () => {
    withNameLawFixture({
        [appliedMigration]: appliedMigrationSql.replace('SELECT', 'SELECT 1, '),
    }, (result) => {
        strict_1.default.deepEqual(nameLawViolations(result).map((violation) => [
            violation.ruleId,
            violation.message,
        ]), [
            [
                'PRESS010_NAME_LAW_INPUT',
                `frozen migration row ${appliedMigration} no longer matches its checksum; an applied migration never changes`,
            ],
        ], 'a frozen migration row must refuse a file that is not the applied bytes');
    }, {
        [appliedMigration]: frozenMigrationRow(appliedMigrationSql, {
            'name:sales_order': 1,
        }),
    });
});
(0, node_test_1.default)('name law observes snake, camel, Pascal, plural and endsWith spellings', () => {
    withNameLawFixture({
        [genericFile]: [
            "const a = operationId.endsWith(':operation.sales_order_close');",
            'const salesOrders = [];',
            'class SalesOrderReader {}',
            "const b = 'SALES_ORDER_LIST';",
        ].join('\n'),
    }, (result) => {
        strict_1.default.deepEqual(result.nameLaw.observations, {
            [genericFile]: {
                'name:sales_order': 2,
                'name:sales_order_close': 1,
                'name:sales_order_list': 1,
            },
        });
    });
});
(0, node_test_1.default)('name law matches an ordinary word only in ID position', () => {
    withNameLawFixture({
        [genericFile]: [
            'const item = 1;',
            "const sales = 'sales';",
            "const entity = 'acme.app:entity.item';",
            "const module = 'acme.sales';",
        ].join('\n'),
    }, (result) => {
        strict_1.default.deepEqual(result.nameLaw.observations, {
            [genericFile]: { 'name:item': 1, 'name:sales': 1 },
        });
    });
});
(0, node_test_1.default)('name law counts a file named for a module and ignores comments', () => {
    withNameLawFixture({
        'packages/postgres-provider/src/receiving-helper.ts': [
            '// sales_order is only mentioned here',
            '/* and here: sales_order_number */',
            'export const ok = true;',
        ].join('\n'),
        'db/migrations/0001_x.sql': "-- sales_order\nSELECT 'ok';\n",
    }, (result) => {
        strict_1.default.deepEqual(nameLawViolations(result).map((violation) => [
            violation.file,
            violation.line,
            violation.ruleId,
        ]), [
            [
                'packages/postgres-provider/src/receiving-helper.ts',
                1,
                'PRESS011_FIRST_PARTY_NAME',
            ],
        ]);
    });
});
(0, node_test_1.default)('name law refuses an exclusive engine in generic code and admits an engines-only one', () => {
    withNameLawFixture({
        [genericFile]: "export const kind = 'workflow';\nexport const charge = 'billing';\n",
    }, (result) => {
        strict_1.default.deepEqual(nameLawViolations(result).map((violation) => violation.message), [
            'generic code names engine billing outside its own files (engine:billing x1, not in the baseline)',
        ]);
    });
});
(0, node_test_1.default)('name law leaves platform-owned vocabulary to the platform', () => {
    withNameLawFixture({
        [genericFile]: "export const scope = 'legal_entity';\nexport const label = 'legal_entity_name';\n",
    }, (result) => {
        strict_1.default.deepEqual(result.nameLaw.observations, {});
    });
});
(0, node_test_1.default)('name law passes a fall and the lowering only ever lowers', () => {
    const baselineFiles = {
        [genericFile]: nameLawRow({ 'name:sales_order': 3, 'name:item': 1 }),
    };
    withNameLawFixture({ [genericFile]: "export const id = 'sales_order';\n" }, (result) => {
        strict_1.default.deepEqual(nameLawViolations(result), []);
        strict_1.default.deepEqual(result.nameLaw.slack.map((row) => [
            row.key,
            row.baseline,
            row.observed,
        ]), [
            ['name:item', 1, 0],
            ['name:sales_order', 3, 1],
        ]);
        const baseline = {
            files: baselineFiles,
            measuredOn: 'fixture',
            version: 1,
        };
        strict_1.default.deepEqual((0, module_press_law_js_1.lowerNameLawBaseline)(baseline, result.nameLaw.observations).files, { [genericFile]: nameLawRow({ 'name:sales_order': 1 }) });
        strict_1.default.throws(() => (0, module_press_law_js_1.lowerNameLawBaseline)(baseline, {
            [genericFile]: { 'name:sales_order': 4 },
        }), /the baseline is never raised/u);
    }, baselineFiles);
});
(0, node_test_1.default)('name law: a frozen migration row admits its exact bytes and nothing new', () => {
    withNameLawFixture({
        [appliedMigration]: appliedMigrationSql,
        'db/migrations/0072_new.sql': "SELECT 'acme.app:role.sales_order';\n",
    }, (result) => {
        strict_1.default.deepEqual(nameLawViolations(result).map((violation) => [
            violation.file,
            violation.ruleId,
        ]), [['db/migrations/0072_new.sql', 'PRESS011_FIRST_PARTY_NAME']]);
    }, {
        [appliedMigration]: frozenMigrationRow(appliedMigrationSql, {
            'name:sales_order': 1,
        }),
    });
    for (const [file, row, expected] of [
        [
            appliedMigration,
            nameLawRow({ 'name:sales_order': 1 }),
            /a migration row, and only a migration row, is owned by HISTORY/u,
        ],
        [
            genericFile,
            { ...nameLawRow({ 'name:sales_order': 1 }), owner: 'HISTORY' },
            /a migration row, and only a migration row, is owned by HISTORY/u,
        ],
        [
            appliedMigration,
            {
                ...frozenMigrationRow(appliedMigrationSql, { 'name:sales_order': 1 }),
                expires: '2099-01-01',
            },
            /a frozen migration row has no expiry and carries the file's sha256/u,
        ],
    ]) {
        withNameLawFixture({ [appliedMigration]: appliedMigrationSql }, (result) => {
            const messages = nameLawViolations(result).map((violation) => violation.message);
            strict_1.default.equal(messages.length, 1, messages.join('\n'));
            strict_1.default.match(messages[0] ?? '', expected);
        }, { [file]: row });
    }
});
(0, node_test_1.default)('name law fails closed on a missing scope root or an empty scope', () => {
    for (const [scope, message] of [
        [
            [...nameLawPolicy.scope, 'packages/renamed/src'],
            'name-law scope root packages/renamed/src does not exist',
        ],
        [[], 'the name-law scope is empty'],
    ]) {
        withNameLawFixture({
            'test/architecture/first-party-names.policy.json': JSON.stringify({
                ...nameLawPolicy,
                scope,
            }),
        }, (result) => {
            strict_1.default.deepEqual(nameLawViolations(result).map((violation) => [
                violation.ruleId,
                violation.message,
            ]), [['PRESS010_NAME_LAW_INPUT', message]]);
        });
    }
});
(0, node_test_1.default)('name law counts every imported binding, including backtick dynamic imports', () => {
    withNameLawFixture({
        [genericFile]: [
            "import d, * as all from '../../domain/src/widget/terms.js';",
            "export * from '../../domain/src/widget/rates.js';",
            'const later = await import(`@north-star/domain/widget/terms`);',
        ].join('\n'),
    }, (result) => {
        strict_1.default.deepEqual(result.nameLaw.observations, {
            [genericFile]: {
                'import:@north-star/domain/widget/terms#import()': 1,
                'import:packages/domain/src/widget/rates#*': 1,
                'import:packages/domain/src/widget/terms#*': 1,
                'import:packages/domain/src/widget/terms#default': 1,
            },
        });
    });
});
(0, node_test_1.default)('name law refuses a missing input or a vocabulary without its required names', () => {
    const root = nameLawFixture({});
    try {
        (0, node_fs_1.rmSync)((0, node_path_1.join)(root, 'test/architecture/first-party-names.baseline.json'));
        strict_1.default.deepEqual(nameLawViolations((0, module_press_law_js_1.checkModulePressLaw)(root)).map((v) => v.message), [
            'name law input test/architecture/first-party-names.baseline.json is missing',
        ]);
    }
    finally {
        (0, architecture_fixture_js_1.removeArchitectureFixture)(root);
    }
    withNameLawFixture({
        'test/architecture/first-party-names.policy.json': JSON.stringify({
            ...nameLawPolicy,
            requiredNames: ['sales_order', 'vendor_bill'],
        }),
    }, (result) => {
        strict_1.default.deepEqual(nameLawViolations(result).map((violation) => violation.ruleId), ['PRESS010_NAME_LAW_INPUT']);
    });
});
(0, node_test_1.default)('name law: guard:lower-baseline refuses a rise or a moved file and writes nothing, and lowers a fall', () => {
    const cli = (0, node_path_1.join)(process.cwd(), 'packages/dev-tooling/src/lower-first-party-baseline.ts');
    const baselinePath = 'test/architecture/first-party-names.baseline.json';
    const run = (root) => (0, node_child_process_1.spawnSync)(process.execPath, ['--import', 'tsx', cli, '--root', root], {
        encoding: 'utf8',
    });
    const rising = nameLawFixture({
        [genericFile]: "export const a = 'sales_order';\nexport const b = 'sales_order';\n",
    }, { [genericFile]: nameLawRow({ 'name:sales_order': 1 }) });
    try {
        const before = (0, node_fs_1.readFileSync)((0, node_path_1.join)(rising, baselinePath), 'utf8');
        const result = run(rising);
        strict_1.default.equal(result.status, 1, result.stderr);
        strict_1.default.match(result.stderr, /refused/u);
        strict_1.default.match(result.stderr, /PRESS015_BASELINE_RISE/u);
        strict_1.default.equal((0, node_fs_1.readFileSync)((0, node_path_1.join)(rising, baselinePath), 'utf8'), before);
    }
    finally {
        (0, architecture_fixture_js_1.removeArchitectureFixture)(rising);
    }
    const moved = nameLawFixture({
        'scripts/moved/generic.ts': "export const a = 'sales_order';\n",
    }, { [genericFile]: nameLawRow({ 'name:sales_order': 1 }) });
    try {
        const before = (0, node_fs_1.readFileSync)((0, node_path_1.join)(moved, baselinePath), 'utf8');
        const result = run(moved);
        strict_1.default.equal(result.status, 1, result.stderr);
        strict_1.default.match(result.stderr, /a move is re-measured deliberately/u);
        strict_1.default.equal((0, node_fs_1.readFileSync)((0, node_path_1.join)(moved, baselinePath), 'utf8'), before);
    }
    finally {
        (0, architecture_fixture_js_1.removeArchitectureFixture)(moved);
    }
    const falling = nameLawFixture({ [genericFile]: "export const a = 'sales_order';\n" }, {
        [genericFile]: nameLawRow({ 'name:sales_order': 2 }),
        'packages/postgres-provider/src/gone.ts': nameLawRow({
            'name:sales_order': 1,
        }),
    });
    try {
        const result = run(falling);
        strict_1.default.equal(result.status, 0, result.stderr);
        strict_1.default.deepEqual(JSON.parse((0, node_fs_1.readFileSync)((0, node_path_1.join)(falling, baselinePath), 'utf8')), {
            version: 1,
            measuredOn: 'fixture',
            files: { [genericFile]: nameLawRow({ 'name:sales_order': 1 }) },
        });
    }
    finally {
        (0, architecture_fixture_js_1.removeArchitectureFixture)(falling);
    }
});
// BUILD-MODE-1, switch `nameGuardReportOnly`. These tests assume build mode is
// on; NORTH_STAR_BUILD_MODE=off would force strict, so each one clears it for
// its own run and restores it (the real-tree tests above stay strict under off).
function withBuildModeEnvCleared(run) {
    const saved = process.env.NORTH_STAR_BUILD_MODE;
    delete process.env.NORTH_STAR_BUILD_MODE;
    try {
        run();
    }
    finally {
        if (saved === undefined)
            delete process.env.NORTH_STAR_BUILD_MODE;
        else
            process.env.NORTH_STAR_BUILD_MODE = saved;
    }
}
const buildModeOn = JSON.stringify({
    enabled: true,
    switches: { nameGuardReportOnly: true },
    version: 1,
});
(0, node_test_1.default)('BUILD-MODE-1: build mode reports a name-law rise and a new name as warnings, and nothing else', () => withBuildModeEnvCleared(() => {
    const files = {
        'build-mode.json': buildModeOn,
        [genericFile]: "export const first = 'booking';\nexport const second = 'booking';\nexport const id = 'sales_order';\n",
    };
    const baselineFiles = {
        [genericFile]: nameLawRow({ 'engine:booking': 1 }),
    };
    withNameLawFixture(files, (result) => {
        strict_1.default.deepEqual(nameLawViolations(result), []);
        strict_1.default.deepEqual(result.warnings.map((warning) => warning.ruleId).toSorted(), ['PRESS011_FIRST_PARTY_NAME', 'PRESS015_BASELINE_RISE']);
        strict_1.default.match((0, module_press_law_js_1.formatModulePressLaw)(result), /WARNING .*PRESS015/u);
        // Rises keep their allowance; nothing is raised or added.
        strict_1.default.deepEqual((0, module_press_law_js_1.lowerNameLawBaseline)({ files: baselineFiles, measuredOn: 'fixture', version: 1 }, result.nameLaw.observations, 'report').files, baselineFiles);
    }, baselineFiles);
    // The same tree with the switch off (env, or no build-mode.json) is strict.
    const previous = process.env.NORTH_STAR_BUILD_MODE;
    process.env.NORTH_STAR_BUILD_MODE = 'off';
    try {
        withNameLawFixture(files, (result) => {
            strict_1.default.deepEqual(result.warnings, []);
            strict_1.default.deepEqual(nameLawViolations(result)
                .map((violation) => violation.ruleId)
                .toSorted(), ['PRESS011_FIRST_PARTY_NAME', 'PRESS015_BASELINE_RISE']);
        }, baselineFiles);
    }
    finally {
        if (previous === undefined)
            delete process.env.NORTH_STAR_BUILD_MODE;
        else
            process.env.NORTH_STAR_BUILD_MODE = previous;
    }
    withNameLawFixture({ [genericFile]: files[genericFile] }, (result) => {
        strict_1.default.deepEqual(result.warnings, []);
        strict_1.default.equal(nameLawViolations(result).length, 2);
    }, baselineFiles);
}));
(0, node_test_1.default)('BUILD-MODE-1: build mode never reports away a malformed input or a changed frozen migration', () => withBuildModeEnvCleared(() => {
    withNameLawFixture({ 'build-mode.json': buildModeOn, [appliedMigration]: 'SELECT 2;\n' }, (result) => {
        strict_1.default.deepEqual(result.warnings, []);
        strict_1.default.deepEqual(nameLawViolations(result).map((violation) => violation.ruleId), ['PRESS010_NAME_LAW_INPUT']);
    }, {
        [appliedMigration]: frozenMigrationRow(appliedMigrationSql, {
            'name:sales_order': 1,
        }),
    });
}));
(0, node_test_1.default)('BUILD-MODE-1: a ratified engine ID is exempt in every mode; the same name outside it is not', () => {
    const policyPath = 'test/architecture/first-party-names.policy.json';
    const ratified = {
        ...nameLawPolicy,
        ratifiedEngineIds: [
            { id: 'acme.ledger:role.sales_order', reason: 'fixture ratification' },
        ],
    };
    withNameLawFixture({
        [policyPath]: JSON.stringify(ratified),
        'db/migrations/0072_new.sql': "SELECT 'acme.ledger:role.sales_order';\n",
    }, (result) => {
        strict_1.default.deepEqual(nameLawViolations(result), []);
        strict_1.default.deepEqual(result.warnings, []);
    });
    withNameLawFixture({
        [policyPath]: JSON.stringify(ratified),
        'db/migrations/0072_new.sql': "SELECT 'acme.ledger:role.sales_order', 'acme.app:role.sales_order';\n",
    }, (result) => {
        strict_1.default.deepEqual(nameLawViolations(result).map((violation) => violation.ruleId), ['PRESS011_FIRST_PARTY_NAME']);
    });
    const widened = {
        ...nameLawPolicy,
        ratifiedEngineIds: [
            { id: 'acme.ledger:role.sales_order', reason: 'fixture ratification' },
            {
                id: 'acme.ledger:role.sales_order_line',
                reason: 'fixture ratification',
            },
        ],
    };
    withNameLawFixture({
        [policyPath]: JSON.stringify(widened),
        'db/migrations/0072_new.sql': "SELECT 'acme.ledger:role.sales_order', 'acme.ledger:role.sales_order_line';\n",
    }, (result) => strict_1.default.deepEqual(nameLawViolations(result), []));
    withNameLawFixture({
        [policyPath]: JSON.stringify(ratified),
        'db/migrations/0072_new.sql': "SELECT 'northstar.ledger:role.customer_credit_note', 'acme.ledger:role.sales_order_line';\n",
    }, (result) => {
        strict_1.default.deepEqual(nameLawViolations(result).map((violation) => violation.ruleId), ['PRESS011_FIRST_PARTY_NAME']);
    });
    withNameLawFixture({
        [policyPath]: JSON.stringify({
            ...nameLawPolicy,
            ratifiedEngineIds: [{ id: 'sales_order', reason: 'too broad' }],
        }),
    }, (result) => {
        strict_1.default.match(nameLawViolations(result)[0]?.message ?? '', /not a namespaced engine ID/u);
    });
});
(0, node_test_1.default)('BUILD-MODE-1: the real policy ratifies exactly the reviewed ledger roles', () => {
    const policy = JSON.parse((0, node_fs_1.readFileSync)('test/architecture/first-party-names.policy.json', 'utf8'));
    strict_1.default.deepEqual(policy.ratifiedEngineIds.map((row) => row.id), [
        'northstar.ledger:role.customer_credit',
        'northstar.ledger:role.inventory_asset',
    ]);
});
(0, node_test_1.default)('BUILD-MODE-1: a rise on a baselined import key is PRESS013 and still fails in build mode', () => withBuildModeEnvCleared(() => {
    const importKey = 'import:packages/domain/src/widget/terms#terms';
    const baselineFiles = { [genericFile]: nameLawRow({ [importKey]: 1 }) };
    withNameLawFixture({
        'build-mode.json': buildModeOn,
        [genericFile]: [
            "import { terms } from '../../domain/src/widget/terms.js';",
            "import { terms as again } from '../../domain/src/widget/terms.js';",
            'export const used = [terms, again];',
        ].join('\n'),
    }, (result) => {
        strict_1.default.deepEqual(result.warnings, []);
        strict_1.default.deepEqual(nameLawViolations(result).map((violation) => violation.ruleId), ['PRESS013_DOMAIN_IMPORT']);
        strict_1.default.match(nameLawViolations(result)[0]?.message ?? '', /rose from 1 to 2/u);
    }, baselineFiles);
}));
(0, node_test_1.default)('BUILD-MODE-1: a domain import (PRESS013) is never report-only', () => {
    strict_1.default.equal((0, module_press_law_js_1.isNameLawObservationRule)('PRESS013_DOMAIN_IMPORT'), false);
    strict_1.default.equal((0, module_press_law_js_1.isNameLawObservationRule)('PRESS011_FIRST_PARTY_NAME'), true);
});
(0, node_test_1.default)('GENERAL-BLOCK-1: shared code may not begin to name one document type or field, and build mode does not relax it', () => {
    const count = (0, module_press_law_js_1.documentNameCounter)(process.cwd());
    const path = 'apps/web/src/form-fill.ts';
    const general = 'export const offered = (form) => form.fields.length > 0;\n';
    const added = (after, before = general) => (0, new_document_names_js_1.newDocumentNames)(count, [{ path, before, after }]);
    // The mistake this stops: a button for supplier bills only.
    for (const oneOff of [
        "export const offered = (form) => form.entityId.endsWith(':entity.vendor_bill');\n",
        "const SHOWN = ['purchase_order', 'sales_order'];\n",
        'export function fillVendorBill() {}\n',
        "const id = 'vendor' + '_bill';\n",
    ])
        strict_1.default.notDeepEqual(added(oneOff), [], oneOff);
    strict_1.default.match(added("const only = 'vendor_bill';\n")[0], /vendor_bill is named 1 more time\(s\): apps\/web\/src\/form-fill\.ts/u);
    // A new file is judged too.
    strict_1.default.notDeepEqual(added("const only = 'vendor_bill';\n", null), []);
    // What reads the definition, and a comment that gives an example, pass.
    strict_1.default.deepEqual(added(general), []);
    strict_1.default.deepEqual(added(`// Such as vendor_bill.\n${general}`), []);
    // Old names stay where they are and may move, but not grow.
    const old = "const only = 'vendor_bill';\n";
    strict_1.default.deepEqual(added(old, old), []);
    const moved = { path: 'apps/web/src/moved.ts', before: null, after: old };
    strict_1.default.deepEqual((0, new_document_names_js_1.newDocumentNames)(count, [{ path, before: old, after: '' }, moved]), []);
    strict_1.default.equal((0, new_document_names_js_1.newDocumentNames)(count, [{ path, before: old, after: old }, moved]).length, 1);
});
(0, node_test_1.default)('GENERAL-BLOCK-1: lint on every pull request and preflight both run the check', () => {
    const { scripts } = JSON.parse((0, node_fs_1.readFileSync)('package.json', 'utf8'));
    const check = 'packages/dev-tooling/src/new-document-names.ts';
    strict_1.default.ok(scripts.lint.includes(`&& node --import tsx ${check}`));
    strict_1.default.ok((0, node_fs_1.readFileSync)('scripts/preflight.mjs', 'utf8').includes(check));
});
