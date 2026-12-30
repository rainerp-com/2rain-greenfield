"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const use_orders_design_js_1 = require("../helpers/use-orders-design.js");
const node_crypto_1 = require("node:crypto");
const unbound_permission_acknowledgement_js_1 = require("../../apps/web/scripts/unbound-permission-acknowledgement.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const report_revision_js_1 = require("../../packages/customization/src/report-revision.js");
const declared_report_js_1 = require("../../packages/canonical-model/src/declared-report.js");
const constants_js_1 = require("../../packages/canonical-model/src/constants.js");
const grouped_aggregate_js_1 = require("../../packages/canonical-model/src/grouped-aggregate.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const index_js_2 = require("../../packages/compiler/src/index.js");
const index_js_3 = require("../../packages/customization/src/index.js");
const helpers_js_1 = require("./helpers.js");
const archived_runtime_process_js_1 = require("../helpers/archived-runtime-process.js");
const archived_customization_runtime_js_1 = require("../helpers/archived-customization-runtime.js");
const reports_preceding_release_js_1 = require("../helpers/reports-preceding-release.js");
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
const inspection = {
    kind: 'addRecordType',
    label: 'Inspection',
    companyOwnership: 'entityOwned',
    fields: [
        { label: 'Name', type: 'text' },
        { label: 'Outcome', type: 'choice', options: ['Pass', 'Fail'] },
    ],
};
const entityId = 'northstar.app:entity.custom_inspection';
const parse = (input) => index_js_3.CustomizationPatchSchema.parse(input);
const recording = (input) => (0, index_js_3.preparePatchForRecording)(parse(input));
(0, node_test_1.default)('recording a company-owned type binds its access path once, including in a change set', () => {
    const fresh = { ...inspection, companyAccessIndex: index_js_1.COMPANY_ACCESS_INDEX };
    strict_1.default.deepEqual(recording(inspection), fresh);
    strict_1.default.deepEqual(recording({
        kind: 'changeSet',
        patches: [inspection, { ...inspection, label: 'Visit' }],
    }), {
        kind: 'changeSet',
        patches: [fresh, { ...fresh, label: 'Visit' }],
    });
    strict_1.default.deepEqual(parse(inspection), inspection);
    const shared = { ...inspection, companyOwnership: 'tenantShared' };
    strict_1.default.deepEqual(recording(shared), shared);
    strict_1.default.throws(() => parse({ ...shared, companyAccessIndex: index_js_1.COMPANY_ACCESS_INDEX }), /company ownership/iu);
});
(0, node_test_1.default)('the new Inspection declares one named, same-plan secondary index and its own reader floor', async () => {
    const { compiled } = await (0, reports_preceding_release_js_1.compileReportFixture)([recording(inspection)]);
    const target = (0, helpers_js_1.projectionPayload)(compiled, index_js_2.PROJECTION_FAMILY_IDS.storageTarget);
    const indexes = target.entities
        .find((e) => e.entityId === entityId)
        .indexes.filter((i) => i.indexKind === 'reportAccess');
    strict_1.default.equal(indexes.length, 1);
    const [index] = indexes;
    strict_1.default.equal(index.physicalName, 'nsm_i_57kahsinwt3fo73cpq5mduuaqnwmyh6a7jjowaafqx5jvwtbwnsa');
    strict_1.default.deepEqual(index.columnNames, [
        'tenant_id',
        'environment_id',
        'legal_entity_id',
        'record_id',
    ]);
    const plan = (0, helpers_js_1.projectionPayload)(compiled, index_js_2.PROJECTION_FAMILY_IDS.storageTransition);
    const elements = plan.elements.filter((e) => e.kind === 'createIndex' && e.physicalObjectName === index.physicalName);
    strict_1.default.equal(elements.length, 1);
    strict_1.default.equal(elements[0].classification.preparationValidity, 'preApprovalInert');
    const table = plan.elements.find((e) => e.kind === 'createTable' && e.subjectId === entityId);
    strict_1.default.ok(table);
    strict_1.default.deepEqual(elements[0].declaredDependencyIds, [table.elementId]);
    strict_1.default.equal(compiled.bundle.releaseManifest.projections.find((p) => p.familyId === index_js_2.PROJECTION_FAMILY_IDS.surfaceManifest)?.requiredRuntimeCapability.minimumVersion, index_js_1.COMPANY_ACCESS_INDEX_READER);
});
(0, node_test_1.default)('an archived pre-key company-owned Inspection reproduces every release byte, root and floor and adds zero indexes on replay', async () => {
    const chain = [
        parse(inspection),
        parse({
            kind: 'arrangeLayout',
            surface: 'northstar.app:surface.custom_inspection_list',
            relabel: [
                {
                    field: 'northstar.app:field.custom_inspection_outcome',
                    label: 'Result',
                },
            ],
        }),
    ];
    await (0, archived_runtime_process_js_1.withArchivedCustomizationRuntime)(reports_preceding_release_js_1.reportsPredecessor, async (run) => {
        const historical = (await run(`
      import { readFile } from 'node:fs/promises';
      import { readUnboundPermissionAcknowledgementFor } from './apps/web/scripts/unbound-permission-acknowledgement.ts';
      import { parseCompiledApplication } from './packages/postgres-provider/src/composed-application-runtime.ts';
      import { compileInSandbox, serializeRelease } from './packages/customization/src/index.ts';
      const path = 'apps/web/release/app.authored.json';
      const request = {
        acknowledgement: readUnboundPermissionAcknowledgementFor(path,'northstar.app:package.application'),
        base: JSON.parse(await readFile(path,'utf8')), chain: JSON.parse(await readFile(process.argv[2],'utf8')),
        tip: serializeRelease(parseCompiledApplication(JSON.parse(await readFile('apps/web/release/app.compiled.json','utf8'))).application),
      };
      const result = await compileInSandbox(request);
      if(result.status !== 'compiled') throw new Error(JSON.stringify(result));
      console.log(JSON.stringify({request,releases:result.steps.map(s => s.release)}));
    `, chain));
        const current = await (0, archived_customization_runtime_js_1.compileHistoricalTenantEnvelope)(historical.request);
        strict_1.default.ok(current.status === 'compiled', current.status === 'compiled' ? '' : JSON.stringify(current));
        for (const [i, step] of current.steps.entries()) {
            const prior = historical.releases[i];
            strict_1.default.equal(step.release.releaseRoot, prior.releaseRoot);
            strict_1.default.equal(step.release.normalizedDefinitionBytesBase64, prior.normalizedDefinitionBytesBase64);
            strict_1.default.deepEqual(step.release, prior);
            const { compiled } = (0, index_js_3.parseSerializedRelease)(step.release);
            const target = (0, helpers_js_1.projectionPayload)(compiled, index_js_2.PROJECTION_FAMILY_IDS.storageTarget);
            const type = target.entities.find((e) => e.entityId === entityId);
            strict_1.default.ok(type.legalEntity);
            strict_1.default.equal(type.indexes.filter((index) => index.indexKind === 'reportAccess')
                .length, 0);
            strict_1.default.ok(compiled.bundle.releaseManifest.projections.find((p) => p.familyId === index_js_2.PROJECTION_FAMILY_IDS.surfaceManifest).requiredRuntimeCapability.minimumVersion <
                index_js_1.COMPANY_ACCESS_INDEX_READER);
        }
        strict_1.default.deepEqual((0, index_js_3.storageElements)((0, index_js_3.parseSerializedRelease)(current.steps[1].release).compiled).filter((e) => e.kind === 'createIndex'), []);
    });
});
// The archived replay above runs its base in an archived tree, so this is the
// test that compiles a pre-key type with the present compiler.
(0, node_test_1.default)('a pre-key company-owned type compiles today without a company index, an index build or its reader floor', async () => {
    const { compiled } = await (0, reports_preceding_release_js_1.compileReportFixture)([parse(inspection)]);
    const type = (0, helpers_js_1.projectionPayload)(compiled, index_js_2.PROJECTION_FAMILY_IDS.storageTarget).entities.find((e) => e.entityId === entityId);
    strict_1.default.ok(type.legalEntity);
    strict_1.default.deepEqual(type.indexes.filter((i) => i.indexKind === 'reportAccess'), [], 'a type recorded before the key gained a company index');
    strict_1.default.deepEqual((0, helpers_js_1.projectionPayload)(compiled, index_js_2.PROJECTION_FAMILY_IDS.storageTransition).elements.filter((e) => e.kind === 'createIndex' &&
        e.physicalObjectName ===
            'nsm_i_57kahsinwt3fo73cpq5mduuaqnwmyh6a7jjowaafqx5jvwtbwnsa'), [], 'a type recorded before the key planned an index build');
    strict_1.default.ok(compiled.bundle.releaseManifest.projections.find((p) => p.familyId === index_js_2.PROJECTION_FAMILY_IDS.surfaceManifest).requiredRuntimeCapability.minimumVersion < index_js_1.COMPANY_ACCESS_INDEX_READER, 'a type recorded before the key needs the company index reader');
});
(0, node_test_1.default)('Invoice source declares its two civil dates and partitions fractional balances by the stored sales currency', () => {
    const authored = (0, index_js_1.parseAuthoredApplicationPackageJson)(JSON.stringify((0, use_orders_design_js_1.ordersDesign)()));
    strict_1.default.ok(authored.languageVersion === 'v6');
    const revision = (0, index_js_1.normalizeApplicationPackage)(authored);
    const invoice = revision.entities.find((entity) => entity.entityId === 'northstar.app:entity.customer_invoice');
    const source = invoice.reportSource;
    strict_1.default.deepEqual(source.dates?.map(({ fieldId, basis }) => [fieldId, basis]), ['invoice_date', 'due_date'].map((name) => [
        `northstar.app:field.customer_invoice_${name}`,
        'civilDate',
    ]));
    const amount = source.amounts.find((a) => a.fieldId.endsWith('_balance'));
    const currency = amount.currency;
    strict_1.default.ok(currency.kind === 'stored');
    const measure = {
        id: 'balance',
        operator: 'sum',
        fieldId: amount.fieldId,
        currency,
        scale: 18,
    };
    const fact = (code, balance) => ({
        customer: 'Rain',
        [currency.fieldId]: code,
        [amount.fieldId]: balance,
    });
    const actual = (0, grouped_aggregate_js_1.evaluateGroupedFacts)(['customer'], [measure], [
        fact('CAD', '10.25'),
        fact('CAD', '1.75'),
        fact('USD', '4.00'),
        fact('EUR', '-0.125'),
        fact('EUR', null),
        fact(null, '0.987'),
        fact('ZZZ', '1.0'),
    ]);
    const rows = actual.groups.map(({ partition, cells }) => [
        partition,
        cells[0].value,
        cells[0].recordsWithoutMeasure,
    ]);
    strict_1.default.deepEqual(rows, [
        [{ kind: 'currency', code: 'CAD' }, '12.000000000000000000', 0],
        [{ kind: 'currency', code: 'USD' }, '4.000000000000000000', 0],
        [{ kind: 'currency', code: 'EUR' }, '-0.125000000000000000', 1],
        [{ kind: 'noCurrency' }, '1.987000000000000000', 0],
    ]);
    strict_1.default.deepEqual(actual.totals, actual.groups.map((r) => ({ ...r, keys: [] })));
    strict_1.default.deepEqual((0, grouped_aggregate_js_1.evaluateGroupedFacts)([], [measure], []).totals, []);
    strict_1.default.deepEqual(constants_js_1.CURRENCY_MINOR_UNITS_V0, { CAD: 2, USD: 2 });
});
(0, node_test_1.default)('amount operands must resolve locally and fixed currencies require the stored scale to equal the minor unit', () => {
    const make = (currency) => {
        const def = (0, use_orders_design_js_1.ordersDesign)();
        const entities = def.entities;
        entities.find((e) => e.reportSource).reportSource.amounts[0].currency =
            currency;
        return () => (0, index_js_1.normalizeApplicationPackage)(def);
    };
    strict_1.default.throws(make({ kind: 'fixed', currencyCode: 'CAD' }), /CANON_REPORT_SOURCE_INVALID/u);
    strict_1.default.throws(make({
        kind: 'stored',
        fieldId: 'northstar.app:field.customer_invoice_state',
        codes: ['EUR'],
    }), /CANON_REPORT_SOURCE_INVALID/u);
});
(0, node_test_1.default)('report discovery requires the canonical literal-true filter contract', () => {
    const catalog = structuredClone((0, use_orders_design_js_1.ordersDesign)());
    const target = (0, report_revision_js_1.reportTargets)(catalog).find((t) => t.source.queryId.endsWith(':query.customer_invoice_list'));
    const list = target.source.listSurfaceId;
    const query = catalog.queries.find((q) => q.queryId === target.source.queryId);
    const literal = {
        kind: 'booleanPredicate',
        schemaVersion: constants_js_1.ADOPTED_LANGUAGE_VERSION,
        value: true,
    };
    query.filter = literal;
    strict_1.default.ok((0, declared_report_js_1.reportOffer)(catalog, list));
    for (const filter of [
        { ...literal, schemaVersion: 'unknown' },
        { ...literal, extra: true },
        { ...literal, value: false },
    ]) {
        query.filter = filter;
        strict_1.default.equal((0, declared_report_js_1.reportOffer)(catalog, list), null, 'unrecognized or filtered collections must be unavailable');
    }
});
(0, node_test_1.default)('a report keeps selected contracts across list edits, renames and retirement, and refuses a removed operand or stale predecessor', () => {
    const def = (0, use_orders_design_js_1.ordersDesign)();
    const catalog = def;
    const target = (0, report_revision_js_1.reportTargets)(catalog).find((t) => t.source.queryId.endsWith(':query.customer_invoice_list'));
    const id = (end) => target.fields.find((f) => f.operand.fieldId.endsWith(end)).operand.fieldId;
    const choices = index_js_1.ReportChoicesSchema.parse({
        dimensions: [{ kind: 'direct', fieldId: id('_customer_party_id') }],
        filters: [{ kind: 'dateRange', fieldId: id('_invoice_date') }],
        measures: [
            {
                kind: 'inline',
                measureId: 'northstar.app:measure.custom_balance',
                label: 'Balance',
                operator: { kind: 'sum', fieldId: id('_balance') },
            },
        ],
        outputs: [{ kind: 'table' }, { kind: 'csv' }],
    });
    const first = (0, report_revision_js_1.draftReport)(target, 'Balance by customer', choices);
    const apply = (base, chain) => (0, index_js_3.applyCustomizationPatches)(base, chain);
    const active = apply(def, [first]);
    strict_1.default.equal(active.status, 'applied');
    strict_1.default.ok(active.status === 'applied');
    const nextTarget = (0, report_revision_js_1.reportTargets)(active.authored).find((t) => t.source.queryId === target.source.queryId);
    const rename = (0, report_revision_js_1.draftReport)(nextTarget, 'Customer balance', undefined, first.reportId);
    const stale = apply(def, [
        first,
        rename,
        { ...rename, revisionId: (0, node_crypto_1.randomUUID)() },
    ]);
    strict_1.default.equal(stale.status, 'refused');
    const retire = (0, report_revision_js_1.draftReport)(nextTarget, 'Balance by customer', undefined, first.reportId, 'retired');
    strict_1.default.equal(apply(def, [first, retire, { ...rename, revisionId: (0, node_crypto_1.randomUUID)() }]).status, 'refused');
    const relabel = structuredClone(catalog);
    relabel.fields.find((f) => f.fieldId === id('_balance')).label =
        'Open amount';
    strict_1.default.equal(apply(relabel, [first, rename]).status, 'applied');
    const removed = structuredClone(catalog);
    removed.fields.find((f) => f.fieldId === id('_balance')).lifecycle =
        'retired';
    strict_1.default.deepEqual(apply(removed, [first]), {
        status: 'refused',
        code: 'CUSTOMIZE_REPORT_CONFLICT',
        patchIndex: 0,
        message: '“Balance” cannot be used here the way it was chosen: the list no longer shows it to reports, or it is another kind of field. Choose it again, or leave it out.',
        subject: id('_balance'),
    });
    strict_1.default.equal(apply(removed, [first, retire]).status, 'applied');
    const broken = {
        ...first,
        body: { ...first.body, outputs: [{ kind: 'chart' }] },
    };
    strict_1.default.equal(index_js_3.CustomizationPatchSchema.safeParse(broken).success, false);
    strict_1.default.equal(index_js_3.CustomizationPatchSchema.safeParse({
        kind: 'changeSet',
        patches: [first, broken],
    }).success, false);
});
(0, node_test_1.default)('report publish alone plans the Invoice date index in the approved attempt and registers a grouped query with the same physical key', async () => {
    const def = (0, use_orders_design_js_1.ordersDesign)();
    const target = (0, report_revision_js_1.reportTargets)(def).find((t) => t.source.queryId.endsWith(':query.customer_invoice_list'));
    const field = (end) => target.fields.find((f) => f.operand.fieldId.endsWith(end)).operand.fieldId;
    const revision = (0, report_revision_js_1.draftReport)(target, 'Balances', index_js_1.ReportChoicesSchema.parse({
        dimensions: [{ kind: 'direct', fieldId: field('_customer_party_id') }],
        filters: [{ kind: 'dateRange', fieldId: field('_invoice_date') }],
        measures: [
            {
                kind: 'inline',
                measureId: 'northstar.app:measure.custom_balance',
                label: 'Balance',
                operator: { kind: 'sum', fieldId: field('_balance') },
            },
        ],
        outputs: [{ kind: 'table' }, { kind: 'csv' }],
    }));
    const app = (0, composed_application_runtime_js_1.parseCompiledApplication)((0, compiled_release_files_js_1.readCompiledRelease)('apps/web/release/app.compiled')).application;
    const storage = (compiled) => (0, helpers_js_1.projectionPayload)(compiled, index_js_2.PROJECTION_FAMILY_IDS.storageTarget);
    strict_1.default.deepEqual(storage(app.compiled)
        .entities.find((e) => e.entityId === target.source.entityId)
        .indexes.filter((i) => i.indexKind === 'reportAccess'), []);
    const result = await (0, index_js_3.compileInSandbox)({
        base: def,
        tip: (0, index_js_3.serializeRelease)(app),
        chain: [revision],
        acknowledgement: (0, unbound_permission_acknowledgement_js_1.readUnboundPermissionAcknowledgementFor)('apps/web/release/app.authored.json', 'northstar.app:package.application'),
    });
    strict_1.default.ok(result.status === 'compiled', result.status === 'compiled' ? '' : JSON.stringify(result));
    const { compiled } = (0, index_js_3.parseSerializedRelease)(result.steps[0].release);
    const registrations = (0, helpers_js_1.projectionPayload)(compiled, index_js_2.PROJECTION_FAMILY_IDS.queryCatalog).groupedReports;
    strict_1.default.equal(registrations.length, 1);
    const registration = registrations[0];
    strict_1.default.equal(registration.profile, 'northstar.query-aggregate-profile/v2');
    strict_1.default.equal(registration.resultContract, 'northstar.grouped-query-result/v1');
    strict_1.default.equal(registration.legalEntityScope.cardinality, 'exactlyOne');
    const entity = storage(compiled).entities.find((e) => e.entityId === target.source.entityId);
    const [idx] = entity.indexes.filter((i) => i.indexKind === 'reportAccess');
    strict_1.default.ok(idx);
    strict_1.default.deepEqual(registration.accessPath, {
        table: entity.physicalTableName,
        index: idx.physicalName,
        keys: [
            'tenant_id',
            'environment_id',
            'legal_entity_id',
            entity.columns.find((c) => c.canonicalFieldId === field('_invoice_date'))
                .physicalName,
            'record_id',
        ],
    });
    const elements = (0, helpers_js_1.projectionPayload)(compiled, index_js_2.PROJECTION_FAMILY_IDS.storageTransition).elements.filter((e) => e.kind === 'createIndex');
    strict_1.default.deepEqual(elements.map((e) => [
        e.physicalObjectName,
        e.classification.preparationValidity,
    ]), [[idx.physicalName, 'deferredOnlineFamily']]);
});
