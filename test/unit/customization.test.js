"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
require("../helpers/use-orders-design.js");
const popup_actions_js_1 = require("../../packages/canonical-model/src/popup-actions.js");
const starting_value_schema_js_1 = require("../../packages/canonical-model/src/starting-value-schema.js");
const without_line_numbers_js_1 = require("../helpers/without-line-numbers.js");
const inventory_document_posting_js_1 = require("../../packages/canonical-model/src/inventory-document-posting.js");
const move_approval_js_1 = require("../../packages/canonical-model/src/move-approval.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_child_process_1 = require("node:child_process");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const ai_draft_js_1 = require("../../packages/customization/src/ai-draft.js");
const ai_draft_kinds_js_1 = require("../../packages/customization/src/ai-draft-kinds.js");
const node_fs_1 = require("node:fs");
const node_path_1 = require("node:path");
const node_test_1 = __importDefault(require("node:test"));
const application_before_stock_count_workflow_js_1 = require("../helpers/application-before-stock-count-workflow.js");
const reports_preceding_release_js_1 = require("../helpers/reports-preceding-release.js");
const surface_composition_js_1 = require("../../apps/web/src/surface-composition.js");
const list_declaration_js_1 = require("../../apps/web/src/list-declaration.js");
const index_js_2 = require("../../packages/canonical-model/src/index.js");
const index_js_3 = require("../../packages/compiler/src/index.js");
const unbound_permission_acknowledgement_js_1 = require("../../apps/web/scripts/unbound-permission-acknowledgement.js");
const index_js_4 = require("../../packages/customization/src/index.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const semantic_query_gateway_js_1 = require("../../packages/runtime/src/semantic-query-gateway.js");
const request_runtime_view_js_1 = require("../../packages/runtime/src/request-runtime-view.js");
const index_js_5 = require("../../packages/runtime/src/list-behavior/index.js");
const document_posting_js_1 = require("../../packages/canonical-model/src/document-posting.js");
const sandbox_js_1 = require("../../packages/customization/src/sandbox.js");
const upgrade_replay_js_1 = require("../../packages/customization/src/upgrade-replay.js");
const price_source_fixture_js_1 = require("../helpers/price-source-fixture.js");
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
const authoredPath = (0, node_path_1.resolve)('apps/web/release/app.authored.json');
const authored = JSON.parse((0, node_fs_1.readFileSync)(authoredPath, 'utf8'));
const tip = (0, composed_application_runtime_js_1.parseCompiledApplication)((0, compiled_release_files_js_1.readCompiledRelease)((0, node_path_1.resolve)('apps/web/release/app.compiled'))).application;
const acknowledgement = (0, unbound_permission_acknowledgement_js_1.readUnboundPermissionAcknowledgementFor)(authoredPath, 'northstar.app:package.application');
/** Names lines may have of their own; "Order lines" ends like the usual ID. */
const OWN_ENDINGS = ['_goods', '_order_lines'];
/** The same design with the lines of `type` under a name of their own. */
const renamedLines = (design, type, ending = '_goods') => {
    const lines = `${type.split(':entity.')[1]}_lines`;
    return JSON.parse(JSON.stringify(design).replaceAll(new RegExp(`${lines}(?![a-z0-9])`, 'gu'), lines.replace(/_lines$/u, ending)));
};
(0, node_test_1.default)('two catalog priced documents built in Customize share lookups and keep separate prices', async () => {
    const one = (0, price_source_fixture_js_1.pricedVisitPatch)();
    const two = (0, price_source_fixture_js_1.pricedVisitPatch)('Callout');
    const compiled = await (0, index_js_4.compileInSandbox)(sandboxRequest([one, two]));
    strict_1.default.ok(compiled.status === 'compiled', JSON.stringify(compiled.status !== 'compiled' && compiled).slice(0, 4000));
    strict_1.default.equal(compiled.steps.length, 2);
    for (const step of compiled.steps) {
        strict_1.default.match(step.rendered.text, /This change grants no permission to override a price/u);
    }
    const custom = (0, index_js_2.parseNormalizedApplicationPackageJson)((0, index_js_4.parseSerializedRelease)(compiled.steps[1].release)
        .normalizedDefinitionBytes);
    strict_1.default.ok(custom.languageVersion === 'v6');
    strict_1.default.equal(custom.resolvedValues?.length, 3);
    for (const local of ['custom_site_visit', 'custom_callout']) {
        const rules = custom.resolvedValues;
        const r = (0, starting_value_schema_js_1.pricedValues)(rules).find(({ entityId }) => entityId === `northstar.app:entity.${local}_lines`);
        strict_1.default.ok(r?.selectionPolicy);
        const editor = custom.surfaces.find((s) => s.surfaceId === 'northstar.app:surface.' + local + '_form')?.documentEditor;
        const party = editor?.headerFields.find((f) => f.fieldId === r.tiers.tables.assignment.headerFieldId)?.reference;
        strict_1.default.deepEqual(party?.eligibility, {
            queryId: 'northstar.app:query.party_role_list',
            relationId: 'northstar.app:relation.party_role_party',
            filters: [
                {
                    fieldId: 'northstar.app:field.party_role_kind',
                    value: 'northstar.app:option.customer',
                },
                {
                    fieldId: 'northstar.app:field.party_role_status',
                    value: 'northstar.app:option.active',
                },
            ],
        }, 'customer eligibility was lost');
        strict_1.default.deepEqual(party?.detailFieldIds, ['northstar.app:field.party_number'], 'the picker dropped the distinguishing party number');
        strict_1.default.equal(party?.create, undefined);
        strict_1.default.equal(party?.details, undefined);
        const item = editor?.lineFields.find((f) => f.fieldId === r.referenceFieldId)?.reference;
        strict_1.default.deepEqual(item?.detailFieldIds, [
            'northstar.app:field.item_sku',
            'northstar.app:field.item_base_unit',
        ]);
        strict_1.default.equal(item?.create, undefined);
        strict_1.default.equal(item?.details, undefined);
        const currency = editor?.headerFields.find((f) => f.fieldId === r.sourceByHeader.headerFieldId);
        strict_1.default.deepEqual(currency?.defaultFrom, {
            referenceFieldId: r.tiers.tables.assignment.headerFieldId,
            sourceFieldId: 'northstar.app:field.party_default_currency',
        }, 'customer currency default was lost');
        strict_1.default.equal(r.tiers.tables.assignment.headerFieldId, 'northstar.app:field.' + local + '_customer');
        strict_1.default.equal(r.tiers.rows.quantityFieldId, 'northstar.app:field.' + local + '_lines_hours');
        strict_1.default.equal(r.selectionPolicy.overridePermissionId, 'northstar.app:permission.' + local + '_lines_catalog_override');
        strict_1.default.deepEqual(custom.createOnlyFields
            ?.filter((f) => f.entityId === 'northstar.app:entity.' + local)
            .map((f) => f.fieldId)
            .sort(), ['currency', 'customer', 'pricing_date'].map((name) => 'northstar.app:field.' + local + '_' + name), 'saved pricing inputs are mutable');
        const amount = custom.fields.find((f) => f.fieldId === r.fieldId)?.fieldType;
        strict_1.default.ok(amount?.kind === 'exactDecimalFieldType' &&
            amount.precision === 38 &&
            amount.scale === 18);
        const scoped = custom.queries.filter((q) => q.sourceEntity.targetId === r.entityId);
        strict_1.default.equal(scoped.length, 4);
        strict_1.default.ok(scoped.every((q) => 'legalEntityScope' in q &&
            q.legalEntityScope?.cardinality === 'exactlyOne'));
    }
});
(0, node_test_1.default)('catalog pricing protects the captured day even after removing move approval', async () => {
    const entity = 'northstar.app:entity.custom_visit';
    const approval = { kind: 'requireApproval', entity, action: 'Reopen' };
    const compile = (field, remove) => (0, index_js_4.compileInSandbox)(sandboxRequest([
        patch({
            kind: 'changeSet',
            patches: [
                (0, price_source_fixture_js_1.pricedVisitPatch)('Visit'),
                {
                    kind: 'declareLifecycle',
                    entity,
                    initial: 'Draft',
                    states: [{ label: 'Draft' }, { label: 'Done' }],
                    transitions: [
                        { from: 'Draft', to: 'Done', label: 'Finish' },
                        { from: 'Done', to: 'Draft', label: 'Reopen' },
                    ],
                },
                {
                    ...approval,
                    argumentFields: ['northstar.app:field.custom_visit_' + field],
                },
                ...(remove ? [{ ...approval, required: false }] : []),
            ],
        }),
    ]));
    const permitted = await compile('name', true);
    strict_1.default.equal(permitted.status, 'compiled', JSON.stringify(permitted.status === 'compiled' ? null : permitted).slice(0, 1000));
    for (const remove of [true, false]) {
        const result = await compile('captured_day', remove);
        const diagnostics = result.status === 'compiled' ? '' : JSON.stringify(result);
        strict_1.default.ok(diagnostics.includes('custom_visit_action_reopen') &&
            diagnostics.includes('A move argument must be writable after creation.'), 'a lifecycle action could overwrite the captured pricing day: ' +
            diagnostics.slice(0, 1000));
    }
});
(0, node_test_1.default)('catalog pricing refuses ambiguous sources, colliding roles and drafter-supplied grants', () => {
    const member = (0, price_source_fixture_js_1.pricedVisitPatch)();
    strict_1.default.ok(member.kind === 'addRecordType' && member.pricedLines);
    const withChoice = (change) => ({
        ...member,
        pricedLines: { ...member.pricedLines, ...change },
    });
    for (const change of [
        {
            overridePermissionId: 'northstar.app:permission.custom_site_visit_lines_update',
        },
        { referenceQueryId: 'northstar.app:query.party_get' },
        { allowOverride: true },
    ]) {
        strict_1.default.equal(ai_draft_kinds_js_1.DRAFTER_KINDS.addRecordType.input.safeParse(withChoice(change)).success, false);
        strict_1.default.equal(index_js_4.CustomizationPatchSchema.safeParse(withChoice(change)).success, false);
    }
    strict_1.default.equal(ai_draft_kinds_js_1.DRAFTER_KINDS.addRecordType.input.safeParse(member).success, true);
    strict_1.default.equal(index_js_4.CustomizationPatchSchema.safeParse({
        ...member,
        companyOwnership: 'tenantShared',
    }).success, false);
    const invalid = (0, index_js_4.applyCustomizationPatches)(authored, [
        patch(withChoice({ quantityLabel: 'Unit price' })),
    ]);
    strict_1.default.ok(invalid.status === 'refused' &&
        invalid.code === 'CUSTOMIZE_DUPLICATE_LABEL');
    const origins = [{ differentBase: true, patchId: '1', parent: authored }];
    strict_1.default.equal((0, upgrade_replay_js_1.replayCustomizationPatches)(authored, [member], origins).status, 'applied');
    const changed = structuredClone(authored);
    const policy = changed.resolvedValues[0].selectionPolicy;
    policy.maximumReductionPercent = 20;
    const replay = (0, upgrade_replay_js_1.replayCustomizationPatches)(changed, [member], origins);
    strict_1.default.ok('findings' in replay &&
        replay.findings.some((f) => f.code === 'INCOMPATIBLE_TYPE' &&
            f.subject ===
                'northstar.app:field.custom_site_visit_lines_unit_price'), 'catalog replay accepted a changed policy');
    const sources = authored.resolvedValues;
    for (const resolvedValues of [[], [...sources, ...sources]])
        strict_1.default.equal((0, index_js_4.applyCustomizationPatches)({ ...authored, resolvedValues }, [member])
            .status, 'unsupported');
});
const equipment = patch({
    fields: [
        { label: 'Name', required: true, type: 'text' },
        { label: 'Serial number', type: 'text' },
        { label: 'Purchase date', type: 'date' },
        {
            label: 'Status',
            options: ['In service', 'Under repair', 'Retired'],
            type: 'choice',
        },
    ],
    kind: 'addRecordType',
    label: 'Equipment',
});
(0, node_test_1.default)('an active action must be exposed with its exact read-back when its module is activated', () => {
    strict_1.default.doesNotThrow(() => (0, composed_application_runtime_js_1.assertAgentOperationsPlannable)(tip));
    const { compiled } = tip;
    const family = compiled.bundle.releaseManifest.projections.find((p) => p.familyId === index_js_3.PROJECTION_FAMILY_IDS.agentDiscovery);
    const manifest = compiled.bundle.artifacts.find((a) => a.contentHash === family.artifactRoot);
    const chunk = JSON.parse(new TextDecoder().decode(manifest.canonicalBytes)).chunks[0];
    const artifacts = compiled.bundle.artifacts.map((artifact) => {
        if (artifact.contentHash !== chunk.contentHash)
            return artifact;
        const profile = JSON.parse(new TextDecoder().decode(artifact.canonicalBytes));
        profile.operations = profile.operations.filter((op) => op.operationId !== 'northstar.app:operation.item_create');
        return {
            ...artifact,
            canonicalBytes: new TextEncoder().encode(JSON.stringify(profile)),
        };
    });
    strict_1.default.throws(() => (0, composed_application_runtime_js_1.assertAgentOperationsPlannable)({
        ...tip,
        compiled: { ...compiled, bundle: { ...compiled.bundle, artifacts } },
    }), /cannot plan and read back declared operation northstar.app:operation.item_create/u);
});
(0, node_test_1.default)('the v1 patch vocabulary is add-only', () => {
    const releasedKinds = [
        'addRecordType',
        'addField',
        'addChoice',
        'arrangeLayout',
        'saveListView',
        'addLink',
        'addLineTable',
        'declareLifecycle',
        'addMetricCard',
        'narrowPermission',
        'unNarrowPermission',
        'changeSet',
    ];
    const [singlePatch, changeSet] = index_js_4.CustomizationPatchSchema.options;
    const schemaKinds = [
        ...singlePatch.options.map(index_js_4.customizationMemberKind),
        changeSet.shape.kind.value,
    ];
    strict_1.default.deepEqual([...index_js_4.CUSTOMIZATION_PATCH_KINDS].sort(), schemaKinds.sort());
    for (const kind of releasedKinds)
        strict_1.default.ok(schemaKinds.some((current) => current === kind), kind);
});
(0, node_test_1.default)('action permission changes require the standalone authoring path', () => {
    for (const kind of ['narrowPermission', 'unNarrowPermission']) {
        const permission = {
            kind,
            roleKey: 'viewer',
            target: { kind: 'operation', id: 'northstar.app:operation.party_update' },
        };
        strict_1.default.equal((0, index_js_4.parseCustomizationPatch)(permission).status, 'parsed');
        strict_1.default.deepEqual((0, index_js_4.parseCustomizationPatch)({
            kind: 'changeSet',
            patches: [equipment, permission],
        }), {
            status: 'unsupported',
            missingCapability: 'action permission changes in a grouped draft',
            message: 'Action permission changes need their own draft.',
            // PUBLISH-SET-1: the refusal names the member.
            memberIndex: 1,
            memberTitle: kind === 'narrowPermission'
                ? 'Restricts an action to a role'
                : 'Lifts an action restriction',
        });
    }
});
(0, node_test_1.default)('an unknown patch kind is unsupported and named, including inside a change set', () => {
    const outcome = (0, index_js_4.parseCustomizationPatch)({
        kind: 'addWorkflow',
        label: 'Approve equipment purchases',
    });
    strict_1.default.equal(outcome.status, 'unsupported');
    strict_1.default.equal(outcome.status === 'unsupported' && outcome.missingCapability, 'addWorkflow');
    const malformed = (0, index_js_4.parseCustomizationPatch)({
        fields: [{ label: 'Status', type: 'choice' }],
        kind: 'addRecordType',
        label: 'Equipment',
    });
    strict_1.default.equal(malformed.status, 'invalid');
    const batch = (0, index_js_4.parseCustomizationPatch)({
        kind: 'changeSet',
        patches: [equipment, { kind: 'subscribeToGoodsReceipt' }],
    });
    strict_1.default.equal(batch.status, 'unsupported');
    strict_1.default.equal(batch.status === 'unsupported' && batch.missingCapability, 'subscribeToGoodsReceipt');
    for (const patches of [
        [],
        [equipment],
        // PUBLISH-SET-1: the shared cap is 100 members.
        Array(index_js_4.MAX_CUSTOMIZATION_CHANGE_PATCHES + 1).fill(equipment),
        [equipment, { kind: 'changeSet', patches: [equipment, equipment] }],
    ]) {
        strict_1.default.equal((0, index_js_4.parseCustomizationPatch)({ kind: 'changeSet', patches }).status, 'invalid');
    }
});
(0, node_test_1.default)('patch application refuses the §10.6 boundary with stable codes, never partially', () => {
    const refusals = [
        [
            patch({
                entity: 'northstar.app:entity.inventory_movement',
                field: { label: 'Note', type: 'text' },
                kind: 'addField',
            }),
            'CUSTOMIZE_TARGET_IN_TIER_B_DEPENDENCY_SET',
        ],
        [
            patch({
                enumField: 'northstar.app:field.location_status',
                kind: 'addChoice',
                option: 'Lost',
            }),
            'CUSTOMIZE_CHOICE_PLATFORM_OWNED',
        ],
        [
            patch({
                entity: 'northstar.app:entity.party',
                field: { label: 'Party name', type: 'text' },
                kind: 'addField',
            }),
            'CUSTOMIZE_DUPLICATE_LABEL',
        ],
    ];
    for (const [candidate, code] of refusals) {
        const outcome = (0, index_js_4.applyCustomizationPatches)(authored, [candidate]);
        strict_1.default.equal(outcome.status, 'refused', code);
        strict_1.default.equal(outcome.status === 'refused' && outcome.code, code);
    }
    const twice = (0, index_js_4.applyCustomizationPatches)(authored, [equipment, equipment]);
    strict_1.default.equal(twice.status === 'refused' && twice.code, 'CUSTOMIZE_RECORD_TYPE_EXISTS');
    strict_1.default.equal(twice.status === 'refused' && twice.patchIndex, 1);
    const page = (0, index_js_4.applyCustomizationPatches)(authored, [
        patch({
            hide: ['northstar.app:field.location_code'],
            kind: 'arrangeLayout',
            surface: 'northstar.app:surface.location_form',
        }),
    ]);
    strict_1.default.equal(page.status, 'unsupported');
});
(0, node_test_1.default)('a tenant-authored definition compiles only in the isolated worker', () => {
    const inProcess = (0, index_js_4.compileCustomizationCandidate)({
        acknowledgement,
        base: authored,
        chain: [equipment],
        parent: tip,
    });
    strict_1.default.equal(inProcess.status, 'rejected');
    strict_1.default.ok(inProcess.status === 'rejected' &&
        JSON.stringify(inProcess.diagnostics).includes('COMPILER_UNTRUSTED_INPUT_GATE_REQUIRED'), 'without the worker attestation the compiler keeps refusing tenant input');
});
(0, node_test_1.default)('the worker refuses to compile without an explicit heap ceiling', async () => {
    await strict_1.default.rejects((0, index_js_4.compileInSandbox)(sandboxRequest([equipment]), {
        launch: (path, execArgv, environment) => (0, node_child_process_1.fork)(path, [], {
            env: environment,
            execArgv: execArgv.filter((argument) => !argument.startsWith('--max-old-space-size=')),
            serialization: 'advanced',
            stdio: ['ignore', 'inherit', 'inherit', 'ipc'],
        }),
    }), (error) => error instanceof index_js_4.SandboxFailure &&
        error.code === 'SANDBOX_REFUSED_ENVIRONMENT');
});
(0, node_test_1.default)('the runner kills the worker at its wall clock', async () => {
    await strict_1.default.rejects((0, index_js_4.compileInSandbox)(sandboxRequest([equipment]), {
        startTimer: (_milliseconds, onExpiry) => {
            queueMicrotask(onExpiry);
            return () => undefined;
        },
    }), (error) => error instanceof index_js_4.SandboxFailure && error.code === 'SANDBOX_TIMED_OUT');
});
(0, node_test_1.default)('a worker that never comes up is stopped and started once more', async () => {
    const launched = [];
    const starts = [];
    const run = (silent) => (0, index_js_4.compileInSandbox)(sandboxRequest([equipment]), {
        launch: (path, execArgv, environment) => {
            const child = (0, node_child_process_1.fork)(launched.length < silent ? (0, node_path_1.resolve)('test/helpers/silent.mjs') : path, [], {
                env: environment,
                execArgv: launched.length < silent ? [] : [...execArgv],
                serialization: 'advanced',
                stdio: ['ignore', 'inherit', 'inherit', 'ipc'],
            });
            launched.push(child);
            return child;
        },
        startTimer: (milliseconds, onExpiry) => {
            starts.push(milliseconds);
            // The time to come up runs out at once for the silent one, and so does
            // the whole limit of a second silent one.
            const now = launched.length <= silent &&
                milliseconds === (launched.length === 1 ? 30_000 : 90_000);
            const handle = setTimeout(onExpiry, now ? 50 : milliseconds);
            return () => {
                clearTimeout(handle);
            };
        },
    });
    strict_1.default.equal((await run(1)).status, 'compiled');
    strict_1.default.equal(launched.length, 2);
    strict_1.default.equal(launched[0].killed, true, 'the silent one is stopped');
    strict_1.default.deepEqual(starts, [90_000, 30_000, 90_000], 'started again only once');
    launched.length = 0;
    await strict_1.default.rejects(run(2), (error) => error instanceof index_js_4.SandboxFailure && error.code === 'SANDBOX_TIMED_OUT');
    strict_1.default.equal(launched.length, 2);
});
(0, node_test_1.default)('each of the three workers says first that it came up', async () => {
    for (const kind of [
        'compile',
        'verifyWorkflowDraft',
        'verifyLogicBlock',
    ]) {
        const messages = [];
        // What is asked is no request: only the first word counts here.
        await (0, sandbox_js_1.runSandboxRequest)(kind, {}, {
            launch: (path, execArgv, environment) => {
                const child = (0, node_child_process_1.fork)(path, [], {
                    env: environment,
                    execArgv: [...execArgv],
                    serialization: 'advanced',
                    stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
                });
                child.on('message', (message) => messages.push(message));
                return child;
            },
        }, { heapLimitMegabytes: 512, wallClockLimitMilliseconds: 60_000 }, (value) => value).catch(() => undefined);
        strict_1.default.equal(messages[0]?.started, true, kind);
    }
});
(0, node_test_1.default)('Equipment drafts deterministically into a new table and a plain diff naming only its own constructs', async () => {
    const first = await (0, index_js_4.compileInSandbox)(sandboxRequest([equipment]));
    const second = await (0, index_js_4.compileInSandbox)(sandboxRequest([equipment]));
    strict_1.default.equal(first.status, 'compiled');
    strict_1.default.equal(second.status, 'compiled');
    if (first.status !== 'compiled' || second.status !== 'compiled')
        return;
    const [step] = first.steps;
    strict_1.default.ok(step);
    strict_1.default.equal(step.release.releaseRoot, second.steps[0].release.releaseRoot, 're-applying the same patch to the same base reproduces the release');
    strict_1.default.notEqual(step.release.releaseRoot, tip.compiled.releaseRoot);
    // The package itself changes only by becoming tenant-authored.
    const subjects = step.diff.changes
        .filter((change) => change.constructKind !== 'projection' &&
        change.constructKind !== 'packageDefinition')
        .map((change) => change.subjectId);
    strict_1.default.ok(subjects.length > 0);
    for (const subject of subjects) {
        // Besides its own constructs, the first record type adds the one Custom
        // menu group every record type is listed under (LOOK-1 round 2).
        if (subject === 'northstar.app:module.custom_record-types')
            continue;
        strict_1.default.match(subject, /:[a-z_-]+\.custom_equipment/u, subject);
    }
    strict_1.default.ok(subjects.includes('northstar.app:module.custom_record-types'), 'the first record type declares the Custom group');
    strict_1.default.ok(step.diff.changes.every((change) => change.changeKind !== 'removed' ||
        change.constructKind === 'projection'));
    strict_1.default.match(step.rendered.text, /New record type "Equipment" with 4 fields/u);
    strict_1.default.match(step.rendered.text, /Status \(one of "In service", "Under repair", "Retired"\)/u);
    strict_1.default.match(step.rendered.text, /Stored data: a new table, a new index\./u);
    strict_1.default.match(step.diff.canonicalDiffDigest, /^[0-9a-f]{64}$/u);
    strict_1.default.match(step.rendered.renderedDigest, /^[0-9a-f]{64}$/u);
    const candidate = (0, index_js_4.parseSerializedRelease)(step.release);
    strict_1.default.equal(candidate.compiled.releaseRoot, step.release.releaseRoot);
});
(0, node_test_1.default)('a company-owned tenant record compiles scoped queries and explains the choice in the diff', async () => {
    const outcome = await (0, index_js_4.compileInSandbox)(sandboxRequest([
        patch({
            companyOwnership: 'entityOwned',
            fields: [{ label: 'Name', type: 'text' }],
            kind: 'addRecordType',
            label: 'Site review',
        }),
    ]));
    strict_1.default.equal(outcome.status, 'compiled', JSON.stringify(outcome.status === 'compiled' ? [] : outcome));
    if (outcome.status !== 'compiled')
        return;
    strict_1.default.match(outcome.steps[0].rendered.text, /each record belongs to one company/iu);
});
(0, node_test_1.default)('a tenant-shared source cannot compile a link to a company-owned receipt', async () => {
    const relationId = 'northstar.app:relation.custom_site_review_receipt';
    const reference = (targetId) => ({
        kind: 'entityReference',
        schemaVersion: 'v6',
        targetId,
    });
    const base = structuredClone(authored);
    base.relations.push({
        archiveBehavior: 'retainReference',
        cardinality: 'manyToOne',
        joinEligibility: 'query',
        kind: 'relationDefinition',
        orderKey: 10,
        ownership: 'reference',
        relationId,
        required: false,
        schemaVersion: 'v6',
        sourceEntity: reference('northstar.app:entity.custom_site_review'),
        targetEntity: reference('northstar.app:entity.goods_receipt'),
    });
    const compile = (companyOwnership) => (0, index_js_4.compileInSandbox)({
        ...sandboxRequest([
            patch({
                companyOwnership,
                fields: [{ label: 'Name', type: 'text' }],
                kind: 'addRecordType',
                label: 'Site review',
            }),
        ]),
        base,
    });
    const [accepted, rejected] = await Promise.all([
        compile('entityOwned'),
        compile('tenantShared'),
    ]);
    strict_1.default.equal(accepted.status, 'compiled', JSON.stringify(accepted.status === 'compiled' ? [] : accepted));
    strict_1.default.match(JSON.stringify(rejected), /INVENTORY_RELATION_ENTITY_SEMANTICS_UNDECLARED/u);
    strict_1.default.match(JSON.stringify(rejected), new RegExp(relationId, 'u'));
});
(0, node_test_1.default)('a tenant lifecycle compiles guarded operations and refuses an undeclared state', async () => {
    const lifecycle = {
        entity: 'northstar.app:entity.custom_equipment',
        initial: 'Pending',
        kind: 'declareLifecycle',
        states: [{ label: 'Pending' }, { label: 'Passed' }],
        transitions: [{ from: 'Pending', label: 'Pass', to: 'Passed' }],
    };
    const accepted = await (0, index_js_4.compileInSandbox)(sandboxRequest([
        patch({ kind: 'changeSet', patches: [equipment, lifecycle] }),
    ]));
    strict_1.default.equal(accepted.status, 'compiled', JSON.stringify(accepted.status === 'compiled' ? [] : accepted));
    const refused = (0, index_js_4.applyCustomizationPatches)(authored, [
        equipment,
        patch({ ...lifecycle, initial: 'Undeclared' }),
    ]);
    strict_1.default.equal(refused.status, 'unsupported');
});
(0, node_test_1.default)('tenant line tables use the document editor with or without company scope and lifecycle', async () => {
    const entity = 'northstar.app:entity.custom_quality_review';
    const header = {
        companyOwnership: 'entityOwned',
        fields: [{ label: 'Name', type: 'text' }],
        kind: 'addRecordType',
        label: 'Quality review',
    };
    const lifecycle = {
        entity,
        initial: 'Pending',
        kind: 'declareLifecycle',
        states: [
            { label: 'Pending', role: 'inProgress' },
            { label: 'Passed', role: 'success' },
        ],
        transitions: [{ from: 'Pending', label: 'Pass', to: 'Passed' }],
    };
    const lines = {
        entity,
        fields: [
            { label: 'Characteristic', required: true, type: 'text' },
            { label: 'Measured value', type: 'number' },
            { label: 'Pass', type: 'yesNo' },
        ],
        kind: 'addLineTable',
        label: 'Results',
    };
    const change = (members) => patch({ kind: 'changeSet', patches: members });
    const link = {
        entity,
        kind: 'addLink',
        label: 'Goods receipt',
        target: 'northstar.app:entity.goods_receipt',
    };
    const links = [
        link,
        ...['party', 'item', 'location'].map((target) => ({
            ...link,
            label: target,
            target: `northstar.app:entity.${target}`,
        })),
    ];
    const sharedTarget = {
        ...header,
        companyOwnership: 'tenantShared',
        label: 'Review source',
    };
    const accepted = await (0, index_js_4.compileInSandbox)(surfaceCompatibilityRequest([change([header, lifecycle, lines])]));
    strict_1.default.equal(accepted.status, 'compiled', JSON.stringify(accepted.status === 'compiled' ? [] : accepted));
    if (accepted.status === 'compiled') {
        const family = index_js_3.PROJECTION_FAMILY_IDS.surfaceManifest;
        const surfaceRequirement = (0, index_js_4.parseSerializedRelease)(accepted.steps[0].release).compiled.bundle.releaseManifest.projections.find((projection) => projection.familyId === family).requiredRuntimeCapability;
        const reader23 = {
            [family]: {
                capabilityId: surfaceRequirement.capabilityId,
                maximumSupportedVersion: 23,
            },
        };
        strict_1.default.equal(surfaceRequirement.minimumVersion, 23);
        strict_1.default.equal((0, request_runtime_view_js_1.unsupportedRuntimeCapability)(family, surfaceRequirement, reader23), null);
        const projections = accepted.steps[0].release.artifacts.map((artifact) => JSON.parse(Buffer.from(String(artifact.canonicalBytesBase64), 'base64').toString('utf8')));
        const surfaces = projections.find((artifact) => artifact.kind === 'surfaceManifestPayload').surfaces;
        const form = surfaces.find((surface) => surface.surfaceId.endsWith('.custom_quality_review_form'));
        strict_1.default.equal(form.documentEditor?.parentRelationId, 'northstar.app:relation.custom_quality_review_lines_parent');
        strict_1.default.deepEqual(form.documentEditor?.editableStateIds, [
            'northstar.app:state.custom_quality_review_pending',
        ]);
        const detail = surfaces.find((surface) => surface.surfaceId.endsWith('.custom_quality_review_detail'));
        strict_1.default.equal(detail.composition?.children[0]?.label, 'Results');
        strict_1.default.deepEqual(detail.composition?.presentation?.progression?.steps.map((step) => step.label), ['Pending', 'Passed']);
    }
    for (const members of [
        [header, lines],
        [{ ...header, companyOwnership: 'tenantShared' }, lifecycle, lines],
        [
            sharedTarget,
            { ...header, companyOwnership: 'tenantShared' },
            {
                ...link,
                target: 'northstar.app:entity.custom_review_source',
                label: 'Source',
            },
            lines,
        ],
        [header, ...links, lines, lifecycle],
    ]) {
        const extended = await (0, index_js_4.compileInSandbox)(surfaceCompatibilityRequest([change(members)]));
        strict_1.default.equal(extended.status, 'compiled', JSON.stringify(extended.status === 'compiled' ? [] : extended));
        if (extended.status !== 'compiled')
            continue;
        const family = index_js_3.PROJECTION_FAMILY_IDS.surfaceManifest;
        const requirement = (0, index_js_4.parseSerializedRelease)(extended.steps[0].release).compiled.bundle.releaseManifest.projections.find((projection) => projection.familyId === family).requiredRuntimeCapability;
        for (const maximumSupportedVersion of [25, 24, 23, 22]) {
            strict_1.default.match((0, request_runtime_view_js_1.unsupportedRuntimeCapability)(family, requirement, {
                [family]: {
                    capabilityId: requirement.capabilityId,
                    maximumSupportedVersion,
                },
            }) ?? '', /26/u);
        }
        strict_1.default.equal(requirement.minimumVersion, 26);
        strict_1.default.equal((0, request_runtime_view_js_1.unsupportedRuntimeCapability)(family, requirement), null);
    }
    const visual = await (0, index_js_4.compileInSandbox)(surfaceCompatibilityRequest([
        patch(header),
        change([...links, lines, lifecycle]),
    ]));
    // CUSTOMIZE-LINK-LATER: an optional link on a published type is accepted;
    // a required one is refused with the declared rule.
    strict_1.default.equal(visual.status, 'compiled');
    const requiredLater = await (0, index_js_4.compileInSandbox)(surfaceCompatibilityRequest([
        patch(header),
        patch({ ...link, required: true }),
    ]));
    strict_1.default.deepEqual(requiredLater, {
        message: 'A link added to a record type that already exists is optional; existing records keep it empty and cannot be given it yet. Add it without "required".',
        missingCapability: 'a required link on a published record type',
        patchIndex: 1,
        status: 'unsupported',
    });
    const uncovered = (0, index_js_4.applyCustomizationPatches)(authored, [
        change([header, { ...link, required: true }, lines]),
    ]);
    strict_1.default.equal(uncovered.status, 'applied');
    const form = uncovered.authored.surfaces.find((surface) => String(surface.surfaceId).endsWith('.custom_quality_review_form'));
    delete form.documentEditor.headerRelations;
    strict_1.default.throws(() => (0, index_js_2.normalizeApplicationPackage)(uncovered.authored), (error) => /picker for each required header relation/u.test(JSON.stringify(error)));
});
(0, node_test_1.default)('a lifecycle on a line table applies, never a crash (GAP-DISCOVERY R3e; LINE-ROWS-1 G6)', () => {
    const header = {
        fields: [{ label: 'Name', type: 'text' }],
        kind: 'addRecordType',
        label: 'Service visit',
    };
    const lines = {
        entity: 'northstar.app:entity.custom_service_visit',
        fields: [{ label: 'Task', type: 'text' }],
        kind: 'addLineTable',
        label: 'Tasks',
    };
    const lineLifecycle = {
        entity: 'northstar.app:entity.custom_service_visit_lines',
        initial: 'Booked',
        kind: 'declareLifecycle',
        states: [{ label: 'Booked' }, { label: 'Done' }],
        transitions: [{ from: 'Booked', label: 'Finish', to: 'Done' }],
    };
    for (const chain of [
        [patch({ kind: 'changeSet', patches: [header, lines, lineLifecycle] })],
        [
            patch({ kind: 'changeSet', patches: [header, lines] }),
            patch(lineLifecycle),
        ],
    ]) {
        const outcome = (0, index_js_4.applyCustomizationPatches)(authored, chain);
        strict_1.default.equal(outcome.status, 'applied', JSON.stringify(outcome));
    }
});
(0, node_test_1.default)('a chain re-applies its recorded prefix exactly and the next patch builds on it', async () => {
    const choice = patch({
        enumField: 'northstar.app:field.custom_equipment_status',
        kind: 'addChoice',
        option: 'Lost',
    });
    const single = await (0, index_js_4.compileInSandbox)(sandboxRequest([equipment]));
    const chained = await (0, index_js_4.compileInSandbox)(sandboxRequest([equipment, choice]));
    strict_1.default.equal(single.status, 'compiled');
    strict_1.default.equal(chained.status, 'compiled');
    if (single.status !== 'compiled' || chained.status !== 'compiled')
        return;
    strict_1.default.equal(chained.steps[0].release.releaseRoot, single.steps[0].release.releaseRoot);
    strict_1.default.match(chained.steps[1].rendered.text, /Equipment "Status" gains the choice "Lost"/u);
    strict_1.default.match(chained.steps[1].rendered.text, /a wider list of allowed choices/u);
});
function sandboxRequest(chain) {
    return {
        acknowledgement,
        base: authored,
        chain,
        tip: (0, index_js_4.serializeRelease)(tip),
    };
}
function surfaceCompatibilityRequest(chain) {
    const { authored: base, release } = (0, application_before_stock_count_workflow_js_1.applicationBeforeStockCountWorkflow)();
    return {
        acknowledgement: (0, reports_preceding_release_js_1.acknowledgementForBase)(base),
        base,
        chain,
        tip: release.application,
    };
}
(0, node_test_1.default)('line formats preserve selected codes and precision through stock column binding', () => {
    const entity = 'northstar.app:entity.custom_ticket';
    const change = patch({
        kind: 'changeSet',
        patches: [
            {
                kind: 'addRecordType',
                label: 'Ticket',
                companyOwnership: 'entityOwned',
                fields: [{ label: 'Name', type: 'text', required: true }],
            },
            {
                kind: 'addLineTable',
                entity,
                label: 'Entries',
                fields: [
                    { type: 'text', label: 'Description', required: true },
                    {
                        type: 'code',
                        label: 'Resource',
                        maximumLength: 80,
                        required: true,
                    },
                    { type: 'code', label: 'Measure', maximumLength: 32, required: true },
                    {
                        type: 'exactDecimal',
                        label: 'Amount',
                        precision: 38,
                        scale: 18,
                        required: true,
                    },
                    { type: 'decimal', label: 'Cost', scale: 2 },
                    { type: 'code', label: 'Category', maximumLength: 13 },
                    { type: 'exactDecimal', label: 'Factor', precision: 16, scale: 4 },
                ],
            },
        ],
    });
    const applied = (0, index_js_4.applyCustomizationPatches)(authored, [change], undefined, true);
    strict_1.default.equal(applied.status, 'applied');
    const normalized = (0, index_js_2.normalizeApplicationPackage)(applied.authored);
    const target = (0, index_js_3.lowerStorageTargetV1)(normalized);
    const line = target.entities.find((e) => e.entityId === entity + '_lines');
    strict_1.default.ok(line);
    const prefix = 'northstar.app:field.custom_ticket_lines_';
    const fields = {
        item_id: prefix + 'resource',
        unit_id: prefix + 'measure',
        quantity: prefix + 'amount',
    };
    const resolved = (0, index_js_3.resolveStockLineColumns)(target, line, fields);
    strict_1.default.ok(resolved, 'the configured codes and decimal must bind to the selected stock roles');
    for (const key of ['item_id', 'unit_id', 'quantity'])
        strict_1.default.equal(line.columns.find((c) => c.physicalName === resolved[key])
            ?.canonicalFieldId, fields[key]);
    strict_1.default.equal((0, index_js_3.resolveStockLineColumns)(target, line, {
        ...fields,
        unit_id: fields.item_id,
    }), null);
    const column = (name) => {
        const c = line.columns.find((candidate) => candidate.canonicalFieldId === prefix + name);
        strict_1.default.ok(c);
        return [c.postgresqlType, c.collation, c.nullable];
    };
    strict_1.default.deepEqual(column('category'), ['varchar(13)', 'binary', true], 'owner supplied code length');
    strict_1.default.deepEqual(column('factor'), ['numeric(16,4)', 'binary', true], 'owner supplied precision and scale');
    strict_1.default.deepEqual(column('description'), [
        'varchar(240)',
        'unicodeCaseInsensitive',
        false,
    ]);
    strict_1.default.deepEqual(column('cost'), ['numeric(18,2)', 'binary', true]);
    const model = normalized;
    strict_1.default.deepEqual(model.logicalFields
        ?.filter((f) => f.entityId === line.entityId)
        .map((f) => [f.fieldId, f.logicalType]), [[prefix + 'cost', 'decimal']], 'logical field attached to the wrong column');
});
(0, node_test_1.default)('line formats reject invalid bounds and keep existing line constraints', () => {
    const entity = 'northstar.app:entity.custom_ticket';
    const table = { kind: 'addLineTable', entity, label: 'Entries' };
    const description = { label: 'Description', type: 'text' };
    const code = { label: 'Reference', type: 'code', maximumLength: 80 };
    const amount = {
        label: 'Amount',
        type: 'exactDecimal',
        precision: 38,
        scale: 18,
    };
    const parse = (field) => (0, index_js_4.parseCustomizationPatch)({ ...table, fields: [description, field] }).status;
    for (const maximumLength of [0, 4001, 1.5, undefined])
        strict_1.default.equal(parse({ ...code, maximumLength }), 'invalid', 'invalid code length');
    for (const extra of [
        { precision: 0, scale: 0 },
        { precision: 39 },
        { precision: 20.1 },
        { precision: undefined },
        { scale: -1 },
        { scale: 19 },
        { scale: 1.5 },
        { scale: undefined },
        { maximumLength: 80 },
        { currency: { kind: 'fixed', code: 'USD' } },
    ])
        strict_1.default.equal(parse({ ...amount, ...extra }), 'invalid', 'invalid exact decimal format');
    strict_1.default.equal(parse({ ...amount, precision: 3, scale: 4 }), 'invalid', 'scale exceeds precision');
    strict_1.default.equal(parse({ ...code, scale: 1 }), 'invalid');
    strict_1.default.equal(parse({ ...code, unique: 'parent' }), 'invalid');
    strict_1.default.equal(parse({ ...amount, type: 'decimal' }), 'invalid');
    strict_1.default.equal(parse({ label: 'Cost', type: 'decimal', scale: 10 }), 'invalid');
    strict_1.default.equal(parse({ ...code, maximumLength: 4000 }), 'parsed');
    strict_1.default.equal(parse({ ...amount, precision: 1, scale: 0 }), 'parsed');
    strict_1.default.equal((0, index_js_4.parseCustomizationPatch)({
        ...table,
        fields: [description, ...Array(15).fill(code)],
    }).status, 'invalid');
    const apply = (fields) => (0, index_js_4.applyCustomizationPatches)(authored, [
        patch({
            kind: 'changeSet',
            patches: [
                {
                    kind: 'addRecordType',
                    label: 'Ticket',
                    fields: [{ label: 'Name', type: 'text' }],
                },
                { ...table, fields },
            ],
        }),
    ]);
    strict_1.default.equal(apply([code, amount]).status, 'unsupported');
    const duplicate = apply([description, { ...code, label: 'Description' }]);
    strict_1.default.equal(duplicate.status, 'refused');
    strict_1.default.equal(duplicate.code, 'CUSTOMIZE_DUPLICATE_LABEL');
});
(0, node_test_1.default)('a linked document uses a required parent link and typed editable lines', () => {
    const target = 'northstar.app:entity.location';
    const change = patch((0, index_js_4.draftLinkedDocument)(authored, target, 'Request', 'number', {
        linesLabel: 'Entries',
        valueLabel: 'Count',
    }));
    strict_1.default.ok((0, index_js_4.matchesLinkedDocument)(authored, (0, index_js_4.preparePatchForRecording)(change)));
    const applied = (0, index_js_4.applyCustomizationPatches)(authored, [change], undefined, true);
    strict_1.default.equal(applied.status, 'applied');
    const model = (0, index_js_2.normalizeApplicationPackage)(applied.authored);
    strict_1.default.equal(model.languageVersion, 'v6');
    const header = 'northstar.app:entity.custom_request';
    const child = 'northstar.app:entity.custom_request_lines';
    strict_1.default.ok(model.relations.some((relation) => relation.sourceEntity.targetId === header &&
        relation.targetEntity.targetId === target &&
        relation.ownership === 'reference' &&
        relation.required));
    strict_1.default.ok(model.relations.some((relation) => relation.sourceEntity.targetId === child &&
        relation.targetEntity.targetId === header &&
        relation.ownership === 'parentScopedChild' &&
        relation.required));
    const count = model.fields.find((field) => field.entity.targetId === child && field.label === 'Count');
    strict_1.default.equal(count?.fieldType.kind, 'integerFieldType');
    strict_1.default.equal(count?.presence, 'optional');
});
(0, node_test_1.default)('a linked document with an Item reference compiles its own stock issue and return', async () => {
    const header = 'northstar.app:entity.custom_request';
    const line = 'northstar.app:entity.custom_request_lines';
    const location = 'northstar.app:entity.location';
    const document = patch((0, index_js_4.draftLinkedDocument)(authored, location, 'Request', 'number', {
        linesLabel: 'Entries',
        valueLabel: 'Count',
    }));
    strict_1.default.ok(document.kind === 'changeSet');
    const targets = (change) => {
        const result = (0, index_js_4.applyCustomizationPatches)(authored, [change], undefined, true);
        strict_1.default.equal(result.status, 'applied', JSON.stringify(result.status === 'applied' ? null : result));
        return (0, index_js_4.lineStockTargets)(result.authored).filter((t) => t.recordType === header);
    };
    strict_1.default.deepEqual(targets(document), [], 'lines without an Item link must not offer stock actions');
    const reference = { target: 'northstar.app:entity.item', label: 'Material' };
    const draft = (link) => (0, index_js_4.draftLinkedDocument)(authored, location, 'Request', 'number', {
        linesLabel: 'Entries',
        valueLabel: 'Count',
        reference: link,
    });
    const linked = patch(draft(reference));
    strict_1.default.ok(linked.kind === 'changeSet');
    strict_1.default.deepEqual(linked.patches[3], {
        kind: 'addLink',
        entity: line,
        required: true,
        ...reference,
    }, 'the required reference did not belong to the new line');
    strict_1.default.ok((0, index_js_4.matchesLinkedDocument)(authored, (0, index_js_4.preparePatchForRecording)(linked)));
    for (const changed of [
        { required: false },
        { entity: location },
        { target: line },
    ]) {
        strict_1.default.equal((0, index_js_4.matchesLinkedDocument)(authored, {
            ...linked,
            patches: [
                ...linked.patches.slice(0, 3),
                { ...linked.patches[3], ...changed },
            ],
        }), false, 'a changed line link reached staff review');
    }
    strict_1.default.equal(draft({ ...reference, target: line }), null, 'unavailable line target accepted');
    const offered = targets(linked);
    strict_1.default.equal(offered.length, 1);
    const choice = {
        kind: 'declareLineStock',
        lineTable: 'northstar.app:relation.custom_request_lines_parent',
        item: 'northstar.app:relation.custom_request_lines_material',
        quantity: 'northstar.app:field.custom_request_lines_count',
        location: {
            on: 'header',
            link: 'northstar.app:relation.custom_request_location',
        },
    };
    const stock = (0, index_js_4.preparePatchForRecording)(patch((0, index_js_4.draftLineStock)(offered, choice)));
    strict_1.default.ok(stock.kind === 'declareLineStock' && stock.ids);
    const inputs = {
        linesLabel: 'Entries',
        valueLabel: 'Count',
        reference,
        stock: true,
    };
    for (const invalid of [
        (0, index_js_4.draftLinkedDocument)(authored, location, 'Request', 'text', inputs),
        (0, index_js_4.draftLinkedDocument)(authored, location, 'Request', 'number', {
            ...inputs,
            reference: { ...reference, target: location },
        }),
        (0, index_js_4.draftLinkedDocument)(authored, reference.target, 'Request', 'number', inputs),
    ])
        strict_1.default.equal(invalid, null, 'offered stock for incompatible roles');
    const bundle = patch((0, index_js_4.draftLinkedDocument)(authored, location, 'Request', 'number', inputs));
    strict_1.default.ok(bundle.kind === 'changeSet');
    const persisted = (0, index_js_4.preparePatchForRecording)(bundle);
    strict_1.default.ok(persisted.kind === 'changeSet');
    strict_1.default.deepEqual(persisted.patches, [...linked.patches, { ...stock, returnPanel: true }], 'one reviewed change must pin the chosen stock roles');
    strict_1.default.ok((0, index_js_4.matchesLinkedDocument)(authored, persisted), 'stock proposal did not replay');
    strict_1.default.ok((0, index_js_4.matchesLinkedDocument)(authored, {
        ...persisted,
        patches: [...linked.patches, stock],
    }), 'older stock proposals must replay without adding a panel');
    for (const changed of [
        { quantity: 'northstar.app:field.custom_request_lines_line_number' },
        { ids: { ...stock.ids, issuePermissionId: stock.ids.returnPermissionId } },
        { costing: 'unsupported' },
        {
            costing: 'withCost',
            unit: 'northstar.app:field.custom_request_lines_description',
        },
    ]) {
        strict_1.default.equal((0, index_js_4.matchesLinkedDocument)(authored, {
            ...persisted,
            patches: [...linked.patches, { ...stock, ...changed }],
        }), false, 'a changed stock binding reached staff review');
    }
    const valued = (0, index_js_4.preparePatchForRecording)(patch((0, index_js_4.draftLinkedDocument)(authored, location, 'Request', 'number', {
        ...inputs,
        stock: 'withCost',
    })));
    strict_1.default.ok(valued.kind === 'changeSet');
    strict_1.default.deepEqual(valued.patches, [...linked.patches, { ...stock, costing: 'withCost', returnPanel: true }], 'the explicit valuation must preserve the declared roles');
    strict_1.default.ok((0, index_js_4.matchesLinkedDocument)(authored, valued), 'a valued stock proposal did not replay');
    const valuedRelease = await (0, index_js_4.compileInSandbox)(sandboxRequest([valued]));
    strict_1.default.equal(valuedRelease.status, 'compiled', JSON.stringify(valuedRelease.status === 'compiled' ? null : valuedRelease).slice(0, 1400));
    const compiled = await (0, index_js_4.compileInSandbox)(sandboxRequest([persisted]));
    strict_1.default.ok(compiled.status === 'compiled', JSON.stringify(compiled.status === 'compiled' ? null : compiled).slice(0, 2000));
    const release = (0, index_js_4.parseSerializedRelease)(compiled.steps.at(-1).release);
    const { projectionPayload } = await import('../compiler/helpers.js');
    const { operations } = projectionPayload(release.compiled, index_js_3.PROJECTION_FAMILY_IDS.operationCatalog);
    const operation = (id) => operations.find((op) => op.operationId === id);
    const { ids } = stock;
    const take = operation(ids.takeOperationId)?.lineStock;
    strict_1.default.ok(take);
    strict_1.default.equal(take.bindingVersion, 'lineStock/v1');
    strict_1.default.equal(take.slip.issueOperation, ids.issueOperationId);
    strict_1.default.equal(take.return.returnOperation, ids.returnOperationId);
    strict_1.default.deepEqual(take.host, {
        entity: header,
        lineEntity: line,
        lines: choice.lineTable,
        item: choice.item,
        quantity: choice.quantity,
        location: { on: 'header', relation: choice.location.link },
        reopenMoves: [],
    });
    const issue = operation(take.slip.issueOperation)?.documentPosting;
    const restore = operation(take.return.returnOperation)?.documentPosting;
    strict_1.default.equal(issue?.bindingVersion, 'documentStock/v3');
    strict_1.default.equal(issue?.effect, 'issue');
    strict_1.default.equal(issue?.costing, 'quantityOnly');
    strict_1.default.equal(issue?.header.entity, ids.slipEntityId);
    strict_1.default.equal(restore?.bindingVersion, 'documentStock/v3');
    strict_1.default.equal(restore?.effect, 'return');
    strict_1.default.equal(restore?.costing, 'quantityOnly');
    strict_1.default.equal(restore?.header.entity, ids.returnEntityId);
    strict_1.default.equal(restore?.issueOperation, ids.issueOperationId);
});
(0, node_test_1.default)('a linked document binds its chosen required columns after storage lowering', () => {
    const change = patch((0, index_js_4.draftLinkedDocument)(authored, 'northstar.app:entity.location', 'Request', 'date', {
        linesLabel: 'Entries',
        valueLabel: 'Due',
        columns: [
            { label: ' Units ', format: 'exactDecimal' },
            { label: 'Measure', format: 'shortCode' },
            { label: 'Resource', format: 'code' },
        ],
    }));
    strict_1.default.ok((0, index_js_4.matchesLinkedDocument)(authored, (0, index_js_4.preparePatchForRecording)(change)));
    strict_1.default.ok(change.kind === 'changeSet');
    const lines = change.patches[2];
    strict_1.default.ok(lines?.kind === 'addLineTable');
    strict_1.default.deepEqual(lines.fields.map((f) => f.label), ['Description', 'Due', 'Units', 'Measure', 'Resource'], 'required columns lost their order or label');
    const applied = (0, index_js_4.applyCustomizationPatches)(authored, [change], undefined, true);
    strict_1.default.equal(applied.status, 'applied');
    const storage = (0, index_js_3.lowerStorageTargetV1)((0, index_js_2.normalizeApplicationPackage)(applied.authored));
    const line = storage.entities.find((e) => e.entityId === 'northstar.app:entity.custom_request_lines');
    strict_1.default.ok(line);
    const prefix = 'northstar.app:field.custom_request_lines_';
    const roles = {
        item_id: prefix + 'resource',
        unit_id: prefix + 'measure',
        quantity: prefix + 'units',
    };
    strict_1.default.ok((0, index_js_3.resolveStockLineColumns)(storage, line, roles), 'Builder columns must bind to all three stock roles');
    strict_1.default.equal((0, index_js_3.resolveStockLineColumns)(storage, line, {
        ...roles,
        quantity: prefix + 'due',
    }), null);
});
(0, node_test_1.default)('a linked document refuses required columns outside the offered formats', () => {
    const columns = [
        { label: 'Measure', format: 'shortCode' },
        { label: 'Amount', format: 'exactDecimal' },
    ];
    const draft = (choices) => (0, index_js_4.draftLinkedDocument)(authored, 'northstar.app:entity.location', 'Request', 'date', {
        linesLabel: 'Entries',
        valueLabel: 'Due',
        columns: choices,
    });
    const change = patch(draft(columns));
    strict_1.default.ok(change.kind === 'changeSet');
    strict_1.default.ok((0, index_js_4.matchesLinkedDocument)(authored, change));
    const [header, link, lines] = change.patches;
    strict_1.default.ok(lines?.kind === 'addLineTable');
    const [description, value, code, amount] = lines.fields;
    strict_1.default.ok(code?.type === 'code' && amount?.type === 'exactDecimal');
    const accepts = (...extra) => (0, index_js_4.matchesLinkedDocument)(authored, patch({
        ...change,
        patches: [
            header,
            link,
            { ...lines, fields: [description, value, ...extra] },
        ],
    }));
    for (const field of [
        { ...code, maximumLength: 33 },
        { ...code, required: false },
        { ...amount, precision: 37 },
        { ...amount, scale: 17 },
        { ...amount, required: false },
        { type: 'number', label: 'Amount', required: true },
        { type: 'code', label: 'Measure', maximumLength: 32 },
    ]) {
        strict_1.default.equal(accepts(field), false, 'unsupported required field admitted ' + JSON.stringify(field));
    }
    const extra = { label: 'Tag', format: 'code' };
    const fourth = { label: 'Account', format: 'code' };
    strict_1.default.equal(draft([...columns, extra, fourth]), null, 'Builder accepted a fourth required column');
    strict_1.default.equal(accepts(code, amount, { ...code, label: extra.label }, { ...code, label: fourth.label }), false, 'review accepted a fourth required column');
    const altered = { ...extra, maximumLength: 40 };
    strict_1.default.equal(draft([altered]), null, 'Builder accepted a raw field setting');
});
(0, node_test_1.default)('a linked document accepts only the complete change offered by the Builder', () => {
    const change = patch((0, index_js_4.draftLinkedDocument)(authored, 'northstar.app:entity.location', 'Request', 'date', {
        linesLabel: 'Entries',
        valueLabel: 'Due',
    }));
    strict_1.default.ok(change.kind === 'changeSet');
    const [header, link, lines] = change.patches;
    strict_1.default.ok(header?.kind === 'addRecordType' &&
        link?.kind === 'addLink' &&
        lines?.kind === 'addLineTable');
    strict_1.default.ok((0, index_js_4.matchesLinkedDocument)(authored, change));
    for (const patches of [
        [header, link],
        [header, lines, link],
        [header, link, lines, equipment],
        [header, { ...link, required: false }, lines],
        [header, { ...link, label: 'Other' }, lines],
        [header, link, { ...lines, entity: link.target }],
        [
            header,
            link,
            {
                ...lines,
                fields: [lines.fields[0], { label: 'Due', type: 'longText' }],
            },
        ],
        [{ ...header, fields: [{ label: 'Title', type: 'text' }] }, link, lines],
    ]) {
        const other = patch({ ...change, patches });
        strict_1.default.equal((0, index_js_4.matchesLinkedDocument)(authored, other), false, 'wrong document admitted ' + JSON.stringify(other));
    }
    strict_1.default.equal((0, index_js_4.matchesLinkedDocument)(authored, { ...change, extra: true }), false);
    strict_1.default.equal((0, index_js_4.matchesLinkedDocument)({ ...authored, entities: [] }, change), false);
    const surfaces = authored.surfaces;
    const builder = surfaces.find((surface) => surface.archetype === 'builder');
    const others = surfaces.filter((surface) => surface !== builder);
    for (const unavailable of [
        others,
        [...others, { ...builder, lifecycle: 'retired' }],
        [
            ...others,
            { ...builder, module: { targetId: 'northstar.app:module.other' } },
        ],
        [...surfaces, builder],
    ])
        strict_1.default.equal((0, index_js_4.matchesLinkedDocument)({ ...authored, surfaces: unavailable }, change), false, 'missing or ambiguous builder accepted');
});
(0, node_test_1.default)('a change set compiles only its final definition and refuses a broken dependency order', async () => {
    const addSerial = patch({
        entity: 'northstar.app:entity.custom_equipment',
        field: { label: 'Inspection date', type: 'date' },
        kind: 'addField',
        screens: 'record',
    });
    const change = patch({ kind: 'changeSet', patches: [equipment, addSerial] });
    const result = await (0, index_js_4.compileInSandbox)(sandboxRequest([change]));
    strict_1.default.equal(result.status, 'compiled');
    if (result.status !== 'compiled')
        return;
    strict_1.default.equal(result.steps.length, 1);
    const step = result.steps[0];
    strict_1.default.match(step.rendered.text, /Equipment/u);
    const definition = (0, index_js_4.parseSerializedRelease)(step.release).normalizedDefinitionBytes;
    strict_1.default.match(new TextDecoder().decode(definition), /custom_equipment_inspection_date/u);
    const reversed = patch({
        kind: 'changeSet',
        patches: [addSerial, equipment],
    });
    strict_1.default.deepEqual(await (0, index_js_4.compileInSandbox)(sandboxRequest([reversed])), {
        code: 'CUSTOMIZE_TARGET_NOT_FOUND',
        message: 'There is no record type northstar.app:entity.custom_equipment to add a field to.',
        patchIndex: 0,
        // PUBLISH-SET-1: the refusal names the member.
        memberIndex: 0,
        memberTitle: 'Adds the field “Inspection date”',
        status: 'refused',
    });
});
function patch(input) {
    const parsed = (0, index_js_4.parseCustomizationPatch)(input);
    if (parsed.status !== 'parsed') {
        throw new Error(`test patch did not parse: ${JSON.stringify(parsed)}`);
    }
    return parsed.patch;
}
(0, node_test_1.default)('every public method of both gateways is routed by the release a view names', () => {
    const publicMethods = (prototype) => Object.getOwnPropertyNames(prototype)
        .filter((name) => name !== 'constructor')
        .sort();
    for (const [base, routing] of [
        [semantic_query_gateway_js_1.SemanticQueryGateway, composed_application_runtime_js_1.ReleaseRoutingQueryGateway],
        [semantic_operation_gateway_js_1.SemanticOperationGateway, composed_application_runtime_js_1.ReleaseRoutingOperationGateway],
    ]) {
        const methods = publicMethods(base.prototype);
        strict_1.default.ok(methods.length > 0);
        strict_1.default.deepEqual(methods.filter((name) => !Object.hasOwn(routing.prototype, name)), [], `${routing.name} must override every public method of ${base.name}`);
    }
});
(0, node_test_1.default)('boot scope provisioning reads and writes only on the release-scope lock client (review B1b)', async () => {
    const existingRoot = 'cd'.repeat(32);
    const statements = [];
    const client = {
        query: (sql, values = []) => {
            statements.push({ sql: sql.replace(/\s+/gu, ' ').trim(), values });
            return Promise.resolve({
                rows: sql.includes('contract_release_root')
                    ? [{ contract_release_root: existingRoot }]
                    : [],
            });
        },
        release: () => undefined,
    };
    const adminPool = {
        connect: () => Promise.resolve(client),
        query: () => {
            throw new Error('the admin pool was used outside the held client');
        },
    };
    const provisioning = {
        legalEntityId: 'legal-entity',
    };
    await (0, composed_application_runtime_js_1.provisionInventoryScope)(adminPool, {
        environmentId: 'environment',
        principalId: 'principal',
        tenantId: 'tenant',
    }, 'ab'.repeat(32), provisioning);
    strict_1.default.deepEqual(statements.map((statement) => /^SELECT (\S+?)\(/u.exec(statement.sql)?.[1] ??
        statement.sql.slice(0, 40)), [
        'pg_advisory_lock',
        'SELECT contract_release_root FROM platfo',
        'platform.provision_inventory_scope',
        'pg_advisory_unlock',
    ]);
    strict_1.default.equal(statements[2].values[7], existingRoot, 'an existing scope keeps its root');
});
(0, node_test_1.default)('Purchase order binds the new field to both draft editors, Details and the governed write contracts', async () => {
    const fieldId = 'northstar.app:field.custom_purchase_order_person_ordering';
    const change = patch({
        kind: 'addField',
        entity: 'northstar.app:entity.purchase_order',
        field: { label: 'Person ordering', type: 'text' },
    });
    const result = await (0, index_js_4.compileInSandbox)(sandboxRequest([change]));
    strict_1.default.equal(result.status, 'compiled', JSON.stringify(result.status === 'compiled' ? '' : result));
    if (result.status !== 'compiled')
        return;
    const artifacts = result.steps[0].release.artifacts.map((artifact) => JSON.parse(Buffer.from(String(artifact.canonicalBytesBase64), 'base64').toString('utf8')));
    const surfaces = artifacts.find((a) => a.kind === 'surfaceManifestPayload').surfaces;
    for (const role of ['form', 'detail']) {
        const surface = surfaces.find((s) => s.surfaceId.endsWith('.purchase_order_' + role));
        strict_1.default.equal(surface.documentEditor.headerFields.find((f) => f.fieldId === fieldId)
            ?.disclosure, 'more', role);
        strict_1.default.ok(surface.fieldIds.includes(fieldId), surface.surfaceId);
        if (role === 'detail') {
            const record = {
                archived: false,
                entityId: 'northstar.app:entity.purchase_order',
                recordId: 'existing',
                revision: 1,
                values: {},
            };
            const details = (0, surface_composition_js_1.renderCompositionFields)(surface, {
                fields: { record, cells: {} },
                fieldsFailed: false,
            });
            strict_1.default.match(details, /<dt>Person ordering<\/dt><dd>—<\/dd>/u);
            strict_1.default.equal(surface.composition.fields.find((f) => f.field === fieldId)?.label, 'Person ordering');
        }
    }
    const ops = artifacts.find((a) => a.kind === 'operationCatalogPayload').operations;
    strict_1.default.deepEqual(ops
        .filter((op) => op.inputContract.writableFieldIds.includes(fieldId))
        .map((op) => op.operationId)
        .sort(), [
        'northstar.app:operation.purchase_order_create',
        'northstar.app:operation.purchase_order_update',
    ]);
    for (const intent of ['create', 'update']) {
        const op = ops.find((o) => o.operationId.endsWith('.purchase_order_' + intent));
        strict_1.default.ok(op.inputContract.writableFieldIds.includes(fieldId));
        strict_1.default.equal(op.inputContract.fields.find((f) => f.fieldId === fieldId)?.required, false);
    }
});
(0, node_test_1.default)('every offered record type exposes its field in layout choices, on the form and on the page', () => {
    for (const local of [
        'purchase_order',
        'sales_order',
        'item',
        'party',
        'location',
        'custom_equipment',
    ]) {
        const fieldId = `northstar.app:field.${local.startsWith('custom_') ? local : 'custom_' + local}_buyer_note`;
        const surface = (role) => 'northstar.app:surface.' + local + '_' + role;
        const changes = [
            ...(local === 'custom_equipment' ? [equipment] : []),
            patch({
                kind: 'addField',
                entity: 'northstar.app:entity.' + local,
                field: { label: 'Buyer note', type: 'text' },
            }),
        ];
        const model = (extra = []) => {
            const result = (0, index_js_4.applyCustomizationPatches)(authored, [
                ...changes,
                ...extra,
            ]);
            strict_1.default.equal(result.status, 'applied');
            const normalized = (0, index_js_2.normalizeApplicationPackage)(result.authored);
            return normalized;
        };
        const original = model();
        const choices = (0, index_js_4.customizationTargets)(original);
        const listChoice = choices.lists
            .find((l) => l.surfaceId === surface('list'))
            ?.columns.find((c) => c.fieldId === fieldId);
        strict_1.default.ok(listChoice, local);
        if (local !== 'custom_equipment')
            strict_1.default.equal(listChoice.hidden, true);
        strict_1.default.equal(choices.forms
            ?.find((f) => f.surfaceId === surface('form'))
            ?.fields.find((f) => f.fieldId === fieldId)?.upFront, local === 'custom_equipment');
        const record = original.surfaces.find((s) => s.surfaceId === surface('detail'));
        const get = original.queries.find((q) => q.queryId === record.dataSource.targetId);
        strict_1.default.ok(get.selections.some((s) => s.field.targetId === fieldId), local);
        if (record.composition)
            strict_1.default.ok(record.composition.fields.some((f) => f.field === fieldId), local);
        const arranged = (0, index_js_4.customizationTargets)(model([
            patch({
                kind: 'arrangeLayout',
                surface: surface('form'),
                upFront: [fieldId],
            }),
            patch({
                kind: 'arrangeLayout',
                surface: surface('list'),
                order: [fieldId],
            }),
        ]));
        strict_1.default.deepEqual(arranged.lists.find((l) => l.surfaceId === surface('list'))?.columns[0], { fieldId, label: 'Buyer note' });
        strict_1.default.equal(arranged.forms
            ?.find((f) => f.surfaceId === surface('form'))
            ?.fields.find((f) => f.fieldId === fieldId)?.upFront, true);
    }
});
(0, node_test_1.default)('arranging a list can add any field of its entity and refuses a field of another entity', async () => {
    const fieldId = 'northstar.app:field.item_standard_cost_usd';
    const surfaceId = 'northstar.app:surface.item_list';
    const targets = (0, index_js_4.customizationTargets)((0, index_js_2.normalizeApplicationPackage)(authored));
    strict_1.default.deepEqual(targets.lists
        .find((list) => list.surfaceId === surfaceId)
        ?.columns.find((column) => column.fieldId === fieldId), { fieldId, label: 'Standard cost (USD)', hidden: true });
    const arrangement = patch({
        kind: 'arrangeLayout',
        surface: surfaceId,
        order: [fieldId],
    });
    const result = await (0, index_js_4.compileInSandbox)(sandboxRequest([arrangement]));
    strict_1.default.equal(result.status, 'compiled', JSON.stringify(result));
    if (result.status !== 'compiled')
        return;
    strict_1.default.match(result.steps[0].rendered.text, /Standard cost \(USD\)/u);
    const base = structuredClone(authored);
    const queries = base.queries;
    const query = queries.find((q) => q.queryId === 'northstar.app:query.item_list');
    query.selections = query.selections.filter((s) => s.field.targetId !== fieldId);
    const applied = (0, index_js_4.applyCustomizationPatches)(base, [arrangement]);
    strict_1.default.equal(applied.status, 'applied');
    if (applied.status !== 'applied')
        return;
    const normalized = (0, index_js_2.normalizeApplicationPackage)(applied.authored);
    strict_1.default.ok(normalized.queries
        .find((q) => q.queryId === query.queryId)
        .selections.some((s) => s.field.targetId === fieldId));
    const refused = (0, index_js_4.applyCustomizationPatches)(authored, [
        patch({
            kind: 'arrangeLayout',
            surface: surfaceId,
            order: ['northstar.app:field.party_credit_limit'],
        }),
    ]);
    strict_1.default.equal(refused.status, 'refused');
    strict_1.default.equal(refused.status === 'refused' && refused.code, 'CUSTOMIZE_FIELD_NOT_ON_LIST');
});
(0, node_test_1.default)('a generic Party list can be arranged through the same declared list runtime', () => {
    const surfaceId = 'northstar.app:surface.party_list';
    strict_1.default.ok((0, index_js_4.customizationTargets)((0, index_js_2.normalizeApplicationPackage)(authored)).lists.some((list) => list.surfaceId === surfaceId));
    const result = (0, index_js_4.applyCustomizationPatches)(authored, [
        patch({
            kind: 'arrangeLayout',
            surface: surfaceId,
            order: ['northstar.app:field.party_credit_limit'],
        }),
    ]);
    strict_1.default.equal(result.status, 'applied');
    if (result.status !== 'applied')
        return;
    const model = (0, index_js_2.normalizeApplicationPackage)(result.authored);
    const surface = model.surfaces.find((s) => s.surfaceId === surfaceId);
    strict_1.default.equal('list' in surface && surface.list.columns[0]?.field, 'northstar.app:field.party_credit_limit');
});
(0, node_test_1.default)('permission narrowing compiles an exact active action on one role', async () => {
    const action = 'northstar.app:operation.purchase_order_close';
    const restriction = patch({
        kind: 'narrowPermission',
        roleKey: 'local-demo-full-release',
        target: { kind: 'operation', id: action },
    });
    strict_1.default.equal((0, index_js_4.applyCustomizationPatches)(authored, [restriction, restriction]).status, 'refused');
    strict_1.default.equal((0, index_js_4.applyCustomizationPatches)(authored, [
        patch({
            kind: 'narrowPermission',
            roleKey: 'local-demo-full-release',
            target: {
                kind: 'operation',
                id: 'northstar.app:operation.nonexistent',
            },
        }),
    ]).status, 'refused');
    const exactKey = ' local-demo-full-release ';
    const spacedRole = (0, index_js_4.parseCustomizationPatch)({
        kind: 'narrowPermission',
        roleKey: exactKey,
        target: { kind: 'operation', id: action },
    });
    strict_1.default.ok(spacedRole.status === 'parsed' &&
        spacedRole.patch.kind === 'narrowPermission');
    strict_1.default.equal(spacedRole.patch.roleKey, exactKey);
    const removal = patch({
        kind: 'unNarrowPermission',
        roleKey: 'local-demo-full-release',
        target: { kind: 'operation', id: action },
    });
    strict_1.default.equal((0, index_js_4.applyCustomizationPatches)(authored, [removal]).status, 'refused');
    const restored = (0, index_js_4.applyCustomizationPatches)(authored, [restriction, removal]);
    strict_1.default.equal(restored.status, 'applied');
    strict_1.default.ok(restored.status === 'applied' &&
        !('operationRoleNarrowings' in restored.authored));
    strict_1.default.throws(() => (0, index_js_2.normalizeApplicationPackage)({
        ...authored,
        operationRoleNarrowings: [
            {
                operationId: 'northstar.app:operation.customize_approve',
                roleKey: 'local-demo-full-release',
            },
        ],
    }), (error) => error instanceof index_js_2.CanonicalModelError &&
        error.diagnostics.some(({ code, path }) => code === 'CANON_SCHEMA_INVALID' &&
            path === '$.operationRoleNarrowings[0].operationId'));
    const compiled = await (0, index_js_4.compileInSandbox)(sandboxRequest([restriction]));
    strict_1.default.ok(compiled.status === 'compiled', JSON.stringify(compiled));
    const step = compiled.steps[0];
    strict_1.default.match(step.rendered.text, /Role "local-demo-full-release" can no longer grant access/u);
    const release = (0, index_js_4.parseSerializedRelease)(step.release);
    const catalog = release.compiled.bundle.releaseManifest.projections.find((projection) => projection.familyId === index_js_3.PROJECTION_FAMILY_IDS.operationCatalog);
    // The narrowing reader is 2; the composed base also carries Books'
    // document-posting block (DOCUMENT-POSTING) and the purchase order's
    // declared staged amendment (X30, X9), whose reader tops the ladder.
    strict_1.default.ok(document_posting_js_1.DOCUMENT_POSTING_OPERATION_READER < move_approval_js_1.STAGED_CHANGE_WRITER_OPERATION_READER);
    strict_1.default.equal(catalog.requiredRuntimeCapability.minimumVersion, move_approval_js_1.STAGED_CHANGE_WRITER_OPERATION_READER);
    strict_1.default.equal((0, request_runtime_view_js_1.unsupportedRuntimeCapability)(catalog.familyId, catalog.requiredRuntimeCapability), null);
    strict_1.default.deepEqual(JSON.parse(Buffer.from(release.normalizedDefinitionBytes).toString('utf8'))
        .operationRoleNarrowings, [{ operationId: action, roleKey: 'local-demo-full-release' }]);
});
(0, node_test_1.default)('Today compiles only declared numeric measures of a direct List', async () => {
    const card = {
        kind: 'addMetricCard',
        surface: 'northstar.app:surface.item_list',
        label: 'Catalog prices in CAD',
        sumField: 'northstar.app:field.item_price_cad',
    };
    const compiled = await (0, index_js_4.compileInSandbox)(surfaceCompatibilityRequest([patch(card)]));
    strict_1.default.equal(compiled.status, 'compiled', JSON.stringify(compiled));
    strict_1.default.match(compiled.steps[0].rendered.text, /sums Price \(CAD\) in/u);
    const { projections } = (0, index_js_4.parseSerializedRelease)(compiled.steps[0].release)
        .compiled.bundle.releaseManifest;
    for (const [family, floor] of [
        [index_js_3.PROJECTION_FAMILY_IDS.surfaceManifest, 25],
        [index_js_3.PROJECTION_FAMILY_IDS.agentDiscovery, 4],
        [index_js_3.PROJECTION_FAMILY_IDS.queryCatalog, 3],
    ]) {
        const requirement = projections.find((projection) => projection.familyId === family).requiredRuntimeCapability;
        strict_1.default.equal(requirement.minimumVersion, floor);
        strict_1.default.equal((0, request_runtime_view_js_1.unsupportedRuntimeCapability)(family, requirement), null);
    }
    const invalidCard = patch({
        ...card,
        sumField: 'northstar.app:field.item_name',
    });
    const rejected = (0, index_js_4.applyCustomizationPatches)(authored, [invalidCard]);
    strict_1.default.equal(rejected.status, 'refused');
    const malformed = structuredClone(authored);
    const query = malformed.queries.find((query) => query.queryId === 'northstar.app:query.item_list');
    query.listSumFields = ['northstar.app:field.item_name'];
    strict_1.default.throws(() => (0, index_js_2.normalizeApplicationPackage)(malformed), /CANON_LIST_SUM_FIELD_INVALID/u);
});
(0, node_test_1.default)('a saved Location view compiles its own columns, sort and declared filter', async () => {
    const baseView = {
        kind: 'saveListView',
        surface: 'northstar.app:surface.location_list',
        label: 'Warehouses',
        columns: [
            'northstar.app:list_column.location_list_name',
            'northstar.app:list_column.location_list_code',
        ],
        sort: [
            {
                column: 'northstar.app:list_column.location_list_name',
                direction: 'descending',
            },
        ],
        filters: [
            {
                field: 'northstar.app:field.location_type',
                value: 'northstar.app:option.warehouse',
            },
        ],
    };
    const saved = patch(baseView);
    const compiled = await (0, index_js_4.compileInSandbox)(surfaceCompatibilityRequest([saved]));
    strict_1.default.equal(compiled.status, 'compiled', JSON.stringify(compiled));
    const { projections } = (0, index_js_4.parseSerializedRelease)(compiled.steps[0].release)
        .compiled.bundle.releaseManifest;
    for (const [familyId, version] of [
        [index_js_3.PROJECTION_FAMILY_IDS.surfaceManifest, 24],
        [index_js_3.PROJECTION_FAMILY_IDS.agentDiscovery, 3],
    ]) {
        const requirement = projections.find((projection) => projection.familyId === familyId).requiredRuntimeCapability;
        strict_1.default.equal(requirement.minimumVersion, version);
        strict_1.default.equal((0, request_runtime_view_js_1.unsupportedRuntimeCapability)(familyId, requirement), null);
        strict_1.default.match((0, request_runtime_view_js_1.unsupportedRuntimeCapability)(familyId, requirement, {
            [familyId]: {
                capabilityId: requirement.capabilityId,
                maximumSupportedVersion: version - 1,
            },
        }) ?? '', /requires version/u);
    }
    strict_1.default.match(compiled.steps[0].rendered.text, /Columns in order: Name, Code\./u);
    strict_1.default.match(compiled.steps[0].rendered.text, /Filter: Type is Warehouse\./u);
    const result = (0, index_js_4.applyCustomizationPatches)(authored, [saved]);
    strict_1.default.equal(result.status, 'applied');
    const normalized = (0, index_js_2.normalizeApplicationPackage)(result.authored);
    const surface = normalized.surfaces.find((s) => s.surfaceId === baseView.surface);
    const list = ('list' in surface && surface.list);
    strict_1.default.deepEqual(list.views.map((view) => view.label), ['All', 'Warehouses']);
    strict_1.default.deepEqual(list.views[1]?.layout?.columns, baseView.columns);
    strict_1.default.deepEqual(list.views[1]?.layout?.sort, [
        { columnId: baseView.sort[0].column, direction: 'descending' },
    ]);
    const all = list.views[0];
    const warehouses = list.views[1];
    const filterId = list.filters.find((filter) => filter.field === baseView.filters[0].field).filterId;
    const url = new URL('http://local/');
    url.searchParams.set('view', warehouses.viewId);
    url.searchParams.set(filterId, 'northstar.app:option.store');
    const state = (0, list_declaration_js_1.readDeclaredListState)(list, url);
    const queryId = 'northstar.app:query.location_list';
    const read = {
        mode: 'page',
        now: new Date('2026-11-18T00:00:00Z'),
        queryId,
        scopeArguments: {},
    };
    const limits = { declaredParameterIds: [], maximumResultCount: 100, queryId };
    const selected = (0, index_js_5.parseSharedListArguments)((0, list_declaration_js_1.declaredListArguments)(list, state, read), limits);
    strict_1.default.deepEqual(selected.fieldFilters, [
        { fieldId: baseView.filters[0].field, value: baseView.filters[0].value },
    ]);
    strict_1.default.deepEqual(selected.sort, [
        { fieldId: 'northstar.app:field.location_name', direction: 'descending' },
    ]);
    strict_1.default.deepEqual((0, list_declaration_js_1.declaredViewFilters)(list, state, all), [
        {
            fieldId: baseView.filters[0].field,
            value: 'northstar.app:option.store',
        },
    ]);
    strict_1.default.equal((0, list_declaration_js_1.declaredListCsv)(list, [
        {
            archived: false,
            entityId: 'northstar.app:entity.location',
            recordId: 'location',
            revision: 1,
            values: {
                'northstar.app:field.location_name': 'Main warehouse',
                'northstar.app:field.location_code': 'W-1',
                [baseView.filters[0].field]: baseView.filters[0].value,
            },
        },
    ], (_record, _field, value) => String(value), warehouses.viewId), '\uFEFFName,Code\r\nMain warehouse,W-1\r\n');
    strict_1.default.throws(() => (0, index_js_5.authorizeSharedListFields)({
        ...selected,
        sort: [],
        viewCounts: [
            { viewId: warehouses.viewId, filters: selected.fieldFilters },
        ],
    }, { selectedFieldIds: new Set() }), /list query selects/u);
    const refused = await (0, index_js_4.compileInSandbox)(surfaceCompatibilityRequest([
        patch({
            ...baseView,
            filters: [
                { ...baseView.filters[0], value: 'northstar.app:option.invalid' },
            ],
        }),
    ]));
    strict_1.default.equal(refused.status, 'refused');
    strict_1.default.equal(refused.code, 'CUSTOMIZE_LIST_VIEW_INVALID');
    const invalidLayout = structuredClone(result.authored);
    const edited = invalidLayout.surfaces.find((s) => s.surfaceId === baseView.surface);
    edited.list.views[1].layout.columns.splice(1, 1);
    strict_1.default.throws(() => (0, index_js_2.normalizeApplicationPackage)(invalidLayout), (error) => error instanceof index_js_2.CanonicalModelError &&
        error.diagnostics.some((entry) => entry.rule.includes('keeps its title')));
});
(0, node_test_1.default)('the adopted form language accepts an optional field under More details and refuses a required or unrelated field there', () => {
    const candidate = structuredClone(authored);
    const party = candidate.surfaces.find((s) => s.surfaceId.endsWith('.party_form'));
    const field = {
        fieldId: 'northstar.app:field.party_contact_summary',
        label: 'Contact',
        disclosure: 'more',
    };
    party.form = { kind: 'surfaceForm', schemaVersion: 'v6', fields: [field] };
    strict_1.default.doesNotThrow(() => (0, index_js_2.normalizeApplicationPackage)(candidate));
    const po = candidate.surfaces.find((s) => s.surfaceId.endsWith('.purchase_order_detail'));
    const column = po.composition.fields[0];
    column.showWhenEmpty = true;
    strict_1.default.doesNotThrow(() => (0, index_js_2.normalizeApplicationPackage)(candidate));
    column.showWhenEmpty = false;
    strict_1.default.throws(() => (0, index_js_2.normalizeApplicationPackage)(candidate));
    delete column.showWhenEmpty;
    field.fieldId = 'northstar.app:field.party_name';
    strict_1.default.throws(() => (0, index_js_2.normalizeApplicationPackage)(candidate), (err) => JSON.stringify(err).includes('required field cannot wait'));
    field.fieldId = 'northstar.app:field.location_name';
    strict_1.default.throws(() => (0, index_js_2.normalizeApplicationPackage)(candidate), (err) => JSON.stringify(err).includes('visible selected field'));
});
(0, node_test_1.default)('an owner can publish screens for a previously live query-only field while keeping its original column', () => {
    const change = patch({
        kind: 'addField',
        entity: 'northstar.app:entity.purchase_order',
        field: { label: 'Person ordering', type: 'text' },
    });
    strict_1.default.equal(change.kind, 'addField');
    const old = { ...change, legacy: true };
    const form = (chain) => {
        const result = (0, index_js_4.applyCustomizationPatches)(authored, chain);
        strict_1.default.equal(result.status, 'applied');
        const normalized = (0, index_js_2.normalizeApplicationPackage)(result.authored);
        return normalized;
    };
    strict_1.default.equal((0, index_js_4.customizationTargets)(form([old])).forms?.length, 0);
    const live = form([old, change]);
    strict_1.default.equal(live.fields.filter((field) => field.fieldId ===
        'northstar.app:field.custom_purchase_order_person_ordering').length, 1);
    strict_1.default.equal((0, index_js_4.customizationTargets)(live).forms?.length, 1);
    strict_1.default.equal((0, index_js_4.applyCustomizationPatches)(authored, [old, change, change]).status, 'refused');
});
(0, node_test_1.default)('upgrade diagnostics name the missing tenant target and the new first-party base deterministically', async () => {
    const base = structuredClone(authored);
    const surface = 'northstar.app:surface.item_list';
    base.surfaces = base.surfaces.filter((entry) => entry.surfaceId !== surface);
    const request = {
        acknowledgement,
        base,
        chain: [
            patch({
                kind: 'arrangeLayout',
                surface,
                relabel: [
                    { field: 'northstar.app:field.item_name', label: 'Warehouse name' },
                ],
            }),
        ],
        tip: (0, index_js_4.serializeRelease)(tip),
        upgradeBaseRoot: tip.compiled.releaseRoot,
    };
    const first = await (0, index_js_4.compileInSandbox)(request);
    const second = await (0, index_js_4.compileInSandbox)(request);
    strict_1.default.deepEqual(first, second);
    strict_1.default.equal(first.status, 'rejected');
    strict_1.default.ok(first.status === 'rejected');
    strict_1.default.equal(first.code, 'RETIRED_TARGET');
    strict_1.default.match(JSON.stringify(first.diagnostics), /RETIRED_TARGET.*item_list/u);
});
(0, node_test_1.default)('an upgrade compiles field, layout and metric intent as one transition from the prior live tenant release', async () => {
    const chain = [
        patch({
            kind: 'addField',
            entity: 'northstar.app:entity.item',
            screens: 'record',
            field: { label: 'Shelf code', type: 'text' },
        }),
        patch({
            kind: 'arrangeLayout',
            surface: 'northstar.app:surface.item_list',
            relabel: [
                { field: 'northstar.app:field.item_name', label: 'Warehouse name' },
            ],
        }),
        patch({
            kind: 'addMetricCard',
            surface: 'northstar.app:surface.item_list',
            label: 'Catalog prices in CAD',
            sumField: 'northstar.app:field.item_price_cad',
        }),
    ];
    const original = await (0, index_js_4.compileInSandbox)(sandboxRequest(chain));
    strict_1.default.ok(original.status === 'compiled');
    const source = original.steps.at(-1).release;
    const base = structuredClone(authored);
    base.fields.find((field) => field.fieldId === 'northstar.app:field.item_sku').label = 'Stock number';
    const normalized = (0, index_js_2.normalizeApplicationPackage)(base);
    const normalizedDefinitionBytes = new TextEncoder().encode((0, index_js_2.canonicalize)(normalized));
    const compiled = (0, index_js_3.compileApplicationRelease)({
        kind: 'compilerInput',
        dependencies: [],
        expectedActiveRelease: (0, index_js_3.expectedActiveReleaseFrom)(tip.compiled),
        limits: { ...index_js_3.DEFAULT_COMPILER_LIMITS },
        normalizedDefinitionBytes,
        profile: {
            ...index_js_3.MODULE_COMPILER_PROFILE,
            languageVersion: normalized.languageVersion,
            normalizationProfileVersion: normalized.normalizationProfileVersion,
        },
    }, acknowledgement);
    strict_1.default.ok(compiled.status === 'compiled');
    const replay = await (0, index_js_4.compileInSandbox)({
        acknowledgement,
        base,
        chain,
        tip: source,
        upgradeBaseRoot: compiled.releaseRoot,
    });
    strict_1.default.ok(replay.status === 'compiled', JSON.stringify(replay));
    strict_1.default.equal(replay.steps.length, 1);
    strict_1.default.equal(replay.steps[0].diff.fromManifestRoot, source.releaseRoot);
    const next = JSON.parse(Buffer.from(replay.steps[0].release.normalizedDefinitionBytesBase64, 'base64').toString('utf8'));
    strict_1.default.ok(next.fields.some((field) => field.label === 'Stock number'));
    strict_1.default.ok(next.fields.some((field) => field.label === 'Shelf code'));
    strict_1.default.ok(next.surfaces
        .find((surface) => surface.surfaceId === 'northstar.app:surface.item_list')
        ?.list?.columns.some((column) => column.label === 'Warehouse name'));
    const card = next.surfaces.find((surface) => surface.surfaceId === 'northstar.app:surface.inventory_today')?.launcher?.metrics?.[0];
    strict_1.default.equal(card?.label, 'Catalog prices in CAD');
    strict_1.default.equal(card?.sumField, 'northstar.app:field.item_price_cad');
});
(0, node_test_1.default)('a whole-package upgrade rejection keeps the compiler subject without attributing a patch', async () => {
    const request = sandboxRequest([
        patch({
            kind: 'arrangeLayout',
            surface: 'northstar.app:surface.item_list',
            relabel: [
                {
                    field: 'northstar.app:field.item_name',
                    label: 'Private tenant heading',
                },
            ],
        }),
    ]);
    const permissionId = 'northstar.app:permission.future_read';
    const response = await (0, index_js_4.compileInSandbox)({
        ...request,
        upgradeBaseRoot: tip.compiled.releaseRoot,
        acknowledgement: {
            ...acknowledgement,
            evaluatorBindings: [
                ...(acknowledgement.evaluatorBindings ?? []),
                { ...acknowledgement.evaluatorBindings[0], permissionId },
            ],
        },
    });
    strict_1.default.ok(response.status === 'rejected', JSON.stringify(response));
    strict_1.default.equal('patchIndex' in response, false);
    const diagnostics = response.diagnostics;
    strict_1.default.ok(diagnostics.some((d) => d.subject === permissionId), JSON.stringify(diagnostics));
    strict_1.default.ok(diagnostics.every((d) => !('tenantPatch' in d) && !('patchIndex' in d)));
});
(0, node_test_1.default)('a field-only chain reproduces with historical bindings and upgrades onto an added permission', async () => {
    const request = sandboxRequest([
        patch({
            kind: 'addField',
            entity: 'northstar.app:entity.item',
            field: { label: 'Shelf code', type: 'text' },
            screens: 'record',
        }),
    ]);
    const old = await (0, index_js_4.compileInSandbox)(request);
    strict_1.default.ok(old.status === 'compiled');
    const base = structuredClone(authored);
    const permissions = base.permissions;
    const permission = {
        ...permissions.find((p) => p.permissionId === acknowledgement.evaluatorBindings[0].permissionId),
        permissionId: 'northstar.app:permission.future_create',
    };
    permissions.push(permission);
    const additional = {
        ...acknowledgement.evaluatorBindings[0],
        permissionId: permission.permissionId,
    };
    const obsolete = {
        ...permission,
        permissionId: 'northstar.app:permission.unbound_legacy',
    };
    permissions.push(obsolete);
    const nextAcknowledgement = {
        ...acknowledgement,
        entries: [
            ...acknowledgement.entries,
            { permissionId: obsolete.permissionId, resource: additional.resource },
        ],
        evaluatorBindings: [
            ...(acknowledgement.evaluatorBindings ?? []),
            additional,
        ],
    };
    const history = await (0, index_js_4.compileInSandbox)({
        ...request,
        acknowledgement: nextAcknowledgement,
        historical: true,
    });
    strict_1.default.ok(history.status === 'compiled', JSON.stringify(history.status !== 'compiled' && history.diagnostics));
    strict_1.default.equal(history.steps[0].release.releaseRoot, old.steps[0].release.releaseRoot);
    const upgraded = await (0, index_js_4.compileInSandbox)({
        ...request,
        base,
        acknowledgement: nextAcknowledgement,
        tip: history.steps[0].release,
        upgradeBaseRoot: tip.compiled.releaseRoot,
    });
    strict_1.default.ok(upgraded.status === 'compiled', JSON.stringify(upgraded.status !== 'compiled' && upgraded.diagnostics));
    const reproduced = await (0, index_js_4.compileInSandbox)({
        ...request,
        base,
        acknowledgement,
        stepAcknowledgements: [nextAcknowledgement],
        tip: history.steps[0].release,
        upgradeBaseRoot: tip.compiled.releaseRoot,
    });
    strict_1.default.ok(reproduced.status === 'compiled', 'removed permissions require their recorded acknowledgement and evaluator binding');
    strict_1.default.equal(reproduced.steps[0].release.releaseRoot, upgraded.steps[0].release.releaseRoot);
});
(0, node_test_1.default)('layout inventory derives stable slots on existing first-party and tenant releases', () => {
    const original = (0, index_js_2.canonicalize)(authored);
    const base = (0, index_js_2.normalizeApplicationPackage)(authored);
    strict_1.default.equal((0, index_js_2.canonicalize)(base), new TextDecoder().decode(tip.normalizedDefinitionBytes));
    const layouts = (0, index_js_4.customizationTargets)(base).layouts;
    strict_1.default.ok(layouts?.length);
    const order = layouts.filter((t) => t.body.surfaceId.endsWith('purchase_order_form'));
    strict_1.default.deepEqual(order.map((t) => t.body.mode), ['create', 'edit']);
    strict_1.default.ok(order.every((t) => t.body.sections[0].fields.some((f) => f.id.endsWith('supplier_party_id') &&
        f.required &&
        f.tier === 'always')));
    strict_1.default.ok(!layouts.some((t) => t.body.surfaceId.includes('_line_form')));
    // RECORD-PARTS-1: a goods receipt takes parts of what the system knows; its
    // fields are still nobody's to arrange, and its form is not offered at all.
    strict_1.default.deepEqual(layouts
        .filter((t) => t.body.surfaceId.includes('goods_receipt'))
        .map((t) => [t.body.mode, t.closed]), [
        ['detail', true],
        ['detail', true],
    ]);
    const renamed = structuredClone(authored);
    const surface = renamed.surfaces.find((s) => s.surfaceId === order[0].body.surfaceId);
    surface.label = 'Buy';
    const renamedLayouts = (0, index_js_4.customizationTargets)((0, index_js_2.normalizeApplicationPackage)(renamed)).layouts;
    strict_1.default.deepEqual(renamedLayouts.find((t) => t.body.surfaceId === surface.surfaceId && t.body.mode === 'create').body, order[0].body);
    const tenant = (0, index_js_4.applyCustomizationPatches)(authored, [equipment]);
    strict_1.default.equal(tenant.status, 'applied');
    if (tenant.status !== 'applied')
        return;
    const definition = (0, index_js_2.normalizeApplicationPackage)(tenant.authored);
    const tenantLayouts = (0, index_js_4.customizationTargets)(definition).layouts.filter((t) => t.body.surfaceId.includes('custom_equipment'));
    strict_1.default.deepEqual(tenantLayouts.map((t) => t.body.mode).sort(), [
        'create',
        'detail',
        'edit',
    ]);
    strict_1.default.ok(definition.surfaces.every((s) => !('layouts' in s)));
    strict_1.default.equal((0, index_js_2.canonicalize)(authored), original);
});
(0, node_test_1.default)('layout revision replays an ordered first revision, binds each member and refuses a second layout writer', async () => {
    const mod = await import('../../packages/customization/src/index.js');
    const entity = 'northstar.app:entity.purchase_order';
    const surface = 'northstar.app:surface.purchase_order_form';
    const custom = 'northstar.app:field.custom_purchase_order_delivery_note';
    const add = patch({
        kind: 'addField',
        entity,
        field: { label: 'Delivery note', type: 'text' },
        screens: 'record',
    });
    const initial = (0, index_js_4.applyCustomizationPatches)(authored, [add]);
    strict_1.default.equal(initial.status, 'applied');
    if (initial.status !== 'applied')
        return;
    const addedId = initial.authored.fields.find((f) => f.label === 'Delivery note')?.fieldId ?? custom;
    const legacy = patch({ kind: 'arrangeLayout', surface, upFront: [addedId] });
    const prior = (0, index_js_4.applyCustomizationPatches)(authored, [add, legacy]);
    strict_1.default.equal(prior.status, 'applied');
    if (prior.status !== 'applied')
        return;
    const target = (0, index_js_4.customizationTargets)((0, index_js_2.normalizeApplicationPackage)(prior.authored)).layouts?.find((t) => t.body.surfaceId === surface && t.body.mode === 'create');
    strict_1.default.ok(target);
    const base = target.body.sections[0];
    strict_1.default.equal(base.fields.find((f) => f.id === addedId)?.tier, 'always');
    const supplier = base.fields.find((f) => f.id.endsWith('_supplier_party_id'));
    const section = 'tenant-section/3c02d328-d170-471c-923d-9606f802a5f9';
    const revision = mod.draftLayoutRevision(target, [
        {
            schemaVersion: 'v6',
            kind: 'createSection',
            id: section,
            parent: target.body.slotId,
            label: { schemaVersion: 'v6', text: 'Delivery' },
            position: { edge: 'first' },
        },
        {
            schemaVersion: 'v6',
            kind: 'move',
            id: supplier.id,
            parent: base.id,
            destination: section,
            position: { edge: 'last' },
        },
        {
            schemaVersion: 'v6',
            kind: 'move',
            id: addedId,
            parent: base.id,
            destination: section,
            position: { before: supplier.id },
        },
        {
            schemaVersion: 'v6',
            kind: 'rename',
            id: section,
            parent: target.body.slotId,
            label: { schemaVersion: 'v6', text: 'Shipping' },
        },
        {
            schemaVersion: 'v6',
            kind: 'rename',
            id: addedId,
            parent: section,
            label: { schemaVersion: 'v6', text: 'Instructions' },
        },
    ]);
    strict_1.default.equal((0, index_js_4.parseCustomizationPatch)(revision).status, 'parsed');
    strict_1.default.equal((0, index_js_4.parseCustomizationPatch)({
        ...revision,
        edits: [{ ...revision.edits[0], schemaVersion: 'v5' }],
    }).status, 'invalid');
    const chain = [add, legacy, revision];
    const applied = (0, index_js_4.applyCustomizationPatches)(authored, chain);
    strict_1.default.equal(applied.status, 'applied', JSON.stringify(applied.status === 'applied' ? null : applied));
    if (applied.status !== 'applied')
        return;
    const effective = (0, index_js_4.customizationTargets)((0, index_js_2.normalizeApplicationPackage)(applied.authored)).layouts.find((t) => t.body.surfaceId === surface && t.body.mode === 'create');
    strict_1.default.deepEqual(effective.body.sections[0]?.fields.map((f) => f.id), [addedId, supplier.id]);
    strict_1.default.equal(effective.body.sections[0]?.fields[1]?.binding, supplier.binding);
    strict_1.default.equal(effective.body.sections[0]?.label.text, 'Shipping');
    strict_1.default.equal(effective.body.sections[0]?.id, section);
    strict_1.default.equal((0, index_js_4.applyCustomizationPatches)(authored, [...chain, legacy]).status, 'refused');
    strict_1.default.equal((0, index_js_4.applyCustomizationPatches)(authored, [...chain, revision]).status, 'refused');
    strict_1.default.equal((0, index_js_4.applyCustomizationPatches)(authored, [
        add,
        legacy,
        { ...revision, resultLayoutDigest: 'a'.repeat(64) },
    ]).status, 'refused');
    strict_1.default.equal((0, index_js_4.applyCustomizationPatches)(authored, [
        add,
        legacy,
        {
            ...revision,
            edits: [{ ...revision.edits[0], expected: 'a'.repeat(64) }],
        },
    ]).status, 'refused');
    const next = mod.layoutCommand(effective, {
        action: 'down',
        member: section,
    });
    strict_1.default.equal(next.predecessor, revision.revisionId);
    const compiled = await (0, index_js_4.compileInSandbox)({
        ...surfaceCompatibilityRequest(chain),
        startAt: 2,
    });
    strict_1.default.ok(compiled.status === 'compiled', JSON.stringify(compiled.status === 'compiled' ? null : compiled));
    strict_1.default.match(compiled.steps[0].rendered.text, /Previously [^\n]+\bVendor\b/u);
    strict_1.default.match(compiled.steps[0].rendered.text, /Shipping \(Instructions, /u);
    const replay = await (0, index_js_4.compileInSandbox)({
        ...surfaceCompatibilityRequest(chain),
        startAt: 2,
    });
    strict_1.default.ok(replay.status === 'compiled');
    strict_1.default.equal((0, index_js_2.canonicalize)(replay.steps[0].release), (0, index_js_2.canonicalize)(compiled.steps[0].release));
    const release = (0, index_js_4.parseSerializedRelease)(compiled.steps[0].release);
    strict_1.default.equal(release.compiled.bundle.releaseManifest.projections.find((p) => p.familyId === index_js_3.PROJECTION_FAMILY_IDS.surfaceManifest)?.requiredRuntimeCapability.minimumVersion, 28);
});
function purchaseOrderCreateLayout(source = authored) {
    return (0, index_js_4.customizationTargets)((0, index_js_2.normalizeApplicationPackage)(source)).layouts.find((t) => t.body.surfaceId.endsWith(':surface.purchase_order_form') &&
        t.body.mode === 'create');
}
(0, node_test_1.default)('an undeclared document editor input cannot move to Delivery', () => {
    const target = purchaseOrderCreateLayout();
    const section = target.body.sections[0];
    const field = section.fields.find((f) => f.label.text === 'Supplier reference');
    strict_1.default.equal(field.editorInput, false);
    const delivery = 'tenant-section/20730a1c-3a2f-4f69-b248-d1c3d1586098';
    const revision = (0, index_js_4.draftLayoutRevision)(target, [
        {
            schemaVersion: 'v6',
            kind: 'createSection',
            id: delivery,
            parent: target.body.slotId,
            label: { schemaVersion: 'v6', text: 'Delivery' },
            position: { edge: 'last' },
        },
        {
            schemaVersion: 'v6',
            kind: 'move',
            id: field.id,
            parent: section.id,
            destination: delivery,
            position: { edge: 'last' },
        },
    ]);
    const result = (0, index_js_4.applyCustomizationPatches)(authored, [revision]);
    strict_1.default.ok(result.status === 'refused', 'Supplier reference has no document editor input');
    strict_1.default.equal(result.code, 'CUSTOMIZE_LAYOUT_CONFLICT');
    strict_1.default.match(result.message, /Supplier reference.*document editor/u);
});
(0, node_test_1.default)('a reorder that only crosses More details cannot reach approval', () => {
    const target = purchaseOrderCreateLayout();
    const section = target.body.sections[0];
    const expected = section.fields.find((f) => f.label.text === 'Expected date');
    const currency = section.fields.find((f) => f.label.text === 'Currency');
    const revision = (0, index_js_4.draftLayoutRevision)(target, [
        {
            schemaVersion: 'v6',
            kind: 'move',
            id: expected.id,
            parent: section.id,
            destination: section.id,
            position: { after: currency.id },
        },
    ]);
    const result = (0, index_js_4.applyCustomizationPatches)(authored, [revision]);
    strict_1.default.ok(result.status === 'refused', 'the visible order has not changed');
    strict_1.default.equal(result.code, 'CUSTOMIZE_LAYOUT_CONFLICT');
    strict_1.default.match(result.message, /More details/u);
    const down = (0, index_js_4.layoutCommand)(target, { action: 'down', member: expected.id });
    const moved = (0, index_js_4.applyCustomizationPatches)(authored, [down]);
    strict_1.default.ok(moved.status === 'applied');
    const more = purchaseOrderCreateLayout(moved.authored).body.sections[0].fields.filter((f) => f.tier === 'progressive');
    strict_1.default.deepEqual(more.slice(0, 2).map((f) => f.label.text), ['Payment terms', 'Expected date']);
});
(0, node_test_1.default)('adding a field before or after a layout keeps its bound placement and replays', async () => {
    const add = patch({
        kind: 'addField',
        entity: 'northstar.app:entity.purchase_order',
        field: { label: 'Dock note', type: 'text' },
        screens: 'record',
    });
    const added = (0, index_js_4.applyCustomizationPatches)(authored, [add]);
    strict_1.default.ok(added.status === 'applied');
    const targetWithField = purchaseOrderCreateLayout(added.authored);
    const fields = targetWithField.body.sections[0].fields;
    const i = fields.findIndex((f) => f.label.text === 'Dock note');
    strict_1.default.ok(i > 0);
    const predecessor = fields[i - 1];
    const delivery = 'tenant-section/20730a1c-3a2f-4f69-b248-d1c3d1586098';
    for (const addFirst of [false, true]) {
        const target = addFirst ? targetWithField : purchaseOrderCreateLayout();
        const section = target.body.sections[0];
        const revision = (0, index_js_4.draftLayoutRevision)(target, [
            {
                schemaVersion: 'v6',
                kind: 'createSection',
                id: delivery,
                parent: target.body.slotId,
                label: { schemaVersion: 'v6', text: 'Delivery' },
                position: { edge: 'last' },
            },
            {
                schemaVersion: 'v6',
                kind: 'move',
                id: predecessor.id,
                parent: section.id,
                destination: delivery,
                position: { edge: 'last' },
            },
        ]);
        const chain = addFirst ? [add, revision] : [revision, add];
        const result = (0, index_js_4.applyCustomizationPatches)(authored, chain);
        strict_1.default.ok(result.status === 'applied');
        const effective = purchaseOrderCreateLayout(result.authored);
        const placed = effective.body.sections.find((s) => s.fields.some((f) => f.id === fields[i].id));
        strict_1.default.equal(placed.id, addFirst ? section.id : delivery);
        if (!addFirst)
            strict_1.default.deepEqual(placed.fields.map((f) => f.id), [predecessor.id, fields[i].id]);
        strict_1.default.deepEqual(placed.fields.find((f) => f.id === fields[i].id), fields[i]);
        strict_1.default.equal(effective.predecessor, revision.revisionId);
        const successor = (0, index_js_4.layoutCommand)(effective, {
            action: 'rename',
            member: fields[i].id,
            label: 'Receiving note',
        });
        const compiled = await (0, index_js_4.compileInSandbox)({
            ...sandboxRequest([...chain, successor]),
            startAt: 2,
        });
        strict_1.default.ok(compiled.status === 'compiled', JSON.stringify(compiled.status === 'compiled' ? null : compiled));
    }
});
(0, node_test_1.default)('detail layout moves whole protected blocks, preserves read-only bindings and refuses missing content or a false floor', async () => {
    const def = (0, index_js_2.normalizeApplicationPackage)(authored);
    const target = (0, index_js_4.customizationTargets)(def).layouts?.find((t) => t.body.surfaceId.endsWith('purchase_order_detail'));
    strict_1.default.ok(target);
    const { draftLayoutRevision } = await import('../../packages/customization/src/layout-revision.js');
    const { layoutDigest, layoutProblem } = await import('../../packages/canonical-model/src/layout.js');
    const { layoutBindingsProblem, layoutDeclarationProblem } = await import('../../packages/postgres-provider/src/layout-admission.js');
    const detail = target.body.sections[0], end = target.body.blocks.find((b) => b.kind === 'progression');
    const children = target.body.blocks.find((b) => b.kind === 'children');
    const revision = draftLayoutRevision(target, [
        {
            schemaVersion: 'v6',
            kind: 'move',
            id: end.id,
            parent: target.body.slotId,
            destination: target.body.slotId,
            position: { after: detail.id },
        },
    ]);
    const applied = (0, index_js_4.applyCustomizationPatches)(authored, [revision]);
    strict_1.default.ok(applied.status === 'applied');
    const source = applied.authored.surfaces;
    const surface = source.find((s) => s.surfaceId === revision.surface);
    const layout = surface.layouts[0];
    strict_1.default.deepEqual(layout.body.order, [children.id, detail.id, end.id]);
    strict_1.default.equal(layoutProblem(layout, target.body), null);
    const corrupt = structuredClone(layout);
    corrupt.body.order.splice(0, 1);
    corrupt.resultLayoutDigest = layoutDigest(corrupt.body);
    strict_1.default.match(layoutProblem(corrupt, target.body) ?? '', /protected block/u);
    const duplicate = structuredClone(layout);
    duplicate.body.sections[0].fields.push(duplicate.body.sections[0].fields[0]);
    duplicate.resultLayoutDigest = layoutDigest(duplicate.body);
    strict_1.default.match(layoutProblem(duplicate, target.body) ?? '', /one placement/u);
    const missing = structuredClone(layout);
    missing.body.sections[0].fields.shift();
    missing.resultLayoutDigest = layoutDigest(missing.body);
    strict_1.default.match(layoutProblem(missing, target.body) ?? '', /bound field/u);
    const manifest = {
        surfaces: [{ ...surface, dataSourceQueryId: 'detail-query' }],
    };
    const queries = { queries: [{ queryId: 'detail-query' }] };
    strict_1.default.equal(layoutDeclarationProblem(applied.authored, manifest, 28), null);
    strict_1.default.equal(layoutBindingsProblem(manifest, 28, {}, queries), null);
    strict_1.default.ok(layoutDeclarationProblem(applied.authored, manifest, 27));
    strict_1.default.ok(layoutDeclarationProblem(authored, manifest, 28));
    strict_1.default.ok(layoutDeclarationProblem(applied.authored, { surfaces: [] }, 28));
    strict_1.default.ok(layoutBindingsProblem(manifest, 27, {}, queries));
    strict_1.default.ok(layoutBindingsProblem(manifest, 28, {}, { queries: [] }));
    const unbound = {
        surfaces: [{ ...manifest.surfaces[0], composition: { fields: [] } }],
    };
    strict_1.default.match(layoutBindingsProblem(unbound, 28, {}, queries) ?? '', /bound read/u);
    layout.placementRuleVersion = 1;
    strict_1.default.equal(layoutDeclarationProblem(applied.authored, manifest, 34), null);
    strict_1.default.equal(layoutBindingsProblem(manifest, 34, {}, queries), null);
    strict_1.default.match(layoutDeclarationProblem(applied.authored, manifest, 33) ?? '', /reader floor/u);
    strict_1.default.match(layoutBindingsProblem(manifest, 33, {}, queries) ?? '', /reader floor/u);
    const altered = structuredClone(layout);
    altered.body.sections[0].fields[0].binding = 'other-column';
    altered.resultLayoutDigest = layoutDigest(altered.body);
    strict_1.default.match(layoutProblem(altered, target.body) ?? '', /bound field/u);
});
(0, node_test_1.default)('tenant inspection edit sections share the extended header bindings and the higher reader floor', async () => {
    const { inspectionChange } = await import('../fixtures/inspection-customization.js');
    const change = patch(inspectionChange);
    const applied = (0, index_js_4.applyCustomizationPatches)(authored, [change]);
    strict_1.default.ok(applied.status === 'applied');
    const targets = (0, index_js_4.customizationTargets)((0, index_js_2.normalizeApplicationPackage)(applied.authored)).layouts;
    const edit = targets?.find((t) => t.body.surfaceId.endsWith('custom_goods_receipt_inspection_form') &&
        t.body.mode === 'edit');
    strict_1.default.ok(edit);
    const create = targets.find((t) => t.body.surfaceId === edit.body.surfaceId && t.body.mode === 'create');
    strict_1.default.ok(create.body.sections[0].fields.some((f) => f.bindingType.startsWith('relation:') && f.editorInput));
    strict_1.default.ok(!edit.body.sections[0].fields.some((f) => f.bindingType.startsWith('relation:')));
    const { layoutCommand } = await import('../../packages/customization/src/layout-revision.js');
    const revision = layoutCommand(edit, {
        action: 'rename',
        member: edit.body.sections[0].id,
        label: 'Inspection details',
    });
    const result = await (0, index_js_4.compileInSandbox)(surfaceCompatibilityRequest([change, revision]));
    strict_1.default.ok(result.status === 'compiled', JSON.stringify(result.status === 'compiled' ? null : result));
    const floor = (i) => (0, index_js_4.parseSerializedRelease)(result.steps[i].release).compiled.bundle.releaseManifest.projections.find((p) => p.familyId === index_js_3.PROJECTION_FAMILY_IDS.surfaceManifest).requiredRuntimeCapability.minimumVersion;
    strict_1.default.deepEqual([floor(0), floor(1)], [26, 28]);
});
(0, node_test_1.default)('composed detail keeps calculated display values readable and outside edit and create inputs', async () => {
    const record = 'northstar.app:surface.item_detail';
    const { calculatedDisplayDraft, layoutCommand } = await import('../../packages/customization/src/index.js');
    const { projectionPayload } = await import('../compiler/helpers.js');
    const target = (0, index_js_4.customizationTargets)((0, index_js_2.normalizeApplicationPackage)(authored)).calculatedDisplayTargets?.find((t) => t.recordSurfaceId === record);
    strict_1.default.ok(target);
    const patch = calculatedDisplayDraft(target, {
        label: 'Margin CAD',
        operator: 'subtract',
        leftFieldId: 'northstar.app:field.item_price_cad',
        rightFieldId: 'northstar.app:field.item_standard_cost_cad',
        listSurfaceId: 'northstar.app:surface.item_list',
    });
    const applied = (0, index_js_4.applyCustomizationPatches)(authored, [patch]);
    strict_1.default.ok(applied.status === 'applied');
    const normalized = (0, index_js_2.normalizeApplicationPackage)(applied.authored);
    const layouts = (0, index_js_4.customizationTargets)(normalized).layouts;
    const detail = layouts.find(({ body }) => body.surfaceId === record);
    const section = detail.body.sections.find((s) => s.fields.some((f) => f.id === patch.field.fieldId));
    strict_1.default.ok(section, 'the calculated value has a stable detail placement');
    strict_1.default.ok(layouts
        .filter((l) => l.body.mode !== 'detail')
        .every((l) => l.body.sections.every((s) => s.fields.every((f) => f.id !== patch.field.fieldId))));
    const relabel = layoutCommand(detail, {
        action: 'rename',
        member: patch.field.fieldId,
        label: 'Margin shown',
    });
    const result = await (0, index_js_4.compileInSandbox)(surfaceCompatibilityRequest([patch, relabel]));
    strict_1.default.ok(result.status === 'compiled', JSON.stringify(result.status === 'compiled' ? null : result));
    const mixed = (0, index_js_4.parseSerializedRelease)(result.steps[1].release).compiled;
    const mixedRefs = mixed.bundle.releaseManifest.projections;
    strict_1.default.equal(mixedRefs.find((r) => r.familyId === index_js_3.PROJECTION_FAMILY_IDS.surfaceManifest)
        ?.requiredRuntimeCapability.minimumVersion, 28);
    strict_1.default.equal(mixedRefs.find((r) => r.familyId === index_js_3.PROJECTION_FAMILY_IDS.queryCatalog)
        ?.requiredRuntimeCapability.minimumVersion, 4);
    const mixedPage = projectionPayload(mixed, index_js_3.PROJECTION_FAMILY_IDS.surfaceManifest).surfaces.find((s) => s.surfaceId === record);
    const placed = mixedPage.layouts?.[0]?.body.sections
        .flatMap((s) => s.fields)
        .find((f) => f.id === patch.field.fieldId);
    strict_1.default.equal(placed?.label.text, 'Margin shown');
    strict_1.default.ok(mixedPage.composition?.fields.some((c) => c.columnId === placed?.binding && c.field === patch.field.fieldId));
});
(0, node_test_1.default)('record layout retains the file catalog and raises the Surface floor above attachments', async () => {
    const file = patch({
        kind: 'addDocumentField',
        schemaVersion: 'northstar.document-field/v1',
        entityId: 'northstar.app:entity.item',
        fieldId: 'northstar.app:field.custom_item_evidence',
        label: 'Evidence',
        type: 'files',
        maxCount: 1,
        required: false,
        allowedCategoryIds: [],
    });
    const record = 'northstar.app:surface.item_detail';
    const withFile = (0, index_js_4.applyCustomizationPatches)(authored, [file]);
    strict_1.default.ok(withFile.status === 'applied');
    const target = (0, index_js_4.customizationTargets)((0, index_js_2.normalizeApplicationPackage)(withFile.authored)).layouts?.find((t) => t.body.surfaceId === record && t.body.mode === 'detail');
    strict_1.default.ok(target);
    const { layoutCommand } = await import('../../packages/customization/src/layout-revision.js');
    const layout = layoutCommand(target, {
        action: 'rename',
        member: target.body.sections[0].id,
        label: 'Item identification',
    });
    const result = await (0, index_js_4.compileInSandbox)(surfaceCompatibilityRequest([file, layout]));
    strict_1.default.ok(result.status === 'compiled', JSON.stringify(result.status === 'compiled' ? null : result));
    const { projectionPayload } = await import('../compiler/helpers.js');
    for (const [index, expected] of [27, 28].entries()) {
        const compiled = (0, index_js_4.parseSerializedRelease)(result.steps[index].release).compiled;
        const reference = compiled.bundle.releaseManifest.projections.find((p) => p.familyId === index_js_3.PROJECTION_FAMILY_IDS.surfaceManifest);
        strict_1.default.equal(reference.requiredRuntimeCapability.minimumVersion, expected);
        const manifest = projectionPayload(compiled, index_js_3.PROJECTION_FAMILY_IDS.surfaceManifest);
        const files = projectionPayload(compiled, index_js_3.PROJECTION_FAMILY_IDS.documents);
        strict_1.default.ok(files.fields.some((f) => f.fieldId === 'northstar.app:field.custom_item_evidence'));
        strict_1.default.deepEqual(manifest.documentBindings, files.bindings);
        strict_1.default.equal(manifest.surfaces.find((s) => s.surfaceId === record)?.layouts?.[0]?.body
            .sections[0]?.label.text, index === 1 ? 'Item identification' : undefined);
    }
});
(0, node_test_1.default)('addPopupActionRevision replay accepts a compatible base move and refuses a changed operation contract', async () => {
    const entryPopup = (base) => {
        const model = (0, index_js_2.normalizeApplicationPackage)(base);
        const targets = (0, index_js_4.customizationTargets)(model);
        const option = targets.popupActions?.find((o) => o.target.kind === 'operation' && o.label === 'Place order');
        strict_1.default.ok(option, 'The purchase-order Record declares an eligible Place order Task');
        const revision = patch({
            kind: 'addPopupActionRevision',
            schemaVersion: 'v6',
            surface: option.surface,
            slot: option.slot,
            actionId: 'northstar.app:action.custom_place',
            revisionId: '342fb85d-3a18-49d8-820a-48b205338922',
            predecessor: null,
            status: 'active',
            label: { schemaVersion: 'v6', text: 'Send to vendor' },
            target: option.target,
            inputs: option.fields.map((f) => ({
                schemaVersion: 'v6',
                contractVersion: f.contractVersion,
                binding: f.id,
                source: { schemaVersion: 'v6', kind: 'userEntry' },
            })),
        });
        strict_1.default.ok(revision.kind === 'addPopupActionRevision');
        return { option, revision };
    };
    const { option, revision } = entryPopup(authored);
    const compiled = await (0, index_js_4.compileInSandbox)(sandboxRequest([revision]));
    strict_1.default.ok(compiled.status === 'compiled', JSON.stringify(compiled));
    const step = compiled.steps[0];
    const { projectionPayload } = await import('../compiler/helpers.js');
    const release = (0, index_js_4.parseSerializedRelease)(step.release);
    const { POPUP_READER } = await import('../../packages/canonical-model/src/popup-actions.js');
    const surface = release.compiled.bundle.releaseManifest.projections.find((p) => p.familyId === index_js_3.PROJECTION_FAMILY_IDS.surfaceManifest);
    // The first-party base already carries its own reader floor (REPORTS-1's
    // Invoice source binding), so a pop-up raises the floor to at least its rung.
    const surfaceFloorOf = (compiled) => compiled.bundle.releaseManifest.projections.find((p) => p.familyId === index_js_3.PROJECTION_FAMILY_IDS.surfaceManifest).requiredRuntimeCapability.minimumVersion;
    strict_1.default.equal(surface.requiredRuntimeCapability.minimumVersion, Math.max(surfaceFloorOf(tip.compiled), POPUP_READER));
    // On a base below the pop-up rung the pop-up alone sets the floor.
    const oldSource = (0, application_before_stock_count_workflow_js_1.applicationBeforeStockCountWorkflow)().authored;
    const older = await (0, index_js_4.compileInSandbox)(surfaceCompatibilityRequest([entryPopup(oldSource).revision]));
    strict_1.default.ok(older.status === 'compiled', JSON.stringify(older));
    const olderBase = (0, application_before_stock_count_workflow_js_1.applicationBeforeStockCountWorkflow)().release.application;
    strict_1.default.ok(surfaceFloorOf((0, index_js_4.parseSerializedRelease)(olderBase).compiled) < POPUP_READER);
    strict_1.default.equal(surfaceFloorOf((0, index_js_4.parseSerializedRelease)(older.steps[0].release).compiled), POPUP_READER);
    const manifest = projectionPayload(release.compiled, index_js_3.PROJECTION_FAMILY_IDS.surfaceManifest);
    const button = manifest.surfaces.find((s) => s.surfaceId === option.surface)
        .popupActions[0];
    const { popupDeclarationProblem, popupBindingsProblem } = await import('../../packages/postgres-provider/src/popup-admission.js');
    const operationCatalog = projectionPayload(release.compiled, index_js_3.PROJECTION_FAMILY_IDS.operationCatalog);
    const queryCatalog = projectionPayload(release.compiled, index_js_3.PROJECTION_FAMILY_IDS.queryCatalog);
    strict_1.default.equal(popupBindingsProblem(manifest, POPUP_READER, operationCatalog, queryCatalog), null);
    strict_1.default.match(popupBindingsProblem(manifest, POPUP_READER - 1, operationCatalog, queryCatalog) ?? '', /floor/);
    strict_1.default.match(popupBindingsProblem(manifest, POPUP_READER, { operations: [] }, queryCatalog) ?? '', /bound operation/);
    strict_1.default.match(popupDeclarationProblem(JSON.parse(new TextDecoder().decode(release.normalizedDefinitionBytes)), { surfaces: [] }, POPUP_READER) ?? '', /floor/);
    strict_1.default.deepEqual(button.task?.conditions, option.task?.conditions);
    strict_1.default.deepEqual(button.task?.steps, option.task?.steps);
    strict_1.default.equal(button.task?.description, option.task?.description);
    strict_1.default.match(step.rendered.text, /Send to vendor/u);
    strict_1.default.equal((0, index_js_4.applyCustomizationPatches)(authored, [
        revision,
        { ...revision, revisionId: 'b90ad679-317a-4866-a8e8-7c70d82a2278' },
    ]).status, 'refused');
    const moved = structuredClone(authored);
    moved.fields.find((f) => f.fieldId.endsWith('item_sku')).label = 'Stock number';
    const replay = (base) => (0, index_js_4.compileInSandbox)({
        ...sandboxRequest([revision]),
        base,
        tip: step.release,
        upgradeBaseRoot: tip.compiled.releaseRoot,
    });
    const compatible = await replay(moved);
    strict_1.default.ok(compatible.status === 'compiled', JSON.stringify(compatible));
    const recordPage = moved.surfaces.find((s) => s.surfaceId === revision.surface);
    recordPage.composition.actions.find((a) => a.actionId === option.task.actionId).inputs[0].required = true;
    strict_1.default.doesNotThrow(() => (0, index_js_2.normalizeApplicationPackage)(moved));
    const conflict = await replay(moved);
    strict_1.default.ok(conflict.status === 'rejected' && conflict.code === 'INCOMPATIBLE_TYPE', JSON.stringify(conflict));
    strict_1.default.partialDeepStrictEqual(conflict.diagnostics?.[0], {
        subject: (0, popup_actions_js_1.popupOperationId)(revision),
        expected: revision.target.contractVersion,
        code: 'INCOMPATIBLE_TYPE',
    });
});
(0, node_test_1.default)('addAddressField and addMapPlacement replay on a compatible base and identify each conflicting change', async () => {
    const entity = 'northstar.app:entity.item';
    const surfaceId = 'northstar.app:surface.item_detail';
    const fieldId = 'northstar.app:field.custom_item_delivery_site';
    const compatibility = (0, application_before_stock_count_workflow_js_1.applicationBeforeStockCountWorkflow)();
    const compatibilityTip = (0, index_js_4.parseSerializedRelease)(compatibility.release.application).compiled;
    const add = patch({
        kind: 'addAddressField',
        schemaVersion: 'v6',
        entity,
        fieldId,
        label: 'Delivery site',
        required: false,
    });
    const variant = (label, moveSection) => {
        const base = structuredClone(compatibility.authored);
        const sku = base.fields.find((f) => f.fieldId === 'northstar.app:field.item_sku');
        sku.label = label;
        const surface = base.surfaces.find((s) => s.surfaceId === surfaceId);
        const section = surface.slots.find((s) => s.slot === 'sections');
        if (moveSection)
            section.slotId = 'northstar.app:slot.item_detail_delivery_sections';
        const normalized = (0, index_js_2.normalizeApplicationPackage)(base);
        const result = (0, index_js_3.compileApplicationRelease)({
            kind: 'compilerInput',
            dependencies: [],
            limits: { ...index_js_3.DEFAULT_COMPILER_LIMITS },
            expectedActiveRelease: (0, index_js_3.expectedActiveReleaseFrom)(compatibilityTip),
            normalizedDefinitionBytes: new TextEncoder().encode((0, index_js_2.canonicalize)(normalized)),
            profile: {
                ...index_js_3.MODULE_COMPILER_PROFILE,
                languageVersion: normalized.languageVersion,
                normalizationProfileVersion: normalized.normalizationProfileVersion,
            },
        }, (0, reports_preceding_release_js_1.acknowledgementForBase)(compatibility.authored));
        strict_1.default.ok(result.status === 'compiled', JSON.stringify(result.diagnostics));
        return {
            base,
            root: result.releaseRoot,
            sectionId: [surfaceId, 'detail', section.slotId, 'details'].join('/'),
        };
    };
    const compatible = variant('Stock number', false);
    const map = patch({
        kind: 'addMapPlacement',
        schemaVersion: 'v6',
        placementId: 'northstar.app:placement.custom_delivery_map',
        surfaceId,
        sectionId: compatible.sectionId,
        fieldId,
    });
    const chain = [add, map];
    const original = await (0, index_js_4.compileInSandbox)(surfaceCompatibilityRequest(chain));
    strict_1.default.ok(original.status === 'compiled', JSON.stringify(original));
    const family = index_js_3.PROJECTION_FAMILY_IDS.surfaceManifest;
    const floors = original.steps.map(({ release }) => {
        const manifest = (0, index_js_4.parseSerializedRelease)(release).compiled.bundle.releaseManifest;
        const requirement = manifest.projections.find((p) => p.familyId === family).requiredRuntimeCapability;
        strict_1.default.equal((0, request_runtime_view_js_1.unsupportedRuntimeCapability)(family, requirement), null);
        strict_1.default.match((0, request_runtime_view_js_1.unsupportedRuntimeCapability)(family, requirement, {
            [family]: {
                capabilityId: requirement.capabilityId,
                maximumSupportedVersion: requirement.minimumVersion - 1,
            },
        }) ?? '', /requires version/u);
        return requirement.minimumVersion;
    });
    strict_1.default.deepEqual(floors, [31, 32]);
    const source = original.steps.at(-1).release;
    const replay = (next) => (0, index_js_4.compileInSandbox)({
        acknowledgement: (0, reports_preceding_release_js_1.acknowledgementForBase)(compatibility.authored),
        base: next.base,
        chain,
        tip: source,
        upgradeBaseRoot: next.root,
    });
    const moved = await replay(compatible);
    strict_1.default.ok(moved.status === 'compiled', JSON.stringify(moved));
    strict_1.default.equal(moved.steps[0]?.diff.fromManifestRoot, source.releaseRoot);
    const data = JSON.parse(Buffer.from(moved.steps[0].release.normalizedDefinitionBytesBase64, 'base64').toString());
    strict_1.default.deepEqual(data.connectorBindings.map((b) => b.fieldId), [fieldId]);
    strict_1.default.deepEqual(data.mapPlacements.map((p) => p.sectionId), [compatible.sectionId]);
    for (const [base, code, subject] of [
        [
            variant('Delivery site', false),
            'FIELD_COLLISION',
            'northstar.app:field.item_sku',
        ],
        [variant('Stock number', true), 'RETIRED_TARGET', compatible.sectionId],
    ]) {
        const rejected = await replay(base);
        strict_1.default.ok(rejected.status === 'rejected', JSON.stringify(rejected));
        strict_1.default.equal(rejected.code, code);
        strict_1.default.equal(rejected.replayDiagnostics?.findings[0]?.subject, subject);
        strict_1.default.partialDeepStrictEqual(rejected.diagnostics?.[0], {
            firstPartyBase: base.root,
            code,
            subject,
        });
    }
});
(0, node_test_1.default)('Board revisions bind the tenant and purchase-order machines, cap facts, and preserve a boardless release', async () => {
    const { defaultBoardChoices, draftBoardRevision } = await import('../../packages/customization/src/board-revision.js');
    const { BOARD_READER } = await import('../../packages/canonical-model/src/board.js');
    const tenant = patch({
        kind: 'changeSet',
        patches: [
            {
                kind: 'addRecordType',
                label: 'Opportunity',
                fields: [
                    { label: 'Name', type: 'text', required: true },
                    { label: 'Contact', type: 'text' },
                    { label: 'Channel', type: 'text' },
                    { label: 'Reference', type: 'text' },
                    { label: 'Territory', type: 'text' },
                ],
            },
            {
                kind: 'declareLifecycle',
                entity: 'northstar.app:entity.custom_opportunity',
                initial: 'Open',
                states: [{ label: 'Open' }, { label: 'Won', role: 'success' }],
                transitions: [{ from: 'Open', to: 'Won', label: 'Mark won' }],
            },
        ],
    });
    const before = (0, index_js_4.applyCustomizationPatches)(authored, [tenant]);
    strict_1.default.ok(before.status === 'applied');
    const def = (0, index_js_2.normalizeApplicationPackage)(before.authored);
    const targets = (0, index_js_4.customizationTargets)(def).boards ?? [];
    const po = targets.find((t) => t.frame.listSurfaceId === 'northstar.app:surface.purchase_order_list');
    const opportunity = targets.find((t) => t.frame.entityId === 'northstar.app:entity.custom_opportunity');
    strict_1.default.ok(po && opportunity, 'both first-party and tenant record types offer Board');
    strict_1.default.deepEqual(po.moves.map((m) => m.operationId), [
        'northstar.app:operation.purchase_order_draft_cancel',
        'northstar.app:operation.purchase_order_release',
    ]);
    strict_1.default.deepEqual(opportunity.moves.map((m) => m.label), ['Mark won']);
    for (const t of [po, opportunity]) {
        strict_1.default.equal(t.frame.grouping.version, 2);
        strict_1.default.equal(t.frame.grouping.kind, 'lifecycleState');
        strict_1.default.ok(t.defaultFacts.length <= 3);
    }
    const boards = [po, opportunity].map((t) => draftBoardRevision(t, t.listLabel + ' board', defaultBoardChoices(t)));
    const built = (0, index_js_4.applyCustomizationPatches)(authored, [tenant, ...boards]);
    strict_1.default.ok(built.status === 'applied', JSON.stringify(built.status === 'applied' ? null : built));
    const after = (0, index_js_2.normalizeApplicationPackage)(built.authored);
    for (const list of [po, opportunity]) {
        strict_1.default.equal((0, index_js_2.canonicalize)(after.surfaces.find((s) => s.surfaceId === list.frame.listSurfaceId)), (0, index_js_2.canonicalize)(def.surfaces.find((s) => s.surfaceId === list.frame.listSurfaceId)));
    }
    const compiled = await (0, index_js_4.compileInSandbox)({
        ...surfaceCompatibilityRequest([tenant, ...boards]),
        startAt: 2,
    });
    strict_1.default.ok(compiled.status === 'compiled', JSON.stringify(compiled.status === 'compiled' ? null : compiled));
    const release = (0, index_js_4.parseSerializedRelease)(compiled.steps[0].release);
    const { projectionPayload } = await import('../compiler/helpers.js');
    const { boardDeclarationProblem, boardBindingsProblem } = await import('../../packages/postgres-provider/src/board-admission.js');
    const manifest = projectionPayload(release.compiled, index_js_3.PROJECTION_FAMILY_IDS.surfaceManifest);
    const operations = projectionPayload(release.compiled, index_js_3.PROJECTION_FAMILY_IDS.operationCatalog);
    const queries = projectionPayload(release.compiled, index_js_3.PROJECTION_FAMILY_IDS.queryCatalog);
    strict_1.default.equal(boardDeclarationProblem(after, manifest, BOARD_READER), null);
    strict_1.default.equal(boardBindingsProblem(manifest, BOARD_READER, operations, queries), null);
    strict_1.default.match(boardDeclarationProblem(after, manifest, BOARD_READER - 1) ?? '', /Board declarations/u);
    const forged = structuredClone(manifest);
    forged.surfaces.find((s) => s.surfaceId === boards[0].surfaceId).board.body.grouping.moves[0].operationId =
        'northstar.app:operation.purchase_order_cancel';
    strict_1.default.match(boardBindingsProblem(forged, BOARD_READER, operations, queries) ?? '', /Board/u);
    const surface = release.compiled.bundle.releaseManifest.projections.find((p) => p.familyId === index_js_3.PROJECTION_FAMILY_IDS.surfaceManifest);
    strict_1.default.equal(surface.requiredRuntimeCapability.minimumVersion, BOARD_READER);
    strict_1.default.match((0, request_runtime_view_js_1.unsupportedRuntimeCapability)(surface.familyId, surface.requiredRuntimeCapability, {
        [surface.familyId]: {
            capabilityId: surface.requiredRuntimeCapability.capabilityId,
            maximumSupportedVersion: BOARD_READER - 1,
        },
    }) ?? '', /requires version/u);
    strict_1.default.equal((0, index_js_2.canonicalize)((0, index_js_2.normalizeApplicationPackage)(authored)), new TextDecoder().decode(tip.normalizedDefinitionBytes));
});
// ---- LIST-FILTERS-1: a saved view filters by "mine" through a worker link, or by a choice or status ----
const JOB = 'northstar.app:entity.custom_job';
const jobSetup = [
    patch({
        kind: 'changeSet',
        patches: [
            {
                kind: 'addRecordType',
                label: 'Site',
                companyOwnership: 'tenantShared',
                fields: [{ label: 'Name', type: 'text', required: true }],
            },
            {
                kind: 'addRecordType',
                label: 'Job',
                companyOwnership: 'tenantShared',
                fields: [
                    { label: 'Name', type: 'text', required: true },
                    { label: 'Kind', type: 'choice', options: ['Rush', 'Normal'] },
                ],
            },
            {
                kind: 'addLink',
                entity: JOB,
                label: 'Technician',
                target: 'northstar.app:entity.party',
                required: false,
            },
            {
                kind: 'addLink',
                entity: JOB,
                label: 'Driver',
                target: 'northstar.app:entity.party',
                required: false,
            },
            {
                kind: 'addLink',
                entity: JOB,
                label: 'Site',
                target: 'northstar.app:entity.custom_site',
                required: false,
            },
            {
                kind: 'declareLifecycle',
                entity: JOB,
                initial: 'Booked',
                states: ['Booked', 'Out', 'Back'].map((label) => ({ label })),
                transitions: [
                    { label: 'Send out', from: 'Booked', to: 'Out' },
                    { label: 'Return', from: 'Out', to: 'Back' },
                ],
            },
        ],
    }),
];
const jobView = (label, filters, surface = 'northstar.app:surface.custom_job_list') => {
    const target = (0, index_js_4.customizationTargets)((0, index_js_4.applyCustomizationPatches)(authored, jobSetup).authored).lists.find((list) => list.surfaceId === surface);
    return {
        kind: 'saveListView',
        surface,
        label,
        columns: target.savedView.columns.map((column) => column.columnId),
        sort: [],
        filters,
    };
};
const jobApply = (extra) => (0, index_js_4.applyCustomizationPatches)(authored, [
    ...jobSetup,
    ...extra.map((input) => patch(input)),
]);
const jobRefusal = (filters) => {
    const result = jobApply([jobView('Probe', filters)]);
    if (result.status !== 'refused')
        strict_1.default.fail(`C4: a view was saved that no list can honour: ${JSON.stringify(filters)}`);
    return result.status === 'refused' ? `${result.code}: ${result.message}` : '';
};
const JOB_STATUS = 'northstar.app:derived_state_field.machine.custom_job';
(0, node_test_1.default)('LIST-FILTERS-1: Customize offers the worker links, the choices and the status of a list, and never a reserved ID', () => {
    const applied = (0, index_js_4.applyCustomizationPatches)(authored, jobSetup);
    strict_1.default.equal(applied.status, 'applied', JSON.stringify(applied));
    const targets = (0, index_js_4.customizationTargets)(applied.authored);
    const view = targets.lists.find((list) => list.surfaceId === 'northstar.app:surface.custom_job_list').savedView;
    // P1: any link to the worker entity is offered; the Site link is not.
    strict_1.default.deepEqual(view.mine?.map((link) => link.label).sort(), [
        'Driver',
        'Technician',
    ]);
    strict_1.default.deepEqual(view.choices?.map((choice) => [choice.label, choice.status]).sort(), [
        ['Kind', false],
        ['Status', true],
    ]);
    strict_1.default.ok(!JSON.stringify(view).includes('current_linked_record'));
});
(0, node_test_1.default)('LIST-FILTERS-1: the patch takes a value or "mine", and says each refusal in plain words', () => {
    // The old shape parses unchanged, the new one parses, an unknown key does not.
    const base = jobView('Shape', []);
    for (const filters of [
        [{ field: 'northstar.app:field.custom_job_kind', value: 'y' }],
        [{ field: 'northstar.app:field.custom_job_kind', viewer: 'linkedRecord' }],
    ])
        strict_1.default.equal((0, index_js_4.parseCustomizationPatch)({ ...base, filters }).status, 'parsed');
    for (const filters of [
        [{ field: 'northstar.app:field.custom_job_kind', viewer: 'currentUser' }],
        [
            {
                field: 'northstar.app:field.custom_job_kind',
                viewer: 'linkedRecord',
                value: 'a',
            },
        ],
        [{ field: 'northstar.app:field.custom_job_kind' }],
    ])
        strict_1.default.notEqual((0, index_js_4.parseCustomizationPatch)({ ...base, filters }).status, 'parsed');
    const link = (name) => `northstar.app:relation.custom_job_${name}`;
    const kind = 'northstar.app:field.custom_job_kind';
    const name = 'northstar.app:field.custom_job_name';
    const mine = (field) => ({ field, viewer: 'linkedRecord' });
    // P1: a link to anything but the workers is refused by name.
    strict_1.default.equal(jobRefusal([mine(link('site'))]), "CUSTOMIZE_LIST_VIEW_INVALID: Only a link to your workers can mean 'mine'. Site is not one.");
    // "Mine" on a choice is not a link to a worker.
    strict_1.default.equal(jobRefusal([mine(kind)]), "CUSTOMIZE_LIST_VIEW_INVALID: 'Mine' needs a link to a worker. Add one first, then choose it here.");
    // A literal on a link, a text field: nothing else yet.
    for (const field of [link('technician'), name])
        strict_1.default.equal(jobRefusal([{ field, value: 'x' }]), "CUSTOMIZE_LIST_VIEW_INVALID: A view can filter on a choice or on status, or on 'mine' through a worker link. Nothing else yet.");
    // W3, C8: the apply-level sentence for a value the field does not have.
    strict_1.default.equal(jobRefusal([{ field: JOB_STATUS, value: 'Lost' }]), "CUSTOMIZE_LIST_VIEW_INVALID: 'Lost' is not a status of Job. Choose one of: Booked, Out, Back.", 'C8: the apply status sentence');
    strict_1.default.equal(jobRefusal([{ field: kind, value: 'Slow' }]), "CUSTOMIZE_LIST_VIEW_INVALID: 'Slow' is not an option of Kind of Job. Choose one of: Rush, Normal.");
    // W6: the reserved ID is never accepted as a value.
    strict_1.default.equal(jobRefusal([
        {
            field: link('technician'),
            value: 'northstar.runtime:field.current_linked_record',
        },
    ]), "CUSTOMIZE_LIST_VIEW_INVALID: Say 'mine' by choosing a worker link, not with a reserved value.");
    // W1: two "mine" entries are AND-ed, so a view takes one.
    strict_1.default.equal(jobRefusal([mine(link('technician')), mine(link('driver'))]), "CUSTOMIZE_LIST_VIEW_INVALID: Choose one 'mine' filter for a view.");
    strict_1.default.equal(jobRefusal([
        { field: kind, value: 'Rush' },
        { field: kind, value: 'Normal' },
    ]), 'CUSTOMIZE_LIST_VIEW_INVALID: Choose each filter field once, up to three.');
    strict_1.default.match(jobRefusal([{ field: 'northstar.app:field.item_name', value: 'x' }]), /has no column for that field\./u);
});
(0, node_test_1.default)('LIST-FILTERS-1: "My jobs" and "On rent" save, compile at the list-filter reader, and read in plain words', async () => {
    const mineView = jobView('My jobs', [
        {
            field: 'northstar.app:relation.custom_job_technician',
            viewer: 'linkedRecord',
        },
    ]);
    const statusView = jobView('Out now', [{ field: JOB_STATUS, value: 'Out' }]);
    const kindView = jobView('Rush', [
        {
            field: 'northstar.app:field.custom_job_kind',
            value: 'northstar.app:option.custom_job_kind_rush',
        },
    ]);
    for (const view of [mineView, statusView, kindView]) {
        const result = jobApply([view]);
        strict_1.default.equal(result.status, 'applied', JSON.stringify(result));
    }
    // The label of a status is accepted as well as its ID, and is stored as the ID.
    const byLabel = jobApply([statusView]);
    const stored = JSON.stringify(byLabel.authored);
    strict_1.default.ok(stored.includes('"value":"northstar.app:state.custom_job_out"'));
    strict_1.default.ok(!stored.includes('"value":"Out"'));
    // Rung 94 is judged from the saved view alone; a release without one keeps its floor.
    const floorOf = async (views) => {
        const compiled = await (0, index_js_4.compileInSandbox)(
        // LOT-SERIAL-2 raised the shipped pages' own floor above this rung.
        {
            ...sandboxRequest([...jobSetup, ...views.map((v) => patch(v))]),
            base: (0, without_line_numbers_js_1.withoutNumberInputs)(authored),
        });
        strict_1.default.equal(compiled.status, 'compiled', JSON.stringify(compiled).slice(0, 1500));
        if (compiled.status !== 'compiled')
            throw new Error('not compiled');
        const last = compiled.steps.at(-1);
        const { projections } = (0, index_js_4.parseSerializedRelease)(last.release).compiled.bundle
            .releaseManifest;
        return {
            floor: projections.find((projection) => projection.familyId === index_js_3.PROJECTION_FAMILY_IDS.surfaceManifest).requiredRuntimeCapability.minimumVersion,
            text: last.rendered.text,
        };
    };
    const without = await floorOf([]);
    strict_1.default.ok(without.floor < index_js_2.LIST_FILTER_SURFACE_READER, 'C6: a release without the feature moved its floor');
    const mine = await floorOf([mineView]);
    strict_1.default.equal(mine.floor, index_js_2.LIST_FILTER_SURFACE_READER, 'C7: a viewer-bound link must lift the reader to 94');
    strict_1.default.match(mine.text, /Filter: Technician is the person looking \(the signed-in person's linked record\)\./u);
    const status = await floorOf([statusView]);
    strict_1.default.equal(status.floor, index_js_2.LIST_FILTER_SURFACE_READER, 'W2: a pin the list declares no filter for must lift the reader to 94');
    // P5: words, never identifiers.
    strict_1.default.match(status.text, /Filter: Status is Out\./u);
    strict_1.default.doesNotMatch(status.text, /derived_state_field|:state\./u);
    const kind = await floorOf([kindView]);
    strict_1.default.match(kind.text, /Filter: Kind is Rush\./u);
});
(0, node_test_1.default)("LIST-FILTERS-1: the canonical rule refuses what apply would also refuse, and counts a view's pins with the list filters (P2)", () => {
    const choice = (label, options) => ({
        label,
        type: 'choice',
        options,
    });
    const setup = patch({
        kind: 'changeSet',
        patches: [
            {
                kind: 'addRecordType',
                label: 'Task',
                companyOwnership: 'tenantShared',
                fields: [
                    { label: 'Name', type: 'text', required: true },
                    choice('Kind', ['A', 'B']),
                    choice('Size', ['S', 'L']),
                    choice('Zone', ['North', 'South']),
                    choice('Rank', ['High', 'Low']),
                ],
            },
            {
                kind: 'addLink',
                entity: 'northstar.app:entity.custom_task',
                label: 'Technician',
                target: 'northstar.app:entity.party',
                required: false,
            },
            {
                kind: 'addLink',
                entity: 'northstar.app:entity.custom_task',
                label: 'Site',
                target: 'northstar.app:entity.party',
                required: false,
            },
            {
                kind: 'declareLifecycle',
                entity: 'northstar.app:entity.custom_task',
                initial: 'Open',
                states: ['Open', 'Done'].map((label) => ({ label })),
                transitions: [{ label: 'Finish', from: 'Open', to: 'Done' }],
            },
        ],
    });
    const surface = 'northstar.app:surface.custom_task_list';
    const applied = (0, index_js_4.applyCustomizationPatches)(authored, [setup]);
    strict_1.default.equal(applied.status, 'applied');
    const columns = (0, index_js_4.customizationTargets)(applied.authored)
        .lists.find((list) => list.surfaceId === surface)
        .savedView.columns.map((column) => column.columnId);
    const view = (label, filters) => patch({ kind: 'saveListView', surface, label, columns, sort: [], filters });
    const field = (name) => `northstar.app:field.custom_task_${name}`;
    const technician = 'northstar.app:relation.custom_task_technician';
    const normalized = (patches, mutate) => {
        const result = (0, index_js_4.applyCustomizationPatches)(authored, [setup, ...patches]);
        strict_1.default.equal(result.status, 'applied', JSON.stringify(result));
        const copy = structuredClone(result.authored);
        mutate?.(copy.surfaces.find((s) => s.surfaceId === surface).list, copy);
        return () => (0, index_js_2.normalizeApplicationPackage)(copy);
    };
    const declare = (specs) => (list) => {
        list.filters = specs.map(([fieldId, value, label], index) => ({
            filterId: `northstar.app:list_filter.custom_task_f${String(index)}`,
            field: fieldId,
            label,
            orderKey: (index + 1) * 10,
            options: [{ value, label }],
        }));
    };
    const mine = view('Mine', [{ field: technician, viewer: 'linkedRecord' }]);
    strict_1.default.doesNotThrow(normalized([mine]));
    // C4, at the canonical layer: a viewer-bound link must run to the worker entity.
    strict_1.default.throws(normalized([mine], (_list, whole) => {
        whole.relations.find((relation) => relation.relationId === technician).targetEntity.targetId = 'northstar.app:entity.custom_task';
    }), index_js_2.CanonicalModelError);
    // The current-user operand cannot read a link.
    strict_1.default.throws(normalized([mine], (list) => {
        for (const v of list.views)
            for (const f of v.filters)
                if (f.value === index_js_1.CONTEXT_OPERAND_IDS.currentRecord)
                    f.value = index_js_1.CONTEXT_OPERAND_IDS.currentUser;
    }), index_js_2.CanonicalModelError);
    // The link must be a column of the list (the reader floor is judged from it).
    strict_1.default.throws(normalized([mine], (list) => {
        list.columns = list.columns.filter((column) => column.field !== technician);
    }), index_js_2.CanonicalModelError);
    // P2: three declared filters plus two pins the list does not declare is five
    // exact filters in one request, which the gateway refuses.
    const pins = view('Pins', [
        {
            field: field('zone'),
            value: 'northstar.app:option.custom_task_zone_north',
        },
        {
            field: field('rank'),
            value: 'northstar.app:option.custom_task_rank_high',
        },
    ]);
    const kindA = [
        field('kind'),
        'northstar.app:option.custom_task_kind_a',
        'A',
    ];
    const sizeS = [
        field('size'),
        'northstar.app:option.custom_task_size_s',
        'S',
    ];
    const statusOpen = [
        'northstar.app:derived_state_field.machine.custom_task',
        'northstar.app:state.custom_task_open',
        'Open',
    ];
    strict_1.default.doesNotThrow(normalized([pins], declare([kindA, sizeS])));
    strict_1.default.throws(normalized([pins], declare([kindA, sizeS, statusOpen])), index_js_2.CanonicalModelError);
});
(0, node_test_1.default)('LIST-FILTERS-1: the live (normalized) release offers each choice once, a link a view reads as mine cannot be hidden (W4), and the drafter is told "mine" is not a permission (W5)', () => {
    const applied = (0, index_js_4.applyCustomizationPatches)(authored, jobSetup);
    strict_1.default.equal(applied.status, 'applied');
    const live = (0, index_js_2.normalizeApplicationPackage)(applied.authored);
    const targets = (0, index_js_4.customizationTargets)(live);
    const view = targets.lists.find((list) => list.surfaceId === 'northstar.app:surface.custom_job_list').savedView;
    strict_1.default.deepEqual(view.choices?.map((choice) => choice.label).sort(), [
        'Kind',
        'Status',
    ]);
    strict_1.default.equal(view.mine?.length, 2);
    // A field the list declares a filter for is offered once, as that filter (the
    // saved-view form posts one value per field).
    const location = (0, index_js_4.customizationTargets)((0, index_js_2.normalizeApplicationPackage)(authored)).lists.find((list) => list.surfaceId.endsWith(':surface.location_list')).savedView;
    strict_1.default.ok(location.filters.some((f) => f.field.endsWith('location_type')));
    strict_1.default.ok(!location.choices?.some((choice) => choice.field.endsWith('location_type')));
    // W4: hiding the link column behind a saved "mine" view is refused.
    const technician = 'northstar.app:relation.custom_job_technician';
    const hide = (0, index_js_4.applyCustomizationPatches)(authored, [
        ...jobSetup,
        patch({
            ...jobView('My jobs', [{ field: technician, viewer: 'linkedRecord' }]),
            // The view omits the Technician column, so the older "keep the columns
            // used by" guard does not apply; only the link-column guard can refuse.
            columns: view.columns
                .filter((column) => column.label !== 'Technician')
                .map((column) => column.columnId),
        }),
        patch({
            kind: 'arrangeLayout',
            surface: 'northstar.app:surface.custom_job_list',
            hide: [technician],
        }),
    ]);
    strict_1.default.equal(hide.status === 'refused' ? hide.message : JSON.stringify(hide), 'Keep the link column used by the "My jobs" view.', 'W4: hiding a link column behind a "mine" view must say so');
    // W5: the drafter sees the mine link and the rule that a view is no permission.
    const prompt = (0, ai_draft_js_1.draftingSystemPrompt)(targets);
    strict_1.default.match(prompt, /Mine link northstar\.app:relation\.custom_job_technician "Technician"/u);
    strict_1.default.match(ai_draft_kinds_js_1.DRAFTER_KINDS.saveListView.guidance, /it is not a permission[\s\S]*only their own records[\s\S]*cannot restrict who may open the list[\s\S]*addLink to People first/u);
});
(0, node_test_1.default)('LIST-FILTERS-1: a standard view bound to a link lifts the reader floor like a saved one', () => {
    const columns = [
        { field: 'f:status' },
        { field: 'r:technician', relation: true },
    ];
    const list = (view) => ({
        columns,
        filters: [],
        views: [view],
    });
    const bound = {
        field: 'r:technician',
        value: index_js_1.CONTEXT_OPERAND_IDS.currentRecord,
    };
    // No layout: the view is a standard tab, not a saved one.
    strict_1.default.equal((0, index_js_2.listNeedsListFilterReader)(list({ filters: [bound] })), true, 'C11: a standard link view must lift the reader to the list-filter rung');
    strict_1.default.equal((0, index_js_2.listNeedsListFilterReader)(list({ filters: [bound], layout: {} })), true);
    // A standard undeclared pin is allowed by older readers; it does not lift.
    strict_1.default.equal((0, index_js_2.listNeedsListFilterReader)(list({ filters: [{ field: 'f:status', value: 'x' }] })), false);
    strict_1.default.ok(index_js_2.LIST_FILTER_SURFACE_READER > 0);
});
(0, node_test_1.default)('signed-in line plans compile together and count only open supply and demand', async () => {
    const { itemFlowsOf } = await import('../../packages/canonical-model/src/item-flow.js');
    const names = [
        ['supply', 'Inbound requests', 'Material', 'Expected units'],
        ['demand', 'Outbound requests', 'Product', 'Requested units'],
    ];
    const chain = [];
    let base = authored;
    for (const [direction, label, item, quantity] of names) {
        const input = {
            linesLabel: 'Entries',
            valueLabel: quantity,
            reference: { label: item, target: 'northstar.app:entity.item' },
            stock: direction,
        };
        const draft = (0, index_js_4.draftLinkedDocument)(base, 'northstar.app:entity.location', label, 'number', input);
        strict_1.default.ok(draft, 'no proposal for ' + direction);
        const saved = (0, index_js_4.preparePatchForRecording)(patch(draft));
        strict_1.default.ok(saved.kind === 'changeSet');
        const [header, link, lines, ref, lifecycle, flow] = saved.patches;
        strict_1.default.ok(lifecycle?.kind === 'declareLifecycle' &&
            flow?.kind === 'declareItemFlow');
        strict_1.default.equal(saved.patches.length, 6, 'a stock plan must not take stock');
        strict_1.default.equal(flow.direction, direction, 'supply and demand were swapped');
        strict_1.default.ok((0, index_js_4.matchesLinkedDocument)(base, saved), 'a stock plan could not be replayed');
        const local = direction === 'supply'
            ? 'custom_inbound_requests'
            : 'custom_outbound_requests';
        const line = local + '_lines';
        const open = 'northstar.app:state.' + local + '_open';
        strict_1.default.deepEqual(flow.states, [open], 'a stock plan counted the wrong state');
        strict_1.default.equal(flow.quantity, 'northstar.app:field.' +
            line +
            '_' +
            (direction === 'supply' ? 'expected_units' : 'requested_units'), 'a stock plan did not use the named quantity');
        strict_1.default.equal(flow.item, 'northstar.app:relation.' + line + '_' + item.toLowerCase());
        for (const changed of [
            { states: ['northstar.app:state.' + local + '_draft'] },
            { quantity: 'northstar.app:field.' + line + '_line_number' },
            { settled: { kind: 'field', field: flow.quantity } },
        ])
            strict_1.default.equal((0, index_js_4.matchesLinkedDocument)(base, {
                ...saved,
                patches: [
                    header,
                    link,
                    lines,
                    ref,
                    lifecycle,
                    { ...flow, ...changed },
                ],
            }), false, 'a changed stock plan reached staff review');
        const applied = (0, index_js_4.applyCustomizationPatches)(base, [saved], undefined, true);
        strict_1.default.equal(applied.status, 'applied', JSON.stringify(applied.status === 'applied' ? null : applied));
        const observed = itemFlowsOf(applied.authored).find((f) => f.direction === direction);
        strict_1.default.equal(observed?.itemRelationId, flow.item);
        strict_1.default.equal(observed?.quantityFieldId, flow.quantity);
        strict_1.default.deepEqual(observed?.states, [open]);
        base = applied.authored;
        chain.push(saved);
    }
    strict_1.default.equal(itemFlowsOf(base).length, 2, 'adding the other direction replaced the first flow');
    const release = await (0, index_js_4.compileInSandbox)(sandboxRequest(chain));
    strict_1.default.equal(release.status, 'compiled', JSON.stringify(release.status === 'compiled' ? null : release).slice(0, 1300));
});
(0, node_test_1.default)('a signed-in document keeps a second required header link apart from its stock lines', async () => {
    const target = 'northstar.app:entity.location';
    const headerReference = {
        target: 'northstar.app:entity.party',
        label: 'Partner',
    };
    const reference = { target: 'northstar.app:entity.item', label: 'Material' };
    const details = {
        linesLabel: 'Entries',
        valueLabel: 'Units',
        headerReference,
    };
    const entity = 'northstar.app:entity.custom_request';
    const make = (options) => (0, index_js_4.draftLinkedDocument)(authored, target, 'Request', 'number', options);
    const first = patch(make(details));
    strict_1.default.ok(first.kind === 'changeSet');
    const expected = {
        kind: 'addLink',
        entity,
        required: true,
        ...headerReference,
    };
    strict_1.default.deepEqual(first.patches[3], expected, 'missing required partner on the document');
    strict_1.default.ok((0, index_js_4.matchesLinkedDocument)(authored, (0, index_js_4.preparePatchForRecording)(first)), 'cannot replay a header link without a line link');
    for (const stock of [true, 'withCost', 'supply', 'demand']) {
        const saved = (0, index_js_4.preparePatchForRecording)(patch(make({ ...details, reference, stock })));
        strict_1.default.ok(saved.kind === 'changeSet');
        strict_1.default.deepEqual(saved.patches[3], expected);
        strict_1.default.deepEqual(saved.patches[4], {
            kind: 'addLink',
            entity: entity + '_lines',
            required: true,
            ...reference,
        });
        strict_1.default.ok((0, index_js_4.matchesLinkedDocument)(authored, saved), 'cannot replay the header and line links together');
        for (const change of [
            { required: false },
            { entity: entity + '_lines' },
            { target: entity },
        ]) {
            strict_1.default.equal((0, index_js_4.matchesLinkedDocument)(authored, {
                ...saved,
                patches: saved.patches.map((p, i) => i === 3 ? { ...p, ...change } : p),
            }), false, 'changed header link reached review');
        }
        if (stock === 'supply') {
            const built = await (0, index_js_4.compileInSandbox)(sandboxRequest([saved]));
            strict_1.default.equal(built.status, 'compiled', JSON.stringify(built.status === 'compiled' ? null : built).slice(0, 1300));
        }
    }
    for (const invalid of [
        { target: entity, label: 'Other' },
        { ...headerReference, label: ' ' },
        { ...headerReference, required: false },
    ])
        strict_1.default.equal(make({ ...details, headerReference: invalid }), null, 'accepted an invalid second header link');
    strict_1.default.equal(make({
        ...details,
        reference,
        stock: true,
        headerReference: { target, label: 'Second depot' },
    }), null, 'ambiguous stock location reached review');
});
(0, node_test_1.default)('an additional header link cannot silently become the stock location', () => {
    const surfaces = authored.surfaces;
    const partyBuilder = {
        ...authored,
        surfaces: [
            ...surfaces,
            ...['location_detail', 'location_detail_preview'].map((id) => {
                const original = surfaces.find((s) => s.surfaceId === 'northstar.app:surface.' + id);
                return {
                    ...original,
                    surfaceId: 'northstar.app:surface.partner_' + id,
                    dataSource: {
                        ...original.dataSource,
                        targetId: 'northstar.app:query.party_get',
                    },
                    module: {
                        ...original.module,
                        targetId: 'northstar.app:module.party',
                    },
                };
            }),
        ],
    };
    const make = (stock) => (0, index_js_4.draftLinkedDocument)(partyBuilder, 'northstar.app:entity.party', 'Request', 'number', {
        linesLabel: 'Entries',
        valueLabel: 'Units',
        headerReference: {
            target: 'northstar.app:entity.location',
            label: 'Warehouse',
        },
        reference: { target: 'northstar.app:entity.item', label: 'Material' },
        ...(stock && { stock }),
    });
    strict_1.default.ok(make(), 'expected a linked document for this parent');
    for (const method of [true, 'withCost'])
        strict_1.default.equal(make(method), null, 'an extra Location replaced the reviewed parent');
});
(0, node_test_1.default)('signed-in money columns share one required document currency and preserve the exact amount roles', async () => {
    const document = {
        linesLabel: 'Entries',
        valueLabel: 'Units',
        columns: [
            { label: 'Charge', format: 'money' },
            { label: 'Discount', format: 'money' },
            { label: 'Factor', format: 'exactDecimal' },
        ],
        headerReference: { label: 'Account', target: 'northstar.app:entity.party' },
        reference: { label: 'Material', target: 'northstar.app:entity.item' },
        stock: 'demand',
    };
    const draft = (0, index_js_4.draftLinkedDocument)(authored, 'northstar.app:entity.location', 'Estimate', 'number', document);
    strict_1.default.ok(draft, 'missing the signed-in money choice');
    const saved = (0, index_js_4.preparePatchForRecording)(patch(draft));
    strict_1.default.ok(saved.kind === 'changeSet');
    const [header, link, lines, ...rest] = saved.patches;
    strict_1.default.ok(header?.kind === 'addRecordType' && lines?.kind === 'addLineTable');
    strict_1.default.deepEqual(header.fields.filter((field) => field.type === 'currency'), [{ label: 'Currency', type: 'currency', required: true }], 'every amount needs the same required header currency');
    strict_1.default.ok((0, index_js_4.matchesLinkedDocument)(authored, saved), 'amount proposal did not replay');
    const fields = lines.fields.map((field) => field.type === 'money'
        ? { ...field, currency: { kind: 'fixed', code: 'CAD' } }
        : field);
    strict_1.default.equal((0, index_js_4.matchesLinkedDocument)(authored, {
        ...saved,
        patches: [header, link, { ...lines, fields }, ...rest],
    }), false, 'accepted a fixed currency substitution');
    strict_1.default.equal((0, index_js_4.matchesLinkedDocument)(authored, {
        ...saved,
        patches: [
            { ...header, fields: header.fields.slice(0, 1) },
            link,
            lines,
            ...rest,
        ],
    }), false, 'accepted a missing currency');
    const applied = (0, index_js_4.applyCustomizationPatches)(authored, [saved], undefined, true);
    strict_1.default.equal(applied.status, 'applied', JSON.stringify(applied.status === 'applied' ? null : applied).slice(0, 650));
    const entities = applied.authored.entities;
    const amounts = entities.find((e) => e.entityId === 'northstar.app:entity.custom_estimate_lines')?.reportSource?.amounts;
    strict_1.default.deepEqual(amounts, ['charge', 'discount'].map((role) => ({
        fieldId: 'northstar.app:field.custom_estimate_lines_' + role,
        currency: {
            kind: 'stored',
            fieldId: 'northstar.app:field.custom_estimate_currency',
            via: ['northstar.app:relation.custom_estimate_lines_parent'],
            codes: ['CAD', 'USD', 'EUR'],
        },
    })), 'the amount roles did not bind the shared currency');
    // Feed the signed-in source to the same chooser used to wire a billing action.
    const { docgenBillTypes } = await import('../helpers/docgen-fixture.js');
    const { draftLineBilling, lineBillingKey } = await import('../../packages/customization/src/document-generation-draft.js');
    const invoice = patch({
        kind: 'changeSet',
        patches: docgenBillTypes()
            .patches.slice(1, 6)
            .map((member) => member.kind === 'addLink'
            ? { ...member, target: document.headerReference.target }
            : member),
    });
    const ready = (0, index_js_4.applyCustomizationPatches)(authored, [saved, invoice], undefined, true);
    strict_1.default.equal(ready.status, 'applied', JSON.stringify(ready.status === 'applied' ? null : ready).slice(0, 850));
    const choices = ((0, index_js_4.customizationTargets)((0, index_js_2.normalizeApplicationPackage)(ready.authored))
        .lineBilling ?? []).filter((choice) => choice.source === 'northstar.app:entity.custom_estimate');
    strict_1.default.deepEqual(choices.map((choice) => choice.amount).sort(), [
        'northstar.app:field.custom_estimate_lines_charge',
        'northstar.app:field.custom_estimate_lines_discount',
    ], 'billing must offer only the declared money columns');
    const charge = choices.find((choice) => choice.amount.endsWith('_charge'));
    strict_1.default.equal(charge.customer, 'northstar.app:relation.custom_estimate_account');
    strict_1.default.deepEqual(charge.currency, {
        fieldId: 'northstar.app:field.custom_estimate_currency',
    });
    const { member } = draftLineBilling(choices, lineBillingKey(charge), 'Bill charges');
    const compiled = await (0, index_js_4.compileInSandbox)(sandboxRequest([saved, invoice, (0, index_js_4.preparePatchForRecording)(patch(member))]));
    strict_1.default.equal(compiled.status, 'compiled', JSON.stringify(compiled.status === 'compiled' ? null : compiled).slice(0, 1200));
    const { projectionPayload } = await import('../compiler/helpers.js');
    const final = (0, index_js_4.parseSerializedRelease)(compiled.steps.at(-1).release);
    const manifest = projectionPayload(final.compiled, index_js_3.PROJECTION_FAMILY_IDS.surfaceManifest);
    const bills = manifest.documentGenerations.filter((entry) => entry.target.kind === 'bill' &&
        entry.target.documentEntityId === 'northstar.app:entity.custom_invoice');
    strict_1.default.equal(bills.length, 1, 'expected one compiled billing action');
    const action = bills[0].target;
    strict_1.default.ok(action.kind === 'bill' && action.lines.kind === 'relation');
    strict_1.default.equal(action.counterpartyRelationId, charge.customer);
    strict_1.default.deepEqual(action.currency, charge.currency);
    strict_1.default.equal(action.lines.amountFieldId, charge.amount, 'charge was replaced in the compiled billing action');
});
(0, node_test_1.default)('a demand plan can add a separately confirmed stock action on exactly its own lines', () => {
    const make = (stock, progressLabel) => (0, index_js_4.draftLinkedDocument)(authored, 'northstar.app:entity.location', 'Orders', 'exactDecimal', {
        linesLabel: 'Entries',
        valueLabel: 'Requested',
        reference: { label: 'Goods', target: 'northstar.app:entity.item' },
        headerReference: {
            label: 'Customer',
            target: 'northstar.app:entity.party',
        },
        columns: [{ label: 'Charge', format: 'money' }],
        stock,
        ...(progressLabel && { progressLabel }),
    });
    const saved = (0, index_js_4.preparePatchForRecording)(patch(make('demandAndTake')));
    strict_1.default.ok(saved.kind === 'changeSet');
    const plain = (0, index_js_4.preparePatchForRecording)(patch(make('demand')));
    strict_1.default.ok(plain.kind === 'changeSet');
    const base = plain.patches.slice(0, -1);
    strict_1.default.deepEqual(saved.patches.slice(0, -2), base);
    const plainFlow = plain.patches.at(-1);
    strict_1.default.ok(plainFlow?.kind === 'declareItemFlow');
    strict_1.default.deepEqual(plainFlow.settled, { kind: 'none' });
    const issue = saved.patches.at(-2);
    const flow = saved.patches.at(-1);
    strict_1.default.deepEqual(flow, { ...plainFlow, settled: { kind: 'lineStock' } }, 'combined demand must count confirmed stock against the plan');
    strict_1.default.ok(flow?.kind === 'declareItemFlow' && flow.direction === 'demand');
    strict_1.default.ok(issue?.kind === 'declareLineStock', 'missing the separate issue action');
    strict_1.default.deepEqual([issue.recordType, issue.lines, issue.item, issue.quantity], [flow.recordType, flow.lines, flow.item, flow.quantity]);
    strict_1.default.equal(issue.costing, 'quantityOnly', 'the combined option changed stock valuation');
    strict_1.default.equal(issue.returnPanel, true);
    strict_1.default.deepEqual(issue.take, { when: 'button' });
    strict_1.default.ok((0, index_js_4.matchesLinkedDocument)(authored, saved), 'combined approval cannot be reconstructed');
    for (const patches of [
        [...plain.patches, issue],
        [...base, issue, plainFlow],
        [...base, issue, { ...flow, direction: 'supply' }],
    ])
        strict_1.default.equal((0, index_js_4.matchesLinkedDocument)(authored, { ...saved, patches }), false, 'obsolete or substituted planning terms were accepted');
    const valued = (0, index_js_4.preparePatchForRecording)(patch(make('demandAndTakeWithCost')));
    strict_1.default.ok(valued.kind === 'changeSet');
    strict_1.default.deepEqual(valued.patches, [...base, { ...issue, costing: 'withCost' }, flow], 'valued demand must retain the issue and add costing');
    strict_1.default.ok((0, index_js_4.matchesLinkedDocument)(authored, valued), 'the chosen valuation cannot be reconstructed');
    strict_1.default.equal(make('demandAndTakeWithCost', 'Dispatch'), null);
    for (const replacement of [
        { ...issue, returnPanel: undefined },
        {
            ...issue,
            quantity: 'northstar.app:field.custom_orders_lines_line_number',
        },
    ])
        strict_1.default.equal((0, index_js_4.matchesLinkedDocument)(authored, {
            ...saved,
            patches: [...base, replacement, flow],
        }), false, 'a substituted posting action was accepted');
    strict_1.default.equal(make('demandAndTake', 'Dispatch'), null);
});
(0, node_test_1.default)('an owner can limit each demand slip with a separate exact quantity on each line', () => {
    const make = (stock, stockLimitLabel, type = 'exactDecimal') => (0, index_js_4.draftLinkedDocument)(authored, 'northstar.app:entity.location', 'Orders', type, {
        linesLabel: 'Entries',
        valueLabel: 'Requested',
        reference: { label: 'Goods', target: 'northstar.app:entity.item' },
        columns: [{ label: 'Price', format: 'exactDecimal' }],
        stock,
        stockLimitLabel,
    });
    for (const stock of ['demandAndTake', 'demandAndTakeWithCost']) {
        const saved = (0, index_js_4.preparePatchForRecording)(patch(make(stock, 'Batch size')));
        strict_1.default.ok(saved.kind === 'changeSet');
        const action = saved.patches.at(-2);
        strict_1.default.ok(action?.kind === 'declareLineStock');
        strict_1.default.equal(action.limitPerSlip, 'northstar.app:field.custom_orders_lines_batch_size', 'the selected slip limit was not recorded');
        strict_1.default.ok((0, index_js_4.matchesLinkedDocument)(authored, saved), 'approval could not reproduce the chosen slip limit');
        strict_1.default.equal((0, index_js_4.matchesLinkedDocument)(authored, {
            ...saved,
            patches: saved.patches.map((member) => member === action
                ? { ...action, limitPerSlip: action.quantity }
                : member),
        }), false, 'accepted demand quantity as the limit');
        const applied = (0, index_js_4.applyCustomizationPatches)(authored, [saved], undefined, true);
        strict_1.default.equal(applied.status, 'applied', JSON.stringify(applied.status === 'applied' ? null : applied));
        if (applied.status !== 'applied')
            return;
        const operations = applied.authored.operations;
        strict_1.default.ok(operations.some((op) => op.lineStock?.host.limitPerSlip === action.limitPerSlip), 'the applied action silently dropped the slip limit');
        const slipField = applied.authored.fields.find((field) => field.fieldId ===
            action.ids.slipLineEntityId.replace(':entity.', ':field.') +
                '_quantity');
        strict_1.default.deepEqual([slipField?.fieldType.precision, slipField?.fieldType.scale], [29, 9], 'the slip cannot hold the selected exact quantity');
    }
    strict_1.default.equal(make('supply', 'Batch size'), null);
    strict_1.default.equal(make('demand', 'Batch size'), null);
    strict_1.default.equal(make('demandAndTake', 'Batch size', 'number'), null);
    strict_1.default.equal(make('demandAndTake', '  '), null);
    strict_1.default.equal(make('demandAndTake', 'Requested'), null);
});
(0, node_test_1.default)('a demand document bills only the chosen money column into a new receivable', () => {
    const invoice = {
        label: 'Customer bill',
        amountLabel: 'Charge',
        prefix: 'CB',
    };
    const options = {
        linesLabel: 'Entries',
        valueLabel: 'Requested',
        stock: 'demandAndTakeWithCost',
        reference: { label: 'Goods', target: 'northstar.app:entity.item' },
        headerReference: { label: 'Buyer', target: 'northstar.app:entity.party' },
        columns: [
            { label: 'Discount', format: 'money' },
            { label: 'Charge', format: 'money' },
            { label: 'Factor', format: 'exactDecimal' },
        ],
        invoice,
    };
    const make = (input) => (0, index_js_4.draftLinkedDocument)(authored, 'northstar.app:entity.location', 'Orders', 'exactDecimal', input);
    for (const stock of ['demandAndTake', 'demandAndTakeWithCost']) {
        const change = (0, index_js_4.preparePatchForRecording)(patch(make({ ...options, stock })));
        strict_1.default.ok(change.kind === 'changeSet');
        const item = change.patches.find((m) => m.kind === 'declareOpenItem');
        strict_1.default.equal(item?.numbering.prefix, invoice.prefix, 'the invoice ignored the chosen number prefix');
        const generation = change.patches.at(-1);
        strict_1.default.ok(generation?.kind === 'declareDocumentGeneration' &&
            generation.target.kind === 'bill' &&
            generation.target.lines.kind === 'relation');
        strict_1.default.equal(generation.target.lines.amount, 'northstar.app:field.custom_orders_lines_charge', 'the invoice used another money column');
        strict_1.default.equal(generation.target.counterparty, 'northstar.app:relation.custom_orders_buyer');
        strict_1.default.equal(generation.target.document, 'northstar.app:entity.custom_customer_bill');
        const result = (0, index_js_4.applyCustomizationPatches)(authored, [change], undefined, true);
        strict_1.default.ok(result.status === 'applied', JSON.stringify(result.status === 'applied' ? null : result));
        const model = (0, index_js_2.normalizeApplicationPackage)(result.authored);
        const saved = (0, index_js_4.pinCompiledPostings)(change, model);
        strict_1.default.ok(saved?.kind === 'changeSet');
        strict_1.default.ok((0, index_js_4.matchesLinkedDocument)(authored, saved), 'approval did not reproduce the pinned invoice');
        strict_1.default.equal((0, index_js_4.matchesLinkedDocument)(authored, change), false, 'accepted a missing posting pin');
        const posting = saved.patches.at(-2);
        strict_1.default.ok(posting?.kind === 'declareOpenItemPosting' && posting.shape);
        const extra = {
            ...posting,
            allowedRoleIds: [posting.defaultRoleId, 'northstar.ledger:role.expense'],
        };
        strict_1.default.equal((0, index_js_4.matchesLinkedDocument)(authored, {
            ...saved,
            patches: saved.patches.map((m) => (m === posting ? extra : m)),
        }), false, 'accepted another posting option');
    }
    // Change only the binding. A hard-wired Charge would still pass the
    // posting and replay checks above.
    const rebound = (0, index_js_4.preparePatchForRecording)(patch(make({ ...options, invoice: { ...invoice, amountLabel: 'Discount' } })));
    strict_1.default.ok(rebound.kind === 'changeSet');
    const generation = rebound.patches.at(-1);
    strict_1.default.ok(generation?.kind === 'declareDocumentGeneration' &&
        generation.target.kind === 'bill' &&
        generation.target.lines.kind === 'relation');
    strict_1.default.equal(generation.target.lines.amount, 'northstar.app:field.custom_orders_lines_discount', 'the invoice ignored the first money column');
    const { headerReference, ...noBuyer } = options;
    strict_1.default.equal(make({
        ...options,
        headerReference: {
            ...headerReference,
            target: 'northstar.app:entity.missing',
        },
    }), null);
    strict_1.default.equal(make(noBuyer), null);
    strict_1.default.equal(make({ ...options, stock: 'demand' }), null, 'accepted billing on planning alone');
    for (const invalid of [
        { amountLabel: 'Factor' },
        { amountLabel: 'Missing' },
        { prefix: 'a4' },
        { label: 'Orders' },
        { label: '' },
    ]) {
        strict_1.default.equal(make({ ...options, invoice: { ...invoice, ...invalid } }), null, 'accepted an invalid invoice choice');
    }
});
(0, node_test_1.default)('a customer receipt settles a posted invoice type through a named application', () => {
    const source = (0, index_js_4.preparePatchForRecording)(patch((0, index_js_4.draftLinkedDocument)(authored, 'northstar.app:entity.location', 'Dispatch orders', 'exactDecimal', {
        linesLabel: 'Entries',
        valueLabel: 'Requested',
        stock: 'demandAndTake',
        reference: { label: 'Goods', target: 'northstar.app:entity.item' },
        headerReference: {
            label: 'Buyer',
            target: 'northstar.app:entity.party',
        },
        columns: [{ label: 'Gross', format: 'money' }],
        invoice: {
            label: 'Customer bill',
            prefix: 'CB',
            amountLabel: 'Gross',
        },
    })));
    const result = (0, index_js_4.applyCustomizationPatches)(authored, [source], undefined, true);
    strict_1.default.ok(result.status === 'applied');
    const base = result.authored;
    const target = 'northstar.app:entity.custom_customer_bill';
    const options = {
        target,
        prefix: 'RC',
        applicationLabel: 'Payment allocation',
    };
    const references = (0, index_js_4.staffLineReferenceTargets)(base);
    const choices = (0, index_js_4.staffReceiptTargets)(base, references);
    strict_1.default.deepEqual(choices.map((c) => [c.target, c.customer]), [[target, 'northstar.app:entity.party']], 'the posted invoice did not offer a receipt');
    for (const id of [target, 'northstar.app:entity.party']) {
        strict_1.default.deepEqual((0, index_js_4.staffReceiptTargets)(base, references.filter((r) => r.target !== id)), [], 'a missing invoice or customer read still offered receipts');
    }
    const draft = (0, index_js_4.draftCustomerReceipt)(base, 'Customer receipt', options);
    const change = (0, index_js_4.preparePatchForRecording)(patch(draft));
    const next = (0, index_js_4.applyCustomizationPatches)(base, [change], undefined, true);
    strict_1.default.ok(next.status === 'applied', JSON.stringify(next.status === 'applied' ? null : next));
    const saved = (0, index_js_4.pinCompiledPostings)(change, (0, index_js_2.normalizeApplicationPackage)(next.authored));
    strict_1.default.ok(saved?.kind === 'changeSet');
    const posting = saved.patches.find((m) => m.kind === 'declareOpenItemPosting');
    strict_1.default.equal(posting?.defaultRoleId, 'northstar.ledger:role.undeposited_funds', 'the receipt posted to the wrong account role');
    const apply = saved.patches.at(-1);
    strict_1.default.ok(apply?.kind === 'declareOpenItemApplication');
    strict_1.default.equal(apply.target, 'northstar.app:relation.custom_payment_allocation_invoice');
    strict_1.default.ok((0, index_js_4.matchesLinkedDocument)(base, saved), 'a saved receipt could not be approved');
    strict_1.default.equal((0, index_js_4.matchesLinkedDocument)(base, change), false, 'receipt approval accepted an unpinned posting');
    strict_1.default.equal((0, index_js_4.matchesLinkedDocument)(base, {
        ...saved,
        patches: saved.patches.map((m) => m === apply ? { ...apply, target: apply.source } : m),
    }), false, 'a receipt could apply to itself');
    strict_1.default.equal((0, index_js_4.draftCustomerReceipt)(base, 'Customer receipt', {
        ...options,
        target: 'northstar.app:entity.party',
    }), null);
    strict_1.default.equal((0, index_js_4.draftCustomerReceipt)(base, 'Payment allocation', options), null);
});
(0, node_test_1.default)('a supplier expense uses separate bill, cash payment and allocation declarations', () => {
    const choice = {
        target: 'northstar.app:entity.party',
        prefix: 'SB',
        paymentLabel: 'Supplier payment',
        paymentPrefix: 'SP',
        applicationLabel: 'Supplier allocation',
    };
    const make = (changes = {}) => (0, index_js_4.draftSupplierSettlement)(authored, 'Supplier bill', {
        ...choice,
        ...changes,
    });
    const change = (0, index_js_4.preparePatchForRecording)(patch(make()));
    strict_1.default.ok(change.kind === 'changeSet');
    const items = change.patches.filter((m) => m.kind === 'declareOpenItem');
    strict_1.default.deepEqual(items.map((item) => [
        item.direction,
        item.side,
        item.numbering.prefix,
        item.counterparty,
    ]), [
        [
            'payable',
            'debit',
            'SB',
            'northstar.app:relation.custom_supplier_bill_supplier',
        ],
        [
            'payable',
            'credit',
            'SP',
            'northstar.app:relation.custom_supplier_payment_supplier',
        ],
    ], 'incorrect supplier terms');
    const roles = change.patches.filter((m) => m.kind === 'declareOpenItemPosting');
    strict_1.default.deepEqual(roles.map((m) => [m.defaultRoleId, ...m.allowedRoleIds]), ['expense', 'cash'].map((name) => Array(2).fill('northstar.ledger:role.' + name)), 'incorrect supplier posting roles');
    strict_1.default.deepEqual(change.patches.at(-1), {
        kind: 'declareOpenItemApplication',
        entity: 'northstar.app:entity.custom_supplier_allocation',
        source: 'northstar.app:relation.custom_supplier_allocation_payment',
        target: 'northstar.app:relation.custom_supplier_allocation_bill',
        amountField: 'northstar.app:field.custom_supplier_allocation_amount',
    }, 'supplier allocation missing the chosen endpoints');
    const applied = (0, index_js_4.applyCustomizationPatches)(authored, [change], undefined, true);
    strict_1.default.ok(applied.status === 'applied', JSON.stringify(applied.status === 'applied' ? null : applied));
    const saved = (0, index_js_4.pinCompiledPostings)(change, (0, index_js_2.normalizeApplicationPackage)(applied.authored));
    strict_1.default.ok(saved?.kind === 'changeSet');
    strict_1.default.ok((0, index_js_4.matchesLinkedDocument)(authored, saved), 'supplier approval did not reproduce both posting pins');
    for (const role of roles) {
        const edited = {
            ...saved,
            patches: saved.patches.map((m) => m.kind === 'declareOpenItemPosting' && m.entity === role.entity
                ? role
                : m),
        };
        strict_1.default.equal((0, index_js_4.matchesLinkedDocument)(authored, edited), false, 'approval accepted a missing supplier posting pin');
        strict_1.default.equal((0, index_js_4.savedSupplierSettlement)(authored, edited), undefined, 'reopened a settlement without both supplier posting pins');
    }
    const otherParty = {
        ...saved,
        patches: saved.patches.map((m) => m.kind === 'addLink' &&
            m.entity === 'northstar.app:entity.custom_supplier_payment'
            ? { ...m, target: 'northstar.app:entity.item' }
            : m),
    };
    strict_1.default.equal((0, index_js_4.matchesLinkedDocument)(authored, otherParty), false, 'approval let payment change counterparty type');
    for (const invalid of [
        { prefix: 'SP' },
        { target: 'northstar.app:entity.missing' },
        { paymentLabel: 'Supplier bill' },
        { applicationLabel: 'Supplier payment' },
        { paymentPrefix: '-' },
    ])
        strict_1.default.equal(make(invalid), null, 'accepted invalid supplier terms');
});
(0, node_test_1.default)('a saved supplier settlement reopens only with the terms that rebuild it exactly', () => {
    const choice = {
        target: 'northstar.app:entity.party',
        prefix: 'SB',
        paymentLabel: 'Supplier payment',
        paymentPrefix: 'SP',
        applicationLabel: 'Supplier allocation',
    };
    const save = (label, terms) => {
        const change = (0, index_js_4.preparePatchForRecording)(patch((0, index_js_4.draftSupplierSettlement)(authored, label, terms)));
        const applied = (0, index_js_4.applyCustomizationPatches)(authored, [change], undefined, true);
        strict_1.default.ok(applied.status === 'applied');
        const saved = (0, index_js_4.pinCompiledPostings)(change, (0, index_js_2.normalizeApplicationPackage)(applied.authored));
        strict_1.default.ok(saved?.kind === 'changeSet');
        return saved;
    };
    const saved = save('Supplier bill', choice);
    strict_1.default.deepEqual((0, index_js_4.savedSupplierSettlement)(authored, saved), {
        label: 'Supplier bill',
        ...choice,
    });
    // The terms come from the saved change, not from fixed values.
    const other = {
        target: 'northstar.app:entity.location',
        prefix: 'EX',
        paymentLabel: 'Expense payment',
        paymentPrefix: 'EP',
        applicationLabel: 'Expense allocation',
    };
    strict_1.default.deepEqual((0, index_js_4.savedSupplierSettlement)(authored, save('Site expense', other)), { label: 'Site expense', ...other });
    const members = saved.patches;
    const swap = (i, j) => {
        const next = [...members];
        [next[i], next[j]] = [next[j], next[i]];
        return { ...saved, patches: next };
    };
    const edit = (pick, change) => {
        strict_1.default.equal(members.filter(pick).length, 1, 'ambiguous test edit');
        return {
            ...saved,
            patches: members.map((m) => (pick(m) ? { ...m, ...change } : m)),
        };
    };
    const application = members.at(-1);
    strict_1.default.ok(application.kind === 'declareOpenItemApplication');
    const altered = [
        [
            'allocation label',
            edit((m) => m.kind === 'addRecordType' && m.label === 'Supplier allocation', { label: 'Other allocation' }),
        ],
        [
            'application endpoints',
            edit((m) => m.kind === 'declareOpenItemApplication', {
                source: application.target,
                target: application.source,
            }),
        ],
        [
            'application amount',
            edit((m) => m.kind === 'declareOpenItemApplication', {
                amountField: 'northstar.app:field.custom_supplier_bill_amount',
            }),
        ],
        ['application moved', swap(members.length - 1, members.length - 2)],
        ['payment before bill', swap(0, 4)],
        ['extra member', { ...saved, patches: [...members, members.at(-1)] }],
        ['missing member', { ...saved, patches: members.slice(0, -1) }],
        [
            'bill linked to another target',
            edit((m) => m.kind === 'addLink' &&
                m.entity === 'northstar.app:entity.custom_supplier_bill', { target: 'northstar.app:entity.location' }),
        ],
    ];
    for (const [name, change] of altered) {
        strict_1.default.equal((0, index_js_4.savedSupplierSettlement)(authored, change), undefined, 'reopened an altered supplier settlement: ' + name);
        strict_1.default.equal((0, index_js_4.matchesLinkedDocument)(authored, change), false, 'replay accepted an altered supplier settlement: ' + name);
    }
    // Other change kinds never reopen as a supplier settlement.
    const linked = (0, index_js_4.preparePatchForRecording)(patch((0, index_js_4.draftLinkedDocument)(authored, 'northstar.app:entity.location', 'Request', 'number', { linesLabel: 'Entries', valueLabel: 'Count' })));
    strict_1.default.ok((0, index_js_4.matchesLinkedDocument)(authored, linked));
    for (const change of [
        linked,
        members[0],
        { kind: 'changeSet', patches: [] },
        null,
        'Supplier bill',
    ])
        strict_1.default.equal((0, index_js_4.savedSupplierSettlement)(authored, change), undefined);
});
(0, node_test_1.default)('a signed progress chain counts only net quantities on the original plan line', async () => {
    const source = (0, index_js_4.preparePatchForRecording)(patch((0, index_js_4.draftLinkedDocument)(authored, 'northstar.app:entity.location', 'Incoming requests', 'exactDecimal', {
        linesLabel: 'Entries',
        valueLabel: 'Ordered',
        reference: { label: 'Material', target: 'northstar.app:entity.item' },
        progressLabel: 'Intake',
        progressRateLabel: 'Received rate',
        progressBaseUnit: true,
        stock: 'supply',
    })));
    const result = (0, index_js_4.applyCustomizationPatches)(authored, [source], undefined, true);
    strict_1.default.ok(result.status === 'applied');
    const base = result.authored;
    const plan = 'northstar.app:entity.custom_incoming_requests';
    const target = 'northstar.app:entity.custom_intake';
    const givenBack = 'northstar.app:entity.custom_send_back';
    const next = 'northstar.app:entity.custom_bill_quantity';
    const choice = { target, nextLabel: 'Bill quantity' };
    const references = (0, index_js_4.staffLineReferenceTargets)(base);
    const offered = (0, index_js_4.staffProgressTargets)(base, references);
    strict_1.default.deepEqual(offered.map((c) => [c.target, c.label, c.sourceLabel]), [[target, 'Intake', 'Incoming requests']], 'the first count did not offer a progress chain');
    for (const [id, subject] of [
        [plan, 'source'],
        [target, 'progress'],
    ]) {
        strict_1.default.deepEqual((0, index_js_4.staffProgressTargets)(base, references.filter((r) => r.target !== id)), [], 'a progress chain was offered without its ' + subject + ' read');
    }
    const make = (label, options = choice) => (0, index_js_4.draftProgressChain)(base, label, options);
    strict_1.default.equal(make('Send back', { ...choice, target: plan }), null, 'a plan was accepted as a progress target');
    strict_1.default.equal(make('Bill quantity'), null, 'the progress chain accepted colliding labels');
    for (const bad of [' ', 'x'.repeat(81)]) {
        strict_1.default.equal(make(bad), null, 'the give-back name was invalid');
        strict_1.default.equal(make('Send back', { ...choice, nextLabel: bad }), null, 'the next count name was invalid');
    }
    const saved = (0, index_js_4.preparePatchForRecording)(patch(make('Send back')));
    strict_1.default.ok(saved.kind === 'changeSet');
    strict_1.default.equal(saved.patches.length, 8);
    const giveBack = saved.patches[3];
    const count = saved.patches[7];
    strict_1.default.ok(giveBack?.kind === 'declareLifecycle' && count?.kind === 'declareLifecycle');
    strict_1.default.deepEqual(giveBack.progress?.cap, { kind: 'net', from: target }, 'the give-back was not capped by the first count');
    strict_1.default.deepEqual(count.progress?.cap, { kind: 'net', from: target, minus: givenBack }, 'the next cap omitted the give-back');
    strict_1.default.ok((0, index_js_4.matchesLinkedDocument)(base, saved), 'the signed progress chain could not be reproduced');
    const altered = (index, replacement) => {
        return (0, index_js_4.matchesLinkedDocument)(base, {
            ...saved,
            patches: saved.patches.map((m, i) => i === index ? { ...m, ...replacement } : m),
        });
    };
    strict_1.default.equal(altered(7, {
        progress: { ...count.progress, cap: { kind: 'net', from: target } },
    }), false, 'approval accepted a missing subtraction');
    strict_1.default.equal(altered(6, { target: target + '_lines' }), false, 'approval accepted a crossed source');
    strict_1.default.equal(altered(3, {
        progress: { ...giveBack.progress, cap: { kind: 'net', from: plan } },
    }), false, 'approval accepted a changed progress target');
    const applied = (0, index_js_4.applyCustomizationPatches)(base, [saved], undefined, true);
    strict_1.default.ok(applied.status === 'applied', JSON.stringify(applied.status === 'applied' ? null : applied));
    strict_1.default.deepEqual((0, index_js_4.staffProgressTargets)(applied.authored, (0, index_js_4.staffLineReferenceTargets)(applied.authored)), [], 'a second chain was offered on the same progress');
    strict_1.default.equal((0, index_js_4.draftProgressChain)(applied.authored, 'Other return', {
        target,
        nextLabel: 'Other count',
    }), null, 'the progress chain reused an existing target');
    const built = await (0, index_js_4.compileInSandbox)(sandboxRequest([source, saved]));
    strict_1.default.ok(built.status === 'compiled', JSON.stringify(built.status === 'compiled' ? null : built).slice(0, 1500));
    const model = (0, index_js_2.parseNormalizedApplicationPackageJson)((0, index_js_4.parseSerializedRelease)(built.steps[1].release).normalizedDefinitionBytes);
    strict_1.default.ok(model.languageVersion === 'v6');
    const link = (header) => {
        const found = model.progressLinks?.find((l) => l.targetHeaderType === header);
        strict_1.default.ok(found);
        const measure = model.progressMeasures?.find((m) => m.id === found.measureId);
        strict_1.default.ok(measure);
        strict_1.default.equal(measure.sourceLineType, plan + '_lines');
        strict_1.default.equal(measure.unitField, 'northstar.app:field.custom_incoming_requests_lines_unit');
        return { id: found.id, cap: measure.cap };
    };
    const first = link(target);
    const returns = link(givenBack);
    strict_1.default.deepEqual(returns.cap, { kind: 'link', linkIds: [first.id] });
    strict_1.default.deepEqual(link(next).cap, { kind: 'link', linkIds: [first.id], reduceLinkIds: [returns.id] }, 'the released next count ignored give-backs');
});
(0, node_test_1.default)('progress can capture an independent exact unit rate and currency on either plan', () => {
    const choices = {
        linesLabel: 'Entries',
        valueLabel: 'Ordered',
        reference: { label: 'Material', target: 'northstar.app:entity.item' },
        progressLabel: 'Intake',
        progressRateLabel: 'Received rate',
        stock: 'supply',
    };
    const make = (options) => (0, index_js_4.draftLinkedDocument)(authored, 'northstar.app:entity.location', 'Requests', 'exactDecimal', options);
    for (const stock of ['supply', 'demand']) {
        const saved = (0, index_js_4.preparePatchForRecording)(patch(make({ ...choices, stock })));
        strict_1.default.ok(saved.kind === 'changeSet');
        const record = saved.patches.at(-4);
        const lines = saved.patches.at(-3);
        strict_1.default.ok(record?.kind === 'addRecordType' && lines?.kind === 'addLineTable');
        strict_1.default.deepEqual(record.fields[1], { label: 'Currency', type: 'currency', required: true }, 'the progress header lost its own currency');
        strict_1.default.deepEqual(lines.fields[2], {
            label: 'Received rate',
            type: 'exactDecimal',
            precision: 38,
            scale: 18,
            required: true,
        }, 'the selected progress rate lost precision');
        strict_1.default.ok((0, index_js_4.matchesLinkedDocument)(authored, saved), 'the chosen progress rate could not be reproduced');
        const persisted = (0, index_js_4.applyCustomizationPatches)(authored, [saved], undefined, true);
        strict_1.default.ok(persisted.status === 'applied', JSON.stringify(persisted.status === 'applied' ? null : persisted));
        for (const wrong of [
            { ...record, fields: record.fields.slice(0, 1) },
            {
                ...lines,
                fields: lines.fields.map((c, i) => (i === 2 ? { ...c, scale: 2 } : c)),
            },
        ]) {
            strict_1.default.equal((0, index_js_4.matchesLinkedDocument)(authored, {
                ...saved,
                patches: saved.patches.map((m) => m.kind === wrong.kind && (m === record || m === lines) ? wrong : m),
            }), false, 'approval accepted different progress terms');
        }
    }
    for (const label of [
        '  ',
        'Unit',
        'Quantity',
        'Line number',
        'Origin',
        'x'.repeat(81),
    ]) {
        strict_1.default.equal(make({ ...choices, progressRateLabel: label }), null, 'expected an independent rate label');
    }
    const plain = {
        linesLabel: choices.linesLabel,
        valueLabel: choices.valueLabel,
        reference: choices.reference,
        stock: choices.stock,
    };
    strict_1.default.equal(make({ ...plain, progressRateLabel: 'Rate' }), null, 'accepted rate without progress');
    const old = (0, index_js_4.preparePatchForRecording)(patch(make({ ...plain, progressLabel: 'Intake' })));
    strict_1.default.ok(old.kind === 'changeSet' && (0, index_js_4.matchesLinkedDocument)(authored, old));
    const header = old.patches.at(-4);
    const entries = old.patches.at(-3);
    strict_1.default.ok(header?.kind === 'addRecordType' && entries?.kind === 'addLineTable');
    strict_1.default.equal(header.fields.length, 1);
    strict_1.default.equal(entries.fields.length, 2);
});
(0, node_test_1.default)('the linked base unit rule protects both line writes and preserves unselected progress', async () => {
    const choices = {
        linesLabel: 'Entries',
        valueLabel: 'Ordered',
        reference: { label: 'Material', target: 'northstar.app:entity.item' },
        progressLabel: 'Intake',
        progressBaseUnit: true,
        stock: 'supply',
    };
    const make = (options) => (0, index_js_4.draftLinkedDocument)(authored, 'northstar.app:entity.location', 'Incoming requests', 'exactDecimal', options);
    for (const stock of ['supply', 'demand']) {
        const candidate = make({
            ...choices,
            stock,
            ...(stock === 'supply' && { progressRateLabel: 'Rate' }),
        });
        strict_1.default.ok(candidate, 'the selected base unit check was unavailable');
        const saved = (0, index_js_4.preparePatchForRecording)(patch(candidate));
        strict_1.default.ok(saved.kind === 'changeSet');
        const flow = saved.patches.find((m) => m.kind === 'declareItemFlow');
        strict_1.default.ok(flow?.kind === 'declareItemFlow' && flow.baseUnitField, 'the unit rule was omitted');
        const applied = (0, index_js_4.applyCustomizationPatches)(authored, [saved], undefined, true);
        strict_1.default.ok(applied.status === 'applied', applied.status === 'applied' ? '' : JSON.stringify(applied));
        const rules = applied.authored.formulaRules;
        const check = rules?.find((r) => r.targetId === 'northstar.app:entity.custom_incoming_requests_lines');
        strict_1.default.ok(check, 'no validation rule on the planned line');
        const replay = (0, index_js_4.applyCustomizationPatches)(authored, [saved, flow]);
        strict_1.default.ok(replay.status === 'applied', 'updating the same flow lost the base unit rule');
        strict_1.default.deepEqual(replay.authored.formulaRules, rules, 'the flow duplicated its line check');
        const optional = structuredClone(saved);
        const link = optional.patches.find((m) => m.kind === 'addLink' && m.target === choices.reference.target);
        strict_1.default.ok(link);
        Object.assign(link, { required: false });
        strict_1.default.equal((0, index_js_4.applyCustomizationPatches)(authored, [optional]).status, 'refused', 'a missing item could skip the base unit rule');
        strict_1.default.deepEqual([...check.boundOperationIds].sort(), [
            'northstar.app:operation.custom_incoming_requests_lines_create',
            'northstar.app:operation.custom_incoming_requests_lines_update',
        ], 'the unit rule lost a line write');
        strict_1.default.ok(check.predicate.kind === 'all');
        const [pred, positive] = check.predicate.terms;
        strict_1.default.ok(positive?.kind === 'comparison' &&
            positive.left.kind === 'field' &&
            positive.right.kind === 'literal');
        strict_1.default.equal(positive.operator, 'greaterThan', 'the plan accepted zero quantity');
        strict_1.default.equal(positive.left.fieldId, flow.quantity);
        strict_1.default.equal(positive.right.scalar.value, '0');
        strict_1.default.ok(pred?.kind === 'comparison' &&
            pred.left.kind === 'field' &&
            pred.right.kind === 'path');
        strict_1.default.equal(pred.operator, 'equal', 'the unit comparison was reversed');
        strict_1.default.equal(pred.left.fieldId, 'northstar.app:field.custom_incoming_requests_lines_unit');
        strict_1.default.equal(pred.right.fieldId, 'northstar.app:field.item_base_unit', 'the item base unit was substituted');
        strict_1.default.deepEqual(pred.right.relationIds, [
            'northstar.app:relation.custom_incoming_requests_lines_material',
        ]);
        strict_1.default.ok((0, index_js_4.matchesLinkedDocument)(authored, saved), 'the signed unit choice was lost');
        if (stock === 'supply') {
            const built = await (0, index_js_4.compileInSandbox)(sandboxRequest([saved]));
            strict_1.default.equal(built.status, 'compiled', JSON.stringify(built.status === 'compiled' ? null : built).slice(0, 1500));
        }
        const altered = structuredClone(saved);
        const alteredFlow = altered.patches.find((m) => m.kind === 'declareItemFlow');
        strict_1.default.ok(alteredFlow?.kind === 'declareItemFlow');
        Object.assign(alteredFlow, { baseUnitField: alteredFlow.quantity });
        strict_1.default.equal((0, index_js_4.matchesLinkedDocument)(authored, altered), false, 'approval accepted a different unit field');
        strict_1.default.equal((0, index_js_4.applyCustomizationPatches)(authored, [altered], undefined, true).status, 'refused', 'quantity could become a unit field');
    }
    const { progressLabel, progressBaseUnit, ...plain } = choices;
    strict_1.default.equal(make({ ...plain, progressBaseUnit }), null, 'accepted base unit without progress');
    const legacy = (0, index_js_4.preparePatchForRecording)(patch(make({ ...plain, progressLabel })));
    strict_1.default.ok(legacy.kind === 'changeSet' && (0, index_js_4.matchesLinkedDocument)(authored, legacy));
    strict_1.default.equal(legacy.patches.some((m) => m.kind === 'declareItemFlow' && m.baseUnitField !== undefined), false, 'legacy proposals gained a validation');
});
(0, node_test_1.default)('a linked receipt compiles only the approved unpriced inflow', async () => {
    const location = 'northstar.app:entity.location';
    const source = patch((0, index_js_4.draftLinkedDocument)(authored, location, 'Source requests', 'number', {
        linesLabel: 'Entries',
        valueLabel: 'Count',
    }));
    const setup = (0, index_js_4.applyCustomizationPatches)(authored, [source], undefined, true);
    strict_1.default.ok(setup.status === 'applied');
    const options = {
        linesLabel: 'Entries',
        valueLabel: 'Arrived',
        reference: { target: 'northstar.app:entity.item', label: 'Product' },
        headerReference: {
            target: 'northstar.app:entity.custom_source_requests',
            label: 'Source',
        },
        stock: 'receive',
    };
    const make = (changes = {}) => (0, index_js_4.draftLinkedDocument)(setup.authored, location, 'Intakes', 'exactDecimal', {
        ...options,
        ...changes,
    });
    for (const change of [
        { reference: undefined },
        { headerReference: undefined },
        { headerReference: { target: location, label: 'Elsewhere' } },
        { progressLabel: 'Stages' },
        { stockLimitLabel: 'Maximum' },
    ])
        strict_1.default.equal(make(change), null, 'receipt accepted incompatible fields');
    const proposal = make();
    strict_1.default.ok(proposal, 'a receipt could not be configured');
    const receipt = (0, index_js_4.preparePatchForRecording)(patch(proposal));
    strict_1.default.ok(receipt.kind === 'changeSet');
    const lifecycle = receipt.patches.at(-1);
    strict_1.default.ok(lifecycle?.kind === 'declareLifecycle' && lifecycle.receiveStock, 'receipt lost its confirmed lifecycle');
    strict_1.default.ok((0, index_js_4.matchesLinkedDocument)(setup.authored, receipt), 'receipt could not be reconstructed');
    const forged = structuredClone(receipt);
    const last = forged.patches.at(-1);
    strict_1.default.ok(last.kind === 'declareLifecycle' && last.receiveStock);
    last.receiveStock.location = last.receiveStock.item;
    strict_1.default.equal((0, index_js_4.matchesLinkedDocument)(setup.authored, forged), false, 'reconstructed a substituted stock location');
    const applied = (0, index_js_4.applyCustomizationPatches)(setup.authored, [receipt], undefined, true);
    strict_1.default.ok(applied.status === 'applied', JSON.stringify(applied.status === 'applied' ? null : applied).slice(0, 1200));
    const rules = applied.authored.formulaRules;
    const guard = rules?.find((rule) => rule.targetId === 'northstar.app:entity.custom_intakes_lines');
    strict_1.default.deepEqual(guard?.boundOperationIds.slice().sort(), [
        'northstar.app:operation.custom_intakes_lines_create',
        'northstar.app:operation.custom_intakes_lines_update',
    ], 'receipt lacked the base unit rule on both writes');
    const operationsBeforeCompile = applied.authored.operations;
    const command = operationsBeforeCompile.find((o) => o.operationId ===
        'northstar.app:operation.custom_intakes_action_receive_stock');
    strict_1.default.equal(command?.confirmation, 'humanRequired', 'receipt confirmation was optional');
    strict_1.default.equal(command.documentPosting?.effect, 'receive', 'receipt selected a different direction');
    strict_1.default.equal(command.documentPosting.costing, 'quantityOnly', 'receipt selected valuation');
    for (const action of ['update', 'archive', 'restore']) {
        const edit = operationsBeforeCompile.find((o) => o.operationId === 'northstar.app:operation.custom_intakes_' + action);
        strict_1.default.ok(edit?.precondition, 'receipt lost its draft guard on ' + action);
    }
    const wrongRole = structuredClone(applied.authored);
    const changedOp = wrongRole.operations.find((o) => o.operationId === command.operationId);
    changedOp.documentPosting.roles.quantity =
        lifecycle.receiveStock.effectiveAt;
    strict_1.default.throws(() => (0, index_js_2.normalizeApplicationPackage)(wrongRole), (error) => error instanceof index_js_2.CanonicalModelError &&
        JSON.stringify(error.diagnostics).includes('CANON_DATE_TIME_CONSUMER_UNSUPPORTED'), 'receipt time was admitted as a quantity');
    const compiled = await (0, index_js_4.compileInSandbox)(sandboxRequest([source, receipt]));
    strict_1.default.ok(compiled.status === 'compiled', 'receipt did not compile its time and stock roles ' +
        JSON.stringify(compiled.status === 'compiled' ? null : compiled).slice(0, 1700));
    const release = (0, index_js_4.parseSerializedRelease)(compiled.steps.at(-1).release);
    const { projectionPayload } = await import('../compiler/helpers.js');
    const { operations } = projectionPayload(release.compiled, index_js_3.PROJECTION_FAMILY_IDS.operationCatalog);
    const op = operations.find((o) => o.operationId ===
        'northstar.app:operation.custom_intakes_action_receive_stock');
    strict_1.default.equal(op?.confirmation, 'humanRequired', 'receipt lost its human confirmation');
    strict_1.default.equal(op.documentPosting?.bindingVersion, 'documentStock/v4');
    strict_1.default.equal(op.documentPosting.effect, 'receive');
    strict_1.default.equal(op.documentPosting.costing, 'quantityOnly');
    strict_1.default.equal(op.documentPosting.roles.location, 'northstar.app:relation.custom_intakes_lines_stock_location');
    strict_1.default.equal(op.documentPosting.roles.costObject, 'northstar.app:relation.custom_intakes_source');
});
(0, node_test_1.default)('signed stock holds never use a rate or a different planned quantity as the receipt limit', () => {
    const location = 'northstar.app:entity.location';
    const reference = { target: 'northstar.app:entity.item', label: 'Product' };
    const plan = (value, rate, planned = true) => {
        const draft = patch((0, index_js_4.draftLinkedDocument)(authored, location, 'Source requests', value, {
            linesLabel: 'Entries',
            valueLabel: 'Expected units',
            reference,
            columns: rate
                ? [
                    { label: 'Unit', format: 'shortCode' },
                    { label: 'Rate', format: 'exactDecimal' },
                ]
                : [{ label: 'Unit', format: 'shortCode' }],
            ...(planned ? { stock: 'supply' } : {}),
        }));
        strict_1.default.ok(draft.kind === 'changeSet');
        return draft;
    };
    const receipt = (source) => {
        const setup = (0, index_js_4.applyCustomizationPatches)(authored, [patch(source)], undefined, true);
        strict_1.default.ok(setup.status === 'applied');
        return (0, index_js_4.draftLinkedDocument)(setup.authored, location, 'Arrivals', 'exactDecimal', {
            linesLabel: 'Entries',
            valueLabel: 'Arrived',
            reference,
            headerReference: {
                target: 'northstar.app:entity.custom_source_requests',
                label: 'Source',
            },
            stock: 'receiveAgainstLines',
        });
    };
    const exact = plan('exactDecimal', false);
    strict_1.default.ok(receipt(exact), 'a matching supply quantity must be usable');
    strict_1.default.equal(receipt(plan('number', true)), null, 'a rate became the cap for a whole-number order');
    strict_1.default.equal(receipt(plan('exactDecimal', true)), null, 'ambiguous decimal columns were allowed');
    strict_1.default.equal(receipt(plan('number', true, false)), null, 'a rate became the cap without a plan');
    const flow = exact.patches.at(-1);
    strict_1.default.ok(flow?.kind === 'declareItemFlow');
    strict_1.default.equal(receipt({
        ...exact,
        patches: [
            ...exact.patches.slice(0, -1),
            {
                ...flow,
                quantity: 'northstar.app:field.custom_source_requests_lines_line_number',
            },
        ],
    }), null, 'a mismatched planned quantity was allowed');
});
(0, node_test_1.default)('signed stock holds match the selected source line before posting', async () => {
    const location = 'northstar.app:entity.location';
    const reference = { target: 'northstar.app:entity.item', label: 'Product' };
    const source = patch((0, index_js_4.draftLinkedDocument)(authored, location, 'Source requests', 'exactDecimal', {
        linesLabel: 'Entries',
        valueLabel: 'Requested',
        reference,
        columns: [{ label: 'Unit', format: 'shortCode' }],
    }));
    const setup = (0, index_js_4.applyCustomizationPatches)(authored, [source], undefined, true);
    strict_1.default.ok(setup.status === 'applied');
    const make = (base, label = 'Arrivals') => (0, index_js_4.draftLinkedDocument)(base, location, label, 'exactDecimal', {
        linesLabel: 'Entries',
        valueLabel: 'Arrived',
        reference,
        headerReference: {
            target: 'northstar.app:entity.custom_source_requests',
            label: 'Source',
        },
        stock: 'receiveAgainstLines',
    });
    const proposal = make(setup.authored);
    strict_1.default.ok(proposal, 'owner could not target the original quantity');
    const receipt = (0, index_js_4.preparePatchForRecording)(patch(proposal));
    strict_1.default.ok(receipt.kind === 'changeSet');
    strict_1.default.ok((0, index_js_4.matchesLinkedDocument)(setup.authored, receipt), 'matched receipt did not replay');
    const lifecycle = receipt.patches.at(-1);
    strict_1.default.ok(lifecycle?.kind === 'declareLifecycle' &&
        lifecycle.receiveStock &&
        lifecycle.progress?.referenceMatch, 'matched receipt lost the source comparison');
    const applied = (0, index_js_4.applyCustomizationPatches)(setup.authored, [receipt], undefined, true);
    strict_1.default.ok(applied.status === 'applied', JSON.stringify(applied.status === 'applied' ? null : applied).slice(0, 1200));
    const links = applied.authored.progressLinks;
    strict_1.default.deepEqual(links[0]?.referenceMatch, {
        headerRelation: 'northstar.app:relation.custom_arrivals_source',
        sourceReference: 'northstar.app:relation.custom_source_requests_lines_product',
        targetReference: 'northstar.app:relation.custom_arrivals_lines_product',
    }, 'wrong roles bound to receipt');
    strict_1.default.equal(make(applied.authored, 'Further arrivals'), null, 'offered a second allowance on the same line');
    const compiled = await (0, index_js_4.compileInSandbox)(sandboxRequest([source, receipt]));
    strict_1.default.ok(compiled.status === 'compiled', 'matched receipt failed to compile ' +
        JSON.stringify(compiled.status === 'compiled' ? null : compiled).slice(0, 1700));
    const release = (0, index_js_4.parseSerializedRelease)(compiled.steps.at(-1).release);
    const model = (0, index_js_2.parseNormalizedApplicationPackageJson)(release.normalizedDefinitionBytes);
    strict_1.default.ok(model.languageVersion === 'v6');
    const { bindProgress } = await import('../../packages/canonical-model/src/progress.js');
    const { postingOperationReaderFloors } = await import('../../packages/canonical-model/src/document-posting-engines.js');
    const { documentPostingReleaseProblem } = await import('../../packages/compiler/src/document-posting-admission.js');
    const { projectionPayload } = await import('../compiler/helpers.js');
    const op = projectionPayload(release.compiled, index_js_3.PROJECTION_FAMILY_IDS.operationCatalog);
    const queries = projectionPayload(release.compiled, index_js_3.PROJECTION_FAMILY_IDS.queryCatalog);
    const storage = projectionPayload(release.compiled, index_js_3.PROJECTION_FAMILY_IDS.storageTarget);
    strict_1.default.deepEqual(postingOperationReaderFloors((0, without_line_numbers_js_1.withoutLineNumbers)(model)), [124], 'matched stock needs reader 124');
    strict_1.default.equal(bindProgress(model).status, 'bound');
    strict_1.default.equal(documentPostingReleaseProblem(model, op, queries, storage), undefined);
    const match = model.progressLinks[0].referenceMatch;
    const changedStorage = structuredClone(storage);
    const ref = changedStorage.relations.find((r) => r.relationId === match.sourceReference);
    ref.relationColumn.physicalName += '_other';
    strict_1.default.equal(documentPostingReleaseProblem(model, op, queries, changedStorage)?.reason, 'dependencies', 'receipt accepted a changed source reference column');
    const changedSubject = structuredClone(model);
    Object.assign(changedSubject.progressLinks[0].referenceMatch, {
        targetReference: lifecycle.receiveStock.location,
    });
    strict_1.default.equal(bindProgress(changedSubject).status, 'refused', 'matched different subject types');
    for (const role of ['costObject', 'item', 'quantity', 'unit']) {
        const altered = structuredClone(model);
        const receiptOp = altered.operations.find((o) => o.operationId ===
            'northstar.app:operation.custom_arrivals_action_receive_stock');
        Object.assign(receiptOp.documentPosting.roles, {
            [role]: lifecycle.receiveStock.location,
        });
        strict_1.default.equal(bindProgress(altered).status, 'refused', 'receipt changed its counted ' + role);
    }
    const edited = structuredClone(receipt);
    const step = edited.patches.at(-1);
    strict_1.default.ok(step.kind === 'declareLifecycle' && step.progress?.referenceMatch);
    step.progress.referenceMatch.sourceReference = match.targetReference;
    strict_1.default.equal((0, index_js_4.matchesLinkedDocument)(setup.authored, edited), false, 'accepted a substituted source item');
    strict_1.default.deepEqual((0, index_js_4.staffProgressTargets)(applied.authored, (0, index_js_4.staffLineReferenceTargets)(applied.authored)), [], 'a held line was offered as confirmed progress');
});
(0, node_test_1.default)('a signed supply receipt changes only its published open supply after confirmation', async () => {
    const { itemFlowsOf, stockSettlementRead, RECEIVED_STOCK_SURFACE_READER } = await import('../../packages/canonical-model/src/item-flow.js');
    const location = 'northstar.app:entity.location';
    const reference = { target: 'northstar.app:entity.item', label: 'Product' };
    const source = patch((0, index_js_4.draftLinkedDocument)(authored, location, 'Source requests', 'exactDecimal', {
        linesLabel: 'Entries',
        valueLabel: 'Requested',
        reference,
        columns: [{ label: 'Unit', format: 'shortCode' }],
        stock: 'supply',
    }));
    strict_1.default.ok(source.kind === 'changeSet');
    const plan = source.patches.at(-1);
    strict_1.default.ok(plan?.kind === 'declareItemFlow');
    const apply = (base, proposal) => {
        const result = (0, index_js_4.applyCustomizationPatches)(base, [proposal], undefined, true);
        strict_1.default.ok(result.status === 'applied', JSON.stringify(result.status === 'applied' ? null : result).slice(0, 1200));
        return result.authored;
    };
    const setup = apply(authored, source);
    const make = (base, stock = 'receiveAgainstSupply') => (0, index_js_4.draftLinkedDocument)(base, location, 'Arrivals', 'exactDecimal', {
        linesLabel: 'Entries',
        valueLabel: 'Arrived',
        reference,
        headerReference: { target: plan.recordType, label: 'Source' },
        stock,
    });
    const replacePlan = (change) => apply(authored, patch({
        ...source,
        patches: [...source.patches.slice(0, -1), { ...plan, ...change }],
    }));
    strict_1.default.equal(make(replacePlan({ direction: 'demand' })), null, 'a demand plan offered to settle incoming stock');
    // ROLLBACK-DRIFT-2: lines with a name of their own (`addLineTable.key`) are
    // that type's lines as much as `<type>_lines`.
    strict_1.default.deepEqual((0, index_js_4.receiptLineSource)(renamedLines(setup, plan.recordType), plan.recordType, true), renamedLines((0, index_js_4.receiptLineSource)(setup, plan.recordType, true), plan.recordType), 'lines under their own name are offered to no receipt');
    // The offer reads the plan here first; both it and the draft must refuse.
    strict_1.default.ok((0, index_js_4.receiptLineSource)(setup, plan.recordType, true), 'the published supply plan was not read');
    strict_1.default.equal((0, index_js_4.receiptLineSource)(replacePlan({ direction: 'demand' }), plan.recordType, true), null, 'a demand plan was read as the supply a receipt settles');
    const alreadySettled = replacePlan({
        settled: {
            kind: 'field',
            field: 'northstar.app:field.custom_source_requests_lines_line_number',
        },
    });
    strict_1.default.equal(make(alreadySettled), null, 'the receipt replaced an existing settlement field');
    const [before] = itemFlowsOf(setup);
    strict_1.default.ok(before);
    const plain = patch(make(setup, 'receiveAgainstLines'));
    strict_1.default.ok((0, index_js_4.matchesLinkedDocument)(setup, plain));
    strict_1.default.deepEqual(itemFlowsOf(apply(setup, plain)), [before], 'a quantity hold silently changed supply');
    const receipt = (0, index_js_4.preparePatchForRecording)(patch(make(setup)));
    strict_1.default.ok(receipt.kind === 'changeSet');
    strict_1.default.ok((0, index_js_4.matchesLinkedDocument)(setup, receipt), 'a supply receipt did not replay');
    const flow = receipt.patches.at(-1);
    strict_1.default.ok(flow?.kind === 'declareItemFlow', 'missing the confirmed receipt deduction');
    strict_1.default.deepEqual(flow, { ...plan, settled: { kind: 'lineStock' } }, 'a receipt redefined the source plan');
    const altered = structuredClone(receipt);
    Object.assign(altered.patches.at(-1), { settled: { kind: 'none' } });
    strict_1.default.equal((0, index_js_4.matchesLinkedDocument)(setup, altered), false, 'approval accepted a missing receipt deduction');
    strict_1.default.equal((0, index_js_4.applyCustomizationPatches)(alreadySettled, [receipt], undefined, true)
        .status, 'refused', 'a saved receipt replaced another settlement rule');
    const applied = apply(setup, receipt);
    const action = 'northstar.app:operation.custom_arrivals_action_receive_stock';
    strict_1.default.deepEqual(itemFlowsOf(applied), [{ ...before, settledStockOperationId: action }], 'the receipt did not update the original supply figure exactly once');
    // The arrival settles an order whose lines have a name of their own as well:
    // `declareItemFlow` finds the order by the link of its lines.
    for (const ending of OWN_ENDINGS) {
        const own = (design) => renamedLines(design, plan.recordType, ending);
        strict_1.default.deepEqual(itemFlowsOf(apply(own(setup), own(receipt))), [{ ...own(before), settledStockOperationId: action }], `goods cannot be received against lines called ${ending}`);
    }
    const read = stockSettlementRead(applied, action);
    strict_1.default.ok(read, 'the original source was missing from the receipt');
    strict_1.default.equal(read.hostQuantityFieldId, plan.quantity);
    strict_1.default.equal(read.hostItemRelationId, plan.item);
    strict_1.default.equal(read.takenState, 'northstar.app:state.custom_arrivals_received', 'supply counted a receipt before confirmation');
    // LOT-SERIAL-2 raised the shipped pages' own floor above this rung.
    const built = await (0, index_js_4.compileInSandbox)({
        ...sandboxRequest([source, receipt]),
        base: (0, without_line_numbers_js_1.withoutNumberInputs)(authored),
    });
    strict_1.default.ok(built.status === 'compiled', JSON.stringify(built.status === 'compiled' ? null : built).slice(0, 1500));
    const { projectionPayload } = await import('../compiler/helpers.js');
    const { compiled } = (0, index_js_4.parseSerializedRelease)(built.steps.at(-1).release);
    const catalog = projectionPayload(compiled, index_js_3.PROJECTION_FAMILY_IDS.operationCatalog);
    strict_1.default.deepEqual(stockSettlementRead(catalog, action), read, 'compiled receipt lost its source and confirmation binding');
    const { validateSurfaceLists } = await import('../../packages/canonical-model/src/surface-list.js');
    const model = (0, index_js_2.parseNormalizedApplicationPackageJson)((0, index_js_4.parseSerializedRelease)(built.steps.at(-1).release)
        .normalizedDefinitionBytes);
    strict_1.default.ok(model.languageVersion === 'v6');
    validateSurfaceLists(model);
    for (const [total, side] of [
        ['on_order', 'plus'],
        ['on_order', 'minus'],
        ['committed', 'plus'],
        ['committed', 'minus'],
    ]) {
        const changed = structuredClone(model);
        const stock = changed.surfaces.find((s) => s.surfaceId === 'northstar.app:surface.item_stock_list');
        strict_1.default.ok(stock && 'list' in stock && stock.list?.figures);
        const figures = stock.list.figures;
        const sum = figures.sums.find((entry) => entry.settledStock === action);
        const target = figures.totals?.find((entry) => entry.figureId === 'northstar.app:list_figure.item_stock_list_' + total);
        strict_1.default.ok(sum && target);
        target[side].push({ figure: sum.figureId });
        strict_1.default.throws(() => validateSurfaceLists(changed), (error) => error instanceof Error &&
            error.name === 'CanonicalModelError' &&
            'diagnostics' in error &&
            JSON.stringify(error.diagnostics).includes('a receipt can only reduce On order'), 'a confirmed receipt changed ' + total + ' ' + side);
    }
    const surfaceFloor = (candidate) => candidate.bundle.releaseManifest.projections.find((p) => p.familyId === index_js_3.PROJECTION_FAMILY_IDS.surfaceManifest).requiredRuntimeCapability.minimumVersion;
    strict_1.default.equal(RECEIVED_STOCK_SURFACE_READER, 114);
    strict_1.default.ok(surfaceFloor((0, index_js_4.parseSerializedRelease)(built.steps[0].release).compiled) <
        RECEIVED_STOCK_SURFACE_READER, 'plain supply raised the receipt reader');
    strict_1.default.equal(surfaceFloor(compiled), RECEIVED_STOCK_SURFACE_READER, 'an older reader could double count a confirmed receipt');
    strict_1.default.match(built.steps.at(-1).rendered.text, /less confirmed receipts on each line/u, 'approval omitted the receipt deduction');
});
(0, node_test_1.default)('a receipt widens both existing stock domains after dispatch is published', async () => {
    const { projectionPayload } = await import('../compiler/helpers.js');
    const { stockReceiveMembers } = await import('../../packages/canonical-model/src/inventory-document-posting.js');
    const location = 'northstar.app:entity.location';
    const common = {
        linesLabel: 'Entries',
        valueLabel: 'Requested',
        reference: { target: 'northstar.app:entity.item', label: 'Product' },
    };
    const chain = [];
    let current = authored;
    const publish = (label, options) => {
        const change = (0, index_js_4.preparePatchForRecording)(patch((0, index_js_4.draftLinkedDocument)(current, location, label, 'exactDecimal', options)));
        const next = (0, index_js_4.applyCustomizationPatches)(current, [change], undefined, true);
        strict_1.default.ok(next.status === 'applied');
        current = next.authored;
        chain.push(change);
    };
    publish('Dispatch orders', { ...common, stock: 'demandAndTakeWithCost' });
    publish('Source requests', {
        ...common,
        stock: 'supply',
        columns: [{ label: 'Unit', format: 'shortCode' }],
    });
    publish('Arrivals', {
        ...common,
        valueLabel: 'Arrived',
        stock: 'receiveAgainstSupplyWithCost',
        headerReference: {
            target: 'northstar.app:entity.custom_source_requests',
            label: 'Source',
        },
    });
    const built = await (0, index_js_4.compileInSandbox)(sandboxRequest(chain));
    strict_1.default.ok(built.status === 'compiled', 'adding a receipt after dispatch was refused as a retype');
    const projections = built.steps.map((step) => (0, index_js_4.parseSerializedRelease)(step.release).compiled);
    const transition = projectionPayload(projections[2], index_js_3.PROJECTION_FAMILY_IDS.storageTransition);
    const { movement, transaction } = stockReceiveMembers('northstar.app');
    strict_1.default.deepEqual(transition.elements
        .filter((e) => e.kind === 'widenEnumDomain')
        .map((e) => e.fieldId)
        .sort(), [movement.field, transaction.field].sort(), 'the receipt did not widen both stock constraints');
    for (const member of [movement, transaction]) {
        const options = (i) => projectionPayload(projections[i], index_js_3.PROJECTION_FAMILY_IDS.storageTarget)
            .entities.flatMap((e) => e.columns)
            .find((c) => c.canonicalFieldId === member.field).fieldContract
            .enumOptionIds;
        const before = options(1);
        strict_1.default.ok(before.includes(member.issue) &&
            before.includes(member.return) &&
            !before.includes(member.receive));
        strict_1.default.deepEqual(options(2), [...before, member.receive].sort(), 'the receipt changed an existing stock option');
    }
});
(0, node_test_1.default)('a signed priced supply receipt uses its own unit cost and currency without changing quantity-only receipts', async () => {
    const { stockSettlementRead, ITEM_FLOW_LISTS } = await import('../../packages/canonical-model/src/item-flow.js');
    const { projectionPayload } = await import('../compiler/helpers.js');
    const location = 'northstar.app:entity.location';
    const reference = { target: 'northstar.app:entity.item', label: 'Product' };
    const source = patch((0, index_js_4.draftLinkedDocument)(authored, location, 'Source requests', 'exactDecimal', {
        linesLabel: 'Entries',
        valueLabel: 'Requested',
        reference,
        columns: [{ label: 'Unit', format: 'shortCode' }],
        stock: 'supply',
    }));
    strict_1.default.ok(source.kind === 'changeSet');
    const plan = source.patches.at(-1);
    strict_1.default.ok(plan?.kind === 'declareItemFlow');
    const setup = (0, index_js_4.applyCustomizationPatches)(authored, [source], undefined, true);
    strict_1.default.ok(setup.status === 'applied');
    const build = (stock) => {
        const proposal = (0, index_js_4.draftLinkedDocument)(setup.authored, location, 'Arrivals', 'exactDecimal', {
            linesLabel: 'Entries',
            valueLabel: 'Arrived',
            reference,
            columns: [{ label: 'Estimate', format: 'exactDecimal' }],
            headerReference: { target: plan.recordType, label: 'Source' },
            stock,
        });
        strict_1.default.ok(proposal, 'no receipt proposal for ' + stock);
        const receipt = (0, index_js_4.preparePatchForRecording)(patch(proposal));
        strict_1.default.ok(receipt.kind === 'changeSet');
        const step = receipt.patches.at(-2);
        strict_1.default.ok(step?.kind === 'declareLifecycle' && step.receiveStock);
        return { receipt, roles: step.receiveStock };
    };
    const plain = build('receiveAgainstSupply');
    strict_1.default.ok((0, index_js_4.matchesLinkedDocument)(setup.authored, plain.receipt));
    strict_1.default.ok(!('unitCost' in plain.roles) && !('currency' in plain.roles), 'a quantity-only receipt acquired cost fields');
    const { receipt, roles } = build('receiveAgainstSupplyWithCost');
    const unitCost = 'northstar.app:field.custom_arrivals_lines_unit_cost';
    const currency = 'northstar.app:field.custom_arrivals_currency';
    strict_1.default.equal(roles.unitCost, unitCost, 'the receipt did not bind its own Unit cost');
    strict_1.default.equal(roles.currency, currency, 'the receipt did not bind its own Currency');
    strict_1.default.ok((0, index_js_4.matchesLinkedDocument)(setup.authored, receipt), 'the priced receipt did not replay');
    for (const key of ['unitCost', 'currency']) {
        const changed = structuredClone(receipt);
        const step = changed.patches.at(-2);
        strict_1.default.ok(step?.kind === 'declareLifecycle' && step.receiveStock);
        Object.assign(step.receiveStock, {
            [key]: key === 'unitCost'
                ? 'northstar.app:field.custom_arrivals_lines_estimate'
                : roles.unit,
        });
        strict_1.default.equal((0, index_js_4.matchesLinkedDocument)(setup.authored, patch(changed)), false, 'replayed a substituted ' + key);
        if (key === 'unitCost') {
            // The declarative editor can bind a different required decimal.
            // Approval must name what that operation actually reads.
            const alternative = await (0, index_js_4.compileInSandbox)(sandboxRequest([source, patch(changed)]));
            strict_1.default.ok(alternative.status === 'compiled');
            const approval = alternative.steps.at(-1).rendered.text;
            strict_1.default.ok(approval.includes('Each line uses its “Estimate” and the document “Currency” for stock valuation') && !approval.includes('Each line uses its “Unit cost”'), 'approval hid the configured cost column');
        }
        Reflect.deleteProperty(step.receiveStock, key);
        strict_1.default.equal((0, index_js_4.parseCustomizationPatch)(changed).status, 'invalid', 'a receipt omitted only ' + key);
    }
    const foreign = structuredClone(receipt);
    const foreignLines = foreign.patches.find((p) => p.kind === 'addLineTable');
    const priceIndex = foreignLines?.fields.findIndex((f) => f.label === 'Unit cost');
    strict_1.default.ok(foreignLines && priceIndex !== undefined && priceIndex >= 0);
    foreignLines.fields[priceIndex] = {
        label: 'Unit cost',
        required: true,
        type: 'money',
        currency: { kind: 'fixed', code: 'USD' },
    };
    const conflictingPrice = (0, index_js_4.applyCustomizationPatches)(setup.authored, [patch(foreign)], undefined, true);
    strict_1.default.equal(conflictingPrice.status === 'refused' && conflictingPrice.code, 'CUSTOMIZE_LINE_STOCK_INVALID', 'a fixed currency amount was treated as a price in the receipt currency');
    for (const change of [{ type: 'number' }, { precision: 37 }, { scale: 17 }]) {
        const changed = structuredClone(receipt);
        const lines = changed.patches.find((p) => p.kind === 'addLineTable');
        const price = lines?.fields.find((f) => f.label === 'Unit cost');
        strict_1.default.ok(price);
        if ('type' in change) {
            Reflect.deleteProperty(price, 'precision');
            Reflect.deleteProperty(price, 'scale');
        }
        Object.assign(price, change);
        strict_1.default.equal((0, index_js_4.matchesLinkedDocument)(setup.authored, patch(changed)), false, 'replayed a Unit cost with altered ' + Object.keys(change)[0]);
    }
    const built = await (0, index_js_4.compileInSandbox)(sandboxRequest([source, receipt]));
    strict_1.default.ok(built.status === 'compiled', JSON.stringify(built.status === 'compiled' ? null : built).slice(0, 1600));
    const step = built.steps.at(-1);
    const { compiled, normalizedDefinitionBytes } = (0, index_js_4.parseSerializedRelease)(step.release);
    const model = (0, index_js_2.parseNormalizedApplicationPackageJson)(normalizedDefinitionBytes);
    strict_1.default.ok(model.languageVersion === 'v6');
    const definition = model;
    for (const [id, label, kind] of [
        [unitCost, 'Unit cost', 'exactDecimalFieldType'],
        [currency, 'Currency', 'textFieldType'],
    ]) {
        const field = definition.fields.find((f) => f.fieldId === id);
        strict_1.default.equal(field?.presence, 'required', label + ' was optional');
        strict_1.default.equal(field.label, label);
        strict_1.default.equal(field.fieldType.kind, kind);
        if (field.fieldType.kind === 'exactDecimalFieldType') {
            strict_1.default.equal(field.fieldType.precision, 38);
            strict_1.default.equal(field.fieldType.scale, 18);
        }
    }
    strict_1.default.ok(model.logicalFields?.some((f) => f.fieldId === currency && f.logicalType === 'currencyCode'), 'Currency did not use a stored currency code');
    const family = index_js_3.PROJECTION_FAMILY_IDS.operationCatalog;
    strict_1.default.equal(compiled.bundle.releaseManifest.projections.find((p) => p.familyId === family)?.requiredRuntimeCapability.minimumVersion, 
    // LOT-SERIAL-2: its lines name a lot or serial, a later rung than the price.
    inventory_document_posting_js_1.STOCK_NUMBER_OPERATION_READER, 'a priced receipt used an older operation reader');
    strict_1.default.deepEqual((await import('../../packages/canonical-model/src/document-posting-engines.js')).postingOperationReaderFloors((0, without_line_numbers_js_1.withoutLineNumbers)(model)), [125], 'a priced receipt used an older operation reader');
    const action = 'northstar.app:operation.custom_arrivals_action_receive_stock';
    const catalog = projectionPayload(compiled, family);
    const op = catalog.operations.find((o) => o.operationId === action);
    strict_1.default.equal(op?.confirmation, 'humanRequired');
    strict_1.default.equal(op.documentPosting?.bindingVersion, 'documentStock/v5', 'the priced receipt lost its posting version');
    strict_1.default.equal(op.documentPosting.effect, 'receive');
    strict_1.default.equal(op.documentPosting.costing, 'actual', 'a priced receipt did not post actual cost');
    strict_1.default.equal(op.documentPosting.roles.costObject, 'northstar.app:relation.custom_arrivals_source');
    strict_1.default.equal(op.documentPosting.roles.effectiveAt, 'northstar.app:field.custom_arrivals_received_at');
    strict_1.default.equal(op.documentPosting.roles.unitCost, unitCost);
    strict_1.default.equal(op.documentPosting.roles.currency, currency);
    const { postedDeliveryPath } = await import('../../packages/canonical-model/src/posted-delivery.js');
    const target = 'northstar.app:entity.custom_arrivals_lines';
    const origin = postedDeliveryPath(definition, target);
    strict_1.default.ok(origin, 'missing posted delivery path');
    strict_1.default.deepEqual(origin, {
        operationId: action,
        deliveryEntityId: 'northstar.app:entity.custom_arrivals',
        deliveryLineEntityId: target,
        deliveryParentRelationId: 'northstar.app:relation.custom_arrivals_lines_parent',
        deliveryItemRelationId: 'northstar.app:relation.custom_arrivals_lines_product',
        deliveryQuantityFieldId: 'northstar.app:field.custom_arrivals_lines_arrived',
        deliveryUnitFieldId: 'northstar.app:field.custom_arrivals_lines_unit',
        deliveryUnitCostFieldId: unitCost,
        deliveryCurrencyFieldId: currency,
        measureId: 'northstar.app:measure.custom_arrivals',
        linkId: 'northstar.app:link.custom_arrivals',
        orderEntityId: plan.recordType,
        orderLineEntityId: plan.recordType + '_lines',
        orderParentRelationId: 'northstar.app:relation.custom_source_requests_lines_parent',
        orderItemRelationId: plan.item,
        orderQuantityFieldId: plan.quantity,
        orderUnitFieldId: 'northstar.app:field.custom_source_requests_lines_unit',
        originRelationId: 'northstar.app:relation.custom_arrivals_lines_origin',
    }, 'the charge resolved a different order or delivery');
    // ROLLBACK-DRIFT-2: the record type of lines with a name of their own is
    // read from the definition and from the operation catalog, never their ID.
    for (const ending of OWN_ENDINGS) {
        strict_1.default.deepEqual(postedDeliveryPath(renamedLines(definition, plan.recordType, ending), target), renamedLines(origin, plan.recordType, ending), `lines under their own name lost their order: ${ending}`);
        strict_1.default.equal(stockSettlementRead(renamedLines(catalog, plan.recordType, ending), action)?.hostEntityId, plan.recordType, `the released action does not know whose lines it settles: ${ending}`);
    }
    strict_1.default.equal(postedDeliveryPath(definition, origin.orderLineEntityId), null, 'order lines became posted deliveries');
    const link = definition.progressLinks.find((candidate) => candidate.id === origin.linkId);
    const withoutOrigin = {
        ...definition,
        progressLinks: definition.progressLinks.filter((candidate) => candidate !== link),
    };
    strict_1.default.equal(postedDeliveryPath(withoutOrigin, target), null, 'a receipt without an allocation became a posted source');
    strict_1.default.equal(postedDeliveryPath({ ...definition, progressLinks: [...definition.progressLinks, link] }, target), null, 'duplicate receipt paths were accepted');
    strict_1.default.equal(postedDeliveryPath({
        ...definition,
        operations: definition.operations.filter((o) => o.operationId !== action),
    }, target), null, 'a receipt without a posting operation was selected');
    strict_1.default.equal(postedDeliveryPath({ ...definition, surfaces: [] }, target), null, 'a receipt outside the supply plan was selected');
    const corrupt = structuredClone(definition);
    const operation = corrupt.operations.find((o) => o.operationId === action);
    Object.assign(operation, { confirmation: 'none' });
    strict_1.default.equal(postedDeliveryPath(corrupt, target), null, 'the path bypassed the progress binder');
    const unpriced = structuredClone(definition);
    const unpricedBlock = unpriced.operations.find((o) => o.operationId === action).documentPosting;
    const quantityRoles = Object.fromEntries(Object.entries(unpricedBlock.roles).filter(([key]) => key !== 'currency' && key !== 'unitCost'));
    Object.assign(unpricedBlock, {
        bindingVersion: 'documentStock/v4',
        costing: 'quantityOnly',
        roles: quantityRoles,
    });
    strict_1.default.equal(stockSettlementRead(unpriced, action)?.direction, 'supply');
    strict_1.default.equal(postedDeliveryPath(unpriced, target), null, 'a quantity-only receipt offered a posted price');
    const read = stockSettlementRead(catalog, action);
    strict_1.default.ok(read && read.direction === 'supply');
    strict_1.default.equal(read.hostQuantityFieldId, plan.quantity);
    strict_1.default.equal(read.hostItemRelationId, plan.item);
    strict_1.default.equal(read.takenState, 'northstar.app:state.custom_arrivals_received');
    for (const name of ITEM_FLOW_LISTS) {
        const surface = definition.surfaces.find((s) => s.surfaceId === 'northstar.app:surface.' + name);
        strict_1.default.ok(surface && 'list' in surface && surface.list?.figures);
        const matches = surface.list.figures.sums.filter((sum) => sum.settledStock === action);
        strict_1.default.equal(matches.length, 1, 'receipt must reduce supply once on ' + name);
        strict_1.default.equal(matches[0].rows.quantity, plan.quantity);
        strict_1.default.equal(matches[0].rows.match, plan.item);
        strict_1.default.equal(matches[0].sum, 'remaining');
    }
    strict_1.default.ok(step.rendered.text.includes('Each line uses its “Unit cost” and the document “Currency” for stock valuation. By default, confirmation records stock without creating a supplier bill or journal entry.'), 'review omitted the cost inputs or the limit on supplier bills and journals');
    strict_1.default.ok(step.rendered.text.includes('With stock accounting, an administrator must enable this action once; it stays on until a design changes how the action works.') &&
        step.rendered.text.includes('Confirmation debits inventory and credits the accrued liability for unbilled goods in one supported currency.') &&
        step.rendered.text.includes('Lines with zero booked value have no journal entries.') &&
        step.rendered.text.includes('Closed books or inactive accounts hold the journal. No supplier bill is created.'), 'approval omitted the separate receipt accounting decision');
    strict_1.default.doesNotMatch(step.rendered.text, /without a cost or journal entry/iu);
    // A separator may be part of either field name. Keep the same fields
    // and switch only the two roles in a declarative receipt.
    const alternateTerms = async (longPrice) => {
        const other = structuredClone(receipt);
        const header = other.patches.find((p) => p.kind === 'addRecordType');
        const lines = other.patches.find((p) => p.kind === 'addLineTable');
        const lifecycle = other.patches.at(-2);
        const amount = lines?.fields.find((f) => f.label === 'Estimate');
        strict_1.default.ok(header?.fields &&
            amount &&
            lifecycle?.kind === 'declareLifecycle' &&
            lifecycle.receiveStock);
        amount.label = 'Unit cost and the document FX';
        header.fields.push({
            label: 'FX and the document Currency',
            type: 'currency',
            required: true,
        });
        if (longPrice)
            lifecycle.receiveStock.unitCost =
                'northstar.app:field.custom_arrivals_lines_unit_cost_and_the_document_fx';
        else
            lifecycle.receiveStock.currency =
                'northstar.app:field.custom_arrivals_fx_and_the_document_currency';
        const alternate = await (0, index_js_4.compileInSandbox)(sandboxRequest([source, patch(other)]));
        strict_1.default.ok(alternate.status === 'compiled');
        return alternate.steps.at(-1).rendered.text;
    };
    const short = await alternateTerms(false);
    const long = await alternateTerms(true);
    strict_1.default.notEqual(short, long, 'different valuation bindings produced identical approval terms');
    strict_1.default.ok(short.includes('“Unit cost” and the document “FX and the document Currency”'));
    strict_1.default.ok(long.includes('“Unit cost and the document FX” and the document “Currency”'));
});
