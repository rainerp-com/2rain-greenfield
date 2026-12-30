"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.cleaningRule = exports.chargeStep = exports.serviceStep = exports.proposed = exports.takeOffCleaningRule = exports.CLEANING_RULE = exports.raiseOf = exports.hireBase = exports.HIRE_LOADER = exports.NEEDS_SERVICE = exports.RETURNED_OP = exports.RETURNED = exports.HOURS = exports.CHARGE = exports.LOADER = exports.HIRE = void 0;
exports.hireDesign = hireDesign;
exports.hireAuthored = hireAuthored;
exports.customerBAuthored = customerBAuthored;
exports.hireRelease = hireRelease;
exports.releaseDigests = releaseDigests;
exports.cleaningRuleBlock = cleaningRuleBlock;
/**
 * COMPANY-RULES-1 slice 1: two customers that both rent loaders. Both have the
 * same record types; every word is of the tests only.
 *   A  Hire "Returned" does nothing by itself; the cleaning rule sits on it.
 *   B  Hire "Returned" makes an Extra charge by a step of its own, so that a
 *      leak of anything a rule brings would show.
 * Everything goes through the Customize kinds, except the rule's compiled
 * program, which drafting makes (`compiledRule`).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_path_1 = require("node:path");
const apply_js_1 = require("../../packages/customization/src/apply.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
const application_before_stock_count_workflow_js_1 = require("./application-before-stock-count-workflow.js");
const id = (local) => `northstar.app:${local}`;
exports.HIRE = id('entity.custom_hire');
exports.LOADER = id('entity.custom_loader');
exports.CHARGE = id('entity.custom_extra_charge');
exports.HOURS = id('field.custom_hire_hours_used');
exports.RETURNED = id('transition.custom_hire_returned');
exports.RETURNED_OP = id('operation.custom_hire_action_returned');
exports.NEEDS_SERVICE = id('operation.custom_loader_action_needs_service');
exports.HIRE_LOADER = id('relation.custom_hire_loader');
const field = (local) => id(`field.custom_${local}`);
/** The record types and the button, as an owner of either customer draws them. */
function hireDesign() {
    const type = (label, fields) => ({
        kind: 'addRecordType',
        label,
        companyOwnership: 'entityOwned',
        fields: [{ label: 'Name', type: 'text' }, ...fields],
    });
    return [
        type('Loader', []),
        {
            kind: 'declareLifecycle',
            entity: exports.LOADER,
            initial: 'Ready',
            states: [{ label: 'Ready' }, { label: 'In service' }],
            transitions: [
                { from: 'Ready', to: 'In service', label: 'Needs service' },
                { from: 'In service', to: 'Ready', label: 'Service done' },
            ],
        },
        type('Hire', [
            { label: 'Hours used', type: 'decimal', scale: 1 },
            { label: 'Charge quantity', type: 'decimal', scale: 2 },
            { label: 'Cleaning price', type: 'decimal', scale: 2 },
            { label: 'Returned on', type: 'date' },
        ]),
        { kind: 'addLink', entity: exports.HIRE, label: 'Loader', target: exports.LOADER },
        {
            kind: 'declareLifecycle',
            entity: exports.HIRE,
            initial: 'Out',
            states: [{ label: 'Out' }, { label: 'Returned' }, { label: 'Lost' }],
            transitions: [
                { from: 'Out', to: 'Returned', label: 'Returned' },
                { from: 'Returned', to: 'Out', label: 'Reopen' },
                { from: 'Out', to: 'Lost', label: 'Report lost' },
                { from: 'Lost', to: 'Returned', label: 'Found' },
            ],
        },
        type('Extra charge', [
            { label: 'Quantity', type: 'decimal', scale: 2 },
            { label: 'Price', type: 'decimal', scale: 2 },
            { label: 'Charged on', type: 'date' },
        ]),
        { kind: 'addLink', entity: exports.CHARGE, label: 'Hire', target: exports.HIRE },
        {
            kind: 'declareDocumentGeneration',
            schemaVersion: 'v6',
            label: 'Raise cleaning charge',
            source: exports.HIRE,
            target: {
                kind: 'create',
                entity: exports.CHARGE,
                backLink: id('relation.custom_extra_charge_hire'),
                header: [
                    ['hire_name', 'extra_charge_name'],
                    ['hire_charge_quantity', 'extra_charge_quantity'],
                    ['hire_cleaning_price', 'extra_charge_price'],
                    ['hire_returned_on', 'extra_charge_charged_on'],
                ].map(([from, to]) => ({ from: field(from), to: field(to) })),
                repeat: 'once',
            },
        },
    ];
}
const hireBase = () => JSON.parse((0, node_fs_1.readFileSync)((0, node_path_1.resolve)('apps/web/release/app.authored.json'), 'utf8'));
exports.hireBase = hireBase;
function hireAuthored(extra = [], before = []) {
    const result = (0, index_js_1.applyCustomizationPatches)((0, exports.hireBase)(), [
        ...hireDesign(),
        ...before,
        ...extra,
    ]);
    strict_1.default.equal(result.status, 'applied', JSON.stringify(result).slice(0, 800));
    return result.authored;
}
/** The button's operation, as the server names it. */
const raiseOf = (authored) => authored.documentGenerations[0].operationId;
exports.raiseOf = raiseOf;
/** Customer B: its own action makes a record by itself. */
function customerBAuthored() {
    return hireAuthored([
        {
            kind: 'addLinkedStep',
            entity: exports.HIRE,
            action: 'Returned',
            operation: (0, exports.raiseOf)(hireAuthored()),
        },
    ]);
}
/** The release of one design, compiled on the application this tree ships. */
function hireRelease(authored) {
    return (0, application_before_stock_count_workflow_js_1.nextPlatformRelease)((0, compiled_release_files_js_1.readCompiledRelease)('apps/web/release/app.compiled'), { ...authored, package: (0, exports.hireBase)().package }, (0, apply_js_1.customPermissionBindings)(authored));
}
/** The content digest of a release and of every artifact it is made of. */
function releaseDigests(release) {
    const { compiled } = (0, composed_application_runtime_js_1.parseCompiledApplication)(release).application;
    return {
        releaseRoot: compiled.releaseRoot,
        definition: compiled.bundle.releaseManifest.normalizedDefinitionDigest,
        artifacts: compiled.stagedArtifacts
            .map((artifact) => artifact.contentHash)
            .sort(),
    };
}
exports.CLEANING_RULE = 'cleaning-rule';
exports.takeOffCleaningRule = {
    kind: 'removeCompanyRule',
    logicBlockId: exports.CLEANING_RULE,
};
/** One step as a rule stores it: `LinkedStepDefinition`, bound to an answer. */
const proposed = (port, operationId, rest = {}) => ({
    port,
    step: {
        kind: 'linkedStep',
        operationId,
        schemaVersion: 'v6',
        stepId: id(`linkedstep.rule_${port.toLowerCase()}`),
        time: 'confirmation',
        whenLinkEmpty: 'stop',
        ...rest,
    },
});
exports.proposed = proposed;
const serviceStep = (port = 'service') => (0, exports.proposed)(port, exports.NEEDS_SERVICE, {
    relationId: exports.HIRE_LOADER,
    operationKind: 'move',
});
exports.serviceStep = serviceStep;
const chargeStep = (port = 'charge') => (0, exports.proposed)(port, id('operation.custom_hire_extra_charge_generate'), {
    operationKind: 'action',
});
exports.chargeStep = chargeStep;
/**
 * The owner's example: a loader that comes back with more than 250 hours goes
 * to service and is charged for cleaning. Hours have one decimal place, so the
 * rule reads 251 as 2510.
 */
