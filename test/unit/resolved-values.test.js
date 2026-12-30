"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
require("../helpers/use-orders-design.js");
const starting_value_schema_js_1 = require("../../packages/canonical-model/src/starting-value-schema.js");
const civil_date_js_1 = require("../../packages/runtime/src/civil-date.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_child_process_1 = require("node:child_process");
const node_fs_1 = require("node:fs");
const node_os_1 = require("node:os");
const node_path_1 = require("node:path");
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const line_totals_js_1 = require("../../packages/canonical-model/src/line-totals.js");
const line_totals_fixture_js_1 = require("../helpers/line-totals-fixture.js");
const without_stated_total_js_1 = require("../helpers/without-stated-total.js");
const without_capability_moves_js_1 = require("../helpers/without-capability-moves.js");
const move_approval_js_1 = require("../../packages/canonical-model/src/move-approval.js");
const protocol_js_1 = require("../../packages/compiler/src/protocol.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const governed_storage_target_js_1 = require("../helpers/governed-storage-target.js");
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
const authored = JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8'));
const line = 'northstar.app:entity.sales_order_line';
const bind = (source) => (0, line_totals_js_1.bindLineTotals)((0, index_js_1.normalizeApplicationPackage)(source));
(0, node_test_1.default)('a civil pricing date stays literal and a captured instant uses the company calendar', async () => {
    const instant = '2020-04-17T00:00:00.000Z';
    const calendarAt = async (at) => {
        strict_1.default.equal(at.toISOString(), instant);
        return new Map([
            [0, { day: '2020-04-16', start: '2020-04-16T06:00:00.000Z' }],
        ]);
    };
    const saved = {
        schemaVersion: 'northstar.date-time-value/v1',
        instant,
        civil: '2020-04-17T09:00:00.000',
        offsetSeconds: 32400,
        zone: 'Asia/Tokyo',
        tzdbVersion: '2020a',
        zoneSource: { kind: 'perRecordIana' },
    };
    strict_1.default.equal(await (0, civil_date_js_1.pricingCivilDay)('2020-04-17', async () => strict_1.default.fail('civil input read a zone')), '2020-04-17');
    strict_1.default.equal(await (0, civil_date_js_1.pricingCivilDay)(saved, calendarAt), '2020-04-16');
    strict_1.default.equal(await (0, civil_date_js_1.pricingCivilDay)(instant, calendarAt), '2020-04-16');
    strict_1.default.equal(await (0, civil_date_js_1.pricingCivilDay)('2020-02-30', calendarAt), undefined);
});
(0, node_test_1.default)('a fresh release binds every price source and exposes no bootstrap line writer', (t) => {
    const directory = (0, node_fs_1.mkdtempSync)((0, node_path_1.join)((0, node_os_1.tmpdir)(), 'g15-release-'));
    t.after(() => (0, node_fs_1.rmSync)(directory, { recursive: true, force: true }));
    const output = (0, node_path_1.join)(directory, 'app.compiled');
    (0, node_child_process_1.execFileSync)(process.execPath, ['--import', 'tsx', 'apps/web/scripts/compile-app-release.ts'], {
        env: { ...process.env, NORTH_STAR_APP_COMPILED_PATH: output },
    });
    const { bootstrap, application } = (0, composed_application_runtime_js_1.parseCompiledApplication)((0, compiled_release_files_js_1.readCompiledRelease)(output));
    const empty = (0, index_js_1.parseNormalizedApplicationPackageJson)(bootstrap.normalizedDefinitionBytes);
    strict_1.default.equal(empty.fields.length, 0);
    strict_1.default.equal(empty.operations.length, 0);
    strict_1.default.equal(empty.storageMappings.length, 0);
    strict_1.default.ok(!('resolvedValues' in empty));
    const full = (0, index_js_1.parseNormalizedApplicationPackageJson)(application.normalizedDefinitionBytes);
    strict_1.default.ok('resolvedValues' in full && full.resolvedValues?.length);
    const bindings = (0, line_totals_js_1.bindLineTotals)(full);
    strict_1.default.ok(bindings.status === 'bound');
    for (const rule of (0, starting_value_schema_js_1.pricedValues)(full.resolvedValues)) {
        strict_1.default.ok(bindings.binding.resolved
            .get(rule.entityId)
            ?.some((field) => field.fieldId === rule.fieldId));
        for (const id of [
            rule.referenceQueryId,
            rule.tiers.tables.queryId,
            rule.tiers.tables.assignment.queryId,
            rule.tiers.rows.queryId,
        ]) {
            const query = full.queries.find((candidate) => candidate.queryId === id);
            strict_1.default.ok(query, id);
            strict_1.default.ok(full.storageMappings.some((mapping) => mapping.entity.targetId === query.sourceEntity.targetId), id);
        }
    }
});
(0, node_test_1.default)('G15 binds editor sources to storage IDs and pins them only on the declaring record writes', async () => {
    const bound = bind(authored);
    strict_1.default.ok(bound.status === 'bound');
    const rules = bound.binding.resolved.get(line);
    strict_1.default.ok(line_totals_js_1.compiledResolvedValuesSchema.safeParse(rules).success);
    strict_1.default.doesNotMatch(JSON.stringify(rules), /queryId|:query\./iu);
    const catalog = (0, semantic_operation_gateway_js_1.parsePinnedOperationCatalog)((await (0, governed_storage_target_js_1.governedProjection)(protocol_js_1.PROJECTION_FAMILY_IDS.operationCatalog)).payload);
    const writers = catalog.filter((op) => 'inputContract' in op && op.inputContract?.resolvedValues);
    strict_1.default.deepEqual(writers.map((op) => op.operationId).sort(), ['create', 'update'].map((verb) => 'northstar.app:operation.sales_order_line_' + verb));
    for (const op of writers) {
        strict_1.default.ok('inputContract' in op);
        strict_1.default.deepEqual(op.inputContract?.resolvedValues, rules);
        strict_1.default.equal(op.inputContract?.fields.find((f) => f.fieldId === rules[0].fieldId)
            ?.required, false);
    }
    const { application } = (0, composed_application_runtime_js_1.parseCompiledApplication)((0, compiled_release_files_js_1.readCompiledRelease)('apps/web/release/app.compiled'));
    strict_1.default.equal(application.compiled.bundle.releaseManifest.projections.find((p) => p.familyId === protocol_js_1.PROJECTION_FAMILY_IDS.operationCatalog)?.requiredRuntimeCapability.minimumVersion, 
    // X30 merge: the purchase order's declared staged amendment tops the
    // ladder, above the dated-resolution reader this release also needs.
    move_approval_js_1.STAGED_CHANGE_WRITER_OPERATION_READER);
    strict_1.default.ok(line_totals_js_1.DATED_RESOLUTION_OPERATION_READER < move_approval_js_1.STAGED_CHANGE_WRITER_OPERATION_READER);
    const undated = (0, without_capability_moves_js_1.withoutCapabilityMoves)((0, without_stated_total_js_1.withoutStatedTotal)(authored));
    const priceOnly = (0, line_totals_fixture_js_1.compileRental)(undated, []);
    strict_1.default.ok(priceOnly.status === 'compiled');
    strict_1.default.equal(priceOnly.bundle.releaseManifest.projections.find((p) => p.familyId === protocol_js_1.PROJECTION_FAMILY_IDS.operationCatalog)?.requiredRuntimeCapability.minimumVersion, line_totals_js_1.RESOLVED_VALUE_OPERATION_READER);
    const absent = { ...authored };
    delete absent.resolvedValues;
    const legacy = bind(absent);
    strict_1.default.ok(legacy.status === 'bound' && legacy.binding.resolved.size === 0);
});
(0, node_test_1.default)('G15 refuses mismatched source ownership, filtered queries, inferred evidence and incompatible decimals', () => {
    for (const [change, message] of [
        ['relation', /must belong/],
        ['query', /stored row queries/],
        ['writer', /one writer/],
        ['basis', /distinct basis/],
        ['amount', /compatible stored types/],
        ['input', /independent/],
    ]) {
        const source = structuredClone(authored);
        const rule = source.resolvedValues[0];
        switch (change) {
            case 'relation':
                rule.tiers.rows.relationId = rule.tiers.tables.assignment.relationId;
                break;
            case 'query':
                source.queries.find((q) => q.queryId === rule.tiers.rows.queryId).filter = {
                    kind: 'booleanPredicate',
                    schemaVersion: 'v6',
                    value: false,
                };
                break;
            case 'writer':
                rule.actorFieldId = rule.basisFieldId;
                break;
            case 'basis':
                rule.basis.fallback = rule.basis.ranked;
                break;
            case 'amount':
                rule.referenceValueFieldId = rule.referenceFieldId;
                break;
            case 'input':
                rule.tiers.rows.quantityFieldId = rule.fieldId;
                break;
        }
        const result = bind(source);
        strict_1.default.ok(result.status === 'refused', change);
        strict_1.default.match(result.message, message, change);
    }
});
(0, node_test_1.default)('G15 storage declarations reject editor-only table selection and display bindings', () => {
    for (const key of ['pick', 'getQueryId', 'labelFieldId']) {
        const source = structuredClone(authored);
        const tiers = source.resolvedValues[0].tiers;
        if (key === 'pick')
            tiers.pick = 'table';
        else
            tiers.tables[key] =
                key === 'getQueryId'
                    ? 'northstar.app:query.price_list_get'
                    : 'northstar.app:field.price_list_code';
        strict_1.default.throws(() => (0, index_js_1.normalizeApplicationPackage)(source), { name: 'CanonicalModelError', message: 'CANON_SCHEMA_INVALID' }, key);
    }
});
(0, node_test_1.default)('the shipped entry lookup index leads with list, item and minimum inside the storage scope', async () => {
    const target = await (0, governed_storage_target_js_1.governedStorageTarget)();
    const rule = authored.resolvedValues[0].tiers.rows;
    const link = target.relations.find((r) => r.relationId === rule.relationId);
    const entry = target.entities.find((e) => e.entityId === link.sourceEntityId);
    const columns = [
        'tenant_id',
        'environment_id',
        ...(entry.legalEntity ? [entry.legalEntity.column] : []),
        link.relationColumn.physicalName,
        ...[rule.referenceFieldId, rule.minimumFieldId].map((id) => entry.columns.find((c) => c.canonicalFieldId === id).physicalName),
    ];
    strict_1.default.ok(entry.indexes.some((index) => index.columnNames.join('/') === columns.join('/')), 'the shipped release has no composite lookup index');
});
(0, node_test_1.default)('dated selection requires native civil bounds, a declared permission and its own reader even at the default floor', () => {
    for (const change of ['range', 'permission', 'company', 'floor']) {
        const source = structuredClone(authored);
        const p = source.resolvedValues[0].selectionPolicy;
        if (change === 'range')
            p.rowRange.toFieldId = source.resolvedValues[0].tiers.rows.minimumFieldId;
        if (change === 'company')
            p.restrictFallbackFieldId = p.headerDateFieldId;
        if (change === 'permission')
            p.overridePermissionId = 'northstar.app:permission.unknown';
        if (change === 'floor')
            p.maximumReductionPercent = 10;
        strict_1.default.equal(bind(source).status, change === 'floor' ? 'bound' : 'refused', change);
    }
});
(0, node_test_1.default)('pricing rules may share a frozen date only when they read the same header date', () => {
    const source = structuredClone(authored);
    const first = source.resolvedValues[0];
    const second = structuredClone(first);
    const cloneField = (id) => {
        const newId = id + '_other';
        const field = source.fields.find((f) => f.fieldId === id);
        source.fields.push({
            ...field,
            fieldId: newId,
            orderKey: field.orderKey + 1000,
        });
        return newId;
    };
    for (const key of [
        'fieldId',
        'actorFieldId',
        'basisFieldId',
        'referenceValueFieldId',
        'tableFieldId',
        'sourceRowFieldId',
    ])
        second[key] = cloneField(first[key]);
    second.selectionPolicy.sourceRevisionFieldId = cloneField(first.selectionPolicy.sourceRevisionFieldId);
    source.resolvedValues.push(second);
    strict_1.default.equal(bind(source).status, 'bound');
    second.selectionPolicy.headerDateFieldId = cloneField(first.selectionPolicy.headerDateFieldId);
    strict_1.default.equal(bind(source).status, 'refused', 'conflicting header dates shared a frozen output');
});
(0, node_test_1.default)('the currency mutation compares the shipped display label with its distinct stored code', () => {
    const surface = authored.surfaces.find((s) => s.surfaceId.endsWith(':surface.sales_order_form'));
    const currency = surface.documentEditor.headerFields.find((f) => f.fieldId.endsWith(':field.sales_order_currency'));
    const usd = currency.presentation.options.find((o) => o.value === 'USD');
    strict_1.default.notEqual(usd.label, usd.value);
    const controls = JSON.parse((0, node_fs_1.readFileSync)('test/evidence/G15-PRICE-DATES.expected-red.json', 'utf8'));
    const mutation = controls.entries.find((c) => c.name === 'g15-stored-currency');
    strict_1.default.ok(mutation.replacement.includes(`= '${usd.value}' THEN '${usd.label}' ELSE`), 'the mutation must resolve USD to its actual non-null display label');
});