function cleaningRuleBlock(change = {}) {
    const steps = change.steps ?? [(0, exports.serviceStep)(), (0, exports.chargeStep)()];
    const ports = steps.map(({ port }) => String(port));
    const answers = (yes) => Object.fromEntries(ports.map((port) => [port, yes]));
    return {
        logicBlockId: exports.CLEANING_RULE,
        label: 'Cleaning rule',
        description: 'More than 250 hours: the loader goes to service and the cleaning is charged.',
        inputs: [{ key: 'hours', label: 'Hours used', type: 'integer' }],
        outputs: ports.map((key) => ({ key, label: key, type: 'boolean' })),
        body: `const over = input.hours > 2500; return { ${ports.map((port) => `${port}: over`).join(', ')} };`,
        examples: [
            { label: '249 hours', input: { hours: 2490 }, output: answers(false) },
            { label: '250 hours', input: { hours: 2500 }, output: answers(false) },
            { label: '251 hours', input: { hours: 2510 }, output: answers(true) },
        ],
        uses: [
            {
                entityId: exports.HIRE,
                inputs: [{ port: 'hours', fieldId: exports.HOURS, decimals: 1 }],
                sets: [],
                guards: [],
                proposes: { transitionId: exports.RETURNED, position: 1, steps },
                ...change.use,
            },
        ],
        ...change.block,
    };
}
/** The change that puts it on, as our own setup sends it. */
const cleaningRule = (...change) => ({ kind: 'saveLogicBlock', block: cleaningRuleBlock(...change) });
exports.cleaningRule = cleaningRule;
