import { projectionPayload } from '../../../test/compiler/helpers.js';
import { ownCostReads } from '../../../packages/canonical-model/src/item-costs.js';
import { PROJECTION_FAMILY_IDS } from '../../../packages/compiler/src/index.js';
import { customPermissionBindings } from '../../../packages/customization/src/index.js';
import { parseCompiledApplication } from '../../../packages/postgres-provider/src/composed-application-runtime.js';
import { governedProjection } from '../../../test/helpers/governed-storage-target.js';
import { scriptElements } from '../../../test/helpers/visible-text.js';
import { InventoryPostingError } from '../../../packages/postgres-provider/src/inventory-posting-error.js';
import { BusinessWriteFenceError } from '../../../packages/postgres-provider/src/write-fence.js';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { createHash } from 'node:crypto';
import { SURFACE_CLIENT_CSP_HASH, SURFACE_CLIENT_SCRIPT, } from '../src/surface-client.js';
import { CanonicalIdSchema, STATUS_ROLES, baseLayout, layoutDigest, normalizeApplicationPackage, SurfaceCompositionSchema, SurfaceDocumentEditorSchema, SurfaceListSchema, } from '@north-star/canonical-model';
import { RequestRuntimeViewLoadError, } from '@north-star/postgres-provider/request-runtime-view-service';
import { approvalFactRows, approvalFieldLabels, } from '../../../packages/runtime/src/approval-card.js';
import * as listBehavior from '../../../packages/runtime/src/list-behavior/index.js';
import { ModuleRuntimeInterpreterError } from '../../../packages/postgres-provider/src/module-runtime-interpreter.js';
import { AuthenticatedRequestEntryAdapter, } from '../../../packages/runtime/src/request-context.js';
import { AuthenticatedRequestRuntimeEntryAdapter, REQUEST_RUNTIME_VIEW_REFUSAL_CODES, RequestRuntimeViewRefusalError, } from '../../../packages/runtime/src/request-runtime-view.js';
import * as resolveByName from '../../../packages/runtime/src/resolve-by-name.js';
import * as operationGateway from '../../../packages/runtime/src/semantic-operation-gateway.js';
import * as queryGateway from '../../../packages/runtime/src/semantic-query-gateway.js';
import { MAPPED_OPERATION_ERROR_NAMES, MAPPED_QUERY_ERROR_NAMES, operationMessageRef, } from '../src/gateway-error-codes.js';
import { createSurfaceRuntimeServer } from '../src/app-server.js';
import { MESSAGE_PLACEMENTS, OPERATION_DIAGNOSTIC_CODES, QUERY_DIAGNOSTIC_CODES, REFUSED_MESSAGE_PLACEMENTS, SURFACE_MESSAGE_CATALOG, SURFACE_MESSAGE_CODES, messageStatusRole, } from '../src/message-catalog.js';
import { REGISTERED_SURFACE_COMPONENT_IDS, SURFACE_SLOT_RESOLUTION_STATES, renderChargeSources, renderRegisteredSurfaceComponent, surfaceHasUnsupportedComponent, surfaceSupportsRuntimeIntent, } from '../src/component-registry.js';
import { readDemoCompiledFixture } from '../src/demo-runtime.js';
import { composedApplicationDefinition } from '../../../packages/domain/src/app/builder.js';
import { declaredCellText, declaredListArguments, declaredListCsv, declaredRowAction, figureBandLabel, overdueDays, readDeclaredListState, shortMarked, startOfTodayUtc, viewNeedsProgress, viewNeedsSupply, withheldProgressQuery, withheldSupplyQuery, } from '../src/list-declaration.js';
import { offeredSurfaceOperations, renderSurfaceRuntime, savedPayablePrefill, taskRecoveryNotice, withStaffSession, } from '../src/surface-runtime.js';
import { INTENT_RENDERED_ARITY, fieldPreviewPair, readCompiledSurfaceManifest, } from '../src/surface-contract.js';
import { compositionNextStep, compositionProgressionStates, renderCompositionAlerts, renderCompositionChildren, renderCompositionHeader, renderCompositionProgression, } from '../src/surface-composition.js';
import { renderLauncherAction, renderLauncherScan, renderLauncherTiles, } from '../src/surface-launcher.js';
import { entryCompanyChoice } from '../src/workspace-entry.js';
import { createValuesFor } from '../src/document-editor.js';
import { compiledFixturePath, demoEntry, webRoot } from './helpers.js';
import { readCompiledRelease } from '../scripts/compiled-release-files.js';
/**
 * BUILT-IN-OUT-1: a company's own records, made in Customize. The designs read
 * the release from the root of the repository; this suite stands in apps/web.
 */
async function fromRoot(make) {
    const here = process.cwd();
    process.chdir(join(webRoot, '../..'));
    try {
        return await make();
    }
    finally {
        process.chdir(here);
    }
}
const APP_SERVER_RUNTIME_VIEW_REFUSAL_IMPORT = "import { RequestRuntimeViewRefusalError } from '@north-star/runtime/request-runtime-view';\n";
test('script-free pages retain a CSP that exactly pins the owned Task enhancement', async () => {
    const server = createSurfaceRuntimeServer(demoEntry());
    const baseUrl = await listen(server);
    try {
        const response = await fetch(baseUrl);
        const html = await response.text();
        assert.doesNotMatch(html, /<script\b/iu);
        const assertPinned = (document, csp) => {
            const scripts = scriptElements(document);
            assert.equal(scripts.length, 1);
            const hash = `sha256-${createHash('sha256').update(scripts[0].body).digest('base64')}`;
            assert.equal(csp.match(/script-src ([^;]+)/)?.[1], `'${hash}'`);
            assert.equal(hash, SURFACE_CLIENT_CSP_HASH);
        };
        const csp = response.headers.get('content-security-policy');
        const enhanced = html.replace('</body>', `<script>${SURFACE_CLIENT_SCRIPT}</script></body>`);
        assertPinned(enhanced, csp);
        assert.throws(() => assertPinned(enhanced.replace('</body>', '<script>void 0</script></body>'), csp));
        assert.throws(() => assertPinned(enhanced.replace('</body>', '<script src="/unexpected.js"></script></body>'), csp));
        assert.throws(() => assertPinned(enhanced.replace('<script>', '<script>void 0;'), csp));
        // A second script in another case, closed with a space, still counts.
        assert.throws(() => assertPinned(enhanced.replace('</body>', '<SCRIPT>void 0</script >\n</body>'), csp));
        assert.throws(() => assertPinned(enhanced, csp.replace(SURFACE_CLIENT_CSP_HASH, 'sha256-forged')));
        assert.deepEqual(REFUSED_MESSAGE_PLACEMENTS, ['modal', 'toast']);
    }
    finally {
        await close(server);
    }
});
function assertAppServerRuntimeRefusalBoundary(source) {
    const occurrences = source.split(APP_SERVER_RUNTIME_VIEW_REFUSAL_IMPORT).length - 1;
    if (occurrences !== 1) {
        throw new Error('app-server must import exactly one runtime-owned refusal declaration');
    }
    if (/postgres-provider/u.test(source)) {
        throw new Error('app-server may not import a postgres-provider authority');
    }
}
const PROVIDER_CODES_MISSING_FROM_RUNTIME = Object.freeze({});
const RUNTIME_CODES_MISSING_FROM_PROVIDER = Object.freeze({});
test('checked-in shell artifact is parse-normalized deterministic compiler output', () => {
    execFileSync(process.execPath, [
        '--import',
        'tsx',
        `${webRoot}/scripts/compile-demo-release.ts`,
        '--check',
    ], { cwd: `${webRoot}/../..`, stdio: 'pipe' });
});
test('navigation is emitted only from the compiled surface projection', async () => {
    const fixture = readDemoCompiledFixture(compiledFixturePath);
    const projection = projectionRecord(fixture, 'surface');
    const payload = record(projection.payload);
    const compiledSurfaces = arrayOfRecords(payload.surfaces);
    const compiledLabels = compiledSurfaces.map((surface) => String(surface.label));
    const rendererSource = readFileSync(`${webRoot}/src/surface-runtime.ts`, 'utf8');
    const registrySource = readFileSync(`${webRoot}/src/component-registry.ts`, 'utf8');
    for (const label of compiledLabels) {
        assert.equal(rendererSource.includes(`>${label}<`), false);
        assert.equal(registrySource.includes(`>${label}<`), false);
    }
    const html = await demoEntry().run({}, (view) => renderSurfaceRuntime(view, '/').html);
    const positions = compiledLabels.map((label) => html.indexOf(`>${label}<`));
    assert.ok(positions.every((position) => position >= 0));
    assert.deepEqual([...positions].sort((left, right) => left - right), positions);
});
test('the card of a request says the reviewed instant and zone for a staged date-time entry', async () => {
    const field = 'northstar.app:field.expense_due';
    const html = await demoEntry().run({}, (view) => approvalFactRows({
        approvalId: '10000000-0000-4000-8000-000000000001',
        kind: 'change',
        recordId: '10000000-0000-4000-8000-000000000002',
        recordType: 'northstar.app:entity.expense',
        companyId: '10000000-0000-4000-8000-000000000003',
        operationId: 'northstar.app:operation.expense_update',
        requestedBy: '10000000-0000-4000-8000-000000000004',
        input: { patch: { [field]: { civil: '2027-01-12T09:00:00' } } },
        resolvedDateTimes: {
            [field]: {
                schemaVersion: 'northstar.date-time-value/v1',
                instant: '2027-01-12T14:00:00.000Z',
                civil: '2027-01-12T09:00:00.000',
                offsetSeconds: -18_000,
                zone: 'America/Toronto',
                tzdbVersion: '2026b',
                zoneSource: { kind: 'perRecordIana' },
            },
        },
        status: 'PENDING',
        decidedBy: null,
        decisionReason: null,
    }, approvalFieldLabels(view))
        .map(({ label, value }) => `${label}: ${value}`)
        .join('\n'));
    assert.match(html, /2027-01-12 09:00:00\.000 America\/Toronto \(2027-01-12T14:00:00\.000Z\)/u);
});
test('renderer accepts one issued view and has no ambient release access', async () => {
    const view = await demoEntry().run({}, (issued) => issued);
    const manifest = readCompiledSurfaceManifest(view);
    assert.equal(manifest.surfaces.length, 4);
    assert.throws(() => renderSurfaceRuntime({ ...view }, '/'), /must be issued/);
    for (const relativePath of [
        'src/component-registry.ts',
        'src/surface-contract.ts',
        'src/surface-runtime.ts',
    ]) {
        const source = readFileSync(`${webRoot}/${relativePath}`, 'utf8');
        assert.doesNotMatch(source, /ActiveReleasePointer|releaseRepository|global[A-Z][A-Za-z]*Release|process\.env|postgres-provider|node:fs/);
    }
    const serverSource = readFileSync(`${webRoot}/src/app-server.ts`, 'utf8');
    assert.doesNotMatch(serverSource, /ActiveReleasePointer|releaseRepository|global[A-Z][A-Za-z]*Release|process\.env|node:fs/);
    assertAppServerRuntimeRefusalBoundary(serverSource);
});
test('app-server runtime refusal boundary red: the required runtime-owned import cannot disappear', () => {
    const serverSource = readFileSync(`${webRoot}/src/app-server.ts`, 'utf8');
    const withoutRuntimeRefusalImport = serverSource.replace(APP_SERVER_RUNTIME_VIEW_REFUSAL_IMPORT, '');
    assert.notEqual(withoutRuntimeRefusalImport, serverSource);
    assert.doesNotMatch(withoutRuntimeRefusalImport, /postgres-provider/u);
    assert.throws(() => assertAppServerRuntimeRefusalBoundary(withoutRuntimeRefusalImport), /app-server must import exactly one runtime-owned refusal declaration/u);
});
test('app-server runtime refusal boundary red: a provider loader import is refused', () => {
    const serverSource = readFileSync(`${webRoot}/src/app-server.ts`, 'utf8');
    const withAmbientLoader = `${serverSource}\nimport { PostgresRequestRuntimeViewService } from '@north-star/postgres-provider/request-runtime-view-service';\n`;
    assert.notEqual(withAmbientLoader, serverSource);
    assert.equal(withAmbientLoader.split(APP_SERVER_RUNTIME_VIEW_REFUSAL_IMPORT).length - 1, 1);
    assert.throws(() => assertAppServerRuntimeRefusalBoundary(withAmbientLoader), /app-server may not import a postgres-provider authority/u);
});
test('the standalone task recovery page identifies an uncertain commit beside the retry action', () => {
    const response = taskRecoveryNotice('/?surface=task', {
        taskToken: 'retry-token',
    });
    assert.equal(response.statusCode, 409);
    assert.match(response.html, /data-message-reference>Reference: COMPOSITION_UNCERTAIN<\/p>/u);
    assert.match(response.html, /name="taskStage" value="retry"/u);
});
test('every typed runtime-view refusal crosses the HTTP boundary with its code', async () => {
    assert.deepEqual(PROVIDER_CODES_MISSING_FROM_RUNTIME, {});
    assert.deepEqual(RUNTIME_CODES_MISSING_FROM_PROVIDER, {});
    assert.equal(Object.keys(REQUEST_RUNTIME_VIEW_REFUSAL_CODES).length, 15);
    let refusalCode = 'ACTIVE_POINTER_MISSING';
    const currentPolicy = Object.freeze({
        async authorize() {
            return Object.freeze({
                decision: 'ALLOW',
                decisionVersion: 'northstar.current-policy-decision/v1',
                policyVersion: 'runtime-view-refusal-gate-v1',
            });
        },
        async readCurrentVersion() {
            return Object.freeze({
                policyVersion: 'runtime-view-refusal-gate-v1',
            });
        },
    });
    const server = createSurfaceRuntimeServer(new AuthenticatedRequestRuntimeEntryAdapter(new AuthenticatedRequestEntryAdapter(async () => ({
        environmentId: '20000000-0000-4000-8000-000000000002',
        principalId: '40000000-0000-4000-8000-000000000004',
        tenantId: '10000000-0000-4000-8000-000000000001',
    })), Object.freeze({
        async load() {
            throw new RequestRuntimeViewLoadError(refusalCode, 'typed refusal from the runtime-view loader');
        },
    }), currentPolicy));
    const baseUrl = await listen(server);
    try {
        for (const code of Object.keys(REQUEST_RUNTIME_VIEW_REFUSAL_CODES)) {
            refusalCode = code;
            const response = await fetch(baseUrl);
            assert.equal(response.status, 500, code);
            const html = await response.text();
            assert.match(html, /data-message="REQUEST_RUNTIME_VIEW_REFUSED"/u, code);
            assert.match(html, /data-diagnostic-code="REQUEST_RUNTIME_VIEW_REFUSED"/u, code);
            assert.match(html, /data-status-role="blocked"/u, code);
            assert.match(html, /<h1 data-message-sentence>Your app could not be opened<\/h1>/u, code);
            assert.match(html, new RegExp(`data-message-reference>Reference: <code data-message-subject>${code}</code></p>`, 'u'), code);
            assert.match(html, /<code data-message-code hidden>REQUEST_RUNTIME_VIEW_REFUSED<\/code>/u, code);
            assert.doesNotMatch(html, /REQUEST_RUNTIME_VIEW_UNAVAILABLE/u, code);
        }
    }
    finally {
        await close(server);
    }
});
test('a synchronous loader refusal is translated before current policy is called', async () => {
    const loaderFailure = new RequestRuntimeViewLoadError('ACTIVE_POINTER_MISSING', 'synchronous loader refusal');
    let policyCalls = 0;
    const entry = new AuthenticatedRequestRuntimeEntryAdapter(runtimeRefusalRequestEntry(), Object.freeze({
        load() {
            throw loaderFailure;
        },
    }), Object.freeze({
        async authorize() {
            return allowedCurrentPolicyDecision();
        },
        async readCurrentVersion() {
            policyCalls += 1;
            return currentPolicyVersionEvidence();
        },
    }));
    await assert.rejects(entry.run({}, () => undefined), (error) => {
        assert.ok(error instanceof RequestRuntimeViewRefusalError);
        assert.equal(error.code, 'ACTIVE_POINTER_MISSING');
        return true;
    });
    assert.equal(policyCalls, 0);
});
test('immediate loader and policy rejections retain loader-first Promise.all precedence', async () => {
    const loaderFailure = new RequestRuntimeViewLoadError('ACTIVE_RELEASE_NOT_VISIBLE', 'immediately rejected loader refusal');
    const policyFailure = new Error('immediately rejected current policy');
    const entry = new AuthenticatedRequestRuntimeEntryAdapter(runtimeRefusalRequestEntry(), Object.freeze({
        load() {
            return Promise.reject(loaderFailure);
        },
    }), Object.freeze({
        async authorize() {
            return allowedCurrentPolicyDecision();
        },
        readCurrentVersion() {
            return Promise.reject(policyFailure);
        },
    }));
    await assert.rejects(entry.run({}, () => undefined), (error) => {
        assert.ok(error instanceof RequestRuntimeViewRefusalError);
        assert.equal(error.code, 'ACTIVE_RELEASE_NOT_VISIBLE');
        return true;
    });
});
test('a synchronous policy throw wins before an already-rejected loader is joined', async () => {
    const loaderFailure = new RequestRuntimeViewLoadError('ACTIVE_RELEASE_NOT_VISIBLE', 'already-rejected loader refusal');
    const policyFailure = new RequestRuntimeViewLoadError('ACTIVE_RELEASE_NOT_ADMITTED', 'synchronous current-policy failure');
    const loaderRejection = Promise.reject(loaderFailure);
    // Promise.all never receives this promise when policy throws synchronously.
    // Observe it independently so the test does not manufacture an unhandled
    // rejection while preserving its already-rejected state.
    void loaderRejection.catch(() => undefined);
    const entry = new AuthenticatedRequestRuntimeEntryAdapter(runtimeRefusalRequestEntry(), Object.freeze({
        load() {
            return loaderRejection;
        },
    }), Object.freeze({
        async authorize() {
            return allowedCurrentPolicyDecision();
        },
        readCurrentVersion() {
            throw policyFailure;
        },
    }));
    await assert.rejects(entry.run({}, () => undefined), (error) => {
        assert.equal(error, policyFailure);
        assert.equal(error instanceof RequestRuntimeViewRefusalError, false);
        return true;
    });
});
test('a pending policy rejection settles without waiting for the loader', async () => {
    const loadedDefinition = await loadedRuntimeDefinitionFixture();
    const definitionLoad = controlledPromise();
    const policyRead = controlledPromise();
    const policyFailure = new RequestRuntimeViewLoadError('ACTIVE_RELEASE_NOT_ADMITTED', 'pending current-policy failure');
    const entry = new AuthenticatedRequestRuntimeEntryAdapter(runtimeRefusalRequestEntry(), Object.freeze({
        load() {
            return definitionLoad.promise;
        },
    }), Object.freeze({
        async authorize() {
            return allowedCurrentPolicyDecision();
        },
        readCurrentVersion() {
            return policyRead.promise;
        },
    }));
    const observation = observePromise(entry.run({}, () => undefined));
    policyRead.reject(policyFailure);
    await nextEventLoopTurn();
    try {
        assert.deepEqual(observation.current(), {
            error: policyFailure,
            status: 'rejected',
        });
    }
    finally {
        definitionLoad.resolve(loadedDefinition);
    }
    await observation.complete;
});
test('a pending loader rejection settles without waiting for current policy', async () => {
    const definitionLoad = controlledPromise();
    const policyRead = controlledPromise();
    const loaderFailure = new RequestRuntimeViewLoadError('ACTIVE_POINTER_MISSING', 'pending loader refusal');
    const entry = new AuthenticatedRequestRuntimeEntryAdapter(runtimeRefusalRequestEntry(), Object.freeze({
        load() {
            return definitionLoad.promise;
        },
    }), Object.freeze({
        async authorize() {
            return allowedCurrentPolicyDecision();
        },
        readCurrentVersion() {
            return policyRead.promise;
        },
    }));
    const observation = observePromise(entry.run({}, () => undefined));
    definitionLoad.reject(loaderFailure);
    await nextEventLoopTurn();
    try {
        const outcome = observation.current();
        assert.equal(outcome.status, 'rejected');
        assert.ok(outcome.error instanceof RequestRuntimeViewRefusalError);
        assert.equal(outcome.error.code, 'ACTIVE_POINTER_MISSING');
    }
    finally {
        policyRead.resolve(currentPolicyVersionEvidence());
    }
    await observation.complete;
});
test('runtime refusal recognition rejects every one-property structural near miss', async () => {
    const validCode = 'ACTIVE_POINTER_MISSING';
    const wrongName = Object.assign(new Error('wrong name'), {
        code: validCode,
    });
    const missingCode = new Error('missing code');
    missingCode.name = 'RequestRuntimeViewLoadError';
    const numericCode = Object.assign(new Error('numeric code'), {
        code: 7,
    });
    numericCode.name = 'RequestRuntimeViewLoadError';
    const unknownCode = Object.assign(new Error('unknown string code'), {
        code: 'RUNTIME_VIEW_CODE_ADDED_WITHOUT_A_RUNTIME_CONTRACT',
    });
    unknownCode.name = 'RequestRuntimeViewLoadError';
    const specimens = [
        {
            failure: Object.freeze({
                code: validCode,
                name: 'RequestRuntimeViewLoadError',
            }),
            name: 'plain object with exact name and valid code',
        },
        { failure: wrongName, name: 'Error with wrong name and valid code' },
        { failure: missingCode, name: 'Error with exact name and missing code' },
        { failure: numericCode, name: 'Error with exact name and numeric code' },
        {
            failure: unknownCode,
            name: 'Error with exact name and unknown string code',
        },
    ];
    for (const specimen of specimens) {
        let policyCalls = 0;
        const entry = new AuthenticatedRequestRuntimeEntryAdapter(runtimeRefusalRequestEntry(), Object.freeze({
            load() {
                throw specimen.failure;
            },
        }), Object.freeze({
            async authorize() {
                return allowedCurrentPolicyDecision();
            },
            async readCurrentVersion() {
                policyCalls += 1;
                return currentPolicyVersionEvidence();
            },
        }));
        await assert.rejects(entry.run({}, () => undefined), (error) => {
            assert.equal(error, specimen.failure, specimen.name);
            assert.equal(error instanceof RequestRuntimeViewRefusalError, false, specimen.name);
            return true;
        });
        assert.equal(policyCalls, 0, specimen.name);
        const server = createSurfaceRuntimeServer(entry);
        const baseUrl = await listen(server);
        try {
            const response = await fetch(baseUrl);
            assert.equal(response.status, 500, specimen.name);
            assertRuntimeViewUnavailable(await response.text(), specimen.name);
            assert.equal(policyCalls, 0, specimen.name);
        }
        finally {
            await close(server);
        }
    }
});
test('runtime entry translation is confined to loader failures', async () => {
    const loadedDefinition = await loadedRuntimeDefinitionFixture();
    const policyFailure = new RequestRuntimeViewLoadError('ACTIVE_RELEASE_NOT_ADMITTED', 'current-policy failure with the provider error shape');
    const policyEntry = new AuthenticatedRequestRuntimeEntryAdapter(runtimeRefusalRequestEntry(), Object.freeze({
        async load() {
            return loadedDefinition;
        },
    }), Object.freeze({
        async authorize() {
            return allowedCurrentPolicyDecision();
        },
        readCurrentVersion() {
            return Promise.reject(policyFailure);
        },
    }));
    await assert.rejects(policyEntry.run({}, () => undefined), (error) => {
        assert.equal(error, policyFailure);
        assert.equal(error instanceof RequestRuntimeViewRefusalError, false);
        return true;
    });
    const server = createSurfaceRuntimeServer(policyEntry);
    const baseUrl = await listen(server);
    try {
        const response = await fetch(baseUrl);
        assert.equal(response.status, 500);
        assertRuntimeViewUnavailable(await response.text(), 'provider-shaped current-policy failure');
    }
    finally {
        await close(server);
    }
    const unitOfWorkFailure = new RequestRuntimeViewLoadError('ACTIVE_RELEASE_NOT_VISIBLE', 'unit-of-work failure with the provider error shape');
    await assert.rejects(demoEntry().run({}, () => {
        throw unitOfWorkFailure;
    }), (error) => {
        assert.equal(error, unitOfWorkFailure);
        assert.equal(error instanceof RequestRuntimeViewRefusalError, false);
        return true;
    });
});
test('an asynchronous unit-of-work rejection retains exact identity', async () => {
    const unitOfWorkFailure = new RequestRuntimeViewLoadError('ACTIVE_RELEASE_NOT_VISIBLE', 'asynchronous unit-of-work failure with the provider error shape');
    await assert.rejects(demoEntry().run({}, () => Promise.reject(unitOfWorkFailure)), (error) => {
        assert.equal(error, unitOfWorkFailure);
        assert.equal(error instanceof RequestRuntimeViewRefusalError, false);
        return true;
    });
});
test('an asynchronous unit-of-work rejection remains unavailable at HTTP', async () => {
    const unitOfWorkFailure = new RequestRuntimeViewLoadError('ACTIVE_RELEASE_NOT_VISIBLE', 'asynchronous unit-of-work failure with the provider error shape');
    const loadedDefinition = await loadedRuntimeDefinitionFixture();
    class AsyncUnitOfWorkFailureEntry extends AuthenticatedRequestRuntimeEntryAdapter {
        run(request, unitOfWork) {
            return super.run(request, async (view) => {
                await unitOfWork(view);
                throw unitOfWorkFailure;
            });
        }
    }
    const httpEntry = new AsyncUnitOfWorkFailureEntry(runtimeRefusalRequestEntry(), Object.freeze({
        async load() {
            return loadedDefinition;
        },
    }), Object.freeze({
        async authorize() {
            return allowedCurrentPolicyDecision();
        },
        async readCurrentVersion() {
            return currentPolicyVersionEvidence();
        },
    }));
    const server = createSurfaceRuntimeServer(httpEntry);
    const baseUrl = await listen(server);
    try {
        const response = await fetch(baseUrl);
        assert.equal(response.status, 500);
        assertRuntimeViewUnavailable(await response.text(), 'provider-shaped asynchronous unit-of-work failure');
    }
    finally {
        await close(server);
    }
});
test('provider refusals retain known copy and otherwise use an honest code-bearing residual', () => {
    assert.deepEqual(operationMessageRef(new ModuleRuntimeInterpreterError('MODULE_LEGAL_ENTITY_CREATE_INACTIVE', 'inactive', 'legal-entity-42')), {
        code: 'OPERATION_LEGAL_ENTITY_INACTIVE',
        subject: 'legal-entity-42',
    });
    assert.deepEqual(operationMessageRef(new ModuleRuntimeInterpreterError('MODULE_REQUIRED_FIELD_MISSING', 'required')), {
        code: 'OPERATION_REFUSED',
        subject: 'MODULE_REQUIRED_FIELD_MISSING',
    });
    assert.deepEqual(operationMessageRef(new ModuleRuntimeInterpreterError('MODULE_EXTENSION_REFUSAL_ADDED_LATER', 'extension')), {
        code: 'OPERATION_REFUSED',
        subject: 'MODULE_EXTENSION_REFUSAL_ADDED_LATER',
    });
    assert.deepEqual(operationMessageRef(new Error('failure without identity')), {
        code: 'OPERATION_UNAVAILABLE',
    });
});
test('WRITE-FENCE-1: a write refused because the live release moved maps to the retryable save-again message, from every writer', () => {
    for (const error of [
        new ModuleRuntimeInterpreterError('MODULE_WRITE_RELEASE_MOVED', 'moved'),
        new InventoryPostingError('MODULE_WRITE_RELEASE_MOVED', 'moved'),
        new BusinessWriteFenceError('northstar.test:operation.example'),
    ])
        assert.deepEqual(operationMessageRef(error), {
            code: 'OPERATION_RELEASE_MOVED',
        });
    assert.equal(new BusinessWriteFenceError().retryable, true);
});
test('LOST-UNIT-2: a record that moved on is said as such, never as a refusal without a reason', () => {
    for (const code of [
        'MODULE_REVISION_CONFLICT',
        'MODULE_OPERATION_PRECONDITION_REFUSED',
    ])
        assert.deepEqual(operationMessageRef(new ModuleRuntimeInterpreterError(code, 'moved')), { code: 'OPERATION_RECORD_CHANGED', subject: code });
});
test('HELD-SESSION-2: a wait PostgreSQL ended says other work was in the way', () => {
    const metadata = {
        columnName: null,
        constraintName: null,
        relationName: null,
        sqlstate: '55P03',
    };
    for (const error of [
        Object.assign(new Error('canceling statement'), { code: '55P03' }),
        new ModuleRuntimeInterpreterError('MODULE_PROVIDER_FAILURE', 'rejected', null, {}, metadata),
    ])
        assert.deepEqual(operationMessageRef(error), {
            code: 'OPERATION_WAITED_TOO_LONG',
        });
});
test('PARTS-FROM-STOCK: the stock refusals a slip meets map to plain messages', async () => {
    const { LineStockDraftRefusal } = await import('../../../packages/postgres-provider/src/line-stock-draft.js');
    assert.deepEqual(operationMessageRef(new InventoryPostingError('INVENTORY_STOCK_NEGATIVE', 'below zero')), { code: 'OPERATION_STOCK_SHORT', subject: 'INVENTORY_STOCK_NEGATIVE' });
    assert.deepEqual(operationMessageRef(new InventoryPostingError('INVENTORY_TRACKING_NUMBER_REQUIRED', 'lot')), {
        code: 'OPERATION_TRACKING_NUMBER',
        subject: 'INVENTORY_TRACKING_NUMBER_REQUIRED',
    });
    assert.deepEqual(operationMessageRef(new ModuleRuntimeInterpreterError('LINE_STOCK_SLIP_WAITING', 'Parts slip RP-4/1 is waiting.')), { code: 'OPERATION_SLIP_WAITING', subject: 'LINE_STOCK_SLIP_WAITING' });
    assert.deepEqual(operationMessageRef(new LineStockDraftRefusal('Nothing is left.')), {
        code: 'OPERATION_STOCK_NOT_PREPARED',
        subject: 'LINE_STOCK_DRAFT_REFUSED',
    });
    // LABOUR-COST-1 (COST-OBJECT-SOURCES-2 review M1): the take whose record
    // cannot carry its cost reaches the page in its own plain words.
    assert.deepEqual(operationMessageRef(new InventoryPostingError('INVENTORY_STOCK_ACCOUNTING_REFUSED', 'The record this stock was taken for is archived.', { reason: 'costRecordUnavailable' })), {
        code: 'OPERATION_COST_RECORD_UNAVAILABLE',
        subject: 'INVENTORY_STOCK_ACCOUNTING_REFUSED',
    });
    assert.deepEqual(operationMessageRef(new InventoryPostingError('INVENTORY_STOCK_ACCOUNTING_REFUSED', 'other')), {
        code: 'OPERATION_REFUSED',
        subject: 'INVENTORY_STOCK_ACCOUNTING_REFUSED',
    });
});
test('closed registry returns diagnostics for unknown and failing components', async () => {
    assert.deepEqual(SURFACE_SLOT_RESOLUTION_STATES, [
        'pending',
        'ready',
        'empty',
        'failed',
    ]);
    assert.equal(Object.isFrozen(SURFACE_SLOT_RESOLUTION_STATES), true);
    assert.equal(Object.isFrozen(REGISTERED_SURFACE_COMPONENT_IDS), true);
    assert.deepEqual(REGISTERED_SURFACE_COMPONENT_IDS, [
        'northstar.shell:component.error_probe',
        'northstar.shell:component.release_summary',
        'northstar.shell:component.setup_checklist',
    ]);
    await demoEntry().run({}, (view) => {
        const surfaces = readCompiledSurfaceManifest(view).surfaces;
        const unsupported = surfaces.find((surface) => surface.label === 'Unsupported component');
        const failing = surfaces.find((surface) => surface.label === 'Renderer error');
        assert.ok(unsupported?.slots[0]);
        assert.ok(failing?.slots[0]);
        assert.equal(surfaceHasUnsupportedComponent(unsupported), true);
        assert.equal(surfaceHasUnsupportedComponent(failing), false);
        for (const unsupportedSlot of ['activity', 'childTables']) {
            const formWithUnsupportedNonMutationSlot = {
                ...unsupported,
                archetype: 'record',
                slots: [
                    { ...unsupported.slots[0], slot: 'sections' },
                    { ...unsupported.slots[0], slot: unsupportedSlot },
                ],
                surfaceRole: 'form',
            };
            assert.equal(surfaceHasUnsupportedComponent(formWithUnsupportedNonMutationSlot), true, unsupportedSlot);
            assert.equal(surfaceSupportsRuntimeIntent(view, formWithUnsupportedNonMutationSlot, [], 'create'), true, unsupportedSlot);
            const compiledUnsupportedSlot = formWithUnsupportedNonMutationSlot.slots[1];
            assert.ok(compiledUnsupportedSlot);
            const result = renderRegisteredSurfaceComponent({
                slot: compiledUnsupportedSlot,
                surface: formWithUnsupportedNonMutationSlot,
                view,
            });
            assert.equal(result.state, 'failed', unsupportedSlot);
            assert.match(result.html, /data-slot-state="failed"/u, unsupportedSlot);
            assert.match(result.html, /UNSUPPORTED_COMPONENT/u, unsupportedSlot);
        }
        const unsupportedResult = renderRegisteredSurfaceComponent({
            slot: unsupported.slots[0],
            surface: unsupported,
            view,
        });
        const failingResult = renderRegisteredSurfaceComponent({
            slot: failing.slots[0],
            surface: failing,
            view,
        });
        assert.equal(unsupportedResult.state, 'failed');
        assert.match(unsupportedResult.html, /data-slot-state="failed"/);
        assert.match(unsupportedResult.html, /UNSUPPORTED_COMPONENT/);
        assert.equal(failingResult.state, 'failed');
        assert.match(failingResult.html, /data-slot-state="failed"/);
        assert.match(failingResult.html, /COMPONENT_RENDER_FAILED/);
    });
});
test('unbound slots authorize no default loading treatment', async () => {
    await demoEntry().run({}, (view) => {
        const exemplar = readCompiledSurfaceManifest(view).surfaces[0];
        assert.ok(exemplar?.slots[0]);
        const dataGrid = {
            ...exemplar.slots[0],
            slot: 'dataGrid',
        };
        const surface = {
            ...exemplar,
            archetype: 'list',
            slots: [dataGrid],
            surfaceRole: 'list',
        };
        const result = renderRegisteredSurfaceComponent({
            data: { status: 'UNBOUND' },
            slot: dataGrid,
            surface,
            view,
        });
        assert.equal(result.state, 'pending');
        assert.match(result.html, /data-slot-state="pending"/);
        assert.doesNotMatch(result.html, /spinner|skeleton|loading/i);
        const titleStatus = {
            ...exemplar.slots[0],
            slot: 'titleStatus',
        };
        const recordSurface = {
            ...exemplar,
            archetype: 'record',
            slots: [titleStatus],
            statusRoles: [],
            surfaceRole: 'record',
        };
        const titleResult = renderRegisteredSurfaceComponent({
            data: { status: 'UNBOUND' },
            slot: titleStatus,
            surface: recordSurface,
            view,
        });
        assert.equal(titleResult.state, 'ready');
        assert.match(titleResult.html, /data-slot-state="ready"/);
        assert.doesNotMatch(titleResult.html, /spinner|skeleton|loading/i);
    });
});
test('inherited object names cannot execute as unregistered components', async () => {
    const temporaryDirectory = mkdtempSync(join(tmpdir(), 'g1-p7-registry-'));
    try {
        const fixture = JSON.parse(readFileSync(compiledFixturePath, 'utf8'));
        const surface = projectionRecord(fixture, 'surface');
        const payload = record(surface.payload);
        const firstSurface = arrayOfRecords(payload.surfaces)[0];
        assert.ok(firstSurface);
        const firstSlot = arrayOfRecords(firstSurface.slots)[0];
        assert.ok(firstSlot);
        firstSlot.contentReferenceId = 'constructor';
        const inheritedNamePath = join(temporaryDirectory, 'inherited-name.json');
        writeFileSync(inheritedNamePath, JSON.stringify(fixture));
        await demoEntry(inheritedNamePath).run({}, (view) => {
            const result = renderSurfaceRuntime(view, '/');
            assert.equal(result.statusCode, 200);
            assert.match(result.html, /UNSUPPORTED_COMPONENT/);
            assert.doesNotMatch(result.html, /\[object Object\]/);
        });
    }
    finally {
        rmSync(temporaryDirectory, { force: true, recursive: true });
    }
});
/**
 * PURCHASING-PARITY: a declared List's "before today" is made from the
 * request's injected clock, never compiled in. The shared List runtime knows
 * no surface, so a synthetic declaration stands in for Expected receipts.
 */
test('a declared List sends before-today as the injected day, keeps each tab open filter and marks the same rows late', () => {
    const ns = 'northstar.fixture';
    const id = (kind, local) => `${ns}:${kind}.${local}`;
    const released = id('state', 'order_released');
    const state = id('field', 'order_state');
    const expected = id('field', 'order_expected_date');
    const output = (local) => id('list_output', `worklist_${local}`);
    const ref = (targetId) => ({
        kind: 'queryReference',
        schemaVersion: 'v6',
        targetId,
    });
    const list = SurfaceListSchema.parse({
        kind: 'surfaceList',
        schemaVersion: 'v6',
        pageSize: 2,
        columns: [
            {
                columnId: id('list_column', 'worklist_number'),
                label: 'Number',
                orderKey: 10,
                field: id('field', 'order_number'),
                role: 'title',
                priority: 0,
                sortable: true,
            },
            {
                columnId: id('list_column', 'worklist_expected'),
                label: 'Expected',
                orderKey: 20,
                field: expected,
                role: 'value',
                priority: 1,
                sortable: true,
                format: 'date',
                overdue: { view: id('list_view', 'worklist_late') },
            },
            ...['ordered', 'received', 'open'].map((local, index) => ({
                columnId: id('list_column', `worklist_${local}`),
                label: local,
                orderKey: 30 + index * 10,
                field: output(local),
                role: 'value',
                priority: 2 + index,
                sortable: false,
            })),
        ],
        defaultSort: [
            {
                columnId: id('list_column', 'worklist_expected'),
                direction: 'ascending',
            },
        ],
        views: [
            {
                viewId: id('list_view', 'worklist_open'),
                label: 'To receive',
                orderKey: 10,
                filters: [{ field: state, value: released }],
                open: true,
            },
            {
                viewId: id('list_view', 'worklist_late'),
                label: 'Late',
                orderKey: 20,
                filters: [{ field: state, value: released }],
                open: true,
                before: { field: expected, anchor: 'startOfTodayUtc' },
            },
            {
                viewId: id('list_view', 'worklist_all'),
                label: 'All',
                orderKey: 30,
                filters: [{ field: state, value: released }],
            },
        ],
        filters: [],
        export: { format: 'csv' },
        progress: {
            lines: {
                query: ref(id('query', 'order_line_list')),
                relation: id('relation', 'order_line_order'),
                quantity: id('field', 'order_line_quantity'),
            },
            done: {
                query: ref(id('query', 'order_received_list')),
                relation: id('relation', 'order_received_line'),
                quantity: id('field', 'order_received_quantity'),
            },
            openIn: { field: state, values: [released] },
            outputs: {
                ordered: output('ordered'),
                done: output('received'),
                open: output('open'),
            },
        },
    });
    const queryId = id('query', 'worklist');
    // One second before midnight UTC: still the 29th, whatever the host zone.
    const now = new Date('2026-09-29T23:59:59.999Z');
    assert.equal(startOfTodayUtc(now).toISOString(), '2026-09-29T00:00:00.000Z');
    const late = readDeclaredListState(list, new URL(`http://list.local/?view=${encodeURIComponent(id('list_view', 'worklist_late'))}&page=2`));
    const sent = (options) => declaredListArguments(list, late, {
        mode: 'page',
        now,
        queryId,
        scopeArguments: {},
        ...options,
    });
    const page = sent({ pageOffset: 2 });
    assert.deepEqual(page.list.beforeFilters, [
        { before: '2026-09-29T00:00:00.000Z', fieldId: expected },
    ]);
    assert.equal(page.list.progress?.openOnly, true);
    // The page-2 cursor is the gateway's own: it decodes for this day and shape
    // and for no other.
    const parse = (value) => listBehavior.parseSharedListArguments(value, { declaredParameterIds: [], maximumResultCount: 100, queryId });
    assert.equal(parse(page)?.pageOffset, 2);
    const tomorrow = sent({
        now: new Date('2026-09-30T00:00:00.000Z'),
        pageOffset: 2,
    });
    assert.throws(() => parse({
        list: { ...tomorrow.list, cursor: page.list.cursor },
    }), (error) => error instanceof listBehavior.SharedListContractError &&
        error.code === 'LIST_CURSOR_INVALID');
    // Each tab is counted with its own filters and the same clock.
    const count = (local) => sent({ mode: 'count', viewId: id('list_view', `worklist_${local}`) }).list;
    assert.equal(count('open').progress?.openOnly, true);
    assert.equal(count('open').beforeFilters, undefined);
    assert.deepEqual(count('late').beforeFilters, page.list.beforeFilters);
    assert.equal(count('all').progress?.openOnly, undefined);
    assert.deepEqual(count('all').progress?.outputs, {
        done: output('received'),
        open: output('open'),
        ordered: output('ordered'),
    });
    // "N days late" judges the Late view's conditions on the row's own values.
    const column = list.columns.find((value) => value.overdue);
    const row = (values) => ({
        archived: false,
        entityId: id('entity', 'order'),
        recordId: '00000000-0000-4000-8000-000000000001',
        revision: 1,
        values: {
            [state]: released,
            [expected]: '2026-09-25T12:00:00.000Z',
            [output('ordered')]: '15',
            [output('received')]: '4',
            [output('open')]: '11',
            ...values,
        },
    });
    assert.equal(overdueDays(list, column, row({}), now), 4);
    assert.equal(overdueDays(list, column, row({ [expected]: '2026-09-28T23:59:59.999Z' }), now), 1);
    for (const values of [
        { [expected]: '2026-09-29T00:00:00.000Z' },
        { [expected]: null },
        { [output('open')]: '0' },
        { [output('open')]: '0.000' },
        { [state]: id('state', 'order_closed') },
    ])
        assert.equal(overdueDays(list, column, row(values), now), null);
    // The export keeps the summed figures as the exact decimals they are.
    const csv = declaredListCsv(list, [row({ [id('field', 'order_number')]: 'PO-1', [output('open')]: '10.5' })], (_record, _fieldId, value) => String(value));
    assert.equal(csv, '\uFEFFNumber,Expected,ordered,received,open\r\nPO-1,2026-09-25T12:00:00.000Z,15,4,10.5\r\n');
});
/**
 * REPLENISHMENT: Stock by item, as the product declares it, sends its figures
 * with every page, count and export request -- a tab's band as `keep` -- the
 * gateway's own contract parses them and binds them into the cursor, and a
 * band's value is shown and exported as the label the List declares.
 */
test('a declared List sends its figures with every request, keeps each tab band and shows a band by its label', async () => {
    const ns = 'northstar.app';
    const id = (kind, local) => `${ns}:${kind}.${local}`;
    const surface = composedApplicationDefinition().surfaces.find((value) => value.surfaceId === id('surface', 'item_stock_list'));
    const list = SurfaceListSchema.parse(surface.list);
    const queryId = id('query', 'item_stock_list');
    const now = new Date('2026-10-04T12:00:00.000Z');
    const status = id('list_figure', 'item_stock_list_status');
    const band = (local) => id('list_band', `item_stock_list_${local}`);
    const view = (local) => id('list_view', `item_stock_list_${local}`);
    const sent = (state, options = {}) => declaredListArguments(list, state, {
        mode: 'page',
        now,
        queryId,
        scopeArguments: {},
        ...options,
    });
    const state = (local) => readDeclaredListState(list, new URL(`http://list.local/?${local ? `view=${encodeURIComponent(view(local))}&` : ''}page=2`));
    // Every request carries the declaration's figures, labels left out.
    const all = sent(state(), { pageOffset: 50 });
    assert.deepEqual(all.list.figures?.sums.map((value) => value.sum), ['rows', 'rows', 'related', 'related']);
    // What a company's own orders still bring and its own jobs still need is
    // counted by what remains of their lines, after the four that ship.
    const { ownStockDesign } = await fromRoot(() => import('../../../test/helpers/own-stock-design.js'));
    const own = SurfaceListSchema.parse((await fromRoot(() => Promise.resolve(ownStockDesign())))
        .surfaces.find((value) => value.surfaceId === surface.surfaceId).list);
    const ownSent = declaredListArguments(own, readDeclaredListState(own, new URL('http://list.local/')), {
        mode: 'page',
        now,
        queryId,
        scopeArguments: {},
    });
    assert.deepEqual(ownSent.list.figures?.sums.map((value) => value.sum), ['rows', 'rows', 'related', 'related', 'remaining', 'remaining']);
    // LOCATIONS: Usable and what reservations hold at usable locations reach
    // their location through the id the rows hold, not a relation.
    const usableSum = all.list.figures?.sums.find((value) => value.figureId === id('list_figure', 'item_stock_list_usable'));
    assert.deepEqual(usableSum?.within, {
        fieldId: id('field', 'location_status'),
        queryId: id('query', 'location_list'),
        referenceFieldId: id('field', 'posted_stock_balance_location_id'),
        values: [id('option', 'location_status_usable')],
    });
    assert.equal(all.list.figures?.keep, undefined);
    assert.equal(all.list.figures?.bands?.[0]?.otherwise, band('healthy'));
    assert.doesNotMatch(JSON.stringify(all.list.figures), /"label"/u);
    // A tab keeps its band, for the page and for its count alike.
    const shortage = sent(state('shortage'), { pageOffset: 50 });
    assert.deepEqual(shortage.list.figures?.keep, {
        figureId: status,
        values: [band('shortage')],
    });
    assert.deepEqual(sent(state(), { mode: 'count', viewId: view('reorder') }).list.figures
        ?.keep, { figureId: status, values: [band('reorder')] });
    // The gateway's contract reads them back, and the page-2 cursor of one
    // tab decodes for that tab and for no other.
    const parse = (value) => listBehavior.parseSharedListArguments(value, {
        declaredParameterIds: [],
        exportMaximumResultCount: 5000,
        maximumResultCount: 100,
        queryId,
    });
    assert.deepEqual(parse(shortage)?.figures?.keep, {
        figureId: status,
        values: [band('shortage')],
    });
    assert.deepEqual(parse(ownSent)?.figures?.sums.map((value) => value.sum), ['rows', 'rows', 'related', 'related', 'remaining', 'remaining']);
    assert.deepEqual(parse(all)?.figures?.sums.find((value) => value.figureId === usableSum?.figureId)?.within, usableSum?.within);
    // A parent through a relation and a reference field at once, or through
    // neither, never reaches a statement.
    for (const within of [
        { ...usableSum.within, relationId: id('relation', 'any') },
        Object.fromEntries(Object.entries(usableSum.within).filter(([key]) => key !== 'referenceFieldId')),
    ])
        assert.throws(() => parse({
            list: {
                ...all.list,
                cursor: null,
                figures: {
                    ...all.list.figures,
                    sums: all.list.figures.sums.map((value) => value === usableSum ? { ...value, within } : value),
                },
            },
        }), (error) => error instanceof listBehavior.SharedListContractError &&
            error.code === 'LIST_INPUT_MALFORMED');
    assert.equal(parse(shortage)?.pageOffset, 50);
    assert.throws(() => parse({ list: { ...all.list, cursor: shortage.list.cursor } }), (error) => error instanceof listBehavior.SharedListContractError &&
        error.code === 'LIST_CURSOR_INVALID');
    // A keep the List's bands do not declare never reaches a statement.
    assert.throws(() => parse({
        list: {
            ...shortage.list,
            cursor: null,
            figures: {
                ...shortage.list.figures,
                keep: { figureId: status, values: [band('overstock')] },
            },
        },
    }), (error) => error instanceof listBehavior.SharedListContractError &&
        error.code === 'LIST_INPUT_MALFORMED');
    // A band reads as its label in the page and in the export; a figure the
    // statement could not state reads empty, never 0.
    assert.equal(figureBandLabel(list, status, band('reorder')), 'Reorder');
    assert.equal(figureBandLabel(list, status, 'not a band value'), null);
    assert.equal(figureBandLabel(list, id('field', 'item_sku'), band('reorder')), null);
    const row = {
        archived: false,
        entityId: id('entity', 'item'),
        recordId: '00000000-0000-4000-8000-000000000001',
        revision: 1,
        values: {
            [id('field', 'item_sku')]: 'VALVE-10',
            [id('field', 'item_name')]: 'Valve',
            [id('field', 'item_base_unit')]: 'EA',
            [id('field', 'item_reorder_point')]: null,
            ...Object.fromEntries(['on_hand', 'usable', 'reserved', 'available'].map((local) => [
                id('list_figure', `item_stock_list_${local}`),
                '1',
            ])),
            [id('list_figure', 'item_stock_list_on_order')]: '2',
            [id('list_figure', 'item_stock_list_committed')]: '3',
            [id('list_figure', 'item_stock_list_projected')]: '-4',
            [status]: band('shortage'),
        },
    };
    const present = (_record, fieldId, value) => figureBandLabel(list, fieldId, value) ?? String(value);
    const statusColumn = list.columns.find((value) => value.field === status);
    assert.equal(declaredCellText(statusColumn, row, present), 'Shortage');
    assert.equal(declaredListCsv(list, [row], present), "\uFEFFSKU,Item,Unit,On hand,Usable,Reserved,Available,Projected,Reorder point,Status\r\nVALVE-10,Valve,EA,1,1,1,1,'-4,,Shortage\r\n");
    // The company's list has its orders and its jobs as two more columns.
    assert.equal(declaredListCsv(own, [row], present), "\uFEFFSKU,Item,Unit,On hand,Usable,Reserved,Available,On order,Committed,Projected,Reorder point,Status\r\nVALVE-10,Valve,EA,1,1,1,1,2,3,'-4,,Shortage\r\n");
});
test('APPROVAL-PO: acting-as is absent without demo composition and a demo POST validates actor and same origin', async () => {
    const production = createSurfaceRuntimeServer(demoEntry());
    const productionUrl = await listen(production);
    try {
        assert.doesNotMatch(await (await fetch(productionUrl)).text(), /localDemoActAs|Switch person/u);
    }
    finally {
        await close(production);
    }
    const demo = createSurfaceRuntimeServer(demoEntry(), {}, [
        { key: 'buyer', label: 'Buyer' },
        { key: 'manager', label: 'Manager' },
    ]);
    const url = await listen(demo);
    try {
        const send = (actor, origin) => fetch(url, {
            method: 'POST',
            redirect: 'manual',
            headers: {
                origin,
                'content-type': 'application/x-www-form-urlencoded',
            },
            body: new URLSearchParams({ localDemoActAs: actor }),
        });
        assert.equal((await send('manager', 'http://other.example')).status, 403);
        assert.equal((await send('admin', url)).status, 400);
        const switched = await send('manager', url);
        assert.equal(switched.status, 303);
        assert.equal(switched.headers.get('set-cookie'), 'northstar-demo-actor=manager; Path=/; HttpOnly; SameSite=Strict');
    }
    finally {
        await close(demo);
    }
});
/**
 * PAYABLES: a company's own list of supplier bills runs on the same List
 * runtime as every other: each saved view of a stage is one exact filter, the
 * newest bill comes first, the supplier is named through its label, and the
 * export keeps exact figures while a supplier invoice number a spreadsheet
 * would run as a formula leaves inert.
 */
test('a company’s own list of bills filters each state tab exactly, orders the newest bill first and exports a supplier invoice number inert', async () => {
    const ns = 'northstar.app';
    const { booksAuthored, supplierTypes } = await fromRoot(() => import('../../../test/helpers/monthly-books-designs.js'));
    const field = (local) => `${ns}:field.custom_office_bill_${local}`;
    const stage = `${ns}:derived_state_field.machine.custom_office_bill`;
    const state = (local) => `${ns}:state.custom_office_bill_${local}`;
    const column = (local) => `${ns}:list_column.custom_office_bill_list_${local}`;
    const supplier = `${ns}:column.custom_office_bill_link_supplier`;
    const surfaceId = `${ns}:surface.custom_office_bill_list`;
    const tab = (label, stateId) => ({
        kind: 'saveListView',
        surface: surfaceId,
        label,
        columns: [
            column('name'),
            column('number'),
            supplier,
            column('supplier_invoice'),
            column('document_date'),
            column('due'),
            `${ns}:column.custom_office_bill-status`,
            column('total'),
            column('balance'),
            column('currency'),
        ],
        sort: [{ column: column('document_date'), direction: 'descending' }],
        filters: stateId ? [{ field: stage, value: stateId }] : [],
    });
    const authored = await fromRoot(() => Promise.resolve(booksAuthored([
        supplierTypes(),
        ...[
            { label: 'Supplier invoice', type: 'text' },
            { label: 'Due', type: 'date' },
        ].map((one) => ({
            kind: 'addField',
            entity: `${ns}:entity.custom_office_bill`,
            field: one,
        })),
        tab('Every bill'),
        tab('Partially paid', state('partially_settled')),
        tab('Void', state('void')),
    ])));
    const list = SurfaceListSchema.parse(authored.surfaces.find((value) => value.surfaceId === surfaceId).list);
    const view = (label) => list.views.find((one) => one.label === label).viewId;
    const queryId = `${ns}:query.custom_office_bill_list`;
    const now = new Date('2026-09-30T12:00:00.000Z');
    const at = (label) => readDeclaredListState(list, new URL(`http://list.local/?view=${encodeURIComponent(view(label))}`));
    const sent = (label, mode = 'page') => declaredListArguments(list, at(label), {
        mode,
        now,
        queryId,
        scopeArguments: {},
    });
    const partial = sent('Partially paid');
    assert.deepEqual(partial.list.fieldFilters, [
        { fieldId: stage, value: state('partially_settled') },
    ]);
    assert.deepEqual(partial.list.sort, [
        { direction: 'descending', fieldId: field('document_date') },
    ]);
    assert.deepEqual(partial.list.relationLabels, [
        {
            fieldId: `${ns}:field.party_name`,
            queryId: `${ns}:query.party_list`,
            relationId: `${ns}:relation.custom_office_bill_supplier`,
        },
    ]);
    // The view of every bill is unfiltered; a tab count sends no order.
    assert.equal(sent('Every bill').list.fieldFilters, undefined);
    assert.deepEqual(sent('Void', 'count').list.fieldFilters, [
        { fieldId: stage, value: state('void') },
    ]);
    assert.deepEqual(sent('Void', 'count').list.sort, []);
    const bill = {
        archived: false,
        entityId: `${ns}:entity.custom_office_bill`,
        recordId: '00000000-0000-4000-8000-000000000001',
        revision: 2,
        relationLabels: {
            [`${ns}:relation.custom_office_bill_supplier`]: {
                label: 'Alpine Office Supply',
                recordId: '00000000-0000-4000-8000-000000000002',
            },
        },
        values: {
            [field('name')]: 'Paper',
            [field('number')]: 'OB-000001',
            [field('supplier_invoice')]: '=HYPERLINK("http://x")',
            [field('document_date')]: '2026-09-30T10:00:00.000Z',
            [field('due')]: '2026-10-30',
            [stage]: state('partially_settled'),
            [field('total')]: '59.880000000000000000',
            [field('balance')]: '39.880000000000000000',
            [field('currency')]: 'CAD',
        },
    };
    const csv = declaredListCsv(list, [bill], (_record, _fieldId, value) => String(value) === state('partially_settled')
        ? 'Partially settled'
        : String(value), view('Partially paid'));
    assert.equal(csv, '\uFEFFName,Number,Supplier,Supplier invoice,Document date,Due,Status,Total,Balance,Currency\r\n' +
        'Paper,OB-000001,Alpine Office Supply,"\'=HYPERLINK(""http://x"")",2026-09-30T10:00:00.000Z,2026-10-30,Partially settled,59.880000000000000000,39.880000000000000000,CAD\r\n');
});
/**
 * ORDER-PARITY: a row's action is the first declared one whose condition holds
 * on the row's own server-projected values; supplementary progress (`omit`)
 * is re-requested without, only for views that do not keep open rows. The
 * shared List runtime knows no surface, so a synthetic declaration stands in
 * for the order Lists; their markup is rendered by the integration witness.
 */
test('a declared List links a row to its first applicable action and reads without withheld figures', () => {
    const ns = 'northstar.fixture';
    const id = (kind, local) => `${ns}:${kind}.${local}`;
    const released = id('state', 'order_released');
    const state = id('field', 'order_state');
    const output = (local) => id('list_output', `orders_${local}`);
    const ref = (targetId) => ({
        kind: 'queryReference',
        schemaVersion: 'v6',
        targetId,
    });
    const list = SurfaceListSchema.parse({
        kind: 'surfaceList',
        schemaVersion: 'v6',
        pageSize: 2,
        columns: [
            {
                columnId: id('list_column', 'orders_number'),
                label: 'Number',
                orderKey: 10,
                field: id('field', 'order_number'),
                role: 'title',
                priority: 0,
                sortable: true,
            },
            ...['ordered', 'shipped', 'open'].map((local, index) => ({
                columnId: id('list_column', `orders_${local}`),
                label: local,
                orderKey: 20 + index * 10,
                field: output(local),
                role: 'value',
                priority: 1 + index,
                sortable: false,
            })),
            {
                columnId: id('list_column', 'orders_total'),
                label: 'Total',
                orderKey: 50,
                field: id('metric', 'order_total'),
                role: 'value',
                priority: 4,
                sortable: false,
                format: 'money',
            },
        ],
        defaultSort: [
            { columnId: id('list_column', 'orders_number'), direction: 'ascending' },
        ],
        views: [
            {
                viewId: id('list_view', 'orders_all'),
                label: 'All',
                orderKey: 10,
                filters: [],
            },
            {
                viewId: id('list_view', 'orders_to_ship'),
                label: 'To ship',
                orderKey: 20,
                filters: [{ field: state, value: released }],
                open: true,
            },
        ],
        filters: [],
        export: { format: 'csv' },
        progress: {
            lines: {
                query: ref(id('query', 'order_line_list')),
                relation: id('relation', 'order_line_order'),
                quantity: id('field', 'order_line_quantity'),
            },
            done: {
                query: ref(id('query', 'order_shipped_list')),
                relation: id('relation', 'order_shipped_line'),
                quantity: id('field', 'order_shipped_quantity'),
            },
            openIn: { field: state, values: [released] },
            outputs: {
                ordered: output('ordered'),
                done: output('shipped'),
                open: output('open'),
            },
            whenDenied: 'omit',
        },
        // Declared out of order: the order key, not the position, decides.
        rowActions: [
            {
                actionId: id('list_row_action', 'orders_view'),
                label: 'View',
                orderKey: 20,
            },
            {
                actionId: id('list_row_action', 'orders_fulfill'),
                label: 'Fulfill',
                orderKey: 10,
                when: { filters: [{ field: state, value: released }], open: true },
                section: id('dataset', 'fulfillment_lines'),
            },
        ],
    });
    const row = (values) => ({
        archived: false,
        entityId: id('entity', 'order'),
        recordId: '00000000-0000-4000-8000-000000000002',
        revision: 1,
        values: {
            [state]: released,
            [id('field', 'order_number')]: 'SO-1',
            [output('ordered')]: '15',
            [output('shipped')]: '4',
            [output('open')]: '11',
            ...values,
        },
    });
    const chosen = (values) => declaredRowAction(list, row(values))?.label;
    assert.equal(chosen({}), 'Fulfill');
    // Nothing open, another state, or figures the row does not state: View.
    for (const values of [
        { [output('open')]: '0' },
        { [output('open')]: '0.000' },
        { [state]: id('state', 'order_draft') },
        { [output('open')]: null },
    ])
        assert.equal(chosen(values), 'View', JSON.stringify(values));
    const withheld = row({});
    delete withheld.values[output('open')];
    assert.equal(declaredRowAction(list, withheld)?.label, 'View');
    // Only the open view needs the figures.
    assert.equal(viewNeedsProgress(list, id('list_view', 'orders_to_ship')), true);
    assert.equal(viewNeedsProgress(list, id('list_view', 'orders_all')), false);
    assert.equal(viewNeedsProgress(list, null), false);
    // Only a policy refusal of one of the two summed queries is a withheld
    // figure, and only on a List that declares its figures supplementary.
    const deniedFor = (queryId) => new queryGateway.SemanticQueryPolicyDeniedError(queryId, {
        release: { contentHash: 'fixture', releaseId: 'fixture' },
    });
    assert.equal(withheldProgressQuery(list, deniedFor(id('query', 'order_shipped_list'))), id('query', 'order_shipped_list'));
    assert.equal(withheldProgressQuery(list, deniedFor(id('query', 'order_line_list'))), id('query', 'order_line_list'));
    for (const refusal of [
        deniedFor(id('query', 'orders')),
        deniedFor(id('query', 'party_list')),
        new Error(`current policy denied query ${id('query', 'order_line_list')}`),
    ])
        assert.equal(withheldProgressQuery(list, refusal), null);
    const purpose = SurfaceListSchema.parse({
        ...list,
        progress: { ...list.progress, whenDenied: undefined },
    });
    assert.equal(withheldProgressQuery(purpose, deniedFor(id('query', 'order_shipped_list'))), null);
    // Without its figures the request carries no progress; an open view is
    // never read that way, since it would count every row.
    const now = new Date('2026-09-29T12:00:00.000Z');
    const all = readDeclaredListState(list, new URL('http://list.local/'));
    const sent = declaredListArguments(list, all, {
        mode: 'page',
        now,
        queryId: id('query', 'orders'),
        scopeArguments: {},
        withoutProgress: true,
    });
    assert.equal('progress' in sent.list, false);
    assert.equal('progress' in
        declaredListArguments(list, all, {
            mode: 'count',
            now,
            queryId: id('query', 'orders'),
            scopeArguments: {},
        }).list, true);
    assert.throws(() => declaredListArguments(list, all, {
        mode: 'count',
        now,
        queryId: id('query', 'orders'),
        scopeArguments: {},
        viewId: id('list_view', 'orders_to_ship'),
        withoutProgress: true,
    }));
    // Withheld figures and an unstated total are no value: the page reads "\u2014"
    // for them and the file leaves their cells empty.
    const unstated = row({ [output('ordered')]: null });
    delete unstated.values[output('shipped')];
    delete unstated.values[output('open')];
    for (const column of list.columns.slice(1))
        assert.equal(declaredCellText(column, unstated), null, column.label);
    assert.equal(declaredCellText(list.columns[4], row({ [id('metric', 'order_total')]: '1234.5' })), '1,234.50');
    assert.equal(declaredListCsv(list, [unstated], (_record, _fieldId, value) => String(value)), '\uFEFFNumber,ordered,shipped,open,Total\r\nSO-1,,,,\r\n');
});
test('a declared List sends its supply with its progress, keeps each supply tab, marks what a row is short and reads without a withheld supply', () => {
    const ns = 'northstar.fixture';
    const id = (kind, local) => `${ns}:${kind}.${local}`;
    const released = id('state', 'order_released');
    const draft = id('state', 'order_draft');
    const state = id('field', 'order_state');
    const output = (local) => id('list_output', `orders_${local}`);
    const ref = (targetId) => ({
        kind: 'queryReference',
        schemaVersion: 'v6',
        targetId,
    });
    const usable = (reference) => ({
        reference,
        query: ref(id('query', 'location_list')),
        field: id('field', 'location_status'),
        values: [id('option', 'location_status_usable')],
    });
    const balances = {
        query: ref(id('query', 'reservation_balance_list')),
        relation: id('relation', 'reservation_balance_reservation'),
        quantity: id('field', 'reservation_balance_remaining_quantity'),
    };
    const list = SurfaceListSchema.parse({
        kind: 'surfaceList',
        schemaVersion: 'v6',
        pageSize: 2,
        columns: [
            {
                columnId: id('list_column', 'orders_number'),
                label: 'Number',
                orderKey: 10,
                field: id('field', 'order_number'),
                role: 'title',
                priority: 0,
                sortable: true,
            },
            ...['open', 'short'].map((local, index) => ({
                columnId: id('list_column', `orders_${local}`),
                label: local === 'open' ? 'Open' : 'Short',
                orderKey: 20 + index * 10,
                field: output(local),
                role: 'value',
                priority: 1 + index,
                sortable: false,
            })),
        ],
        defaultSort: [
            { columnId: id('list_column', 'orders_number'), direction: 'ascending' },
        ],
        views: [
            {
                viewId: id('list_view', 'orders_all'),
                label: 'All',
                orderKey: 10,
                filters: [],
            },
            {
                viewId: id('list_view', 'orders_blocked'),
                label: 'Blocked by supply',
                orderKey: 20,
                filters: [{ field: state, value: released }],
                supply: 'short',
            },
            {
                viewId: id('list_view', 'orders_reserved'),
                label: 'Reserved',
                orderKey: 30,
                filters: [{ field: state, value: released }],
                supply: 'covered',
            },
        ],
        filters: [],
        export: { format: 'csv' },
        progress: {
            lines: {
                query: ref(id('query', 'order_line_list')),
                relation: id('relation', 'order_line_order'),
                quantity: id('field', 'order_line_quantity'),
            },
            done: {
                query: ref(id('query', 'order_shipped_list')),
                relation: id('relation', 'order_shipped_line'),
                quantity: id('field', 'order_shipped_quantity'),
            },
            openIn: { field: state, values: [released] },
            outputs: {
                ordered: output('ordered'),
                done: output('shipped'),
                open: output('open'),
            },
            whenDenied: 'omit',
            supply: {
                coverage: {
                    query: ref(id('query', 'reservations')),
                    relation: id('relation', 'reservation_order_line'),
                    related: balances,
                },
                item: id('field', 'order_line_item_id'),
                free: {
                    plus: [
                        {
                            rows: {
                                query: ref(id('query', 'stock')),
                                match: id('field', 'stock_item_id'),
                                quantity: id('field', 'stock_quantity'),
                            },
                            within: usable(id('field', 'stock_location_id')),
                            sum: 'rows',
                        },
                    ],
                    minus: [
                        {
                            rows: {
                                query: ref(id('query', 'stock_reservations')),
                                match: id('field', 'reservation_item_id'),
                            },
                            within: usable(id('field', 'reservation_location_id')),
                            related: balances,
                            sum: 'related',
                        },
                    ],
                },
                shortIn: { field: state, values: [draft, released] },
                outputs: { covered: output('covered'), short: output('short') },
                whenDenied: 'omit',
            },
        },
        rowActions: [
            {
                actionId: id('list_row_action', 'orders_post_shipment'),
                label: 'Post shipment',
                orderKey: 10,
                when: {
                    filters: [{ field: state, value: released }],
                    supply: 'covered',
                },
                section: id('dataset', 'fulfillment_lines'),
            },
            {
                actionId: id('list_row_action', 'orders_fulfill'),
                label: 'Fulfill',
                orderKey: 20,
                when: { filters: [{ field: state, value: released }], open: true },
                section: id('dataset', 'fulfillment_lines'),
            },
            {
                actionId: id('list_row_action', 'orders_view'),
                label: 'View',
                orderKey: 30,
            },
        ],
    });
    const now = new Date('2026-10-05T12:00:00.000Z');
    const queryId = id('query', 'orders');
    const sent = (viewId, options = {}) => declaredListArguments(list, readDeclaredListState(list, new URL('http://list.local/')), {
        mode: 'count',
        now,
        queryId,
        scopeArguments: {},
        viewId,
        ...options,
    });
    // Every request carries the supply inside its progress; a supply tab adds
    // its keep, for its page and its count alike.
    const all = sent(id('list_view', 'orders_all'));
    assert.deepEqual(all.list.progress?.supply?.outputs, {
        covered: output('covered'),
        short: output('short'),
    });
    assert.equal(all.list.progress?.supply?.keep, undefined);
    assert.equal(sent(id('list_view', 'orders_blocked')).list.progress?.supply?.keep, 'short');
    assert.equal(sent(id('list_view', 'orders_reserved')).list.progress?.supply?.keep, 'covered');
    // The gateway's closed contract reads it back.
    const parse = (value) => listBehavior.parseSharedListArguments(value, {
        declaredParameterIds: [],
        exportMaximumResultCount: 5000,
        maximumResultCount: 100,
        queryId,
    });
    const parsed = parse(sent(id('list_view', 'orders_blocked')))?.progress;
    assert.equal(parsed?.supply?.keep, 'short');
    assert.equal(parsed?.supply?.itemFieldId, id('field', 'order_line_item_id'));
    assert.deepEqual(parsed?.supply?.free.plus[0]?.within, {
        fieldId: id('field', 'location_status'),
        queryId: id('query', 'location_list'),
        referenceFieldId: id('field', 'stock_location_id'),
        values: [id('option', 'location_status_usable')],
    });
    // A keep that is neither, an output shadowing a progress output and an
    // unknown member never reach a statement.
    const supply = all.list.progress.supply;
    for (const malformed of [
        { ...supply, keep: 'incoming' },
        { ...supply, outputs: { ...supply.outputs, short: output('open') } },
        { ...supply, outputs: { covered: output('x'), short: output('x') } },
        { ...supply, incoming: true },
    ])
        assert.throws(() => parse({
            list: {
                ...all.list,
                progress: { ...all.list.progress, supply: malformed },
            },
        }), /list supply|list progress|closed contract/u);
    // Without its supply the progress still goes; a supply tab is never read
    // without it, nor without the progress it extends.
    const withoutSupply = sent(id('list_view', 'orders_all'), {
        withoutSupply: true,
    });
    assert.ok(withoutSupply.list.progress);
    assert.equal('supply' in withoutSupply.list.progress, false);
    for (const options of [{ withoutSupply: true }, { withoutProgress: true }])
        assert.throws(() => sent(id('list_view', 'orders_blocked'), options));
    assert.equal(viewNeedsSupply(list, id('list_view', 'orders_blocked')), true);
    assert.equal(viewNeedsSupply(list, id('list_view', 'orders_all')), false);
    assert.equal(viewNeedsProgress(list, id('list_view', 'orders_reserved')), true);
    // The row's action: reserved stock still to ship first, then open work.
    const row = (values) => ({
        archived: false,
        entityId: id('entity', 'order'),
        recordId: '00000000-0000-4000-8000-000000000003',
        revision: 1,
        values: {
            [state]: released,
            [id('field', 'order_number')]: 'SO-3',
            [output('open')]: '11',
            [output('covered')]: '3',
            [output('short')]: '6',
            ...values,
        },
    });
    const chosen = (values) => declaredRowAction(list, row(values))?.label;
    assert.equal(chosen({}), 'Post shipment');
    for (const values of [
        { [output('covered')]: '0' },
        { [output('covered')]: '0.000' },
        { [output('covered')]: null },
    ])
        assert.equal(chosen(values), 'Fulfill', JSON.stringify(values));
    assert.equal(chosen({ [state]: draft }), 'View');
    const withheld = row({});
    delete withheld.values[output('covered')];
    assert.equal(declaredRowAction(list, withheld)?.label, 'Fulfill');
    // Only a positive Short is marked, and only in the Short column.
    const [, open, short] = list.columns;
    assert.equal(shortMarked(list, short, row({})), true);
    assert.equal(shortMarked(list, open, row({})), false);
    for (const value of ['0', '0.000', null])
        assert.equal(shortMarked(list, short, row({ [output('short')]: value })), false, String(value));
    assert.equal(shortMarked(list, short, withheld), true);
    // The file keeps the machine value.
    assert.equal(declaredListCsv(list, [row({})], (_record, _fieldId, value) => String(value)), '\uFEFFNumber,Open,Short\r\nSO-3,11,6\r\n');
    // Only a policy refusal of a supply query is a withheld supply, and only
    // on a List that declares its supply supplementary.
    const deniedFor = (denied) => new queryGateway.SemanticQueryPolicyDeniedError(denied, {
        release: { contentHash: 'fixture', releaseId: 'fixture' },
    });
    for (const local of [
        'reservations',
        'reservation_balance_list',
        'stock',
        'location_list',
        'stock_reservations',
    ])
        assert.equal(withheldSupplyQuery(list, deniedFor(id('query', local))), id('query', local));
    for (const refusal of [
        deniedFor(id('query', 'order_line_list')),
        deniedFor(queryId),
        new Error(`current policy denied query ${id('query', 'stock')}`),
    ])
        assert.equal(withheldSupplyQuery(list, refusal), null);
    assert.equal(withheldProgressQuery(list, deniedFor(id('query', 'stock'))), null);
    const purpose = SurfaceListSchema.parse({
        ...list,
        progress: {
            ...list.progress,
            supply: { ...list.progress.supply, whenDenied: undefined },
        },
    });
    assert.equal(withheldSupplyQuery(purpose, deniedFor(id('query', 'stock'))), null);
});
test('a record names its short rows and its progress, and offers only the first next step, as a plain form under its own name', () => {
    const ns = 'northstar.fixture';
    const id = (kind, local) => `${ns}:${kind}.${local}`;
    const ref = (kind, targetId) => ({
        kind,
        schemaVersion: 'v6',
        targetId,
    });
    const state = id('field', 'order_state');
    const inState = (value, operator = 'equals') => ({
        value: { source: 'record', field: state },
        operator,
        compare: id('state', `order_${value}`),
    });
    const column = (local, label, orderKey, field, role) => ({
        columnId: id('column', local),
        label,
        orderKey,
        field,
        ...(role ? { presentation: { role, priority: orderKey } } : {}),
    });
    const composition = SurfaceCompositionSchema.parse({
        kind: 'surfaceComposition',
        schemaVersion: 'v6',
        presentation: {
            header: {
                title: id('column', 'number'),
                subtitle: [],
                facts: [],
                status: id('column', 'state'),
            },
            recordActions: 'progressive',
            technicalDetails: 'progressive',
            alerts: [
                {
                    label: 'Fulfillment exception',
                    description: 'Open quantity free stock does not cover.',
                    datasetId: id('dataset', 'lines'),
                    columnId: id('column', 'short'),
                },
            ],
            progression: {
                title: 'Order to cash',
                steps: [
                    {
                        label: 'Order',
                        current: [inState('draft')],
                        complete: [inState('draft', 'notEquals')],
                        stopped: [inState('cancelled')],
                    },
                    {
                        label: 'Fulfillment',
                        current: [inState('released')],
                        complete: [inState('closed')],
                        attention: [
                            {
                                value: { source: 'record', field: id('metric', 'to_invoice') },
                                operator: 'positive',
                                compare: null,
                            },
                        ],
                        stopped: [inState('cancelled')],
                        documents: id('dataset', 'shipments'),
                    },
                ],
                next: [
                    { operation: ref('operationReference', id('operation', 'release')) },
                    { action: id('action', 'close') },
                ],
            },
        },
        fields: [
            column('number', 'Order', 10, id('field', 'order_number')),
            column('state', 'State', 20, state),
        ],
        children: ['lines', 'shipments'].map((local, index) => ({
            datasetId: id('dataset', local),
            label: local === 'lines' ? 'Lines' : 'Shipments',
            orderKey: 10 + index * 10,
            query: ref('queryReference', id('query', `${local}_list`)),
            presentation: { selection: 'none' },
            parent: {
                relationId: id('relation', `${local}_order`),
                value: { source: 'record', field: 'recordId' },
                ownership: 'reference',
            },
            columns: local === 'lines'
                ? [
                    column('item', 'Item', 10, id('field', 'line_item'), 'primary'),
                    column('short', 'Short', 20, id('metric', 'short'), 'quantity'),
                ]
                : [column('shipment', 'Shipment', 10, id('field', 'number'))],
        })),
        actions: [
            {
                actionId: id('action', 'close'),
                label: 'Close order',
                description: 'Closes the order.',
                orderKey: 10,
                conditions: [inState('released')],
                inputs: [],
                steps: [
                    {
                        stepId: id('step', 'close'),
                        operation: ref('operationReference', id('operation', 'close')),
                        bindings: [
                            {
                                path: ['recordId'],
                                value: { source: 'record', field: 'recordId' },
                            },
                        ],
                    },
                ],
            },
        ],
    });
    const surface = {
        surfaceId: id('surface', 'order_detail'),
        label: 'Order',
        composition,
        dataSourceQueryId: id('query', 'order_get'),
    };
    const dto = (recordId, values) => ({
        archived: false,
        entityId: id('entity', 'order'),
        recordId,
        revision: 1,
        values,
    });
    const data = (order, shortages, shipments = 0, status = 'ready') => {
        const record = dto('00000000-0000-4000-8000-000000000001', {
            [id('field', 'order_number')]: 'SO-1',
            [id('metric', 'to_invoice')]: null,
            ...order,
        });
        return {
            record,
            fields: { record, cells: {} },
            fieldsFailed: false,
            children: [
                {
                    definition: composition.children[0],
                    status,
                    rows: shortages.map((short, index) => {
                        const line = dto(`00000000-0000-4000-8000-00000000010${index}`, {
                            [id('metric', 'short')]: short,
                        });
                        return {
                            record: line,
                            cells: {
                                [id('column', 'item')]: `Item ${String(index + 1)}`,
                                [id('column', 'short')]: short ?? '—',
                            },
                        };
                    }),
                },
                {
                    definition: composition.children[1],
                    status: shipments ? 'ready' : 'empty',
                    rows: Array.from({ length: shipments }, (_, index) => ({
                        record: dto(`00000000-0000-4000-8000-00000000020${index}`, {}),
                        cells: { [id('column', 'shipment')]: `SHP-${String(index + 1)}` },
                    })),
                },
            ],
            selections: {},
            selected: null,
            selectedDatasetId: null,
            url: '/?surface=order&record=00000000-0000-4000-8000-000000000001',
            scope: null,
            offeredActionIds: new Set(composition.actions.map((action) => action.actionId)),
        };
    };
    const draft = { [state]: id('state', 'order_draft') };
    const released = { [state]: id('state', 'order_released') };
    // Only rows stating a positive figure are named, by their primary cell; a
    // zero, an unstated figure or a failed dataset states nothing.
    const banner = renderCompositionAlerts(surface, data(draft, ['2', '0', null, '0.5']));
    assert.deepEqual([
        ...banner.matchAll(/<li data-record-id="[^"]+"><strong>([^<]+)<\/strong> <span>([^<]+)<\/span>/gu),
    ].map((match) => [match[1], match[2]]), [
        ['Item 1', 'Short 2'],
        ['Item 4', 'Short 0.5'],
    ]);
    assert.match(banner, /<h2 id="composition-alert-0">Fulfillment exception<\/h2>/u);
    // Never a live region: an outcome's status stays the page's only one.
    assert.doesNotMatch(banner, /role=|aria-live/u);
    assert.equal(renderCompositionAlerts(surface, data(draft, ['0', null])), '');
    assert.equal(renderCompositionAlerts(surface, data(draft, ['3'], 0, 'failed')), '');
    // States: stopped, then attention, then complete, then current.
    assert.deepEqual(compositionProgressionStates(surface, data(draft, [])), [
        'current',
        'upcoming',
    ]);
    assert.deepEqual(compositionProgressionStates(surface, data(released, [])), [
        'complete',
        'current',
    ]);
    assert.deepEqual(compositionProgressionStates(surface, data({ ...released, [id('metric', 'to_invoice')]: '1' }, [])), ['complete', 'attention']);
    assert.deepEqual(compositionProgressionStates(surface, data({ [state]: id('state', 'order_cancelled') }, [])), ['stopped', 'stopped']);
    // The first next entry offered now: the operation the page offers, else
    // the record task whose conditions hold -- a plain form, no script needed,
    // named apart from the command bar's own control.
    const offered = [];
    const render = (data, available, offerNext = true) => {
        const next = offerNext
            ? compositionNextStep(surface, data, (operationId) => {
                offered.push(operationId);
                return available
                    ? () => `<form method="post" data-offered="${operationId}"><button type="submit" aria-label="Next action: Release">Release</button></form>`
                    : undefined;
            }, [id('operation', 'undeclared')])
            : undefined;
        return renderCompositionProgression(surface, data, {}, next);
    };
    const first = render(data(draft, [], 8), true);
    assert.match(first, new RegExp(`data-next-operation="${id('operation', 'release')}"`, 'u'));
    assert.match(first, /aria-label="Next action: Release"/u);
    assert.deepEqual(offered, [id('operation', 'release')]);
    // Current and attention steps carry aria-current; markers are not read.
    assert.match(first, /<li data-step-state="current" aria-current="step"><span class="composition-progression-marker" aria-hidden="true">1<\/span>/u);
    // Documents: the first six by their primary cell, then how many more.
    assert.equal((first.match(/<li><span>SHP-/gu) ?? []).length, 6);
    assert.match(first, new RegExp(`<a href="#${id('dataset', 'shipments')}">2 more in Shipments</a>`, 'u'));
    // LEARN-1 S2: the button carries its tour anchor, data-action-id (the action id).
    const next = render(data(released, []), false);
    assert.match(next, new RegExp(`<form method="post" action="[^"]+"><input type="hidden" name="compositionAction" value="${id('action', 'close')}"><button type="submit" data-action-id="${id('action', 'close')}" aria-label="Next action: Close order">Close order</button></form>`, 'u'));
    // Nothing next while a Task is open, once stopped, or with nothing offered.
    for (const [order, offerNext] of [
        [released, false],
        [{ [state]: id('state', 'order_cancelled') }, true],
        [{ [state]: id('state', 'order_closed') }, true],
    ])
        assert.doesNotMatch(render(data(order, []), false, offerNext), /data-next-(?:action|operation)=/u);
    // A record whose own fields failed states no progress at all.
    assert.equal(render({ ...data(draft, []), fieldsFailed: true }, true), '');
});
test('progressive record commands share the permitted next move, bounded header and More menu', async () => {
    await demoEntry().run({}, async (view) => {
        const exemplar = readCompiledSurfaceManifest(view).surfaces[0];
        const slots = ['titleStatus', 'commandBar'].map((slot) => ({
            ...exemplar.slots[0],
            slot,
        }));
        const stateFieldId = 'northstar.fixture:field.status';
        const column = {
            columnId: 'northstar.fixture:column.status',
            field: stateFieldId,
            label: 'Status',
            orderKey: 10,
        };
        const operationId = (label) => `northstar.fixture:operation.${label.toLowerCase().replaceAll(' ', '_')}`;
        const detail = (declared) => ({
            ...exemplar,
            archetype: 'record',
            surfaceRole: 'record',
            slots,
            composition: SurfaceCompositionSchema.parse({
                kind: 'surfaceComposition',
                schemaVersion: 'v6',
                fields: [column],
                actions: [],
                children: [],
                presentation: {
                    header: { title: column.columnId, facts: [], subtitle: [] },
                    recordActions: 'progressive',
                    technicalDetails: 'progressive',
                    progression: {
                        title: 'Status',
                        steps: ['Available', 'On rent', 'In repair', 'Hold', 'Retired'].map((label) => ({
                            label,
                            complete: [],
                            current: [
                                {
                                    value: { source: 'record', field: stateFieldId },
                                    operator: 'equals',
                                    compare: label,
                                },
                            ],
                        })),
                        next: declared
                            ? [
                                {
                                    operation: {
                                        kind: 'operationReference',
                                        schemaVersion: 'v6',
                                        targetId: operationId(declared),
                                    },
                                },
                            ]
                            : [],
                    },
                },
            }),
        });
        const surface = detail();
        const list = SurfaceListSchema.parse({
            kind: 'surfaceList',
            schemaVersion: 'v6',
            pageSize: 20,
            filters: [],
            defaultSort: [{ columnId: column.columnId, direction: 'ascending' }],
            views: [
                {
                    viewId: 'northstar.fixture:list_view.all',
                    orderKey: 10,
                    label: 'All',
                    filters: [],
                },
            ],
            columns: [
                {
                    ...column,
                    sortable: true,
                    priority: 1,
                    role: 'status',
                    statusRoles: [
                        { value: 'On rent', role: 'inProgress' },
                        { value: 'In repair', role: 'attention' },
                        { value: 'Hold', role: 'blocked' },
                    ],
                },
            ],
        });
        const move = (label, toStateId) => ({
            capabilityId: null,
            confirmation: 'humanRequired',
            inputFields: null,
            intent: 'command',
            label,
            operationId: operationId(label),
            precondition: {
                kind: 'fieldComparisonPredicate',
                schemaVersion: 'v6',
                operator: 'equals',
                field: {
                    kind: 'fieldReference',
                    schemaVersion: 'v6',
                    targetId: stateFieldId,
                },
                value: { kind: 'textValue', schemaVersion: 'v6', value: 'Available' },
            },
            systemInputArgumentKey: null,
            transition: { stateFieldId, fromStateId: 'Available', toStateId },
        });
        const operations = [
            move('Retire', 'Retired'),
            move('Block', 'Hold'),
            move('Rent out', 'On rent'),
            move('Send to repair', 'In repair'),
            move('Inspect', 'In repair'),
            move('Service', 'In repair'),
        ];
        const render = async (state, denied = [], definition = surface) => {
            const record = {
                archived: false,
                entityId: 'fixture:entity.unit',
                recordId: 'unit-1',
                revision: 7,
                values: { [stateFieldId]: state },
            };
            const composition = {
                record,
                fields: { record, cells: { [column.columnId]: state } },
                fieldsFailed: false,
                children: [],
                selected: null,
                selectedDatasetId: null,
                selections: {},
                url: '/',
                scope: null,
                offeredActionIds: new Set(),
            };
            const offered = await offeredSurfaceOperations(view, operations, definition, {
                previewTaskEligibility: async (_view, [id]) => denied.map(operationId).includes(id) ? 'ineligible' : 'eligible',
            }, []);
            const [title, bar] = slots.map((slot) => {
                const result = renderRegisteredSurfaceComponent({
                    view,
                    surface: definition,
                    surfaces: [{ ...exemplar, list }],
                    slot,
                    operations: offered,
                    data: { status: 'READY', records: [record], composition },
                });
                assert.equal(result.state, 'ready');
                return result.html;
            });
            const [visible, more] = bar.split('<details');
            return { title: title, bar: bar, visible: visible, more: more };
        };
        const available = await render('Available');
        assert.match(available.title, /data-next-operation="northstar\.fixture:operation\.rent_out"/u);
        assert.match(available.title, /name="expectedRevision" value="7"/u);
        assert.match(available.title, /aria-label="Next action: Rent out"/u);
        assert.doesNotMatch(available.bar, /data-operation-id="northstar\.fixture:operation\.rent_out"/u);
        const buttons = (html) => [...html.matchAll(/data-operation-id="([^"]+)"/gu)].map((match) => match[1]);
        assert.deepEqual(buttons(available.visible), ['Send to repair', 'Inspect'].map(operationId));
        assert.deepEqual(buttons(available.more), ['Retire', 'Block', 'Service'].map(operationId));
        assert.match(available.more, /…<\/span> More<\/summary>/u);
        assert.match(available.more, /Technical details/u);
        assert.match((await render('Available', ['Rent out'])).title, /data-next-operation="northstar\.fixture:operation\.send_to_repair"/u);
        const overflowOnly = await render('Available', [
            'Rent out',
            'Send to repair',
            'Inspect',
            'Service',
        ]);
        assert.doesNotMatch(overflowOnly.title, /data-next-operation=/u);
        assert.deepEqual(buttons(overflowOnly.more), ['Retire', 'Block'].map(operationId));
        const denied = await render('Available', operations.map((op) => op.label));
        assert.doesNotMatch(denied.title + denied.bar, /data-next-operation=|data-operation-id=/u);
        const terminal = await render('Retired');
        assert.doesNotMatch(terminal.title + terminal.bar, /data-next-operation=|data-operation-id=/u);
        const declared = detail('Service');
        assert.match((await render('Available', [], declared)).title, /data-next-operation="northstar\.fixture:operation\.service"/u);
        assert.doesNotMatch((await render('Available', ['Service'], declared)).title, /data-next-operation=/u);
    });
});
test('the task rows, alert and progression lay out at phone width without a sideways scroll', () => {
    const source = readFileSync(`${webRoot}/src/ledger-styles.ts`, 'utf8');
    // Steps share the row in as many columns as fit; the banner and every panel
    // span the page; a task row becomes a labelled card through the shared rule.
    for (const rule of [
        '.composition-progression-steps{display:grid;grid-template-columns:repeat(auto-fit,minmax(8rem,1fr))',
        '.composition-alert{grid-column:1/-1;',
        '.composition-progression{grid-column:1/-1;',
        '.composition-progression-next>div{flex:1 1 16rem;min-width:0}',
        '.data-table-wrap:not([data-compact=scrollTable]) tr[data-compact-card=true]{display:flex;',
    ])
        assert.ok(source.includes(rule), rule);
    const composition = readFileSync(`${webRoot}/src/surface-composition.ts`, 'utf8');
    // Each task row is a compact card whose cells carry their labels.
    assert.match(composition, /<tr data-compact-card="true" data-task-row="\$\{h\(rowId\)\}">/u);
    assert.match(composition, /data-column-label="\$\{h\(input\.label\)\}"/u);
});
test('WAREHOUSE-MODE: a launcher renders large tiles and one scan field that works without script, and lays out at phone width', () => {
    const source = readFileSync(`${webRoot}/src/ledger-styles.ts`, 'utf8');
    // The Ledger tile strip (LOOK-1): four tiles a row, two below 1000px, each
    // a target far above 44px; the scan field and its action are as tall as a
    // thumb, and the action fills the width at phone size.
    for (const rule of [
        '.launcher-tiles ul{display:flex;flex-wrap:wrap;gap:1px',
        '.launcher-tiles li{display:flex;flex:1 1 calc(25% - 1px)',
        '.launcher-tile{position:relative;display:grid;align-content:start;gap:4px;width:100%;min-height:88px',
        '.launcher-scan__field input{min-height:44px',
        '.launcher-action button{min-height:44px}',
        '.launcher-tiles li{flex-basis:calc(50% - 1px)}',
        '.launcher-action button{width:100%}',
        // The action is a Task's primary action: at phone width it sticks to the
        // bottom of the screen, as every Task's does.
        '.command-bar,.task-primary-action{position:sticky;z-index:3;bottom:12px}',
    ])
        assert.ok(source.includes(rule), rule);
    const surface = {
        label: 'Warehouse',
        surfaceId: 'northstar.app:surface.inventory_warehouse',
        launcher: {
            kind: 'surfaceLauncher',
            schemaVersion: 'v6',
            tiles: [],
            scan: { label: 'Scan a <code>', actionLabel: 'Open', targets: [] },
        },
    };
    const data = {
        tiles: [
            {
                tileId: 'northstar.app:launcher_tile.receive',
                label: 'Receive <now>',
                description: 'Orders & lines',
                href: '/?surface=a&view=b',
                count: 2,
                viewLabel: 'To receive',
            },
            {
                tileId: 'northstar.app:launcher_tile.put_away',
                label: 'Put away',
                description: 'Transfers',
                href: '/?surface=c',
                count: null,
                viewLabel: null,
            },
        ],
        scope: { parameterId: 'northstar.app:parameter.company', value: 'c1' },
        scan: null,
    };
    // Every tile is a link carrying its own escaped words; a count that could
    // not be read is left out, never shown as zero.
    assert.equal(renderLauncherTiles(surface, data), '<nav class="launcher-tiles" aria-label="Warehouse"><ul>' +
        '<li><a class="launcher-tile" href="/?surface=a&amp;view=b" data-launcher-tile="northstar.app:launcher_tile.receive"><strong class="launcher-tile__label">Receive &lt;now&gt;</strong><span class="launcher-tile__count" data-launcher-count>2</span><span class="launcher-tile__view">To receive</span><span class="launcher-tile__description">Orders &amp; lines</span></a></li>' +
        '<li><a class="launcher-tile" href="/?surface=c" data-launcher-tile="northstar.app:launcher_tile.put_away"><strong class="launcher-tile__label">Put away</strong><span class="launcher-tile__description">Transfers</span></a></li>' +
        '</ul></nav>');
    // One GET form in the page's company: Enter submits it, a wedge scanner
    // types into its focused field, and nothing needs script.
    const blank = renderLauncherScan(surface, data);
    assert.match(blank, /<form id="launcher-scan-northstar-app-surface-inventory-warehouse" class="launcher-scan__form" method="get" action="\/" role="search"><input type="hidden" name="surface" value="northstar\.app:surface\.inventory_warehouse"><input type="hidden" name="northstar\.app:parameter\.company" value="c1"><label class="launcher-scan__field"><span>Scan a &lt;code&gt;<\/span><input name="scan" value="" data-scan-input="true" autocomplete="off" autocapitalize="characters" spellcheck="false" enterkeyhint="go" maxlength="120" required autofocus><\/label><\/form>/u);
    assert.doesNotMatch(blank, /data-message=/u);
    // A code that opened nothing stays in the box, described by the reason.
    const missed = renderLauncherScan(surface, {
        ...data,
        scan: { code: 'PO-<9>', outcome: 'SCAN_NO_MATCH' },
    });
    assert.match(missed, /<input name="scan" value="PO-&lt;9&gt;"[^>]* aria-invalid="true" aria-describedby="launcher-scan-northstar-app-surface-inventory-warehouse-message">/u);
    assert.match(missed, /<div id="launcher-scan-northstar-app-surface-inventory-warehouse-message" class="launcher-scan__message" role="alert" data-message="SCAN_NO_MATCH"/u);
    assert.equal(renderLauncherAction(surface), '<div class="task-primary-action launcher-action"><button type="submit" form="launcher-scan-northstar-app-surface-inventory-warehouse">Open</button></div>');
});
test('unknown surface and malformed projection fail as rendered diagnostics', async () => {
    await demoEntry().run({}, (view) => {
        const unknown = renderSurfaceRuntime(view, '/?surface=not-in-release');
        assert.equal(unknown.statusCode, 404);
        assert.match(unknown.html, /UNKNOWN_SURFACE/);
        // UX-EMPTY-WORDING: plain words, the code kept as a muted reference line
        // (support needs it), no engineering vocabulary and no invented company.
        assert.match(unknown.html, /<h1 data-message-sentence>Page not found<\/h1>/u);
        assert.match(unknown.html, /Something went wrong/u);
        assert.match(unknown.html, /<p class="message-reference" data-message-reference>Reference: UNKNOWN_SURFACE<\/p>/u);
        const message = /<section class="diagnostic[\s\S]*?<\/section>/u.exec(unknown.html)?.[0];
        assert.ok(message, 'the page-level message renders');
        assert.doesNotMatch(message, /Surface not found|pinned release|Release diagnostic/iu);
        assert.doesNotMatch(unknown.html, /<strong>2rain<\/strong>/u);
    });
    const temporaryDirectory = mkdtempSync(join(tmpdir(), 'g1-p7-surface-'));
    try {
        const fixture = JSON.parse(readFileSync(compiledFixturePath, 'utf8'));
        const surface = projectionRecord(fixture, 'surface');
        const payload = record(surface.payload);
        payload.schemaVersion = 'northstar.surface-manifest-payload/unsupported';
        const malformedPath = join(temporaryDirectory, 'malformed.json');
        writeFileSync(malformedPath, JSON.stringify(fixture));
        await demoEntry(malformedPath).run({}, (view) => {
            const malformed = renderSurfaceRuntime(view, '/');
            assert.equal(malformed.statusCode, 422);
            assert.match(malformed.html, /INVALID_SURFACE_MANIFEST/);
        });
    }
    finally {
        rmSync(temporaryDirectory, { force: true, recursive: true });
    }
});
/**
 * ADR-0048 §§2-4. Every claim the catalog makes about itself, asserted rather
 * than commented.
 */
test('the message catalog honours the vocabulary it declares', () => {
    assert.equal(Object.isFrozen(SURFACE_MESSAGE_CATALOG), true);
    // 27 -> 28 with `ux-picker`'s `INVALID_SURFACE_FIELD`, 29 with
    // `form-wire-semantics`' `OPERATION_INPUT_INVALID`, then 30 with the scoped
    // create operand's subject-bearing inactive-legal-entity refusal, then 31
    // with the relation-id-bearing incomplete-enumeration refusal, then 33 with
    // the code-bearing provider and runtime-view refusals, then 34 with
    // committed success whose current-policy read-back is withheld. The count
    // is pinned so
    // registering a code is a deliberate, visible edit; moving it is the intended
    // cost of adding one, not a symptom.
    // RAIN-META-SALES adds nine generic composition task/dataset treatments.
    // RAIN-ORDER-ENTRY adds company refusal, shared draft conflict/lock treatments,
    // and the redacted partial-commit outcome.
    // SALES-PARITY adds the declared-List export refusal (never a partial file).
    // WAREHOUSE-MODE adds the two answers of a scan that opened nothing.
    // CUSTOMIZE-4 adds the archive refusal for active dependent records.
    // WRITE-FENCE-1 adds the retryable "app updated, save again" answer.
    // Hosted collection adds the changed-debt and pending-collection refusals.
    // PARTS-FROM-STOCK adds not enough stock, a slip waiting, and no slip prepared.
    // BUILDER-PREVIEW-1 adds stale and invalid preview refusers.
    // Staff draft saving distinguishes the first save from reuse.
    // Sending a saved field to a separate reviewer has its own receipt.
    // TASKS-SURVIVE-1 adds the review drawn by another or restarted server.
    // LABOUR-COST-1 adds the take whose record cannot carry its cost.
    // GO-LIVE-WAIT-1 adds the page a go-live interrupted.
    // HELD-SESSION-2 adds the wait for another change that was ended.
    // SCAN-1 adds the question when a scan names several records, and a scan that
    // could not be looked up.
    // SMART-LIST-1 adds a list that is too much to work out at once, and one whose
    // rows nothing gives any more.
    // CODE-FLOW-1 took the five of the Approvals page with that page.
    assert.equal(SURFACE_MESSAGE_CODES.length, 72);
    for (const code of SURFACE_MESSAGE_CODES) {
        const entry = SURFACE_MESSAGE_CATALOG[code];
        const where = `${code}: `;
        assert.ok(entry.sentence.length > 0, `${where}empty sentence`);
        assert.ok(entry.detail.length > 0, `${where}empty detail`);
        // A sentence is a headline, not a paragraph, and never a template.
        assert.doesNotMatch(entry.sentence, /[.]$/u, `${where}sentence ends in a period`);
        for (const field of [
            entry.sentence,
            entry.detail,
            entry.nextAction ?? '',
        ]) {
            assert.doesNotMatch(field, /\$\{|%s|\{\d?\}/u, `${where}template hole`);
        }
        // §3: colour resolves through the pinned roles and adds no hue.
        assert.ok(STATUS_ROLES.includes(messageStatusRole(code)), `${where}status role is outside the pinned vocabulary`);
        // §4: admissible placements, and the two refused spellings never appear.
        assert.ok(entry.placements.length > 0, `${where}no admissible placement`);
        for (const placement of entry.placements) {
            assert.ok(MESSAGE_PLACEMENTS.includes(placement), `${where}unknown placement ${placement}`);
            assert.equal(REFUSED_MESSAGE_PLACEMENTS.includes(placement), false, `${where}refused placement ${placement}`);
        }
        // An advisory message claims the user can act now, so it owes an action.
        // The converse does not hold: a blocking message may still offer one.
        if (entry.consequence === 'advisory') {
            assert.notEqual(entry.nextAction, null, `${where}advisory with no action`);
        }
    }
    for (const code of QUERY_DIAGNOSTIC_CODES) {
        assert.ok(SURFACE_MESSAGE_CATALOG[code].placements.includes('slot'));
    }
    for (const code of OPERATION_DIAGNOSTIC_CODES) {
        assert.ok(SURFACE_MESSAGE_CATALOG[code].placements.includes('page'));
    }
});
/**
 * The structural companion ADR-0048 §5 asks for, in the shape this file already
 * uses for compiled navigation labels at the top: a sentence that reached the
 * user must have come from the catalog, so no other source file may contain one.
 *
 * This is a **source scan, and therefore a proxy** — it observes that the string
 * is not written elsewhere, not that the renderer read it from here. The browser
 * gate observes the latter. Neither is sufficient alone: the scan cannot see a
 * sentence composed at runtime, and the browser gate cannot see a hardcoded
 * sentence on a path no fixture drives.
 */
test('no user-facing sentence is written outside the catalog', () => {
    const sources = [
        'app-server.ts',
        'document-editor.ts',
        'workspace-entry.ts',
        'component-registry.ts',
        'demo-runtime.ts',
        'html.ts',
        'list-runtime.ts',
        'message-render.ts',
        'surface-contract.ts',
        'surface-composition.ts',
        'surface-launcher.ts',
        'surface-runtime.ts',
    ];
    const contents = new Map(sources.map((name) => [
        name,
        readFileSync(`${webRoot}/src/${name}`, 'utf8'),
    ]));
    for (const code of SURFACE_MESSAGE_CODES) {
        const entry = SURFACE_MESSAGE_CATALOG[code];
        for (const copy of [entry.sentence, entry.detail, entry.nextAction ?? '']) {
            if (copy === '')
                continue;
            const offenders = sources.filter((name) => contents.get(name).includes(copy));
            assert.deepEqual(offenders, [], `${code}: "${copy}" is written in ${offenders.join(', ')} as well as the catalog`);
        }
    }
});
/**
 * ADR-0048 §2's *registered but never raised* direction, which `keyof typeof`
 * does not close. A code with no raise site is an entry the user can never see,
 * and it would sit in the catalog looking exactly like a working one.
 *
 * A source-literal scan is a proxy for reachability; the browser gate's 15
 * real-path drivers are the observation. The two are reported separately rather
 * than as one number.
 */
test('every registered code has a raise site outside the catalog', () => {
    const sources = [
        'document-editor.ts',
        'app-server.ts',
        'component-registry.ts',
        'gateway-error-codes.ts',
        'surface-contract.ts',
        'surface-composition.ts',
        'surface-launcher.ts',
        'surface-runtime.ts',
    ].map((name) => stripComments(readFileSync(`${webRoot}/src/${name}`, 'utf8')));
    const unraised = SURFACE_MESSAGE_CODES.filter((code) => !sources.some((source) => source.includes(`'${code}'`)));
    assert.deepEqual(unraised, []);
});
test('raise-site red: a code named only in a comment does not count as raised', () => {
    const commented = stripComments(`// UNKNOWN_SURFACE lives here\n/* 'NO_ACTIVE_SURFACE' too */\nconst x = 'ROUTE_NOT_FOUND';\n`);
    assert.equal(commented.includes(`'NO_ACTIVE_SURFACE'`), false);
    assert.equal(commented.includes('UNKNOWN_SURFACE'), false);
    assert.equal(commented.includes(`'ROUTE_NOT_FOUND'`), true);
});
/**
 * **What this scan cannot prove, stated rather than implied** (AGENTS.md §6).
 * Stripping comments closes the commented-out hole outright. It does **not**
 * close the dead-branch hole: a code named in unreachable code would still
 * count as raised. The 15 executed real-path drivers are the observation; this
 * is the proxy that covers the rest.
 */
function stripComments(source) {
    return source
        .replaceAll(/\/\*[\s\S]*?\*\//gu, '')
        .replaceAll(/\/\/[^\n]*/gu, '');
}
/**
 * The half `Record<union, …>` exhaustiveness cannot reach: a gateway error class
 * added in `packages/runtime` cannot fail a compile in `apps/web`. This reads
 * the loaded module objects and compares their actual exported error classes
 * against the mapping's declared names — an observation of the module, not a
 * parse of its source.
 */
test('the gateway error mapping covers every error class the gateways export', () => {
    /**
     * **Runtime `.name`, not the export key.** Dispatch reads `error.name`
     * (`gateway-error-codes.ts`), and `name` is an instance field rather than a
     * prototype property, so it can only be read by constructing one. Comparing
     * export keys let a class exported as `FooError` carrying
     * `name = 'BarError'` satisfy this test and fall through to the residual at
     * runtime. Not a live misclassification — the invariant was the weak part.
     *
     * Construction is attempted with progressively wider stub arguments and a
     * failure is **reported**, never skipped: a class this cannot instantiate is
     * a class whose dispatch name is unverified.
     */
    assert.deepEqual([
        ...instanceNames(queryGateway),
        ...instanceNames(listBehavior),
        ...instanceNames(resolveByName),
    ].sort(), [...MAPPED_QUERY_ERROR_NAMES].sort());
    assert.deepEqual(instanceNames(operationGateway), [...MAPPED_OPERATION_ERROR_NAMES].sort());
});
/**
 * The vector this closes cannot be produced from the tree: it needs an error
 * class whose export key and runtime `name` disagree, and every such class
 * lives in `packages/runtime`, outside this packet's lease. So the red is
 * in-process against a synthetic module, the same way
 * `surface-grammar-conformance.test.ts` perturbs a fixture rather than the
 * product. What it demonstrates is exact: the comparison that shipped in round
 * one would have accepted this module, and this one does not.
 */
test('mapping red: an export key and a runtime name that disagree are observed', () => {
    const misnamed = {
        FooError: class extends Error {
            name = 'BarError';
        },
    };
    assert.deepEqual(Object.keys(misnamed), ['FooError']);
    assert.deepEqual(instanceNames(misnamed), ['BarError']);
    const unconstructible = {
        HostileError: class extends Error {
            constructor() {
                super();
                throw new TypeError('refuses every argument list');
            }
        },
    };
    assert.throws(() => instanceNames(unconstructible), /could not be constructed, so its dispatch name is unverified/);
});
/** Runtime `.name` is an instance field, so reading it means constructing one. */
function instanceNames(namespace) {
    {
        const stub = {
            release: { contentHash: 'stub', releaseId: 'stub' },
        };
        return Object.entries(namespace)
            .filter(([, value]) => typeof value === 'function' &&
            value.prototype instanceof Error)
            .map(([exportKey, value]) => {
            const Constructor = value;
            for (const argumentList of [
                [],
                ['stub'],
                ['stub', stub],
                ['stub', stub, stub],
            ]) {
                try {
                    const instance = new Constructor(...argumentList);
                    assert.equal(typeof instance.name, 'string', `${exportKey} has no runtime name`);
                    return instance.name;
                }
                catch {
                    continue;
                }
            }
            assert.fail(`${exportKey} could not be constructed, so its dispatch name is unverified`);
        })
            .sort();
    }
}
/**
 * ADR-0048 §5's last control, made structural: a gate that asked the renderer
 * what it should have rendered would agree with itself no matter what either
 * one did.
 */
test('the rendered-text gate never obtains its expected string from the renderer', () => {
    // Comments are stripped first: the gate's own header explains which helpers
    // it abstains from, and a scan that read prose would fail on the explanation
    // rather than on the behaviour.
    const gate = stripComments(readFileSync(`${webRoot}/test/browser/message-catalog.spec.ts`, 'utf8'));
    for (const forbidden of [
        'messageBody',
        'messageAttributes',
        'surfaceMessage',
        'messageStatusRole',
        'message-render',
    ]) {
        assert.equal(gate.includes(forbidden), false, `the gate imports or calls ${forbidden}`);
    }
    assert.ok(gate.includes('SURFACE_MESSAGE_CATALOG'));
});
/**
 * `INTENT_RENDERED_ARITY` decides which intents still refuse a second
 * operation, so it is the one place a lifted limit could quietly become a
 * lifted-for-everything limit. The browser gate observes the refusal firing;
 * this pins the arity that produces it, and each entry is asserted against the
 * renderer it claims as its authority. A new intent added without a rendering
 * decision fails on the key list.
 */
test('only the intent with a control per operation admits more than one', () => {
    assert.equal(Object.isFrozen(INTENT_RENDERED_ARITY), true);
    assert.deepEqual(Object.keys(INTENT_RENDERED_ARITY).sort(), [
        'archive',
        'command',
        'create',
        'restore',
        'update',
    ]);
    // One Save button per form surface; one lifecycle button per archived state.
    for (const intent of ['archive', 'create', 'restore', 'update']) {
        assert.equal(INTENT_RENDERED_ARITY[intent], 1, `${intent} is not singular`);
    }
    // One named button per command, which is the whole reason the limit lifted.
    assert.equal(INTENT_RENDERED_ARITY.command, Number.POSITIVE_INFINITY);
    // The renderers those arities name as their authority. A `find` restored in
    // the command bar would re-impose the limit while this table still said it
    // had lifted -- drift the browser gate reads as a fixture problem, not a
    // product one. This is a SOURCE SCAN and therefore a proxy; the browser gate
    // observes the two controls actually rendering.
    const registry = readFileSync(`${webRoot}/src/component-registry.ts`, 'utf8');
    assert.match(registry, /return \(context\.operations \?\? \[\]\)\.filter\(/u);
    assert.match(registry, /const intent = record \? 'update' : 'create';/u);
    assert.match(registry, /const intent = record\.archived \? 'restore' : 'archive';/u);
});
/**
 * AGENTS.md §6's vacuity vectors for the check above, both run in-process
 * against copies because the product cannot hold either shape and stay green:
 * a table gone permissive, and a proxy satisfied while the fact does not hold.
 */
test('arity red: a permissive table and a re-imposed find are both observed', () => {
    const permissive = Object.freeze({
        ...INTENT_RENDERED_ARITY,
        create: Number.POSITIVE_INFINITY,
    });
    assert.throws(() => {
        for (const intent of ['archive', 'create', 'restore', 'update']) {
            assert.equal(permissive[intent], 1, `${intent} is not singular`);
        }
    }, /create is not singular/u);
    const reImposed = 'return (context.operations ?? []).find(';
    assert.doesNotMatch(reImposed, /return \(context\.operations \?\? \[\]\)\.filter\(/u);
});
function runtimeRefusalRequestEntry() {
    return new AuthenticatedRequestEntryAdapter(async () => ({
        environmentId: '20000000-0000-4000-8000-000000000002',
        principalId: '40000000-0000-4000-8000-000000000004',
        tenantId: '10000000-0000-4000-8000-000000000001',
    }));
}
function allowedCurrentPolicyDecision() {
    return Object.freeze({
        decision: 'ALLOW',
        decisionVersion: 'northstar.current-policy-decision/v1',
        policyVersion: 'runtime-view-refusal-gate-v1',
    });
}
function currentPolicyVersionEvidence() {
    return Object.freeze({
        policyVersion: 'runtime-view-refusal-gate-v1',
    });
}
function controlledPromise() {
    let reject;
    let resolve;
    const promise = new Promise((settle, refuse) => {
        resolve = settle;
        reject = refuse;
    });
    return Object.freeze({ promise, reject, resolve });
}
function observePromise(promise) {
    let outcome = Object.freeze({
        status: 'pending',
    });
    const complete = promise.then((value) => {
        outcome = Object.freeze({ status: 'fulfilled', value });
    }, (error) => {
        outcome = Object.freeze({ error, status: 'rejected' });
    });
    return Object.freeze({
        complete,
        current: () => outcome,
    });
}
async function nextEventLoopTurn() {
    await new Promise((resolve) => {
        setImmediate(resolve);
    });
}
async function loadedRuntimeDefinitionFixture() {
    const view = await demoEntry().run({}, (issued) => issued);
    return Object.freeze({
        environmentId: view.environmentId,
        pointer: view.pointer,
        projections: view.projections,
        release: view.release,
        tenantId: view.tenantId,
    });
}
function assertRuntimeViewUnavailable(html, specimen) {
    assert.match(html, /data-message="REQUEST_RUNTIME_VIEW_UNAVAILABLE"/u, specimen);
    assert.match(html, /data-diagnostic-code="REQUEST_RUNTIME_VIEW_UNAVAILABLE"/u, specimen);
    assert.match(html, /data-status-role="blocked"/u, specimen);
    assert.match(html, /<h1 data-message-sentence>Your app is not available<\/h1>/u, specimen);
    assert.match(html, /<code data-message-code hidden>REQUEST_RUNTIME_VIEW_UNAVAILABLE<\/code>/u, specimen);
    assert.doesNotMatch(html, /data-message-subject/u, specimen);
    assert.doesNotMatch(html, /REQUEST_RUNTIME_VIEW_REFUSED/u, specimen);
}
function projectionRecord(fixture, name) {
    return record(record(fixture.projections)[name]);
}
function record(value) {
    assert.equal(typeof value, 'object');
    assert.notEqual(value, null);
    assert.equal(Array.isArray(value), false);
    return value;
}
function arrayOfRecords(value) {
    assert.ok(Array.isArray(value));
    return value.map(record);
}
async function listen(server) {
    await new Promise((resolve, reject) => {
        server.once('error', reject);
        server.listen(0, '127.0.0.1', resolve);
    });
    const address = server.address();
    assert.ok(address && typeof address === 'object');
    return `http://127.0.0.1:${address.port}`;
}
async function close(server) {
    await new Promise((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
    });
}
test('an entry picks the only authorized company, else the last one chosen; a record every company shares may default, a document may not', () => {
    const [first, second] = [
        '00000000-0000-4000-8000-00000000000a',
        '00000000-0000-4000-8000-00000000000b',
    ];
    const choose = (offered, explicit = [], preference = undefined, mayDefault = true) => entryCompanyChoice({ offered, explicit, preference, mayDefault });
    // The only authorized company is picked, whatever was chosen before.
    assert.deepEqual(choose([first], [], second), {
        selected: first,
        invalid: false,
    });
    // Several: the one chosen last while it is still offered, else none.
    assert.deepEqual(choose([first, second], [], second), {
        selected: second,
        invalid: false,
    });
    assert.deepEqual(choose([first, second], [], '00000000-0000-4000-8000-00000000000c'), { selected: null, invalid: false });
    assert.deepEqual(choose([first, second]), { selected: null, invalid: false });
    assert.deepEqual(choose([]), { selected: null, invalid: false });
    // A surface that may not default (an existing document) picks nothing.
    assert.deepEqual(choose([first], [], first, false), {
        selected: null,
        invalid: false,
    });
    // An explicit company must be exactly one offered company.
    assert.deepEqual(choose([first, second], [second]), {
        selected: second,
        invalid: false,
    });
    assert.deepEqual(choose([first], ['00000000-0000-4000-8000-00000000000c']).invalid, true);
    assert.deepEqual(choose([first, second], [first, second]), {
        selected: null,
        invalid: true,
    });
});
test('a field-scoped section renders its rows, asks for a company it lacks and refuses a failed read without rows', () => {
    const ns = 'northstar.fixture';
    const id = (kind, local) => `${ns}:${kind}.${local}`;
    const ref = (kind, targetId) => ({
        kind,
        schemaVersion: 'v6',
        targetId,
    });
    const composition = SurfaceCompositionSchema.parse({
        kind: 'surfaceComposition',
        schemaVersion: 'v6',
        presentation: {
            header: {
                title: id('column', 'thing_name'),
                subtitle: [],
                facts: [id('column', 'thing_unit')],
            },
            recordActions: 'progressive',
            technicalDetails: 'progressive',
        },
        fields: [
            {
                columnId: id('column', 'thing_name'),
                label: 'Name',
                orderKey: 10,
                field: id('field', 'thing_name'),
            },
            {
                columnId: id('column', 'thing_unit'),
                label: 'Unit',
                orderKey: 20,
                field: id('field', 'thing_unit'),
            },
        ],
        children: [
            {
                datasetId: id('dataset', 'thing_stock'),
                presentation: {
                    selection: 'none',
                    description: 'Missing or unavailable data is not zero stock.',
                },
                label: 'Stock by place',
                orderKey: 10,
                query: ref('queryReference', id('query', 'stock_list')),
                fieldScope: {
                    fieldId: id('field', 'stock_thing_id'),
                    value: { source: 'record', field: 'recordId' },
                },
                columns: [
                    {
                        columnId: id('column', 'stock_place'),
                        label: 'Place',
                        orderKey: 10,
                        field: id('field', 'stock_place'),
                        presentation: { role: 'primary', priority: 10 },
                    },
                    {
                        columnId: id('column', 'stock_available'),
                        label: 'Available',
                        orderKey: 20,
                        field: id('metric', 'available'),
                        presentation: { role: 'quantity', priority: 20 },
                    },
                ],
            },
        ],
        actions: [],
    });
    const surface = {
        composition,
        label: 'Thing detail',
        surfaceId: id('surface', 'thing_detail'),
    };
    const thing = {
        archived: false,
        entityId: id('entity', 'thing'),
        recordId: '00000000-0000-4000-8000-000000000001',
        revision: 1,
        values: {},
    };
    const data = (child) => ({
        record: thing,
        fields: {
            record: thing,
            cells: {
                [id('column', 'thing_name')]: 'Safety vest',
                [id('column', 'thing_unit')]: 'EA',
            },
        },
        fieldsFailed: false,
        children: [{ definition: composition.children[0], ...child }],
        selections: {},
        selected: null,
        selectedDatasetId: null,
        url: '/?surface=thing',
        scope: null,
        // APPROVALS: a record offers the actions its current policy admits.
        offeredActionIds: new Set(composition.actions.map((action) => action.actionId)),
    });
    const view = {};
    const row = {
        record: { ...thing, recordId: '00000000-0000-4000-8000-000000000002' },
        cells: {
            [id('column', 'stock_place')]: 'CAL-WH',
            [id('column', 'stock_available')]: '12',
        },
    };
    const ready = renderCompositionChildren(data({ rows: [row], status: 'ready' }), surface, view);
    assert.match(ready, /data-resolution="ready"[\s\S]*<th scope="col" class="">Place<\/th><th scope="col" class="composition-quantity">Available<\/th>/u);
    assert.match(ready, /<strong>CAL-WH<\/strong>/u);
    assert.match(ready, /data-column-label="Available" data-column-priority="20" data-cell-role="quantity" data-card-slot="fact-1">12<\/td>/u);
    // A tenant may rank later columns ahead of earlier ones on the card.
    const extra = [15, 5, 25].map((priority, index) => ({
        ...composition.children[0].columns[1],
        columnId: CanonicalIdSchema.parse(id('column', `reading_${index}`)),
        label: `Reading ${index}`,
        orderKey: 30 + index,
        presentation: { role: 'quantity', priority },
    }));
    const rankedData = data({ rows: [row], status: 'ready' });
    const child = rankedData.children[0];
    child.definition = {
        ...child.definition,
        columns: [...child.definition.columns, ...extra],
    };
    // The plain table keeps declaration order, even where card rank differs.
    const card = renderCompositionChildren(rankedData);
    const facts = [
        ...card.matchAll(/<td data-column-label="([^"]+)"[^>]*data-card-slot="([^"]+)"/gu),
    ];
    assert.deepEqual(facts.map(([, label, slot]) => [label, slot]), [
        ['Available', 'fact-3'],
        ['Reading 0', 'fact-2'],
        ['Reading 1', 'fact-1'],
        ['Reading 2', 'rest'],
    ]);
    assert.match(ready, /About these quantities/u);
    // No selection column: the section is read-only.
    assert.doesNotMatch(ready, />Actions<\/th>|>Select</u);
    assert.match(renderCompositionHeader(surface, data({ rows: [], status: 'empty' })), /<h1>Safety vest<\/h1>[\s\S]*<dt>Unit<\/dt><dd>EA<\/dd>/u);
    // One company's rows with no company chosen: the section asks for one.
    const waiting = renderCompositionChildren(data({
        rows: [],
        status: 'failed',
        error: 'QUERY_LEGAL_ENTITY_SCOPE_REQUIRED',
    }), surface, view);
    assert.match(waiting, /<div role="status" data-message="QUERY_LEGAL_ENTITY_SCOPE_REQUIRED"/u);
    assert.doesNotMatch(waiting, /<table|COMPOSITION_CHILD_FAILED/u);
    // A failed read is a refusal, never an empty table.
    const failed = renderCompositionChildren(data({ rows: [], status: 'failed', error: 'COMPOSITION_CHILD_FAILED' }), surface, view);
    assert.match(failed, /<div role="alert" data-message="COMPOSITION_CHILD_FAILED"/u);
    assert.doesNotMatch(failed, /<table/u);
});
test('a document editor writes its declared create values on the header first create only', () => {
    const ns = 'northstar.fixture';
    const id = (kind, local) => `${ns}:${kind}.${local}`;
    const definition = SurfaceDocumentEditorSchema.parse({
        kind: 'draftDocumentEditor',
        headerFormSurfaceId: id('surface', 'slip_form'),
        recordSurfaceId: id('surface', 'slip_detail'),
        lineFormSurfaceId: id('surface', 'slip_line_form'),
        lineQueryId: id('query', 'slip_line_list'),
        parentRelationId: id('relation', 'slip_line_slip'),
        stateFieldId: id('field', 'slip_state'),
        editableStateIds: [id('option', 'slip_state_draft')],
        headerFields: [{ fieldId: id('field', 'slip_reason'), label: 'Reason' }],
        lineFields: [{ fieldId: id('field', 'slip_line_item'), label: 'Item' }],
        lineNumberFieldId: id('field', 'slip_line_number'),
        saveMode: 'sequential',
        createValues: [
            {
                fieldId: id('field', 'slip_state'),
                value: { source: 'literal', value: id('option', 'slip_state_draft') },
            },
            {
                fieldId: id('field', 'slip_source_id'),
                value: { source: 'record', field: 'recordId' },
            },
            {
                fieldId: id('field', 'slip_recorded_at'),
                value: { source: 'generated', value: 'instant' },
            },
            {
                fieldId: id('field', 'slip_actor_id'),
                value: { source: 'actor', field: 'principalId' },
            },
        ],
    });
    const header = {
        id: '00000000-0000-4000-8000-0000000000a1',
        record: null,
        removed: false,
    };
    const save = {
        instant: '2026-09-30T14:05:09.123Z',
        principalId: '00000000-0000-4000-8000-0000000000b2',
    };
    // The header's first create: the literal as declared, its own id -- the id
    // the create itself sends -- and the save's instant and principal.
    assert.deepEqual(createValuesFor(definition, header, true, save), {
        [id('field', 'slip_state')]: id('option', 'slip_state_draft'),
        [id('field', 'slip_source_id')]: header.id,
        [id('field', 'slip_recorded_at')]: save.instant,
        [id('field', 'slip_actor_id')]: save.principalId,
    });
    // Never an update of a saved header, a removal or a line.
    assert.deepEqual(createValuesFor(definition, { ...header, record: { recordId: header.id } }, true, save), {});
    assert.deepEqual(createValuesFor(definition, { ...header, removed: true }, true, save), {});
    assert.deepEqual(createValuesFor(definition, header, false, save), {});
    // An editor that declares none writes none.
    const { createValues: _declared, ...plain } = definition;
    void _declared;
    assert.deepEqual(createValuesFor(plain, header, true, save), {});
});
/**
 * CATALOG-EXTRAS: the Items List, as the product declares it, sends its
 * searched children -- an item's aliases -- with every page, count and
 * export request, and the gateway's own contract binds them into the cursor;
 * Stock by item sends its reorder-point choice and its non-stocked band case,
 * and shows that band by its label.
 */
test('the Items List sends its searched children with every request and Stock by item its reorder-point choice and not-stocked band', () => {
    const ns = 'northstar.app';
    const id = (kind, local) => `${ns}:${kind}.${local}`;
    const declared = (local) => SurfaceListSchema.parse(composedApplicationDefinition().surfaces.find((value) => value.surfaceId === id('surface', local)).list);
    const now = new Date('2026-10-05T12:00:00.000Z');
    const items = declared('item_list');
    const queryId = id('query', 'item_list');
    const children = [
        {
            fieldId: id('field', 'item_alias_value'),
            queryId: id('query', 'item_alias_list'),
            relationId: id('relation', 'item_alias_item'),
        },
    ];
    const sent = (list, url, options = {}) => declaredListArguments(list, readDeclaredListState(list, new URL(url)), {
        mode: 'page',
        now,
        queryId,
        scopeArguments: {},
        ...options,
    });
    const page = sent(items, 'http://list.local/?q=bc-0042&page=2', {
        pageOffset: 50,
    });
    assert.deepEqual(page.list.searchChildren, children);
    assert.deepEqual(sent(items, 'http://list.local/', { mode: 'count' }).list.searchChildren, children);
    const parse = (value) => listBehavior.parseSharedListArguments(value, { declaredParameterIds: [], maximumResultCount: 100, queryId });
    assert.deepEqual(parse(page)?.searchChildren, children);
    assert.equal(parse(page)?.pageOffset, 50);
    // A cursor minted for a search through the aliases never pages one without.
    const { searchChildren: _children, ...without } = page.list;
    void _children;
    assert.throws(() => parse({ list: without }), (error) => error instanceof listBehavior.SharedListContractError &&
        error.code === 'LIST_CURSOR_INVALID');
    const stock = declared('item_stock_list');
    const all = sent(stock, 'http://list.local/', {
        queryId: id('query', 'item_stock_list'),
    });
    assert.deepEqual(all.list.figures?.choices, [
        {
            byFieldId: id('field', 'item_reorder_rule'),
            cases: [
                {
                    value: {
                        percent: {
                            company: {
                                fieldId: id('field', 'legal_entity_reorder_point_percent'),
                                queryId: id('query', 'legal_entity_list'),
                            },
                            of: { fieldId: id('field', 'item_reorder_up_to') },
                        },
                    },
                    values: [id('option', 'item_reorder_rule_company')],
                },
            ],
            figureId: id('list_figure', 'item_stock_list_reorder_point'),
            otherwise: { fieldId: id('field', 'item_reorder_point') },
        },
    ]);
    const status = id('list_figure', 'item_stock_list_status');
    const band = all.list.figures?.bands?.find((value) => value.figureId === status);
    assert.deepEqual(band?.cases[0], {
        value: id('list_band', 'item_stock_list_not_stocked'),
        when: {
            fieldId: id('field', 'item_inventory_policy'),
            values: [id('option', 'item_inventory_policy_non_stocked')],
        },
    });
    assert.deepEqual(band?.cases.at(-1), {
        value: id('list_band', 'item_stock_list_reorder'),
        atMost: { figureId: id('list_figure', 'item_stock_list_reorder_point') },
    });
    assert.equal(figureBandLabel(stock, status, id('list_band', 'item_stock_list_not_stocked')), 'Not stocked');
});
test("inventory value is a declared List; an item's cost is read through its valuation query", () => {
    const definition = composedApplicationDefinition();
    const surfaces = definition.surfaces;
    const list = surfaces.find((surface) => surface.surfaceId === 'northstar.app:surface.inventory_value_list');
    const declaration = SurfaceListSchema.parse(list.list);
    assert.deepEqual(declaration.columns.map((column) => column.label), [
        'Item',
        'On hand',
        'Average cost',
        'Known value',
        'Unvalued quantity',
        'Landed cost coverage',
    ]);
    assert.ok(declaration.columns.slice(1).every((column) => !column.sortable));
    // INTEGRATION (decision I-V1): the item page stays INVENTORY-PARITY's stock
    // page, read through the plain item get and entered through the Posted
    // stock List, which REPLENISHMENT, LOCATIONS, CATALOG-EXTRAS and
    // WAREHOUSE-MODE build on. VALUATION's figures are the Inventory value
    // List's, read per item through inventory_value_get; putting them on the
    // item page as well is owed to a combined page.
    const item = surfaces.find((surface) => surface.surfaceId === 'northstar.app:surface.item_detail');
    assert.equal(item.dataSource?.targetId, 'northstar.app:query.item_get');
    const valuation = definition.queries.find((query) => query.queryId === 'northstar.app:query.inventory_value_get');
    assert.deepEqual(Object.values(valuation?.readModel?.resultFields ?? {}), [
        'northstar.app:metric.on_hand',
        'northstar.app:metric.average_cost',
        'northstar.app:metric.inventory_value',
        'northstar.app:metric.unvalued_quantity',
        'northstar.app:metric.landed_cost_coverage',
    ]);
});
test('what a company’s own goods cost is declared separately from what its slip and its job show', async () => {
    const ns = 'northstar.app';
    const { ownStockDesign } = await fromRoot(() => import('../../../test/helpers/own-stock-design.js'));
    const { rentalApplication } = await fromRoot(() => import('../../../test/helpers/line-totals-fixture.js'));
    const app = await fromRoot(() => Promise.resolve(ownStockDesign()));
    const release = parseCompiledApplication(await fromRoot(() => Promise.resolve(rentalApplication(app, customPermissionBindings(app)))));
    const surfaces = app.surfaces;
    const queries = app.queries;
    const page = (local) => SurfaceCompositionSchema.parse(surfaces.find((surface) => surface.surfaceId === `${ns}:surface.${local}_detail`).composition);
    // The arrival states the cost on its lines, and nowhere above them.
    const cost = `${ns}:field.custom_arrivals_lines_unit_cost`;
    const arrival = page('custom_arrivals');
    assert.ok(arrival.children.some((child) => child.columns.some((column) => column.field === cost)));
    assert.doesNotMatch(JSON.stringify([arrival.fields, arrival.presentation]), /cost/iu);
    // The slip goods leave on, and the job it is for, say no cost at all.
    for (const local of ['custom_jobs_lines_stock_slip', 'custom_jobs']) {
        const shown = page(local);
        assert.ok(shown.children.length > 0);
        assert.doesNotMatch(JSON.stringify(shown), /cost|margin/iu);
    }
    const compiled = projectionPayload(release.application.compiled, PROJECTION_FAMILY_IDS.queryCatalog);
    for (const local of [
        'custom_arrivals',
        'custom_jobs',
        'custom_jobs_lines_stock_slip',
    ]) {
        assert.ok(compiled.queries.some((query) => query.sourceEntityId === `${ns}:entity.${local}` &&
            query.queryType === 'get' &&
            query.readModel === undefined), 'the serving compiled artifact retains a plain get for admission');
        const stored = queries.find((query) => query.queryId === `${ns}:query.${local}_get`);
        assert.ok(stored, 'release admission retains a plain get for each costed entity');
        assert.equal(stored.readModel, undefined);
        assert.equal(stored.queryType, 'get');
    }
    // The cost is the valuation's to tell, and it asks for the own arrivals.
    const model = queries.find((query) => query.queryId === `${ns}:query.inventory_value_get`).readModel;
    assert.equal(model.capability.targetId, 'northstar.inventory:capability.valuation');
    assert.ok(Object.values(model.queries).every((dependency) => !queries.find((query) => query.queryId === dependency.targetId)
        .readModel));
    const served = compiled.queries.find((query) => query.queryId === `${ns}:query.inventory_value_get`);
    assert.deepEqual(Object.keys(ownCostReads(served.readModel.queries)).sort(), [`${ns}:entity.custom_arrivals`, `${ns}:entity.custom_arrivals_lines`]);
});
test('archive and restore read-backs keep the saved description in the composed item section', async () => {
    const definition = normalizeApplicationPackage(composedApplicationDefinition());
    const item = definition.surfaces.find((s) => s.surfaceId.endsWith(':surface.item_detail'));
    const body = baseLayout(definition, item, 'detail');
    const description = body.sections[0].fields.find((f) => f.label.text === 'Description');
    assert.notEqual(description.binding, description.id);
    body.sections[0].label.text = 'Item identification';
    const manifest = await governedProjection('northstar.compiler:projection-family.surface-manifest');
    const surface = {
        ...manifest.payload.surfaces.find((s) => s.surfaceId === item.surfaceId),
        layouts: [
            {
                body,
                revisionId: 'f931d3ac-9716-49d3-a699-368054c110cb',
                resultLayoutDigest: layoutDigest(body),
            },
        ],
    };
    const slot = surface.slots.find((s) => s.slot === 'sections');
    await demoEntry().run({}, (view) => {
        for (const archived of [true, false]) {
            const record = {
                archived,
                recordId: '4642f787-4d38-4a38-bb75-bb2325d7128d',
                entityId: 'northstar.app:entity.item',
                revision: archived ? 2 : 3,
                values: { [description.id]: 'Blue & green widget' },
            };
            const result = renderRegisteredSurfaceComponent({
                view,
                surface,
                slot,
                data: { status: 'READY', records: [record] },
            });
            assert.match(result.html, /Item identification/u);
            assert.match(result.html, /<dt>Description<\/dt><dd>Blue &amp; green widget<\/dd>/u);
        }
    });
});
test('STOCK-COUNTS: a document editor writes its declared line create values on each new line, never an update or a removal', () => {
    const ns = 'northstar.fixture';
    const id = (kind, local) => `${ns}:${kind}.${local}`;
    const definition = SurfaceDocumentEditorSchema.parse({
        kind: 'draftDocumentEditor',
        headerFormSurfaceId: id('surface', 'tally_form'),
        recordSurfaceId: id('surface', 'tally_detail'),
        lineFormSurfaceId: id('surface', 'tally_line_form'),
        lineQueryId: id('query', 'tally_line_list'),
        parentRelationId: id('relation', 'tally_line_tally'),
        stateFieldId: id('field', 'tally_state'),
        editableStateIds: [id('option', 'tally_state_draft')],
        headerFields: [{ fieldId: id('field', 'tally_reason'), label: 'Reason' }],
        lineFields: [{ fieldId: id('field', 'tally_line_item'), label: 'Item' }],
        lineNumberFieldId: id('field', 'tally_line_number'),
        saveMode: 'sequential',
        createValues: [
            {
                fieldId: id('field', 'tally_state'),
                value: { source: 'literal', value: id('option', 'tally_state_draft') },
            },
        ],
        lineCreateValues: [
            {
                fieldId: id('field', 'tally_line_expected'),
                value: { source: 'literal', value: '0' },
            },
            {
                fieldId: id('field', 'tally_line_variance'),
                value: { source: 'literal', value: '0' },
            },
        ],
    });
    const line = {
        id: '00000000-0000-4000-8000-0000000000c3',
        record: null,
        removed: false,
    };
    const save = {
        instant: '2026-10-05T14:05:09.123Z',
        principalId: '00000000-0000-4000-8000-0000000000b2',
    };
    // A new line's first create: each literal as declared.
    assert.deepEqual(createValuesFor(definition, line, false, save), {
        [id('field', 'tally_line_expected')]: '0',
        [id('field', 'tally_line_variance')]: '0',
    });
    // Never a saved line's update, nor a removal.
    assert.deepEqual(createValuesFor(definition, { ...line, record: { recordId: line.id } }, false, save), {});
    assert.deepEqual(createValuesFor(definition, { ...line, removed: true }, false, save), {});
    // The header's create writes its own values, not the lines'.
    assert.deepEqual(createValuesFor(definition, line, true, save), {
        [id('field', 'tally_state')]: id('option', 'tally_state_draft'),
    });
});
function compiledPreviewSurfaces() {
    // One release in the file, or the last of a history of them.
    const release = readCompiledRelease(webRoot + '/release/app.compiled');
    const head = release.applications?.at(-1) ?? release.application;
    assert.ok(head);
    return head.artifacts.flatMap((artifact) => artifact.artifactKind === 'projectionChunk' &&
        artifact.domainTag.endsWith(':projection-family.surface-manifest')
        ? JSON.parse(Buffer.from(artifact.canonicalBytesBase64, 'base64').toString('utf8')).surfaces
        : []);
}
test('the compiled preview requires one active record, its exact read and five registered slots', () => {
    const surfaces = compiledPreviewSurfaces();
    const record = surfaces.find((s) => s.surfaceId === 'northstar.app:surface.location_detail');
    assert.ok(record);
    const pair = fieldPreviewPair(surfaces, record);
    assert.ok(pair);
    const { builder } = pair;
    assert.equal(fieldPreviewPair(surfaces, builder)?.record, record);
    assert.equal(surfaceHasUnsupportedComponent(builder), false);
    assert.equal(fieldPreviewPair([record], record), null);
    assert.equal(fieldPreviewPair([builder], builder), null);
    assert.equal(fieldPreviewPair([record, builder, { ...record }], builder), null);
    assert.equal(fieldPreviewPair([record, builder, { ...builder }], record), null);
    for (const altered of [
        { ...builder, dataSourceQueryId: 'other' },
        { ...builder, slots: builder.slots.slice(1) },
        { ...builder, slots: builder.slots.toReversed() },
        { ...builder, surfaceRole: 'form' },
        { ...builder, lifecycle: 'retired' },
    ])
        assert.equal(fieldPreviewPair([record, altered], record), null);
});
function previewRenderer(view) {
    const surfaces = compiledPreviewSurfaces();
    const record = surfaces.find((s) => s.surfaceId === 'northstar.app:surface.location_detail');
    const { builder } = fieldPreviewPair(surfaces, record);
    return (slot, fieldPreview) => {
        return renderRegisteredSurfaceComponent({
            view,
            surface: builder,
            slot: builder.slots.find((s) => s.slot === slot),
            data: {
                status: 'READY',
                records: [
                    {
                        archived: false,
                        recordId: '4642f787-4d38-4a38-bb75-bb2325d7128d',
                        entityId: 'northstar.app:entity.location',
                        revision: 1,
                        values: {},
                    },
                ],
                fieldPreview,
            },
        }).html;
    };
}
test('OWNER-REPAIR-1: ticking clocked time says its rules are for the whole business', async () => {
    await demoEntry().run({}, (view) => {
        const render = previewRenderer(view);
        const terms = (over) => render('publishDiff', {
            base: 'a'.repeat(64),
            back: '/',
            entityLabel: 'Location',
            invalid: false,
            label: 'Visits',
            fieldType: 'exactDecimal',
            document: {
                linesLabel: 'Lines',
                valueLabel: 'Quantity',
                timeEntries: true,
                ...over,
            },
        });
        assert.match(terms({}), /Time rules for the whole business: one job at a time; entries open more than 12 hours are marked\. Rules your business already has stay as they are\./u, 'the preview hides that the time rules are for the whole business');
        assert.doesNotMatch(terms({ timeEntries: undefined }), /whole business/u);
        assert.match(terms({ openApproval: true }), /The approval does not hold back billing/u);
    });
});
test('the Builder keeps the selected field type in the preview, draft and review', async () => {
    await demoEntry().run({}, (view) => {
        const render = previewRenderer(view);
        const field = {
            base: 'a'.repeat(64),
            back: '/',
            entityLabel: 'Record',
            label: 'Example',
            invalid: false,
        };
        assert.match(render('properties', field), /<option value="text" selected>Text<\/option>/u);
        const offer = { label: field.label, token: 'b'.repeat(64) };
        for (const [fieldType, caption] of [
            ['text', 'Text'],
            ['number', 'Whole number'],
            ['date', 'Date'],
            ['yesNo', 'Yes or no'],
        ]) {
            const change = { ...field, fieldType };
            const description = caption.toLowerCase();
            assert.ok(render('selection', change).includes('<dt>Example</dt><dd>Optional ' + description + '</dd>'), 'record preview lost the field type');
            assert.ok(render('publishDiff', change).includes('Add Example as optional ' + description + ' on Record'), 'proposed change lost the field type');
            for (const action of ['previewSave', 'previewReview']) {
                const html = render('properties', action === 'previewSave'
                    ? { ...change, offer }
                    : { ...change, outcome: 'saved', reviewOffer: offer });
                const forms = html.match(/<form method="post">.*?<\/form>/gu);
                assert.equal(forms.length, 2);
                const [edit, submit] = forms;
                assert.match(edit, /<label>Field type<select name="previewType">/u);
                assert.equal(edit.match(/ selected>/gu)?.length, 1);
                assert.ok(edit.includes(`<option value="${fieldType}" selected>${caption}</option>`), 'field selector lost the reviewed choice');
                assert.ok(submit.includes(`name="${action}"`));
                assert.equal(submit.match(/name="previewType"/gu)?.length, 1, 'missing or repeated type on ' + action);
                assert.ok(submit.includes(`type="hidden" name="previewType" value="${fieldType}"`), 'wrong field type on ' + action);
            }
        }
    });
});
test('Add to a record type offers what is missing, says why not, and repeats its terms on save and review', async () => {
    await demoEntry().run({}, (view) => {
        const render = previewRenderer(view);
        const offer = {
            entityId: 'northstar.app:entity.custom_jobs',
            label: 'Jobs & more',
            timeEntries: { state: 'present' },
            recordCost: { state: 'unavailable', why: 'No <cost> here.' },
            billingCautions: ['“Open” does not hold back <billing>.'],
            stockCaution: 'Confirm the stock accounts & go on.',
            invoice: {
                state: 'offered',
                choices: [
                    {
                        amount: 'northstar.app:field.custom_jobs_lines_charge',
                        customer: 'northstar.app:relation.custom_jobs_customer',
                        amountLabel: 'Charge',
                        customerLabel: 'Customer',
                        party: 'northstar.app:entity.party',
                    },
                ],
            },
        };
        const field = {
            base: 'a'.repeat(64),
            back: '/',
            entityLabel: 'Location',
            invalid: false,
            additionOffers: [offer],
        };
        const open = render('properties', field);
        assert.match(open, /<summary>Add to Jobs &amp; more<\/summary>/u);
        assert.match(open, /Jobs &amp; more already has clocked time\./u);
        assert.match(open, /not possible\. No &lt;cost&gt; here\./u);
        assert.doesNotMatch(open, /name="previewAdd(?:Time|Cost)"/u);
        assert.match(open, />Charge · Customer<\/option>/u);
        const { amount, customer } = offer.invoice.choices[0];
        const chosen = {
            ...field,
            label: offer.label,
            additions: {
                target: offer.entityId,
                boxes: { invoice: { label: 'Bill', prefix: 'CB', amount, customer } },
            },
        };
        const token = 'b'.repeat(64);
        const sentence = /check an older record before you press Bill lines\./u;
        const cautions = ['<p>“Open” does not hold back &lt;billing&gt;.</p>'];
        // STOCK-BOOKS-CARRY-2: only the box that changes the take stops it.
        const accounts = '<p>Confirm the stock accounts &amp; go on.</p>';
        assert.ok(!render('publishDiff', chosen).includes(accounts));
        assert.ok(render('publishDiff', {
            ...chosen,
            additions: { ...chosen.additions, boxes: { recordCost: true } },
        }).includes(accounts));
        assert.match(render('publishDiff', chosen), sentence);
        for (const caution of cautions)
            assert.ok(render('publishDiff', chosen).includes(caution), caution);
        for (const [action, extra] of [
            ['previewSave', { offer: { token, label: offer.label } }],
            [
                'previewReview',
                {
                    outcome: 'saved',
                    reviewOffer: { token, label: offer.label },
                },
            ],
        ]) {
            const form = render('properties', { ...chosen, ...extra })
                .match(/<form method="post">.*?<\/form>/gu)
                .find((html) => html.includes(`name="${action}"`));
            assert.ok(form, 'no ' + action);
            assert.match(form, sentence);
            for (const control of [
                `name="previewAdd" value="${offer.entityId}"`,
                'name="previewAddBill" value="Bill"',
                `name="previewAddBillFrom" value="${amount}|${customer}"`,
                ...cautions,
            ])
                assert.ok(form.includes(control), action + ' lost ' + control);
        }
    });
});
test('a saved or reused field offers a separate review form only when a token is available', async () => {
    const label = 'Reference & note';
    const base = 'a'.repeat(64);
    const patchId = '00000000-0000-4000-8000-000000000001';
    const token = patchId + '.' + 'b'.repeat(64);
    await demoEntry().run({}, (view) => {
        const component = previewRenderer(view);
        function render(slot, outcome, withToken = true) {
            return component(slot, {
                base,
                back: '/',
                entityLabel: 'Record',
                label,
                invalid: false,
                outcome,
                ...(withToken && { reviewOffer: { label, token } }),
            });
        }
        for (const outcome of ['saved', 'reused']) {
            const html = render('properties', outcome);
            const forms = html.match(/<form method="post">.*?<\/form>/gu);
            assert.equal(forms.length, 2);
            assert.doesNotMatch(forms[0], /previewReview/u);
            assert.ok(forms[1].includes('name="previewBase" value="' + base + '"'));
            assert.match(forms[1], /name="previewLabel" value="Reference &amp; note"/u);
            assert.ok(forms[1].includes('name="previewReview" value="' + token + '"'));
            assert.match(forms[1], />Send for review<\/button>/u);
            assert.doesNotMatch(html, /previewSave/u);
            assert.doesNotMatch(render('properties', outcome, false), /previewReview/u);
        }
        assert.doesNotMatch(render('properties', 'submitted'), /previewSave|previewReview/u);
        const banner = render('draftBanner', 'submitted');
        assert.match(banner, /Sent for review/u);
        assert.ok(banner.includes('Nothing has been published.'));
    });
});
// STAFF-APPROVAL-MERGE-1 (review r2 R4): a refused "Send for review" and a
// change storage reviews leave out are both said on the normal page, escaped.
test('the drafting banner says why a change was not sent and why it is not offered for review', async () => {
    await demoEntry().run({}, (view) => {
        const component = previewRenderer(view);
        const shared = {
            base: 'a'.repeat(64),
            back: '/',
            entityLabel: 'Record',
            label: 'Dock note',
            invalid: false,
        };
        const refused = component('draftBanner', {
            ...shared,
            reviewRefusal: 'This change adds storage <and> is not sent.',
        });
        assert.match(refused, /<section class="panel" role="alert" data-review-not-sent><h2>Not sent for review<\/h2><p>This change adds storage &lt;and&gt; is not sent\.<\/p>/u);
        assert.match(refused, /Nothing was sent; the saved draft is kept\./u);
        assert.doesNotMatch(refused, /Sent for review|Draft saved/u);
        const withheld = {
            ...shared,
            reviewWithheld: 'Storage <reviews> are off.',
        };
        for (const outcome of ['saved', 'reused']) {
            const banner = component('draftBanner', { ...withheld, outcome });
            assert.match(banner, /<p class="panel" role="note" data-review-withheld>Storage &lt;reviews&gt; are off\.<\/p>/u);
            assert.doesNotMatch(component('properties', { ...withheld, outcome }), /previewReview|Send for review/u);
        }
    });
});
// STAFF-APPROVAL-MERGE-1 (STAFF-DRAFTS-1 review N1, N7): every drafting
// screen's banner tells the author where each of their review requests
// stands, escaped, apart from the owner's activation notices.
test('the drafting banner shows the author each review request with its status sentence', async () => {
    await demoEntry().run({}, (view) => {
        const component = previewRenderer(view);
        const html = component('draftBanner', {
            base: 'a'.repeat(64),
            back: '/',
            entityLabel: 'Record',
            invalid: false,
            activationGiveUps: [
                {
                    reason: 'Sent. The staff worker prepares the review in a moment.',
                    failures: 0,
                    request: {
                        label: 'New field Dock <note>',
                        status: 'REQUESTED',
                        patchId: '0b7f3a52-6a8e-4c1e-9d2f-5a6b7c8d9e0f',
                    },
                },
                {
                    reason: 'Refused: you no longer hold Customize author permission. Open the change again and choose Send for review to send it again on the same base, without redrafting it.',
                    failures: 0,
                    request: {
                        label: 'Staff role Picker',
                        status: 'REFUSED',
                        patchId: '1c8e4b63-7b9f-4d2f-8e3a-6b7c8d9e0f1a',
                    },
                },
                {
                    reason: 'Lapsed: nobody prepared or decided it in time.',
                    failures: 0,
                    request: { label: 'Staff role Counter', status: 'EXPIRED' },
                },
            ],
        });
        assert.match(html, /<h2>Your review requests<\/h2>/u);
        assert.match(html, /<li data-review-request="REQUESTED"><strong>New field Dock &lt;note&gt;<\/strong>: Sent\. /u);
        assert.match(html, /data-review-request="REFUSED"><strong>Staff role Picker<\/strong>: Refused: you no longer hold Customize author permission\. Open the change again/u);
        assert.match(html, /data-review-request="EXPIRED"/u);
        // STAFF-APPROVAL-MERGE-1 review M2: an undecided request has a Withdraw
        // button (the "Withdraw one" sentence points at it); a refused one not.
        assert.match(html, /<form method="post" action="\/\?customize=withdraw-review"><input type="hidden" name="withdrawReview" value="0b7f3a52-6a8e-4c1e-9d2f-5a6b7c8d9e0f"><button type="submit" class="secondary-action">Withdraw<\/button><\/form><\/li>/u);
        assert.doesNotMatch(html, /1c8e4b63-7b9f-4d2f-8e3a-6b7c8d9e0f1a/u);
        assert.doesNotMatch(html, /did not go live/u, 'a review request was shown as an activation that was given up');
    });
});
// BATCH-250C fix round 2 (review D2): a change the worker closed is not said
// to be refused, the page says what works to try it again, and its author's
// line neither waits nor promises that it goes live.
test('the drafting banner tells a closed change from a refused one and says how to try again', async () => {
    await demoEntry().run({}, (view) => {
        const component = previewRenderer(view);
        const banner = (activationGiveUps) => component('draftBanner', {
            base: 'a'.repeat(64),
            back: '/',
            entityLabel: 'Record',
            invalid: false,
            activationGiveUps,
        });
        const reason = 'Its go-live ended without switching it on, so the staff worker closed it.';
        const closed = banner([
            { reason, failures: 1, attempt: 'a1', change: 'Bay <1>', closed: true },
            {
                reason: 'Approved, but it did not go live: ' + reason,
                failures: 0,
                request: { label: 'Bay', status: 'NOT_LIVE' },
            },
        ]);
        assert.match(closed, /“Bay &lt;1&gt;”<\/strong> \(attempt <code>a1<\/code>\)\. It did not go live and will not be retried: Its go-live ended/u);
        assert.doesNotMatch(closed, /It was refused|send the change for review/u);
        assert.match(closed, /<p>To try a change again, fix the cause and draft it again\. If nothing else has gone live since, make some difference in it/u);
        assert.match(closed, /data-review-request="NOT_LIVE"><strong>Bay<\/strong>: Approved, but it did not go live: /u);
        assert.doesNotMatch(closed, /data-review-requests-waiting|data-review-waiting/u);
        const upgrade = banner([
            { reason: 'x', failures: 5, attempt: 'a2', change: 'an upgrade' },
        ]);
        assert.match(upgrade, /It was refused 5 times and will not be retried: x/u);
        assert.doesNotMatch(upgrade, /draft it again/u);
    });
});
// OWNER-JOURNEYS-5 review round (rulings 5, 6): a request line says plainly
// what it waits for; "Ready on Decisions" links to Decisions at the
// configured identity origin only; the list marks itself as changing by
// itself only while it waits for the staff worker.
test('a waiting review request says what for, links to Decisions and changes by itself', async () => {
    await demoEntry().run({}, (view) => {
        const component = previewRenderer(view);
        const banner = (status, reason) => component('draftBanner', {
            base: 'a'.repeat(64),
            back: '/',
            entityLabel: 'Record',
            invalid: false,
            activationGiveUps: [
                {
                    reason,
                    failures: 0,
                    request: {
                        label: 'Outgoing funds: new record type',
                        status,
                        patchId: '0b7f3a52-6a8e-4c1e-9d2f-5a6b7c8d9e0f',
                    },
                },
            ],
        });
        const requested = banner('REQUESTED', 'Sent. The staff worker prepares the review in a moment.');
        assert.match(requested, /data-review-requests data-review-requests-waiting>/u);
        // BATCH-250B (review R8): the list itself is no live region; its own
        // status line announces a change, and a stopped list can say so.
        assert.match(requested, /<section class="panel" data-review-requests /u);
        assert.match(requested, /<\/ul><p class="sr-only" role="status" data-review-requests-announce><\/p><p data-review-requests-stopped hidden><\/p><\/section>/u);
        assert.match(requested, /<strong>Outgoing funds: new record type<\/strong>: Sent\. The staff worker prepares the review in a moment\. <span data-review-waiting>Waiting for: the staff worker to prepare it for review\. This list changes by itself\.<\/span>/u);
        const ready = banner('PREPARED', 'Ready on Decisions. You are the only person who can approve changes, so you can approve this yourself; to have a second person check changes, name a reviewer.');
        // Waiting for a person: the list does not fetch itself every 4 s; it
        // watches at 15 s (BATCH-250B), for an approval given in another page.
        assert.doesNotMatch(ready, /data-review-requests-waiting/u);
        assert.match(ready, /data-review-requests data-review-requests-watching>/u);
        assert.match(ready, /<span data-staff-decisions>Ready on Decisions<\/span>\. You are the only person/u);
        assert.match(ready, /Waiting for: an approval on Decisions\.<\/span>/u);
        const page = withStaffSession({
            html: '<html><head></head><body><main>' + ready + '</main></body></html>',
            statusCode: 200,
        }, { csrf: 'c', identityOrigin: 'https://id.example.test' });
        assert.match(page.html, /<a data-staff-decisions href="https:\/\/id\.example\.test\/decisions">Ready on Decisions<\/a>\. You are/u);
        // A request's own words never become a link or an address.
        const forged = banner('PREPARED', 'Ready on Decisions<a href="https://evil.test">x</a>');
        assert.doesNotMatch(withStaffSession({ html: forged, statusCode: 200 }, { csrf: 'c', identityOrigin: 'https://id.example.test' }).html, /href="https:\/\/evil/u);
        assert.match(banner('APPROVED', 'Approved. The staff worker makes it live.'), /data-review-requests-waiting>[\s\S]*Waiting for: the staff worker to make it live\. This list changes by itself\./u);
        // Just sent: the page was read before the request existed; the list
        // says so and fills itself in.
        const sent = component('draftBanner', {
            base: 'a'.repeat(64),
            back: '/',
            entityLabel: 'Record',
            invalid: false,
            outcome: 'submitted',
        });
        assert.match(sent, /data-review-requests data-review-requests-waiting><h2>Your review requests<\/h2><p data-review-waiting>The change you just sent appears here in a moment; this list changes by itself\.<\/p>/u);
        // GO-LIVE-WAIT-1: a list that could not be read says so and keeps trying;
        // it is no activation that was given up.
        const unread = component('draftBanner', {
            base: 'a'.repeat(64),
            back: '/',
            entityLabel: 'Record',
            invalid: false,
            activationGiveUps: [
                {
                    reason: 'Your review requests could not be read just now.',
                    failures: 0,
                    requestsUnread: true,
                },
            ],
        });
        assert.match(unread, /data-review-requests data-review-requests-unread data-review-requests-waiting><h2>Your review requests<\/h2><p data-review-requests-stale role="status">Your review requests could not be read just now\. This list tries again by itself\.<\/p><ul><\/ul>/u);
        assert.doesNotMatch(unread, /did not go live/u);
        const live = banner('LIVE', 'Live: approved and made live by the staff worker.');
        assert.doesNotMatch(live, /data-review-requests-waiting|data-review-waiting/u);
    });
});
test('the Builder shows the linked record and carries its line fields through save and review', async () => {
    await demoEntry().run({}, (view) => {
        const render = previewRenderer(view);
        const initial = {
            base: 'a'.repeat(64),
            back: '/',
            entityLabel: 'Site & area',
            invalid: false,
        };
        const entry = render('properties', initial);
        assert.match(entry, /<summary>New record with lines<\/summary>/u);
        const forms = (html) => html.match(/<form method="post">.*?<\/form>/gu);
        const start = forms(entry);
        assert.equal(start.length, 2);
        assert.doesNotMatch(start[0], /previewLines|previewValue/u);
        assert.match(start[1], /name="previewLines" maxlength="80" required/u);
        assert.match(start[1], /name="previewValue" maxlength="80" required/u);
        assert.match(start[1], />Preview record<\/button>/u);
        const change = {
            ...initial,
            label: 'Work <plan>',
            fieldType: 'number',
            document: { linesLabel: 'Parts & time', valueLabel: 'Count "A"' },
        };
        const selection = render('selection', change);
        assert.match(selection, /<h2>Work &lt;plan&gt;<\/h2>/u);
        assert.match(selection, /<dt>Name<\/dt><dd>Required text/u);
        assert.match(selection, /<dt>Site &amp; area<\/dt><dd>Required link/u);
        assert.match(selection, /<h3>Parts &amp; time<\/h3>/u);
        assert.match(selection, /<dt>Description<\/dt><dd>Required text/u);
        assert.match(selection, /<dt>Count &quot;A&quot;<\/dt><dd>Optional whole number/u);
        const diff = render('publishDiff', change);
        assert.match(diff, /Create Work &lt;plan&gt; with a required name and a required link to Site &amp; area/u);
        assert.match(diff, /Parts &amp; time table.*optional Count &quot;A&quot; \(whole number\)/u);
        const offer = { label: change.label, token: 'b'.repeat(64) };
        for (const action of ['previewSave', 'previewReview']) {
            const html = render('properties', action === 'previewSave'
                ? { ...change, offer }
                : { ...change, outcome: 'saved', reviewOffer: offer });
            const post = forms(html);
            assert.equal(post.length, 2);
            const [edit, submit] = post;
            assert.doesNotMatch(html, /Work <plan>|Parts & time|Count "A"/u);
            assert.match(edit, /<option value="number" selected>Whole number/u);
            assert.doesNotMatch(edit, /previewSave|previewReview/u);
            for (const [key, content] of [
                ['previewBase', initial.base],
                ['previewLabel', 'Work &lt;plan&gt;'],
                ['previewLines', 'Parts &amp; time'],
                ['previewValue', 'Count &quot;A&quot;'],
                ['previewType', 'number'],
                [action, offer.token],
            ]) {
                assert.equal(submit.split('name="' + key + '"').length, 2, 'missing or repeated ' + key + ' on ' + action);
                assert.ok(submit.includes(`type="hidden" name="${key}" value="${content}"`), 'wrong ' + key + ' on ' + action);
            }
        }
        const invalid = { ...change, invalid: true };
        assert.doesNotMatch(render('publishDiff', invalid), /Proposed change|Work &lt;plan&gt;/u);
        const retry = render('properties', invalid);
        assert.match(retry, /name="previewLines" maxlength="80" required value="Parts &amp; time"/u);
        assert.doesNotMatch(retry, /previewSave|previewReview/u);
    });
});
test('the Builder offers fractional quantities only for document lines and keeps them through both decisions', async () => {
    await demoEntry().run({}, (view) => {
        const render = previewRenderer(view);
        const choice = {
            base: 'a'.repeat(64),
            back: '/',
            entityLabel: 'Location',
            invalid: false,
            label: 'Requests',
            fieldType: 'exactDecimal',
            document: { linesLabel: 'Lines', valueLabel: 'Length' },
        };
        const offer = { label: choice.label, token: 'b'.repeat(64) };
        assert.match(render('selection', choice), /<dt>Length<\/dt><dd>Required decimal \(up to 20 whole digits and 9 decimal places\)/u, 'the preview hid the required quantity precision');
        assert.match(render('publishDiff', choice), /required Length \(decimal/u);
        const plain = render('properties', {
            base: choice.base,
            back: '/',
            entityLabel: 'Location',
            invalid: false,
            label: 'Memo',
        });
        assert.doesNotMatch(plain, /value="exactDecimal"/u);
        for (const decision of [
            { offer },
            { reviewOffer: offer, outcome: 'saved' },
        ]) {
            const html = render('properties', { ...choice, ...decision });
            const selectors = [
                ...html.matchAll(/<select name="previewType">([\s\S]*?)<\/select>/gu),
            ];
            assert.equal(selectors.length, 1);
            assert.match(selectors[0][1], /value="exactDecimal" selected>Decimal/u);
            assert.ok(html.includes('name="previewType" value="exactDecimal"'), 'lost the decimal line choice');
            assert.match(html, /required Length \(decimal/u);
        }
    });
});
test('the Builder discloses a shared currency and keeps money through both decisions', async () => {
    await demoEntry().run({}, (view) => {
        const render = previewRenderer(view);
        const base = {
            base: 'a'.repeat(64),
            back: '/',
            entityLabel: 'Location',
            invalid: false,
            label: 'Estimate',
        };
        const offer = { label: base.label, token: 'b'.repeat(64) };
        const document = {
            linesLabel: 'Entries',
            valueLabel: 'Units',
            columns: [{ label: 'Charge', format: 'money' }],
        };
        const choice = { ...base, document };
        assert.match(render('selection', choice), /<dt>Currency<\/dt><dd>Required for all money fields/u, 'required currency absent from the record preview');
        assert.match(render('publishDiff', choice), /All money amounts on its lines use that currency/u, 'money terms absent from the published difference');
        assert.doesNotMatch(render('selection', { ...base, document: { ...document, columns: [] } }), /<dt>Currency/u);
        for (const options of [
            { offer },
            { reviewOffer: offer, outcome: 'saved' },
        ]) {
            const html = render('properties', { ...choice, ...options });
            assert.ok(html.includes('value="money" selected>Money in the record’s currency'), 'money could not be selected');
            assert.ok(html.includes('name="previewFormat1" value="money"'), 'lost the signed money format');
            assert.match(html, /required Currency field for all money amounts/u, 'signed decision omitted the currency');
        }
    });
});
test('the Builder preserves required line field names and formats through review', async () => {
    await demoEntry().run({}, (view) => {
        const render = previewRenderer(view);
        const initial = {
            base: 'a'.repeat(64),
            back: '/',
            entityLabel: 'Location',
            invalid: false,
        };
        const forms = (html) => html.match(/<form method="post">.*?<\/form>/gu);
        const [field, document] = forms(render('properties', initial));
        assert.doesNotMatch(field, /previewColumn|previewFormat/u);
        assert.match(document, /<details class="draft-more"><summary>Required fields on each line<\/summary>/u);
        for (const slot of [1, 2, 3]) {
            assert.ok(document.includes(`name="previewColumn${slot}" maxlength="80" value=""`));
            assert.ok(document.includes(`<select name="previewFormat${slot}">`));
        }
        assert.doesNotMatch(document, /previewColumn4|previewFormat4/u);
        const columns = [
            { label: 'Part "A"', format: 'code' },
            { label: 'Unit & type', format: 'shortCode' },
            { label: 'Total <net>', format: 'exactDecimal' },
        ];
        const change = {
            ...initial,
            label: 'Order',
            document: { linesLabel: 'Items', valueLabel: 'Note', columns },
        };
        const offer = { label: change.label, token: 'b'.repeat(64) };
        const selection = render('selection', change);
        const diff = render('publishDiff', change);
        const names = [
            'Part &quot;A&quot;',
            'Unit &amp; type',
            'Total &lt;net&gt;',
        ];
        const descriptions = [
            'Case-sensitive code (up to 80 characters)',
            'Case-sensitive code (up to 32 characters)',
            'Exact decimal (38 digits, 18 decimal places)',
        ];
        for (const [index, name] of names.entries()) {
            const description = descriptions[index];
            assert.ok(selection.includes(`<dt>${name}</dt><dd>Required ${description.toLowerCase()}</dd>`), 'wrong required field in selection');
            assert.ok(diff.includes(`<strong>${name}</strong> — ${description}`), 'wrong required field in diff');
        }
        for (const action of ['previewSave', 'previewReview']) {
            const [edit, submit] = forms(render('properties', action === 'previewSave'
                ? { ...change, offer }
                : { ...change, reviewOffer: offer, outcome: 'saved' }));
            assert.ok(submit.includes(`name="${action}"`));
            assert.match(edit, /<details class="draft-more" open>/u);
            assert.doesNotMatch(edit + submit + selection + diff, /Part "A"|Unit & type|Total <net>/u);
            for (const [index, column] of columns.entries()) {
                const slot = index + 1;
                assert.ok(edit.includes(`name="previewColumn${slot}" maxlength="80" value="${names[index]}"`));
                const options = edit
                    .split(`name="previewFormat${slot}">`)[1]
                    .split('</select>')[0];
                assert.ok(options.includes(`value="${column.format}" selected`), 'lost selected line format');
                for (const [key, value] of [
                    [`previewColumn${slot}`, names[index]],
                    [`previewFormat${slot}`, column.format],
                ]) {
                    assert.equal(submit.split(`name="${key}"`).length, 2, 'missing or repeated ' + key);
                    assert.ok(submit.includes(`type="hidden" name="${key}" value="${value}"`), 'wrong ' + key + ' on ' + action);
                }
            }
        }
        const [, single] = forms(render('properties', {
            ...change,
            offer,
            document: { ...change.document, columns: [columns[2]] },
        }));
        assert.match(single, /name="previewFormat1" value="exactDecimal"/u);
        assert.doesNotMatch(single, /preview(Column|Format)[23]/u);
    });
});
test('the Builder carries a required line link through save and review', async () => {
    await demoEntry().run({}, (view) => {
        const render = previewRenderer(view);
        const initial = {
            base: 'a'.repeat(64),
            back: '/',
            entityLabel: 'Location',
            invalid: false,
        };
        const forms = (html) => html.match(/<form method="post">.*?<\/form>/gu);
        const target = 'northstar.app:entity.custom_material';
        const referenceChoices = [
            { target: 'northstar.app:entity.custom_tool', label: 'Tool' },
            { target, label: 'Material & supply' },
        ];
        assert.doesNotMatch(render('properties', initial), /previewLink/u);
        const [field, document] = forms(render('properties', { ...initial, referenceChoices }));
        assert.doesNotMatch(field, /previewLink/u);
        assert.match(document, /<select name="previewLink"><option value="">No link<\/option>/u);
        assert.match(document, /name="previewLinkLabel" maxlength="80" value=""/u);
        const change = {
            ...initial,
            referenceChoices,
            label: 'Request',
            document: {
                linesLabel: 'Entries',
                valueLabel: 'Count',
                reference: { target, label: 'Part "A" <B>' },
            },
        };
        const offer = { label: change.label, token: 'c'.repeat(64) };
        const escaped = 'Part &quot;A&quot; &lt;B&gt;';
        const selection = render('selection', change);
        const diff = render('publishDiff', change);
        assert.ok(selection.includes(`<dt>${escaped}</dt><dd>Required link to Material &amp; supply</dd>`));
        assert.ok(diff.includes(`<strong>${escaped}</strong> link to Material &amp; supply`));
        assert.doesNotMatch(selection + diff, /northstar\.app:entity|Part "A"|Material & supply/u);
        for (const action of ['previewSave', 'previewReview']) {
            const [edit, submit] = forms(render('properties', action === 'previewSave'
                ? { ...change, offer }
                : { ...change, reviewOffer: offer, outcome: 'saved' }));
            assert.ok(edit.includes(`<option value="${target}" selected>Material &amp; supply</option>`));
            assert.ok(edit.includes(`name="previewLinkLabel" maxlength="80" value="${escaped}"`));
            assert.doesNotMatch(edit + submit, /Part "A"|Material & supply/u);
            assert.ok(submit.includes(`name="${action}"`));
            assert.ok(submit.includes(`required ${escaped} link to Material &amp; supply on each line`));
            for (const [key, value] of [
                ['previewLink', target],
                ['previewLinkLabel', escaped],
            ]) {
                assert.equal(submit.split(`name="${key}"`).length, 2, 'lost or duplicated line link on ' + action);
                assert.ok(submit.includes(`type="hidden" name="${key}" value="${value}"`), 'wrong reviewed link on ' + action);
            }
        }
    });
});
test('the Builder keeps a required header link distinct from each line through both decisions', async () => {
    await demoEntry().run({}, (view) => {
        const render = previewRenderer(view);
        const forms = (html) => html.match(/<form method="post">.*?<\/form>/gu);
        const target = 'northstar.app:entity.custom_contact';
        const item = 'northstar.app:entity.item';
        const initial = {
            base: 'a'.repeat(64),
            back: '/',
            entityLabel: 'Location',
            invalid: false,
        };
        const referenceChoices = [
            { target: item, label: 'Item' },
            { target, label: 'Contact & team' },
        ];
        assert.doesNotMatch(render('properties', initial), /previewHeaderLink/u);
        const [field, blank] = forms(render('properties', { ...initial, referenceChoices }));
        assert.doesNotMatch(field, /previewHeaderLink/u);
        assert.match(blank, /<select name="previewHeaderLink"><option value="">No link<\/option>/u);
        const offer = { label: 'Request', token: 'd'.repeat(64) };
        const base = {
            ...initial,
            referenceChoices,
            label: offer.label,
            document: { linesLabel: 'Entries', valueLabel: 'Count' },
        };
        const [, none] = forms(render('properties', { ...base, offer }));
        assert.doesNotMatch(none, /previewHeaderLink/u);
        const escaped = 'Owner &quot;A&quot; &lt;B&gt;';
        for (const reference of [undefined, { target: item, label: 'Material' }]) {
            const change = {
                ...base,
                document: {
                    ...base.document,
                    headerReference: { target, label: 'Owner "A" <B>' },
                    ...(reference && { reference }),
                },
            };
            const selection = render('selection', change);
            const [header, lines] = selection.split('<h3>Entries</h3>');
            assert.ok(header.includes(`<dt>${escaped}</dt><dd>Required link to Contact &amp; team</dd>`));
            assert.ok(!lines.includes(escaped));
            const diff = render('publishDiff', change);
            assert.ok(diff.includes(`Each record also requires a <strong>${escaped}</strong> link to Contact &amp; team.`));
            assert.doesNotMatch(selection + diff, /northstar\.app:entity/u);
            for (const action of ['previewSave', 'previewReview']) {
                const [edit, submit] = forms(render('properties', action === 'previewSave'
                    ? { ...change, offer }
                    : { ...change, reviewOffer: offer, outcome: 'saved' }));
                assert.doesNotMatch(selection + diff + edit + submit, /Owner "A"|<B>|Contact & team/u);
                const choices = edit
                    .split('name="previewHeaderLink">')[1]
                    .split('</select>')[0];
                assert.ok(choices.includes(`value="${target}" selected>Contact &amp; team</option>`));
                assert.ok(edit.includes(`name="previewHeaderLinkLabel" maxlength="80" value="${escaped}"`));
                assert.ok(submit.includes(`name="${action}"`));
                assert.ok(submit.includes(`required ${escaped} link to Contact &amp; team on each record`));
                assert.ok(submit.includes(`type="hidden" name="previewHeaderLink" value="${target}"`), 'wrong header target on ' + action);
                assert.ok(submit.includes(`type="hidden" name="previewHeaderLinkLabel" value="${escaped}"`), 'wrong header link name on ' + action);
                if (reference) {
                    assert.ok(submit.includes(`name="previewLink" value="${item}"`));
                    assert.ok(submit.includes('name="previewLinkLabel" value="Material"'));
                }
                else
                    assert.doesNotMatch(submit, /previewLink/u);
            }
        }
    });
});
test('the Builder offers stock only on eligible previews and preserves the explicit choice', async () => {
    await demoEntry().run({}, (view) => {
        const render = previewRenderer(view);
        const forms = (html) => html.match(/<form method="post">.*?<\/form>/gu);
        const target = 'northstar.app:entity.item';
        const document = {
            linesLabel: 'Entries',
            valueLabel: 'Count <net>',
            reference: { target, label: 'Part & kit' },
        };
        const initial = {
            base: 'a'.repeat(64),
            back: '/',
            entityLabel: 'Place "A"',
            invalid: false,
            referenceChoices: [{ target, label: 'Item' }],
        };
        const start = render('properties', initial);
        assert.match(start, /Preview the record to see whether its lines can take from stock/u);
        assert.doesNotMatch(start, /previewStock/u);
        const preview = {
            ...initial,
            label: 'Request',
            fieldType: 'number',
            document,
        };
        const offer = { label: preview.label, token: 'b'.repeat(64) };
        assert.doesNotMatch(render('properties', preview), /previewStock/u);
        const eligible = { ...preview, stockAvailable: true };
        const [optional, unselected] = forms(render('properties', { ...eligible, offer }));
        assert.match(optional, /type="checkbox" name="previewStock" value="take">/u);
        assert.doesNotMatch(unselected + render('publishDiff', eligible), /previewStock|Confirm each slip/u);
        const selected = {
            ...eligible,
            document: { ...document, stock: true },
        };
        const check = (html) => {
            assert.match(html, /Take from stock/u);
            assert.match(html, /Part &amp; kit<\/strong> as the item/u);
            assert.match(html, /Count &lt;net&gt;<\/strong> as the quantity in base units/u);
            assert.match(html, /at the record’s <strong>Place &quot;A&quot;/u);
            assert.match(html, /Confirm each slip to take from stock/u);
            assert.match(html, /quantities only/u);
            assert.match(html, /never moves stock automatically/u);
            assert.match(html, /No journal entry is created/u);
            assert.doesNotMatch(html, /enable each issue and return action/u);
        };
        const selection = render('selection', selected);
        assert.match(selection, /Optional whole number/u);
        check(selection);
        check(render('publishDiff', selected));
        const withCost = {
            ...eligible,
            stockCostAvailable: true,
            document: { ...document, stock: 'withCost' },
        };
        for (const direction of ['supply', 'demand']) {
            const planned = {
                ...eligible,
                plans: [direction],
                document: { ...document, stock: direction },
            };
            const title = direction === 'supply' ? 'Plan incoming stock' : 'Plan outgoing stock';
            const measure = direction === 'supply' ? 'On order' : 'Committed';
            for (const action of ['previewSave', 'previewReview']) {
                const [edit, submit] = forms(render('properties', action === 'previewSave'
                    ? { ...planned, offer }
                    : { ...planned, reviewOffer: offer, outcome: 'saved' }));
                assert.ok(edit.includes('value="' + direction + '" selected'));
                assert.ok(!edit.includes('value="' + (direction === 'supply' ? 'demand' : 'supply') + '"'));
                assert.ok(submit.includes('name="' + action + '"'));
                assert.ok(submit.includes('type="hidden" name="previewStock" value="' + direction + '"'), 'lost the reviewed planning direction');
                for (const html of [submit, render('publishDiff', planned)]) {
                    assert.ok(html.includes(title) && html.includes(measure), 'the direction or total was misrepresented');
                    assert.match(html, /while this record is Open/u);
                    assert.match(html, /does not reserve or move stock/u);
                    assert.doesNotMatch(html, /Confirm each slip|Take from stock/u);
                }
            }
        }
        const combined = {
            ...eligible,
            plans: ['demandAndTake'],
            document: { ...document, stock: 'demandAndTake' },
        };
        for (const action of ['previewSave', 'previewReview']) {
            const [edit, submit] = forms(render('properties', action === 'previewSave'
                ? { ...combined, offer }
                : { ...combined, reviewOffer: offer, outcome: 'saved' }));
            assert.match(edit, /<option value="demandAndTake" selected>/u);
            assert.ok(submit.includes('name="' + action + '"'));
            assert.ok(submit.includes('type="hidden" name="previewStock" value="demandAndTake"'), 'lost the stock button on a demand plan');
            for (const html of [
                submit,
                render('publishDiff', combined),
                render('selection', combined),
            ]) {
                assert.match(html, /Committed/u);
                assert.match(html, /Confirm a separate slip/u);
                assert.match(html, /A confirmed issue reduces the commitment/u);
                assert.match(html, /A confirmed full return restores demand only while the record is Open/u);
                assert.match(html, /Neither action changes the record’s status/u);
                assert.doesNotMatch(html, /counts its full|Close it after issue|name="previewProgress"/u);
                assert.ok(html.includes('Close or cancel the record to remove any remaining demand.'), 'review omitted the manual planning step');
                assert.match(html, /No journal entry is created/u);
                assert.doesNotMatch(html, /enable each issue and return action/u);
                assert.doesNotMatch(html, /does not reserve or move stock/u);
            }
        }
        const costReview = (html) => {
            assert.ok(html.includes('moving average cost') &&
                !html.includes('quantities only'), 'the cost decision was described as quantity only');
            assert.match(html, /any uncovered quantity/u);
            assert.match(html, /Uncovered quantities remain unpriced/u);
            assert.ok(html.includes('By default, no cost journal is posted.') &&
                html.includes('your company must enable each issue and return action separately.'), 'review must distinguish valuation from posting');
            assert.match(html, /Missing costs block posting/u);
            assert.match(html, /confirmation screen shows the effect on inventory and cost of sales/u);
            assert.match(html, /full return reverses the original cost without changing customer credits or payments/u);
        };
        const priced = {
            ...withCost,
            plans: ['demandAndTakeWithCost'],
            document: { ...document, stock: 'demandAndTakeWithCost' },
        };
        for (const action of ['previewSave', 'previewReview']) {
            const [edit, submit] = forms(render('properties', action === 'previewSave'
                ? { ...priced, offer }
                : { ...priced, reviewOffer: offer, outcome: 'saved' }));
            assert.match(edit, /<option value="demandAndTakeWithCost" selected>/u);
            assert.ok(submit.includes('name="' + action + '"'));
            assert.ok(submit.includes('type="hidden" name="previewStock" value="demandAndTakeWithCost"'), 'lost the cost method before approval');
            for (const html of [
                submit,
                render('publishDiff', priced),
                render('selection', priced),
            ]) {
                costReview(html);
                assert.match(html, /A confirmed issue reduces the commitment/u);
                assert.doesNotMatch(html, /name="previewProgress"/u);
            }
        }
        const unavailable = { ...combined, plans: priced.plans };
        assert.doesNotMatch(render('properties', unavailable), /value="demandAndTakeWithCost"/u, 'offered a priced plan without stock cost inputs');
        costReview(render('publishDiff', withCost));
        costReview(render('selection', withCost));
        for (const action of ['previewSave', 'previewReview']) {
            const [edit, submit] = forms(render('properties', action === 'previewSave'
                ? { ...withCost, offer }
                : { ...withCost, reviewOffer: offer, outcome: 'saved' }));
            assert.match(edit, /<option value="valued" selected>/u);
            assert.ok(submit.includes('name="' + action + '"'));
            assert.ok(submit.includes('type="hidden" name="previewStock" value="valued"'), 'the reviewed cost choice was lost');
            costReview(submit);
        }
        for (const action of ['previewSave', 'previewReview']) {
            const [edit, submit] = forms(render('properties', action === 'previewSave'
                ? { ...selected, offer }
                : { ...selected, reviewOffer: offer, outcome: 'saved' }));
            assert.match(edit, /type="checkbox" name="previewStock" value="take" checked>/u);
            assert.match(edit, /Preview again after changing this choice/u);
            assert.ok(submit.includes(`name="${action}"`));
            assert.equal(submit.split('name="previewStock"').length, 2, 'lost or repeated stock choice on ' + action);
            assert.match(submit, /type="hidden" name="previewStock" value="take"/u);
            check(submit);
        }
    });
});
test('the Builder keeps an unpriced receipt distinct from a plan or issue through both decisions', async () => {
    await demoEntry().run({}, (view) => {
        const render = previewRenderer(view);
        const target = 'northstar.app:entity.item';
        const document = {
            linesLabel: 'Entries',
            valueLabel: 'Amount <net>',
            headerReference: {
                target: 'northstar.app:entity.custom_source',
                label: 'Job & project',
            },
            reference: { target, label: 'Part & kit' },
        };
        const initial = {
            base: 'a'.repeat(64),
            back: '/',
            entityLabel: 'Location',
            invalid: false,
            label: 'Arrivals',
            fieldType: 'exactDecimal',
            stockAvailable: true,
            headerReferenceAvailable: true,
            referenceChoices: [
                { target, label: 'Item' },
                { target: document.headerReference.target, label: 'Job' },
            ],
            document,
        };
        const available = { ...initial, plans: ['receive'] };
        assert.doesNotMatch(render('properties', { ...initial, plans: ['supply'] }), /value="receive"/u, 'offered receiving without an eligible receipt');
        assert.doesNotMatch(render('properties', { ...available, fieldType: 'number' }), /value="receive"/u, 'offered receiving on an optional quantity');
        assert.match(render('properties', available), /<option value="receive">Receive stock · Quantity only/u, 'missing the unpriced receipt choice');
        const choice = {
            ...available,
            document: { ...document, stock: 'receive' },
        };
        const terms = (html) => {
            assert.ok(html.includes('Mark ready') &&
                html.includes('locks') &&
                html.includes('Confirm Receive stock') &&
                html.includes('Received at') &&
                html.includes('Stock location') &&
                html.includes('Unit'), 'the receipt omitted its inputs or confirmation');
            assert.ok(html.includes('Part &amp; kit') &&
                html.includes('Amount &lt;net&gt;') &&
                html.includes('Job &amp; project') &&
                html.includes('adds') &&
                html.includes('without a cost') &&
                html.includes('No journal entry'), 'the receipt hid the stock direction or absent cost');
            assert.doesNotMatch(html, /On order|Committed|Confirm each slip|full return|previewProgress|previewStockLimit|previewInvoice/u);
        };
        const selection = render('selection', choice);
        assert.match(selection, /<dt>Received at<\/dt>/u);
        assert.match(selection, /<dt>Unit<\/dt>/u);
        assert.match(selection, /<dt>Stock location<\/dt>/u);
        terms(selection);
        terms(render('publishDiff', choice));
        const offer = { label: choice.label, token: 'b'.repeat(64) };
        for (const action of [
            { offer },
            { reviewOffer: offer, outcome: 'saved' },
        ]) {
            const html = render('properties', { ...choice, ...action });
            const [edit, submit] = html.match(/<form method="post">.*?<\/form>/gu);
            assert.match(edit, /<option value="receive" selected>/u);
            assert.doesNotMatch(edit, /previewProgress|previewStockLimit|previewInvoice/u);
            assert.ok(submit.includes('type="hidden" name="previewStock" value="receive"') &&
                submit.split('name="previewStock"').length === 2, 'the signed decision lost the receive choice');
            terms(submit);
        }
    });
});
test('the Builder carries a receipt against source lines through both signed decisions', async () => {
    await demoEntry().run({}, (view) => {
        const render = previewRenderer(view);
        const document = {
            linesLabel: 'Entries',
            valueLabel: 'Delivered',
            headerReference: {
                target: 'northstar.app:entity.custom_request',
                label: 'Request & order',
            },
            reference: { target: 'northstar.app:entity.item', label: 'Product' },
        };
        const initial = {
            base: 'a'.repeat(64),
            back: '/',
            entityLabel: 'Location',
            invalid: false,
            label: 'Arrivals',
            fieldType: 'exactDecimal',
            stockAvailable: true,
            headerReferenceAvailable: true,
            referenceChoices: [
                { target: document.reference.target, label: 'Item' },
                { target: document.headerReference.target, label: 'Requests' },
            ],
            document,
            plans: ['receive', 'receiveAgainstLines'],
        };
        const { headerReference, reference, ...fields } = document;
        for (const unavailable of [
            { ...initial, plans: ['receive'] },
            { ...initial, fieldType: 'number' },
            { ...initial, document: { ...fields, reference } },
            { ...initial, document: { ...fields, headerReference } },
        ]) {
            assert.doesNotMatch(render('properties', unavailable), /value="receiveAgainstLines"/u, 'offered a receipt without eligible source lines');
        }
        assert.match(render('properties', initial), /<option value="receiveAgainstLines">Receive stock against source lines · Quantity only/u, 'missing the matched receipt choice');
        const choice = {
            ...initial,
            document: { ...document, stock: 'receiveAgainstLines' },
        };
        const terms = (html) => {
            assert.ok(html.includes('Choose an Origin') &&
                html.includes('Request &amp; order') &&
                html.includes('source record, item and unit must match') &&
                html.includes('remaining quantity') &&
                html.includes('Mark ready locks') &&
                html.includes('Reopen releases the hold before posting') &&
                html.includes('Posted receipts are final'), 'the receipt omitted the source line hold or release');
            assert.ok(html.includes('Confirm Receive stock') &&
                html.includes('without a cost') &&
                html.includes('No journal entry'), 'the matched receipt hid the final stock effect');
        };
        const selection = render('selection', choice);
        assert.match(selection, /<dt>Origin<\/dt><dd>Required link to the source line/u, 'the receipt omitted the Origin picker');
        terms(selection);
        terms(render('publishDiff', choice));
        const plain = render('selection', {
            ...initial,
            document: { ...document, stock: 'receive' },
        });
        assert.doesNotMatch(plain, /<dt>Origin|Reopen releases/u);
        const offer = { label: choice.label, token: 'b'.repeat(64) };
        for (const action of [
            { offer },
            { reviewOffer: offer, outcome: 'saved' },
        ]) {
            const html = render('properties', { ...choice, ...action });
            const [edit, submit] = html.match(/<form method="post">.*?<\/form>/gu);
            assert.match(edit, /<option value="receiveAgainstLines" selected>/u);
            assert.doesNotMatch(edit, /<option value="receive" selected>|previewProgress|previewStockLimit|previewInvoice/u);
            assert.ok(submit.includes('type="hidden" name="previewStock" value="receiveAgainstLines"') && submit.split('name="previewStock"').length === 2, 'the signed decision lost the matched receipt choice');
            terms(submit);
        }
    });
});
test('the Builder keeps reducing On order distinct from a quantity hold through both signed decisions', async () => {
    await demoEntry().run({}, (view) => {
        const render = previewRenderer(view);
        const fields = { linesLabel: 'Entries', valueLabel: 'Delivered' };
        const headerReference = {
            target: 'northstar.app:entity.custom_request',
            label: 'Request',
        };
        const reference = { target: 'northstar.app:entity.item', label: 'Product' };
        const document = { ...fields, headerReference, reference };
        const initial = {
            base: 'a'.repeat(64),
            back: '/',
            entityLabel: 'Location',
            invalid: false,
            label: 'Arrivals',
            fieldType: 'exactDecimal',
            stockAvailable: true,
            headerReferenceAvailable: true,
            referenceChoices: [reference, headerReference],
            document,
            plans: [
                'receive',
                'receiveAgainstLines',
                'receiveAgainstSupply',
            ],
        };
        for (const unavailable of [
            { ...initial, plans: ['receiveAgainstLines'] },
            { ...initial, fieldType: 'number' },
            { ...initial, document: { ...fields, reference } },
            { ...initial, document: { ...fields, headerReference } },
        ]) {
            assert.doesNotMatch(render('properties', unavailable), /value="receiveAgainstSupply"/u, 'offered to reduce On order without an eligible supply plan');
        }
        assert.match(render('properties', initial), /<option value="receiveAgainstSupply">Receive stock and reduce On order · Quantity only/u, 'missing the receipt choice that reduces On order');
        const choice = {
            ...initial,
            document: { ...document, stock: 'receiveAgainstSupply' },
        };
        const terms = (html) => {
            assert.ok(html.includes('Choose an Origin') &&
                html.includes('Mark ready locks') &&
                html.includes('Reopen releases the hold') &&
                html.includes('The hold leaves On order unchanged') &&
                html.includes('Only a confirmed receipt reduces On order') &&
                html.includes('without a cost') &&
                html.includes('No journal entry'), 'the supply receipt omitted when On order changes or how the hold works');
        };
        const selection = render('selection', choice);
        assert.match(selection, /<dt>Origin<\/dt><dd>Required link to the source line/u);
        terms(selection);
        terms(render('publishDiff', choice));
        assert.doesNotMatch(render('selection', {
            ...initial,
            document: { ...document, stock: 'receiveAgainstLines' },
        }), /reduces On order/u);
        const offer = { label: choice.label, token: 'b'.repeat(64) };
        for (const action of [
            { offer },
            { reviewOffer: offer, outcome: 'saved' },
        ]) {
            const html = render('properties', { ...choice, ...action });
            const [edit, submit] = html.match(/<form method="post">.*?<\/form>/gu);
            assert.match(edit, /<option value="receiveAgainstSupply" selected>/u);
            assert.doesNotMatch(edit, /<option value="receive(?:AgainstLines)?" selected>|previewProgress|previewStockLimit|previewInvoice/u);
            assert.ok(submit.includes('type="hidden" name="previewStock" value="receiveAgainstSupply"') && submit.split('name="previewStock"').length === 2, 'the signed decision lost the supply receipt choice');
            terms(submit);
        }
    });
});
test('the Builder keeps actual cost receipts optional through both signed decisions', async () => {
    await demoEntry().run({}, (view) => {
        const render = previewRenderer(view);
        const fields = { linesLabel: 'Entries', valueLabel: 'Delivered' };
        const headerReference = {
            target: 'northstar.app:entity.custom_request',
            label: 'Request',
        };
        const reference = { target: 'northstar.app:entity.item', label: 'Product' };
        const document = { ...fields, headerReference, reference };
        const initial = {
            base: 'a'.repeat(64),
            back: '/',
            entityLabel: 'Location',
            invalid: false,
            label: 'Arrivals',
            fieldType: 'exactDecimal',
            stockAvailable: true,
            headerReferenceAvailable: true,
            referenceChoices: [reference, headerReference],
            document,
            plans: ['receiveAgainstSupply', 'receiveAgainstSupplyWithCost'],
        };
        const available = { ...initial, stockCostAvailable: true };
        for (const unavailable of [
            initial,
            { ...available, plans: ['receiveAgainstSupply'] },
            { ...available, fieldType: 'number' },
            { ...available, document: { ...fields, reference } },
            { ...available, document: { ...fields, headerReference } },
        ]) {
            assert.doesNotMatch(render('properties', unavailable), /value="receiveAgainstSupplyWithCost"/u, 'offered a priced receipt without its required capabilities and links');
        }
        const quantityOnly = {
            ...available,
            document: { ...document, stock: 'receiveAgainstSupply' },
        };
        const options = render('properties', quantityOnly);
        assert.match(options, /<option value="receiveAgainstSupply" selected>/u);
        assert.match(options, /<option value="receiveAgainstSupplyWithCost">Receive stock and reduce On order · Actual cost/u, 'missing the separate actual cost receipt choice');
        assert.doesNotMatch(render('selection', quantityOnly), /Unit cost|Currency|debits inventory/u);
        assert.match(render('selection', quantityOnly), /Companies using stock accounting cannot post this receipt/u);
        const choice = {
            ...available,
            document: { ...document, stock: 'receiveAgainstSupplyWithCost' },
        };
        const terms = (html) => {
            assert.ok(html.includes('Enter Currency on the receipt and Unit cost on each line. Both are required.') &&
                html.includes('The hold leaves On order unchanged') &&
                html.includes('Only a confirmed receipt reduces On order') &&
                html.includes('at the actual cost') &&
                html.includes('no supplier bill') &&
                html.includes('By default, no journal entry is created.'), 'the priced receipt omitted its required costs, timing or accounting limits');
            assert.ok(html.includes('Use one supported currency.') &&
                html.includes('an administrator must enable this action once; it stays on until a design changes how the action works.') &&
                html.includes('Confirmation debits inventory and credits the accrued liability for unbilled goods.') &&
                html.includes('Lines with zero booked value have no journal entries.') &&
                html.includes('Closed books or inactive accounts hold the journal.'), 'the priced receipt omitted its stock accounting setup or journal effect');
            assert.doesNotMatch(html, /without a cost|cannot post this receipt|cost of sales/u);
        };
        const selection = render('selection', choice);
        assert.match(selection, /<dt>Currency<\/dt><dd>Required.*<h3>Entries<\/h3>.*<dt>Origin<\/dt>.*<dt>Unit cost<\/dt><dd>Required/u);
        terms(selection);
        terms(render('publishDiff', choice));
        const offer = { label: choice.label, token: 'b'.repeat(64) };
        for (const action of [
            { offer },
            { reviewOffer: offer, outcome: 'saved' },
        ]) {
            const html = render('properties', { ...choice, ...action });
            const [edit, submit] = html.match(/<form method="post">.*?<\/form>/gu);
            assert.match(edit, /<option value="receiveAgainstSupplyWithCost" selected>/u);
            assert.doesNotMatch(edit, /<option value="receiveAgainstSupply" selected>|previewProgress|previewStockLimit|previewInvoice/u);
            assert.ok(submit.includes('type="hidden" name="previewStock" value="receiveAgainstSupplyWithCost"') && submit.split('name="previewStock"').length === 2, 'the signed decision lost the priced receipt choice');
            terms(submit);
        }
    });
});
test('the Builder carries a progress record through both decisions with its unit and limits', async () => {
    await demoEntry().run({}, (view) => {
        const render = previewRenderer(view);
        const target = 'northstar.app:entity.item';
        const choice = {
            base: 'a'.repeat(64),
            back: '/',
            entityLabel: 'Location',
            invalid: false,
            label: 'Plan',
            fieldType: 'exactDecimal',
            plans: ['supply'],
            stockAvailable: true,
            referenceChoices: [{ target, label: 'Item' }],
            document: {
                linesLabel: 'Entries',
                valueLabel: 'Length',
                reference: { target, label: 'Material' },
                stock: 'supply',
                progressLabel: 'Arrivals & checks',
            },
        };
        const offer = { label: choice.label, token: 'b'.repeat(64) };
        const terms = (html) => {
            assert.ok(html.includes('required Unit code') &&
                html.includes('Arrivals &amp; checks'), 'the progress record or unit was not disclosed');
            assert.match(html, /Reopen restores that quantity/u);
            assert.match(html, /does not reduce the stock projection or post stock or money/u);
        };
        terms(render('selection', choice));
        terms(render('publishDiff', choice));
        for (const action of [
            { offer },
            { reviewOffer: offer, outcome: 'saved' },
        ]) {
            const html = render('properties', { ...choice, ...action });
            const [edit, submit] = html.match(/<form method="post">.*?<\/form>/gu);
            assert.match(edit, /name="previewProgress" maxlength="80" value="Arrivals &amp; checks"/u);
            assert.ok(submit.includes('type="hidden" name="previewProgress" value="Arrivals &amp; checks"'), 'the decision lost the progress name');
            terms(submit);
        }
    });
});
test('the Builder carries the optional base unit check through both signed decisions', async () => {
    await demoEntry().run({}, (view) => {
        const render = previewRenderer(view);
        const target = 'northstar.app:entity.item';
        const base = {
            base: 'a'.repeat(64),
            back: '/',
            entityLabel: 'Location',
            invalid: false,
            label: 'Plan',
            fieldType: 'exactDecimal',
            stockAvailable: true,
            referenceChoices: [{ target, label: 'Item' }],
        };
        const document = {
            linesLabel: 'Entries',
            valueLabel: 'Length',
            reference: { target, label: 'Material' },
        };
        const offer = { label: base.label, token: 'b'.repeat(64) };
        const check = 'type="checkbox" name="previewProgressBaseUnit" value="yes"';
        const hidden = 'type="hidden" name="previewProgressBaseUnit" value="yes"';
        const terms = 'When you enter or change a quantity or unit on a plan line, use a positive quantity and the linked item’s base unit.';
        for (const stock of [
            'demandAndTake',
            'demandAndTakeWithCost',
            true,
        ]) {
            assert.doesNotMatch(render('properties', { ...base, document: { ...document, stock } }), /previewProgressBaseUnit/u);
        }
        for (const stock of ['supply', 'demand']) {
            const plain = {
                ...base,
                plans: [stock],
                document: { ...document, stock, progressLabel: 'Progress' },
            };
            const legacy = render('properties', { ...plain, offer });
            assert.ok(legacy.includes(check + '>'));
            assert.ok(!legacy.includes(hidden) && !legacy.includes(terms));
            assert.doesNotMatch(render('properties', { ...plain, fieldType: 'number' }), /previewProgressBaseUnit/u);
            const choice = {
                ...plain,
                document: {
                    ...plain.document,
                    progressBaseUnit: true,
                    ...(stock === 'supply' && { progressRateLabel: 'Price' }),
                },
            };
            assert.ok(render('selection', choice).includes(terms));
            assert.ok(render('publishDiff', choice).includes(terms));
            for (const decision of [
                { offer },
                { reviewOffer: offer, outcome: 'saved' },
            ]) {
                const [edit, submit] = render('properties', {
                    ...choice,
                    ...decision,
                }).match(/<form method="post">.*?<\/form>/gu);
                assert.ok(edit.includes(check + ' checked>'));
                assert.ok(submit.includes(hidden), 'the decision lost the base unit check');
                assert.ok(submit.includes(terms));
                assert.equal(submit.includes('name="previewProgressRate"'), stock === 'supply');
            }
        }
    });
});
test('the Builder offers entered units on receipts and taking lines and carries them through both signed decisions', async () => {
    // INVENTORY-FOR-CUSTOM-APPS-1
    await demoEntry().run({}, (view) => {
        const render = previewRenderer(view);
        const target = 'northstar.app:entity.item';
        const base = {
            base: 'a'.repeat(64),
            back: '/',
            entityLabel: 'Location',
            invalid: false,
            label: 'Shipment',
            fieldType: 'exactDecimal',
            stockAvailable: true,
            stockCostAvailable: true,
            referenceChoices: [{ target, label: 'Item' }],
        };
        const document = {
            linesLabel: 'Entries',
            valueLabel: 'Shipped',
            reference: { target, label: 'Material' },
        };
        const offer = { label: base.label, token: 'b'.repeat(64) };
        const check = 'type="checkbox" name="previewEnteredUnits" value="yes"';
        const hidden = 'type="hidden" name="previewEnteredUnits" value="yes"';
        const terms = 'On save a Unit conversion';
        for (const stock of ['demandAndTake', 'supply', 'demand'])
            assert.doesNotMatch(render('properties', {
                ...base,
                plans: [stock],
                document: { ...document, stock },
            }), /previewEnteredUnits/u, 'entered units offered on a plan');
        assert.doesNotMatch(render('properties', {
            ...base,
            fieldType: 'number',
            document: { ...document, stock: true },
        }), /previewEnteredUnits/u, 'entered units offered on a whole number');
        for (const stock of [true, 'withCost']) {
            const plain = { ...base, document: { ...document, stock } };
            const legacy = render('properties', { ...plain, offer });
            assert.ok(legacy.includes(check + '>'), 'no entered-units choice');
            assert.ok(!legacy.includes(hidden) && !legacy.includes(terms));
            const choice = {
                ...plain,
                document: { ...plain.document, enteredUnits: true },
            };
            for (const decision of [
                { offer },
                { reviewOffer: offer, outcome: 'saved' },
            ]) {
                const [edit, submit] = render('properties', {
                    ...choice,
                    ...decision,
                }).match(/<form method="post">.*?<\/form>/gu);
                assert.ok(edit.includes(check + ' checked>'));
                assert.ok(submit.includes(hidden), 'the decision lost entered units');
                assert.ok(submit.includes(terms));
            }
        }
    });
});
test('the Builder carries a separate progress rate through both signed decisions', async () => {
    await demoEntry().run({}, (view) => {
        const render = previewRenderer(view);
        const target = 'northstar.app:entity.item';
        const base = {
            base: 'a'.repeat(64),
            back: '/',
            entityLabel: 'Location',
            invalid: false,
            label: 'Plan',
            fieldType: 'exactDecimal',
            stockAvailable: true,
            referenceChoices: [{ target, label: 'Item' }],
        };
        const document = {
            linesLabel: 'Entries',
            valueLabel: 'Length',
            reference: { target, label: 'Material' },
        };
        const offer = { label: base.label, token: 'b'.repeat(64) };
        const terms = (html) => {
            assert.ok(html.includes('Enter Currency on each progress record and <strong>Rate &amp; &lt;fee&gt;</strong> on each entry. Both are required.'));
            assert.match(html, /38 digits, including up to 18 decimal places/u);
            assert.match(html, /does not compare prices, post money or move stock/u);
            assert.doesNotMatch(html, /<fee>/u);
        };
        for (const stock of [
            'demandAndTake',
            'demandAndTakeWithCost',
            true,
        ]) {
            assert.doesNotMatch(render('properties', { ...base, document: { ...document, stock } }), /previewProgressRate/u);
        }
        for (const stock of ['supply', 'demand']) {
            const plain = {
                ...base,
                plans: [stock],
                document: { ...document, stock, progressLabel: 'Progress' },
            };
            const legacy = render('properties', { ...plain, offer });
            assert.match(legacy, /name="previewProgressRate" maxlength="80" value=""/u);
            assert.doesNotMatch(legacy, /type="hidden" name="previewProgressRate"|Enter Currency on each progress record/u);
            assert.doesNotMatch(render('properties', { ...plain, fieldType: 'number' }), /previewProgressRate/u);
            const choice = {
                ...plain,
                document: { ...plain.document, progressRateLabel: 'Rate & <fee>' },
            };
            terms(render('selection', choice));
            terms(render('publishDiff', choice));
            for (const decision of [
                { offer },
                { reviewOffer: offer, outcome: 'saved' },
            ]) {
                const [edit, submit] = render('properties', {
                    ...choice,
                    ...decision,
                }).match(/<form method="post">.*?<\/form>/gu);
                assert.match(edit, /name="previewProgressRate" maxlength="80" value="Rate &amp; &lt;fee&gt;"/u);
                assert.ok(submit.includes('type="hidden" name="previewProgressRate" value="Rate &amp; &lt;fee&gt;"'), 'the decision lost the progress rate field');
                terms(submit);
            }
        }
    });
});
test('the Builder keeps the per-line slip limit through both demand decisions', async () => {
    await demoEntry().run({}, (view) => {
        const render = previewRenderer(view);
        const target = 'northstar.app:entity.item';
        const document = {
            linesLabel: 'Entries',
            valueLabel: 'Requested',
            reference: { target, label: 'Material' },
        };
        const base = {
            base: 'a'.repeat(64),
            back: '/',
            entityLabel: 'Location',
            invalid: false,
            label: 'Plan',
            fieldType: 'exactDecimal',
            stockAvailable: true,
            stockCostAvailable: true,
            referenceChoices: [{ target, label: 'Item' }],
        };
        const offer = { label: base.label, token: 'b'.repeat(64) };
        for (const stock of ['demand', 'supply', true, 'withCost']) {
            assert.doesNotMatch(render('properties', { ...base, document: { ...document, stock } }), /previewStockLimit/u, 'offered a slip limit outside a combined plan');
        }
        for (const stock of ['demandAndTake', 'demandAndTakeWithCost']) {
            const plain = {
                ...base,
                plans: [stock],
                document: { ...document, stock },
            };
            assert.doesNotMatch(render('properties', { ...plain, fieldType: 'number' }), /previewStockLimit/u);
            const [editPlain, savePlain] = render('properties', {
                ...plain,
                offer,
            }).match(/<form method="post">.*?<\/form>/gu);
            assert.match(editPlain, /name="previewStockLimit" maxlength="80" value=""/u);
            assert.doesNotMatch(savePlain, /previewStockLimit|positive decimal/u);
            const choice = {
                ...plain,
                document: { ...plain.document, stockLimitLabel: 'Limit & <per slip>' },
            };
            const terms = (html) => {
                assert.ok(html.includes('positive decimal in <strong>Limit &amp; &lt;per slip&gt;</strong>') &&
                    html.includes('from each line, capped at the quantity still needed') &&
                    html.includes('return puts back the entire selected slip'), 'the review must explain the line limit and full slip return');
            };
            const selection = render('selection', choice);
            assert.match(selection, /<dt>Limit &amp; &lt;per slip&gt;<\/dt><dd>Required positive decimal<\/dd>/u);
            terms(selection);
            terms(render('publishDiff', choice));
            for (const action of [
                { offer },
                { reviewOffer: offer, outcome: 'saved' },
            ]) {
                const [edit, submit] = render('properties', {
                    ...choice,
                    ...action,
                }).match(/<form method="post">.*?<\/form>/gu);
                assert.match(edit, /name="previewStockLimit" maxlength="80" value="Limit &amp; &lt;per slip&gt;"/u);
                assert.ok(submit.includes('type="hidden" name="previewStockLimit" value="Limit &amp; &lt;per slip&gt;"'), 'the decision lost the slip limit field');
                terms(submit);
            }
        }
    });
});
test('the Builder offers full line billing for combined demand with a header link and a money field', async () => {
    await demoEntry().run({}, (view) => {
        const render = previewRenderer(view);
        const reference = {
            target: 'northstar.app:entity.item',
            label: 'Material',
        };
        const headerReference = {
            target: 'northstar.app:entity.contact',
            label: 'Buyer & <contact>',
        };
        const amountLabel = 'Charge & <fee>';
        const columns = [
            { format: 'money', label: 'Deposit' },
            { format: 'code', label: 'Batch' },
            { format: 'money', label: amountLabel },
        ];
        const document = {
            linesLabel: 'Lines',
            valueLabel: 'Requested',
            reference,
        };
        const base = {
            base: 'a'.repeat(64),
            back: '/',
            entityLabel: 'Location',
            invalid: false,
            label: 'Plan',
            fieldType: 'exactDecimal',
            stockAvailable: true,
            stockCostAvailable: true,
            referenceChoices: [reference, headerReference],
        };
        const offer = { label: base.label, token: 'b'.repeat(64) };
        for (const stock of ['supply', 'demand', true, 'withCost']) {
            assert.doesNotMatch(render('properties', {
                ...base,
                document: { ...document, stock, headerReference, columns },
            }), /previewInvoice/u);
        }
        for (const stock of ['demandAndTake', 'demandAndTakeWithCost']) {
            const plan = { ...base, plans: [stock] };
            for (const missing of [
                { columns },
                { headerReference, columns: [columns[1]] },
            ]) {
                assert.doesNotMatch(render('properties', {
                    ...plan,
                    document: { ...document, stock, ...missing },
                }), /previewInvoice/u);
            }
            const eligible = { ...document, stock, headerReference, columns };
            const [editPlain, savePlain] = render('properties', {
                ...plan,
                document: eligible,
                offer,
            }).match(/<form method="post">.*?<\/form>/gu);
            assert.match(editPlain, /name="previewInvoice" maxlength="80" value=""/u);
            assert.doesNotMatch(savePlain, /previewInvoice|unbilled line/u);
            const invoice = { label: 'Bill & "record"', amountLabel, prefix: 'AR12' };
            const choice = { ...plan, document: { ...eligible, invoice } };
            const terms = (html) => {
                for (const phrase of [
                    'New lines can be billed later.',
                    'Zero amounts are skipped. Negative amounts block billing.',
                    'Bill &amp; &quot;record&quot;',
                    'number prefix <strong>AR12</strong>',
                    'Buyer &amp; &lt;contact&gt;</strong> header link',
                    'record’s currency',
                    'full original <strong>Charge &amp; &lt;fee&gt;</strong> on each unbilled line, even after a partial stock issue',
                    'Confirm separately to issue the invoice',
                    'debits receivables and credits revenue',
                    'does not collect payment',
                ])
                    assert.ok(html.includes(phrase), phrase);
                assert.doesNotMatch(html, /<fee>|<contact>|Bill & "record"/u);
            };
            terms(render('selection', choice));
            terms(render('publishDiff', choice));
            for (const decision of [
                { offer },
                { reviewOffer: offer, outcome: 'saved' },
            ]) {
                const [edit, submit] = render('properties', {
                    ...choice,
                    ...decision,
                }).match(/<form method="post">.*?<\/form>/gu);
                const amounts = /<select name="previewInvoiceAmount">(.*?)<\/select>/u.exec(edit)[1];
                assert.match(amounts, /value="Deposit"/u);
                assert.match(amounts, /value="Charge &amp; &lt;fee&gt;" selected/u);
                assert.doesNotMatch(amounts, /Batch/u);
                assert.match(edit, /name="previewInvoice" maxlength="80" value="Bill &amp; &quot;record&quot;"/u);
                assert.match(edit, /name="previewInvoicePrefix"[^>]*value="AR12"/u);
                assert.match(submit, /type="hidden" name="previewInvoice" value="Bill &amp; &quot;record&quot;"/u);
                assert.match(submit, /type="hidden" name="previewInvoiceAmount" value="Charge &amp; &lt;fee&gt;"/u, 'the decision lost the invoice amount field');
                assert.match(submit, /type="hidden" name="previewInvoicePrefix" value="AR12"/u);
                terms(submit);
            }
            // BILL-LINES-STAGE-1: the ticked stages are shown, said and carried.
            const staged = render('properties', {
                ...plan,
                document: {
                    ...eligible,
                    invoice: { ...invoice, stages: ['Open', 'Closed'] },
                },
                offer,
            });
            const [stagesEdit, stagesSave] = staged.match(/<form method="post">.*?<\/form>/gu);
            assert.match(stagesEdit, /name="previewInvoiceStage0" value="Draft"> Draft.*name="previewInvoiceStage1" value="Open" checked> Open/u);
            assert.match(stagesSave, /type="hidden" name="previewInvoiceStage1" value="Open"><input type="hidden" name="previewInvoiceStage2" value="Closed">/u, 'the decision lost the stages it is billed in');
            assert.match(stagesSave, /Billed only while the record is “Open” or “Closed”\./u);
            assert.match(render('properties', { ...choice, offer }), /Billed in every stage except “Cancelled”\./u);
        }
    });
});
test('the assistant is offered only where a model is set up, says what went wrong, and escapes the words', async () => {
    await demoEntry().run({}, (view) => {
        const render = previewRenderer(view);
        const plain = {
            base: 'a'.repeat(64),
            back: '/',
            entityLabel: 'Record',
            invalid: false,
        };
        assert.doesNotMatch(render('properties', plain), /previewAsk/u);
        const offered = render('properties', { ...plain, assistant: {} });
        assert.match(offered, /<textarea name="previewAsk" maxlength="2000"/u);
        assert.match(offered, /It saves nothing\./u);
        assert.match(offered, /What you type here is sent to the AI provider this company uses/u);
        for (const [refusal, words] of [
            ['unsupported', /cannot fill in this form for that request/u],
            ['invalid', /did not find choices this form accepts/u],
            ['unavailable', /not available right now/u],
        ]) {
            const html = render('properties', {
                ...plain,
                assistant: { request: '</textarea><b>', refusal },
            });
            assert.match(html, words);
            assert.match(html, /&lt;\/textarea&gt;&lt;b&gt;<\/textarea>/u);
        }
        const document = { linesLabel: 'Lines', valueLabel: 'Quantity' };
        const proposal = {
            ...plain,
            label: 'Jobs',
            document,
            assistant: { request: 'Jobs', proposed: true },
        };
        assert.match(render('draftBanner', proposal), /You can save only what you have previewed yourself/u);
        assert.doesNotMatch(render('properties', proposal), /previewSave/u);
    });
});
test('a request to the assistant is bounded, stands alone and is refused before any read otherwise', async () => {
    let reads = 0;
    const server = createSurfaceRuntimeServer(demoEntry(), { fieldPreview: async () => null }, null, undefined, {
        staffTransport: async () => ({
            csrf: 'staff-test',
            identityOrigin: 'https://staff.invalid',
        }),
        readSnapshot: async () => {
            reads++;
            throw new Error('Stop at the proposal read boundary.');
        },
    });
    const origin = await listen(server);
    try {
        const send = async (fields, from = origin) => (await fetch(origin + '/?surface=builder', {
            method: 'POST',
            headers: { origin: from },
            body: new URLSearchParams({
                _csrf: 'staff-test',
                previewBase: 'a'.repeat(64),
                previewAsk: 'Jobs with lines',
                ...fields,
            }),
        })).status;
        for (const fields of [
            { previewAsk: '  ' },
            { previewAsk: 'x'.repeat(2001) },
            { previewBase: 'no' },
            { previewSave: 'b'.repeat(64) },
            { previewReview: 'b'.repeat(64) },
            { previewLabel: 'Jobs' },
        ])
            assert.equal(await send(fields), 400, JSON.stringify(fields).slice(0, 60));
        assert.equal(await send({}, 'https://elsewhere.invalid'), 400);
        assert.equal(reads, 0);
        // Alone and well formed it reaches the page's reads (stopped here), once.
        assert.equal(await send({}), 403);
        assert.equal(reads, 1);
    }
    finally {
        await new Promise((resolve) => server.close(resolve));
    }
});
test('signed-in Builder rejects incompatible invoice and progress rate choices before reading the proposal', async () => {
    let reads = 0;
    const server = createSurfaceRuntimeServer(demoEntry(), { fieldPreview: async () => null }, null, undefined, {
        staffTransport: async () => ({
            csrf: 'staff-test',
            identityOrigin: 'https://staff.invalid',
        }),
        readSnapshot: async () => {
            reads++;
            throw new Error('Stop at the proposal read boundary.');
        },
    });
    const origin = await listen(server);
    try {
        const plan = {
            _csrf: 'staff-test',
            previewBase: 'a'.repeat(64),
            previewLabel: 'Orders',
            previewLines: 'Lines',
            previewValue: 'Requested',
            previewType: 'exactDecimal',
            previewStock: 'demandAndTake',
            previewHeaderLink: 'northstar.app:entity.party',
            previewHeaderLinkLabel: 'Buyer',
            previewLink: 'northstar.app:entity.item',
            previewLinkLabel: 'Item',
            previewColumn1: 'Charge',
            previewFormat1: 'money',
            previewColumn2: 'Batch',
            previewFormat2: 'code',
        };
        const invoice = {
            previewInvoice: '  Charges  ',
            previewInvoiceAmount: 'Charge',
            previewInvoicePrefix: 'AR123456',
        };
        const blank = {
            previewInvoice: '',
            previewInvoiceAmount: '',
            previewInvoicePrefix: '',
        };
        const save = { previewSave: 'b'.repeat(64) };
        const send = async (fields) => {
            const response = await fetch(origin + '/?surface=builder', {
                method: 'POST',
                headers: { origin },
                body: new URLSearchParams({ ...plan, ...fields }),
            });
            await response.text();
            return response.status;
        };
        const progress = {
            previewStock: 'supply',
            previewProgress: 'Progress',
            previewProgressRate: 'Unit rate',
        };
        for (const invalid of [
            { previewStock: 'receiveAgainstSupply', previewType: 'number' },
            {
                previewStock: 'receiveAgainstSupply',
                previewHeaderLink: '',
                previewHeaderLinkLabel: '',
            },
            {
                previewStock: 'receiveAgainstSupply',
                previewLink: '',
                previewLinkLabel: '',
            },
            { previewStock: 'receiveAgainstSupply', previewStockLimit: 'Maximum' },
            { ...progress, previewStock: 'receiveAgainstSupply' },
            { ...invoice, previewStock: 'receiveAgainstSupply' },
            { previewStock: 'receiveAgainstSupplyWithCost', previewType: 'number' },
            {
                previewStock: 'receiveAgainstSupplyWithCost',
                previewHeaderLink: '',
                previewHeaderLinkLabel: '',
            },
            {
                previewStock: 'receiveAgainstSupplyWithCost',
                previewLink: '',
                previewLinkLabel: '',
            },
            {
                previewStock: 'receiveAgainstSupplyWithCost',
                previewStockLimit: 'Maximum',
            },
            { ...progress, previewStock: 'receiveAgainstSupplyWithCost' },
            { ...invoice, previewStock: 'receiveAgainstSupplyWithCost' },
            { previewStock: 'receiveAgainstLines', previewType: 'number' },
            {
                previewStock: 'receiveAgainstLines',
                previewHeaderLink: '',
                previewHeaderLinkLabel: '',
            },
            {
                previewStock: 'receiveAgainstLines',
                previewLink: '',
                previewLinkLabel: '',
            },
            { previewStock: 'receiveAgainstLines', previewStockLimit: 'Maximum' },
            { ...progress, previewStock: 'receiveAgainstLines' },
            { ...invoice, previewStock: 'receiveAgainstLines' },
            { previewStock: 'receive', previewType: 'number' },
            {
                previewStock: 'receive',
                previewHeaderLink: '',
                previewHeaderLinkLabel: '',
            },
            { previewStock: 'receive', previewLink: '', previewLinkLabel: '' },
            { previewStock: 'receive', previewStockLimit: 'Maximum' },
            { ...progress, previewStock: 'receive' },
            { ...invoice, previewStock: 'receive' },
            { previewStock: 'supply', previewProgressBaseUnit: 'yes' },
            {
                previewStock: 'supply',
                previewProgress: ' ',
                previewProgressBaseUnit: 'yes',
            },
            { ...progress, previewProgressBaseUnit: '' },
            { ...progress, previewProgressBaseUnit: 'no', ...save },
            { ...progress, previewProgressBaseUnit: 'yes', previewStock: 'take' },
            { ...progress, previewProgressBaseUnit: 'yes', previewType: 'number' },
            { previewEnteredUnits: 'yes' },
            { previewStock: 'supply', previewEnteredUnits: 'yes' },
            { previewStock: 'take', previewEnteredUnits: 'no' },
            { previewStock: 'take', previewEnteredUnits: '' },
            {
                previewStock: 'take',
                previewEnteredUnits: 'yes',
                previewType: 'number',
            },
            { ...progress, previewProgress: '' },
            { ...progress, previewProgress: '  ' },
            { ...progress, previewProgressRate: 'A'.repeat(81) },
            { ...progress, previewStock: 'demandAndTake' },
            { ...progress, previewType: 'number' },
            { ...progress, previewProgressRate: '  ', ...save },
            { previewInvoice: 'Charges' },
            { ...invoice, previewInvoice: '  ' },
            { ...invoice, previewInvoice: 'A'.repeat(81) },
            { ...invoice, previewInvoiceAmount: '' },
            { ...invoice, previewInvoiceAmount: 'Batch' },
            { ...invoice, previewInvoiceAmount: 'Total' },
            { ...invoice, previewColumn2: 'Charge' },
            { ...invoice, previewStock: 'demand' },
            { ...invoice, previewHeaderLink: '', previewHeaderLinkLabel: '' },
            ...['', '123', 'ar', 'A-1', 'A12345678'].map((previewInvoicePrefix) => ({
                ...invoice,
                previewInvoicePrefix,
            })),
            { ...blank, ...save },
            // BILL-LINES-STAGE-1: a stage belongs to an invoice, by its name.
            { previewInvoiceStage1: 'Open' },
            { ...blank, previewInvoiceStage1: 'Open', ...save },
            { ...invoice, previewInvoiceStage1: ' ' },
        ]) {
            assert.equal(await send(invalid), 400, JSON.stringify(invalid));
        }
        assert.equal(reads, 0, 'an invalid choice reached proposal reads');
        const valid = [
            {},
            blank,
            invoice,
            { previewStock: 'receive' },
            { previewStock: 'receive', ...save },
            { previewStock: 'receiveAgainstLines' },
            { previewStock: 'receiveAgainstLines', ...save },
            { previewStock: 'receiveAgainstSupply' },
            { previewStock: 'receiveAgainstSupply', ...save },
            { previewStock: 'receiveAgainstSupplyWithCost' },
            { previewStock: 'receiveAgainstSupplyWithCost', ...save },
            { previewStock: 'take', previewEnteredUnits: 'yes' },
            { previewStock: 'valued', previewEnteredUnits: 'yes', ...save },
            {
                previewStock: 'receiveAgainstSupplyWithCost',
                previewEnteredUnits: 'yes',
                ...save,
            },
            { ...invoice, ...save },
            { ...invoice, previewInvoiceStage1: 'Open' },
            { ...invoice, previewInvoiceStage2: 'Closed', ...save },
            { ...blank, previewInvoiceStage1: 'Open' },
            progress,
            { ...progress, previewProgressBaseUnit: 'yes' },
            {
                previewStock: 'demand',
                previewProgress: 'Entries',
                previewProgressBaseUnit: 'yes',
                ...save,
            },
            { ...progress, previewStock: 'demand', ...save },
            { ...progress, previewProgressRate: '' },
            { previewStock: 'supply', previewProgress: '', previewProgressRate: '' },
        ];
        for (const [before, accepted] of valid.entries()) {
            await send(accepted);
            assert.equal(reads, before + 1, 'a valid form did not reach the proposal read');
        }
    }
    finally {
        await close(server);
    }
});
test('the Builder explains supplier payments and customer receipts by target', async () => {
    await demoEntry().run({}, (view) => {
        const render = previewRenderer(view);
        const target = 'northstar.app:entity.custom_bill';
        const receiptChoices = [
            {
                target: 'northstar.app:entity.custom_fees',
                label: 'Fees',
                customerLabel: 'Client',
            },
            {
                target,
                label: 'Repair <bill>',
                customerLabel: 'Parts & tools',
                direction: 'payable',
                stock: true,
            },
        ];
        const base = {
            base: 'a'.repeat(64),
            back: '/',
            entityLabel: 'Location',
            invalid: false,
            receiptChoices,
        };
        const offer = render('properties', base);
        assert.match(offer, /Pay supplier · Repair &lt;bill&gt; · Parts &amp; tools/u, 'the supplier option lost its direction');
        assert.match(offer, /Receive from customer · Fees · Client/u, 'the invoice option lost its direction');
        const selected = {
            ...base,
            label: 'Pay <vendor>',
            receipt: { target, prefix: 'OUT', applicationLabel: 'Apply & close' },
        };
        for (const tab of ['selection', 'publishDiff']) {
            const html = render(tab, selected);
            assert.match(html, /Issuing a payment debits payables and credits cash/u, 'wrong supplier posting terms');
            assert.match(html, /A draft bill cannot receive a payment/u, 'stock bill restriction omitted');
            assert.match(html, /Apply &amp; close/u);
            assert.match(html, /Repair &lt;bill&gt;/u);
            assert.doesNotMatch(html, /undeposited funds|<vendor>|<bill>/u);
        }
        const paymentOffer = { token: 'b'.repeat(64), label: selected.label };
        const edit = render('properties', { ...selected, offer: paymentOffer });
        const review = render('properties', {
            ...selected,
            reviewOffer: paymentOffer,
            outcome: 'saved',
        });
        for (const decision of [edit, review]) {
            assert.match(decision, /the supplier payment <strong>Pay &lt;vendor&gt;<\/strong>/u);
            assert.doesNotMatch(decision, /the receipt <strong>Pay/u);
        }
        assert.match(render('properties', { ...selected, invalid: true }), /Check that the document type is available/u);
        assert.match(edit, /name="previewReceiptTarget" value="northstar.app:entity.custom_bill"/u);
        assert.match(edit, /name="previewReceiptPrefix" value="OUT"/u);
    });
});
test('the Builder carries the chosen invoice and receipt terms through save and review', async () => {
    await demoEntry().run({}, (view) => {
        const render = previewRenderer(view);
        const target = 'northstar.app:entity.custom_fees';
        const receiptChoices = [
            {
                target: 'northstar.app:entity.custom_other',
                label: 'Other',
                customerLabel: 'Patron',
            },
            { target, label: 'Fees & <charges>', customerLabel: 'Client "name"' },
        ];
        const base = {
            base: 'a'.repeat(64),
            back: '/',
            entityLabel: 'Location',
            invalid: false,
        };
        assert.doesNotMatch(render('properties', base), /previewReceipt|previewApplication/u);
        const initial = render('properties', { ...base, receiptChoices });
        const forms = (html) => html.match(/<form method="post">.*?<\/form>/gu);
        const initialForms = forms(initial);
        // OWNER-PURCHASE-2: the credit note is a form of its own, after it.
        assert.equal(initialForms.length, 4);
        assert.match(initialForms[3], /name="previewCreditRole" required/u);
        assert.doesNotMatch(initialForms.slice(0, 3).join(''), /previewCreditRole/u, 'a receipt form asks for a credit account');
        // Invoices only: a customer credit lowers income, never an expense.
        assert.match(initialForms[3], />Revenue<.*>Discounts given</u);
        assert.doesNotMatch(initialForms[3], /Expense|cash/iu);
        // An invoice recognized over months is not offered, and the form says why.
        const deferred = forms(render('properties', {
            ...base,
            receiptChoices: receiptChoices.map((choice) => choice.target === target ? { ...choice, recognized: true } : choice),
        }));
        assert.doesNotMatch(deferred[3], /value="northstar\.app:entity\.custom_fees"/u, 'the credit form offers an invoice recognized over months');
        assert.match(deferred[3], /custom_other/u);
        assert.match(deferred[3], /<strong>Fees &amp; &lt;charges&gt;<\/strong> is not offered here: its lines can be recognized over months\./u);
        assert.match(deferred[2], /custom_fees/u, 'a payment is still offered');
        const none = render('properties', {
            ...base,
            receiptChoices: [{ ...receiptChoices[1], recognized: true }],
        });
        assert.doesNotMatch(none, /previewCreditRole/u);
        assert.match(none, /is not offered here: its lines can be recognized/u);
        const credited = {
            ...base,
            receiptChoices,
            label: 'Credit & <note>',
            receipt: {
                target,
                prefix: 'CN',
                applicationLabel: 'Use credit',
                creditRole: 'northstar.ledger:role.discounts_given',
            },
            offer: { label: 'Credit & <note>', token: 'c'.repeat(64) },
        };
        const kept = forms(render('properties', credited)).at(-1);
        assert.match(kept, /type="hidden" name="previewCreditRole" value="northstar\.ledger:role\.discounts_given"/u);
        assert.match(kept, /debits <strong>Discounts given<\/strong> and credits receivables/u);
        // An account of the other direction has no terms, so nothing to save.
        assert.doesNotMatch(render('properties', {
            ...credited,
            receipt: {
                ...credited.receipt,
                creditRole: 'northstar.ledger:role.expense',
            },
        }), /Save draft/u);
        assert.match(initialForms[2], /name="previewReceiptTarget" required/u);
        assert.match(initialForms[2], /name="previewReceiptPrefix"/u);
        assert.match(initialForms[2], /name="previewApplication"/u);
        assert.doesNotMatch(initialForms[0] + initialForms[1], /previewReceipt|previewApplication/u);
        const choice = {
            ...base,
            receiptChoices,
            label: 'Payment & <cash>',
            receipt: { target, prefix: 'RC12', applicationLabel: 'Apply "cash"' },
        };
        const terms = (html) => {
            for (const phrase of [
                'Payment &amp; &lt;cash&gt;',
                'number prefix <strong>RC12</strong>',
                'Client &quot;name&quot;',
                'debits undeposited funds and credits receivables',
                'Fees &amp; &lt;charges&gt;',
                'in a separate step using <strong>Apply &quot;cash&quot;</strong>',
                'company, customer and currency must match',
                'does not record a payment',
            ])
                assert.ok(html.includes(phrase), phrase);
            assert.doesNotMatch(html, /<cash>|<charges>|Optional text|new field|previewLines|as optional text/iu);
        };
        terms(render('selection', choice));
        terms(render('publishDiff', choice));
        const offer = { token: 'b'.repeat(64), label: choice.label };
        for (const decision of [
            { offer },
            { reviewOffer: offer, outcome: 'saved' },
        ]) {
            const [edit, submit] = forms(render('properties', { ...choice, ...decision }));
            assert.ok(edit && submit);
            assert.match(edit, /value="northstar.app:entity.custom_fees" selected/u);
            assert.match(edit, /name="previewReceiptPrefix"[^>]*value="RC12"/u);
            assert.match(edit, /name="previewApplication"[^>]*value="Apply &quot;cash&quot;"/u);
            assert.match(submit, /type="hidden" name="previewReceiptTarget" value="northstar.app:entity.custom_fees"/u, 'the decision lost the receipt invoice type');
            assert.match(submit, /type="hidden" name="previewReceiptPrefix" value="RC12"/u);
            assert.match(submit, /type="hidden" name="previewApplication" value="Apply &quot;cash&quot;"/u);
            assert.match(submit, /name="previewLabel" value="Payment &amp; &lt;cash&gt;"/u);
            assert.match(submit, 'offer' in decision ? /name="previewSave"/u : /name="previewReview"/u);
            terms(submit);
        }
        // MONEY-TO-BANK-1: a type that goes straight to the bank says so, and
        // Save carries the choice.
        const [, save] = forms(render('properties', {
            ...choice,
            receipt: { ...choice.receipt, goesTo: 'bank' },
            offer,
        }));
        assert.match(save, /type="hidden" name="previewReceiptGoesTo" value="bank"/u);
        assert.match(save, /debits the bank account and credits receivables/u);
        for (const invalid of [
            { receiptChoices: receiptChoices.slice(0, 1) },
            { invalid: true },
        ]) {
            const data = { ...choice, offer, ...invalid };
            assert.doesNotMatch(render('properties', data), /name="previewSave"|New field/u);
            assert.doesNotMatch(render('publishDiff', data), /Proposed change|receivables|receipt/u);
        }
    });
});
test('charge drafts disclose and retain the priced receipt and account through both decisions', async () => {
    await demoEntry().run({}, (view) => {
        const render = previewRenderer(view);
        const delivery = {
            target: 'northstar.app:entity.custom_arrivals_lines',
            label: 'Arrivals & <parts>',
            orderLabel: 'Requests "A"',
        };
        const account = {
            target: 'northstar.app:entity.party',
            label: 'Vendor & Co',
        };
        const base = {
            base: 'a'.repeat(64),
            back: '/',
            entityLabel: 'Location',
            invalid: false,
            chargeChoices: [
                {
                    target: 'northstar.app:entity.custom_other_lines',
                    label: 'Other receipt',
                    orderLabel: 'Other request',
                },
                delivery,
            ],
            referenceChoices: [
                { target: 'northstar.app:entity.item', label: 'Other account' },
                account,
            ],
        };
        const forms = (html) => html.match(/<form method="post">.*?<\/form>/gu);
        const initial = render('properties', base);
        assert.match(initial, /<summary>New charge draft<\/summary>/u);
        const [field, document, edit] = forms(initial);
        assert.ok(field && document && edit);
        assert.doesNotMatch(field + document, /chargeTarget|chargeAccount/u);
        assert.match(edit, /name="chargeTarget" required/u);
        assert.match(edit, /name="chargeAccount" required/u);
        assert.match(edit, /Arrivals &amp; &lt;parts&gt; · Requests &quot;A&quot;/u);
        assert.match(edit, /Vendor &amp; Co/u);
        const otherAccount = {
            target: 'northstar.app:entity.custom_vendor',
            label: 'VENDOR   & co',
        };
        assert.doesNotMatch(render('properties', {
            ...base,
            referenceChoices: [account, otherAccount],
        }), /name="chargeAccount"/u, 'charge picker offered indistinguishable accounts');
        const invisibleAccount = { ...otherAccount, label: 'Ven\u200Bdor & Co' };
        assert.doesNotMatch(render('properties', {
            ...base,
            referenceChoices: [account, invisibleAccount],
        }), /name="chargeAccount"/u, 'charge picker distinguished an invisible character');
        for (const missing of [
            { chargeChoices: [] },
            { referenceChoices: [] },
            { chargeChoices: [delivery, delivery] },
            { referenceChoices: [account, account] },
        ])
            assert.doesNotMatch(render('properties', { ...base, ...missing }), /New charge draft|chargeTarget|chargeAccount/u);
        const choice = {
            ...base,
            label: 'Cost <check>',
            charge: { target: delivery.target, account: account.target },
        };
        const terms = (html) => {
            for (const text of [
                'Cost &lt;check&gt;',
                'Name, a Currency and an Account linked to <strong>Vendor &amp; Co</strong>',
                'Request to a <strong>Requests &quot;A&quot;</strong> line',
                'Delivery to a <strong>Arrivals &amp; &lt;parts&gt;</strong> line',
                'Amount, Billed quantity, Unit and Price. Item is optional.',
                'save drafts only',
                'does not issue charges, record payments, post entries or decide whether lines match',
            ])
                assert.ok(html.includes(text), 'charge draft omitted ' + text);
            assert.doesNotMatch(html, /<check>|<parts>|Other receipt|Other account|as optional text|previewLines|previewReceipt|previewPayable|previewChain/u);
        };
        terms(render('selection', choice));
        terms(render('publishDiff', choice));
        const offer = { token: 'd'.repeat(64), label: choice.label };
        for (const decision of [
            { offer },
            { reviewOffer: offer, outcome: 'saved' },
        ]) {
            const product = 'northstar.app:entity.item';
            const linked = {
                ...choice,
                ...decision,
                chargeChoices: [{ ...delivery, product }],
                charge: { ...choice.charge, product },
            };
            const payable = {
                ...linked,
                charge: { ...linked.charge, prefix: 'SB' },
                chargeChoices: [{ ...delivery, product, suppliers: [account.target] }],
            };
            const comparison = {
                orderAccountRelationId: 'northstar.app:relation.request_vendor',
                orderUnitPriceFieldId: 'northstar.app:field.request_rate',
            };
            const target = comparison.orderAccountRelationId +
                '|' +
                comparison.orderUnitPriceFieldId;
            const selected = {
                ...payable,
                charge: { ...payable.charge, comparison },
                chargeChoices: [
                    {
                        ...delivery,
                        product,
                        suppliers: [account.target],
                        comparisons: [
                            { target, account: account.target, label: 'Vendor · Rate <A>' },
                        ],
                    },
                ],
            };
            const [sourceEdit, sourceDecision] = forms(render('properties', selected));
            assert.ok(sourceEdit?.includes('value="' + target + '" selected'), 'the request source was not selected');
            assert.ok(sourceDecision?.includes('name="chargeComparison" value="' + target + '"'), 'missing source confirmation');
            assert.ok(sourceDecision?.includes('Vendor · Rate &lt;A&gt;'), 'missing readable request roles');
            assert.doesNotMatch(render('properties', {
                ...selected,
                chargeChoices: payable.chargeChoices,
            }), /name="preview(Save|Review)"/u, 'confirmed a missing source');
            const [billEdit, billDecision] = forms(render('properties', payable));
            assert.match(billEdit, /name="chargePrefix"[^>]*value="SB"/u, 'bill prefix lost on edit');
            assert.match(billDecision, /type="hidden" name="chargePrefix" value="SB"/u, 'bill prefix lost on confirmation');
            assert.match(billDecision, /Companies using stock accounting cannot post these lines to Expense/u, 'receipt bill omitted posting limit');
            assert.doesNotMatch(billDecision, /Staff can save drafts only/u);
            assert.doesNotMatch(render('properties', {
                ...payable,
                chargeChoices: linked.chargeChoices,
            }), /name="preview(Save|Review)"|name="chargePrefix"/u);
            const [linkedEdit, linkedDecision] = forms(render('properties', linked));
            assert.match(linkedEdit, /name="chargeProduct" value="northstar.app:entity.item" checked/u, 'product choice lost on edit');
            assert.match(linkedDecision, /type="hidden" name="chargeProduct" value="northstar.app:entity.item"/u, 'product choice lost on confirmation');
            assert.match(linkedDecision, /Link Product to the same <strong>Other account<\/strong> as the receipt/u, 'review did not identify the product type');
            assert.doesNotMatch(render('properties', { ...linked, referenceChoices: [account] }), /name="preview(Save|Review)"|name="chargeProduct"/u, 'confirmed an unreadable product');
            const [adjust, submit] = forms(render('properties', { ...choice, ...decision }));
            assert.ok(adjust && submit);
            assert.match(adjust, /value="northstar.app:entity.custom_arrivals_lines" selected/u);
            assert.match(adjust, /value="northstar.app:entity.party" selected/u);
            assert.match(submit, /name="previewLabel" value="Cost &lt;check&gt;"/u);
            assert.match(submit, /type="hidden" name="chargeTarget" value="northstar.app:entity.custom_arrivals_lines"/u, 'charge decision lost the priced receipt');
            assert.match(submit, /type="hidden" name="chargeAccount" value="northstar.app:entity.party"/u, 'charge decision lost the account');
            assert.match(submit, 'offer' in decision ? /name="previewSave"/u : /name="previewReview"/u);
            terms(submit);
            for (const stale of [
                { invalid: true },
                { chargeChoices: base.chargeChoices.slice(0, 1) },
                { referenceChoices: base.referenceChoices.slice(0, 1) },
                { chargeChoices: [...base.chargeChoices, delivery] },
                { referenceChoices: [...base.referenceChoices, account] },
                { referenceChoices: [...base.referenceChoices, otherAccount] },
                { referenceChoices: [...base.referenceChoices, invisibleAccount] },
            ]) {
                const data = { ...choice, ...decision, ...stale };
                assert.doesNotMatch(render('properties', data), /name="preview(Save|Review)"|New field/u, 'charge decision accepted an unavailable choice');
                assert.doesNotMatch(render('publishDiff', data), /Proposed change/u);
            }
        }
    });
});
test('follow-up quantities preserve both names and the selected progress through both decisions', async () => {
    await demoEntry().run({}, (view) => {
        const render = previewRenderer(view);
        const base = {
            base: 'a'.repeat(64),
            back: '/',
            entityLabel: 'Location',
            invalid: false,
        };
        const target = 'northstar.app:entity.custom_received';
        const chosen = {
            target,
            label: 'Progress & <steps>',
            sourceLabel: 'Plan "A"',
        };
        const chainChoices = [
            {
                target: 'northstar.app:entity.custom_other',
                label: 'Other',
                sourceLabel: 'Other plan',
            },
            chosen,
        ];
        const forms = (html) => html.match(/<form method="post">.*?<\/form>/gu);
        assert.doesNotMatch(render('properties', base), /previewChain/u);
        const initial = forms(render('properties', { ...base, chainChoices }));
        assert.equal(initial.length, 3);
        assert.doesNotMatch(initial[0] + initial[1], /previewChain/u);
        assert.match(initial[2], /name="previewChainTarget" required/u);
        assert.match(initial[2], /name="previewChainNext" maxlength="80" required/u);
        const choice = {
            ...base,
            chainChoices,
            label: 'Give <back>',
            chain: { target, nextLabel: 'Complete & "finish"' },
        };
        const terms = (html) => {
            for (const text of [
                'Plan &quot;A&quot;',
                'Progress &amp; &lt;steps&gt;',
                'subtract quantities confirmed in <strong>Give &lt;back&gt;</strong>',
                'remaining quantity in <strong>Complete &amp; &quot;finish&quot;</strong>',
                'do not change stock, money or the plan',
            ])
                assert.ok(html.includes(text), text);
            assert.doesNotMatch(html, /<steps>|<back>|as optional text|previewLines|previewReceipt|previewPayable/u);
        };
        terms(render('selection', choice));
        terms(render('publishDiff', choice));
        const offer = { token: 'c'.repeat(64), label: choice.label };
        for (const decision of [
            { offer },
            { reviewOffer: offer, outcome: 'saved' },
        ]) {
            const [edit, submit] = forms(render('properties', { ...choice, ...decision }));
            assert.ok(edit && submit);
            assert.match(edit, /value="northstar.app:entity.custom_received" selected/u);
            assert.match(edit, /name="previewChainNext"[^>]*value="Complete &amp; &quot;finish&quot;"/u);
            assert.match(submit, /name="previewLabel" value="Give &lt;back&gt;"/u);
            assert.match(submit, /type="hidden" name="previewChainTarget" value="northstar.app:entity.custom_received"/u, 'the decision lost the chosen progress type');
            assert.match(submit, /type="hidden" name="previewChainNext" value="Complete &amp; &quot;finish&quot;"/u, 'the decision lost the next record name');
            assert.match(submit, 'offer' in decision ? /name="previewSave"/u : /name="previewReview"/u);
            terms(submit);
            for (const stale of [
                { invalid: true },
                { chainChoices: chainChoices.slice(0, 1) },
                { chainChoices: [chosen, chosen] },
            ]) {
                const data = { ...choice, ...decision, ...stale };
                assert.doesNotMatch(render('properties', data), /name="preview(Save|Review)"|New field/u);
                assert.doesNotMatch(render('publishDiff', data), /Proposed change|remaining quantity/u);
            }
        }
    });
});
test('signed-in Builder admits receipts and payables only as separate complete proposals', async () => {
    let reads = 0;
    const server = createSurfaceRuntimeServer(demoEntry(), { fieldPreview: async () => null }, null, undefined, {
        staffTransport: async () => ({
            csrf: 'staff-test',
            identityOrigin: 'https://staff.invalid',
        }),
        readSnapshot: async () => {
            reads++;
            throw new Error('Stop at the proposal read boundary.');
        },
    });
    const origin = await listen(server);
    try {
        const base = {
            _csrf: 'staff-test',
            previewBase: 'a'.repeat(64),
            previewLabel: 'Payment',
        };
        const receipt = {
            previewReceiptTarget: 'northstar.app:entity.custom_bill',
            previewReceiptPrefix: 'RC2',
            previewApplication: 'Apply',
        };
        const send = async (fields) => {
            const response = await fetch(origin + '/?surface=builder', {
                method: 'POST',
                headers: { origin },
                body: new URLSearchParams({ ...base, ...fields }),
            });
            await response.text();
            return response.status;
        };
        for (const invalid of [
            { previewReceiptTarget: receipt.previewReceiptTarget },
            { previewApplication: 'Apply' },
            { previewReceiptPrefix: 'RC' },
            { previewReceiptGoesTo: 'bank' },
            { ...receipt, previewReceiptGoesTo: 'till' },
            { ...receipt, previewReceiptTarget: 'northstar.app:field.custom_bill' },
            { ...receipt, previewCreditRole: 'not an id' },
            { previewCreditRole: 'northstar.ledger:role.expense' },
            { ...receipt, previewLabel: ' ' },
            { ...receipt, previewApplication: ' ' },
            { ...receipt, previewApplication: 'a'.repeat(81) },
            { ...receipt, previewType: 'number' },
            {
                ...receipt,
                previewLines: 'Lines',
                previewValue: 'Count',
                previewType: 'text',
            },
            { ...receipt, previewHeaderLink: '', previewHeaderLinkLabel: '' },
            {
                ...receipt,
                previewInvoice: '',
                previewInvoicePrefix: '',
                previewInvoiceAmount: '',
            },
            ...['', 'r', '3', 'RC-', 'AB1234567'].map((previewReceiptPrefix) => ({
                ...receipt,
                previewReceiptPrefix,
            })),
        ])
            assert.equal(await send(invalid), 400, JSON.stringify(invalid));
        // MONEY-TO-BANK-1: both answers of "Money received" reach the provider.
        for (const previewReceiptGoesTo of ['', 'bank'])
            assert.notEqual(await send({ ...receipt, previewReceiptGoesTo }), 400, 'the receipt form was refused: ' + previewReceiptGoesTo);
        reads = 0;
        const payable = {
            previewPayableTarget: 'northstar.app:entity.party',
            previewBillPrefix: 'SB',
            previewPayment: 'Transfer',
            previewPaymentPrefix: 'SP1',
            previewAllocation: 'Apply',
        };
        for (const invalid of [
            ...Object.keys(payable).map((field) => Object.fromEntries(Object.entries(payable).filter(([key]) => key !== field))),
            { ...payable, previewPayableTarget: 'northstar.app:field.party' },
            { ...payable, previewLabel: ' ' },
            { ...payable, previewPayment: ' ' },
            { ...payable, previewPayment: 'a'.repeat(81) },
            { ...payable, previewAllocation: ' ' },
            { ...payable, previewAllocation: 'a'.repeat(81) },
            { ...payable, previewBillPrefix: 'SP1' },
            { ...payable, previewBillPrefix: 'sb' },
            { ...payable, previewPaymentPrefix: '1A' },
            { ...payable, previewPaymentPrefix: 'AB1234567' },
            { ...payable, previewType: 'number' },
            { ...payable, ...receipt },
            {
                ...payable,
                previewLines: 'Lines',
                previewValue: 'Count',
                previewType: 'text',
            },
        ])
            assert.equal(await send(invalid), 400, JSON.stringify(invalid));
        const chain = {
            previewChainTarget: 'northstar.app:entity.custom_received',
            previewChainNext: 'Complete',
        };
        for (const invalid of [
            { previewChainNext: 'Complete' },
            { previewChainTarget: chain.previewChainTarget },
            { ...chain, previewChainTarget: 'northstar.app:field.custom_received' },
            { ...chain, previewLabel: ' ' },
            { ...chain, previewChainNext: '  ' },
            { ...chain, previewChainNext: ' payment ' },
            { ...chain, previewChainNext: 'a'.repeat(81) },
            { ...chain, previewType: 'number' },
            {
                ...chain,
                previewLines: 'Lines',
                previewValue: 'Count',
                previewType: 'text',
            },
            { ...chain, ...receipt },
            { ...chain, ...payable },
        ])
            assert.equal(await send(invalid), 400, 'mixed or incomplete follow-up proposal accepted ' +
                JSON.stringify(invalid));
        const charge = {
            chargeTarget: 'northstar.app:entity.custom_arrivals_lines',
            chargeAccount: 'northstar.app:entity.party',
        };
        for (const invalid of [
            { chargePrefix: 'REQ' },
            { ...charge, chargePrefix: 'REQ' },
            {
                ...charge,
                chargeProduct: 'northstar.app:entity.item',
                chargePrefix: 'bad!',
            },
            { ...charge, chargePrefix: '', previewSave: 'd'.repeat(64) },
            { chargeProduct: 'northstar.app:entity.item' },
            { ...charge, chargeProduct: 'northstar.app:field.item' },
            { chargeTarget: charge.chargeTarget },
            { chargeAccount: charge.chargeAccount },
            { ...charge, chargeTarget: 'northstar.app:field.custom_arrivals_lines' },
            { ...charge, chargeAccount: 'northstar.app:field.party' },
            { ...charge, previewLabel: ' ' },
            { ...charge, previewType: 'number' },
            {
                ...charge,
                previewType: 'text',
                previewLines: 'Lines',
                previewValue: 'Count',
            },
            { ...charge, previewHeaderLink: '', previewHeaderLinkLabel: '' },
            { ...charge, ...chain },
            { ...charge, ...receipt },
            { ...charge, ...payable },
        ])
            assert.equal(await send(invalid), 400, 'mixed or incomplete charge proposal accepted ' +
                JSON.stringify(invalid));
        // The transport refuses unknown controls before proposal validation.
        assert.equal(await send({ ...chain, previewUnexpected: 'x' }), 403);
        assert.equal(reads, 0, 'an invalid settlement reached the proposal read');
        for (const [index, accepted] of [
            charge,
            { ...charge, chargePrefix: '' },
            {
                ...charge,
                chargeProduct: 'northstar.app:entity.item',
                chargePrefix: 'REQ',
            },
            { ...charge, chargeProduct: 'northstar.app:entity.item' },
            { ...charge, previewType: 'text', previewSave: 'e'.repeat(64) },
            {
                ...charge,
                previewType: 'text',
                previewReview: '52f31087-fb02-40bc-a2c2-cb6797c37340.' + 'd'.repeat(64),
            },
            chain,
            { ...chain, previewType: 'text', previewSave: 'd'.repeat(64) },
            {
                ...chain,
                previewType: 'text',
                previewReview: '52f31087-fb02-40bc-a2c2-cb6797c37340.' + 'c'.repeat(64),
            },
            payable,
            { ...payable, previewType: 'text', previewSave: 'b'.repeat(64) },
            {
                ...payable,
                previewType: 'text',
                previewReview: '52f31087-fb02-40bc-a2c2-cb6797c37340.' + 'c'.repeat(64),
            },
            receipt,
            { ...receipt, previewType: 'text', previewSave: 'b'.repeat(64) },
            {
                ...receipt,
                previewType: 'text',
                previewReview: '52f31087-fb02-40bc-a2c2-cb6797c37340.' + 'c'.repeat(64),
            },
        ].entries()) {
            await send(accepted);
            assert.equal(reads, index + 1, 'a valid settlement did not reach the proposal read');
        }
    }
    finally {
        await close(server);
    }
});
test('the Builder preserves supplier bill and payment choices through both decisions', async () => {
    await demoEntry().run({}, (view) => {
        const render = previewRenderer(view);
        const base = {
            base: 'a'.repeat(64),
            back: '/',
            entityLabel: 'Location',
            invalid: false,
        };
        const forms = (html) => html.match(/<form method="post">.*?<\/form>/gu);
        const target = 'northstar.app:entity.party';
        const payableChoices = [
            { target: 'northstar.app:entity.custom_other', label: 'Other' },
            { target, label: 'Supplier & <company>' },
        ];
        assert.doesNotMatch(render('properties', base), /previewPayableTarget/u);
        const initial = forms(render('properties', {
            ...base,
            payableChoices,
            receiptChoices: [
                {
                    target: 'northstar.app:entity.custom_invoice',
                    label: 'Charges',
                    customerLabel: 'Client',
                },
            ],
        }));
        assert.equal(initial.length, 5);
        assert.match(initial[4], /name="previewCreditRole"/u);
        assert.match(initial[2], /name="previewPayableTarget" required/u);
        assert.match(initial[3], /name="previewReceiptTarget"/u);
        assert.doesNotMatch(initial[0] + initial[1] + initial[3] + initial[4], /previewPayableTarget|previewBillPrefix|previewPayment/u);
        const choice = {
            ...base,
            payableChoices,
            label: 'Bill & <cost>',
            payable: {
                target,
                prefix: 'SB1',
                paymentLabel: 'Payment "sent"',
                paymentPrefix: 'SP3',
                applicationLabel: 'Apply & <link>',
            },
        };
        const terms = (html) => {
            for (const phrase of [
                'Supplier &amp; &lt;company&gt;',
                'Bill &amp; &lt;cost&gt;',
                'number prefix <strong>SB1</strong>',
                'debits expense and credits payables',
                'Payment &quot;sent&quot;',
                'number prefix <strong>SP3</strong>',
                'debits payables and credits cash',
                'separately using <strong>Apply &amp; &lt;link&gt;</strong>',
                'company, supplier and currency must match',
                'do not move stock, match orders or transfer money through a bank',
            ])
                assert.ok(html.includes(phrase), phrase);
            assert.doesNotMatch(html, /<cost>|<company>|<link>|previewReceiptTarget|previewLines|as optional text|customer receipt/iu);
        };
        terms(render('selection', choice));
        terms(render('publishDiff', choice));
        const offer = { token: 'b'.repeat(64), label: choice.label };
        for (const decision of [
            { offer },
            { reviewOffer: offer, outcome: 'saved' },
        ]) {
            const [edit, submit] = forms(render('properties', { ...choice, ...decision }));
            assert.ok(edit && submit);
            assert.match(edit, /value="northstar.app:entity.party" selected/u);
            assert.match(edit, /name="previewPaymentPrefix"[^>]*value="SP3"/u);
            assert.match(submit, /type="hidden" name="previewPaymentPrefix" value="SP3"/u, 'the decision lost the payment prefix');
            for (const [key, value] of Object.entries({
                previewPayableTarget: target,
                previewBillPrefix: 'SB1',
                previewPayment: 'Payment &quot;sent&quot;',
                previewAllocation: 'Apply &amp; &lt;link&gt;',
                previewLabel: 'Bill &amp; &lt;cost&gt;',
            }))
                assert.ok(submit.includes(`type="hidden" name="${key}" value="${value}"`), key);
            assert.match(submit, 'offer' in decision ? /name="previewSave"/u : /name="previewReview"/u);
            terms(submit);
        }
        for (const invalid of [
            { invalid: true },
            { payableChoices: payableChoices.slice(0, 1) },
            { payableChoices: [...payableChoices, ...payableChoices] },
        ]) {
            const data = { ...choice, offer, ...invalid };
            assert.doesNotMatch(render('properties', data), /name="previewSave"|New field/u);
            assert.doesNotMatch(render('publishDiff', data), /Proposed change|debits expense|supplier record/iu);
        }
    });
});
test('a plain Builder open fills only the supplier form from a saved supplier settlement', async () => {
    const target = 'northstar.app:entity.party';
    const payableChoices = [
        { target: 'northstar.app:entity.custom_other', label: 'Other' },
        { target, label: 'Supplier & <company>' },
    ];
    const saved = {
        target,
        label: 'Bill & <cost>',
        prefix: 'SB1',
        paymentLabel: 'Payment "sent"',
        paymentPrefix: 'SP3',
        applicationLabel: 'Apply & <link>',
    };
    // The runtime passes only a 'ready' result's six string terms, and only
    // for a supplier type the Builder offers exactly once.
    const ready = { status: 'ready', payableChoices, savedPayable: saved };
    assert.deepEqual(savedPayablePrefill(ready), saved);
    assert.deepEqual(savedPayablePrefill({
        ...ready,
        savedPayable: { ...saved, token: 'b'.repeat(64), patchId: 'x' },
    }), saved, 'the prefill carried more than the editable terms');
    for (const refused of [
        { ...ready, status: 'invalid' },
        { ...ready, status: 'preview' },
        { ...ready, savedPayable: undefined },
        { ...ready, savedPayable: { ...saved, paymentPrefix: undefined } },
        { ...ready, savedPayable: { ...saved, prefix: 7 } },
        { ...ready, savedPayable: { ...saved, label: '' } },
        { ...ready, payableChoices: payableChoices.slice(0, 1) },
        { ...ready, payableChoices: [...payableChoices, ...payableChoices] },
        { status: 'ready', savedPayable: saved },
    ])
        assert.equal(savedPayablePrefill(refused), undefined);
    await demoEntry().run({}, (view) => {
        const render = previewRenderer(view);
        const base = {
            base: 'a'.repeat(64),
            back: '/',
            entityLabel: 'Location',
            invalid: false,
        };
        const forms = (html) => html.match(/<form method="post">.*?<\/form>/gu);
        const plain = {
            ...base,
            payableChoices,
            receiptChoices: [
                {
                    target: 'northstar.app:entity.custom_invoice',
                    label: 'Charges',
                    customerLabel: 'Client',
                },
            ],
        };
        const blank = render('properties', plain);
        const html = render('properties', { ...plain, savedPayable: saved });
        assert.match(html, /<details class="draft-more" open><summary>Saved supplier bills and payments<\/summary><form method="post">/u);
        assert.doesNotMatch(html, /New supplier bills and payments/u);
        const all = forms(html);
        const before = forms(blank);
        assert.equal(all.length, before.length);
        const supplier = all[2];
        assert.match(supplier, /name="previewPayableTarget" required/u);
        assert.match(supplier, /<option value="northstar.app:entity.party" selected>Supplier &amp; &lt;company&gt;<\/option>/u);
        assert.equal(supplier.match(/ selected/gu)?.length, 1);
        for (const [key, value] of Object.entries({
            previewLabel: 'Bill &amp; &lt;cost&gt;',
            previewBillPrefix: 'SB1',
            previewPayment: 'Payment &quot;sent&quot;',
            previewPaymentPrefix: 'SP3',
            previewAllocation: 'Apply &amp; &lt;link&gt;',
        }))
            assert.match(supplier, new RegExp(`name="${key}"[^>]*value="${value}"`, 'u'), key);
        assert.doesNotMatch(html, /<cost>|<company>|<link>|"sent"/u);
        // Editable prefill only: no token, draft, preview terms or decision.
        assert.doesNotMatch(html, /previewSave|previewReview|type="hidden" name="previewPayableTarget"|debits expense|Proposed change/u);
        // No other form changes.
        for (const index of [0, 1, 3])
            assert.equal(all[index], before[index], 'prefill reached another form');
        // A submitted choice is never replaced by the saved one.
        const submitted = {
            ...base,
            payableChoices,
            label: 'Typed bill',
            payable: {
                target: 'northstar.app:entity.custom_other',
                prefix: 'TB',
                paymentLabel: 'Typed payment',
                paymentPrefix: 'TP',
                applicationLabel: 'Typed application',
            },
            savedPayable: saved,
        };
        const typed = render('properties', submitted);
        assert.match(typed, /name="previewLabel"[^>]*value="Typed bill"/u);
        assert.match(typed, /value="northstar.app:entity.custom_other" selected/u);
        assert.doesNotMatch(typed, /Bill &amp; &lt;cost&gt;|SB1|SP3|Saved supplier/u);
        for (const other of [
            { label: 'Typed field' },
            { invalid: true, label: 'Typed field' },
            {
                receipt: {
                    target: 'northstar.app:entity.custom_invoice',
                    applicationLabel: 'Typed allocation',
                    prefix: 'RC',
                },
                label: 'Typed receipt',
            },
            // An unoffered or repeated supplier type shows the blank form.
            { payableChoices: payableChoices.slice(0, 1) },
            { payableChoices: [...payableChoices, ...payableChoices] },
        ]) {
            const shown = render('properties', {
                ...plain,
                savedPayable: saved,
                ...other,
            });
            assert.doesNotMatch(shown, /Bill &amp; &lt;cost&gt;|SB1|SP3|Saved supplier/u, JSON.stringify(other));
        }
    });
});
test('the saved price comparison keeps each linked quantity, unit and currency separate', () => {
    assert.equal(renderChargeSources(), '');
    const html = renderChargeSources({
        order: { quantity: '9.0000', unit: '<case>' },
        receipt: {
            quantity: '7.00000',
            unit: 'bag',
            currency: 'USD',
            price: '9007199254740993.000000000000000019',
        },
        charge: {
            quantity: '2.5500',
            unit: 'ea',
            currency: 'CAD',
            price: '30.5000',
        },
    });
    assert.match(html, /9 &lt;case&gt;/u, 'raw request text appeared in the comparison');
    assert.match(html, /Receipt<\/th><td>7 bag<\/td><td>USD 9007199254740993\.000000000000000019<\/td>/u, 'comparison lost receipt precision or currency');
    assert.match(html, /Charge<\/th><td>2\.55 ea<\/td><td>CAD 30\.5<\/td>/u, 'comparison changed charge terms');
    assert.match(html, /do not confirm posting, remaining quantity or approval/u, 'comparison omitted the limits of the saved prices');
});
test('saved differences compare compatible prices and visible receipt quantities exactly', () => {
    const receipt = {
        quantity: '5',
        unit: 'EA',
        currency: 'CAD',
        price: '9007199254740993.000000000000000019',
    };
    const compare = (patch, otherQuantities = []) => renderChargeSources({
        order: receipt,
        receipt,
        charge: { ...receipt, ...patch },
        otherQuantities,
    });
    assert.match(compare({ price: '9007199254740993.000000000000000018' }), /CAD 0\.000000000000000001 lower per unit/u, 'lost a one-place price difference');
    assert.match(compare({ price: '9007199254740994.000000000000000019' }), /CAD 1 higher per unit/u, 'reversed the price difference');
    assert.doesNotMatch(compare({}), /per unit than the receipt|above its saved quantity/u, 'reported a difference on equal lines');
    assert.match(compare({ quantity: '0.000000001' }, ['2.5', '2.5']), /5\.000000001 EA for this receipt line, 0\.000000001 EA above its saved quantity/u, 'rounded away the excess quantity');
    assert.doesNotMatch(compare({ unit: 'BOX', quantity: '8', price: '3' }), /per unit than the receipt|above its saved quantity/u, 'compared incompatible units');
    const foreign = compare({ currency: 'USD', quantity: '8', price: '3' });
    assert.doesNotMatch(foreign, /per unit than the receipt/u, 'compared different currencies');
    assert.match(foreign, /3 EA above its saved quantity/u, 'hid an excess quantity when only the currencies differed');
    assert.doesNotMatch(compare({ price: 'invalid' }, ['bad']), /per unit than the receipt|above its saved quantity/u);
});
test('saved charge amounts show exact differences from quantity times unit price', () => {
    const receipt = { quantity: '5', unit: 'EA', currency: 'CAD', price: '4' };
    const show = (amount, quantity = '5', price = '4', unit = 'EA', currency = 'CAD') => renderChargeSources({
        order: receipt,
        receipt,
        charge: {
            quantity,
            unit,
            price,
            currency,
            ...(amount !== undefined && { amount }),
        },
    });
    assert.match(show('25.00'), /The saved amount is CAD 25[.] Quantity times unit price gives CAD 20[.]/u, 'missed an incorrect saved amount');
    assert.doesNotMatch(show('20'), /The saved amount/u, 'warned on a correct amount');
    assert.doesNotMatch(show(undefined), /The saved amount/u, 'invented a withheld amount');
    assert.doesNotMatch(show('bad'), /The saved amount/u, 'invented an invalid amount');
    assert.doesNotMatch(show('1.005'), /The saved amount/u, 'rounded a stored amount before comparison');
    assert.match(show('0', '1', '0.005'), /gives CAD 0[.]01[.]/u, 'lost the half cent');
    assert.doesNotMatch(show('0', '1', '0.004999999999999999'), /The saved amount/u, 'rounded the unit price too early');
    assert.doesNotMatch(show('0.01', '3', '0.004'), /The saved amount/u, 'rounded before multiplication');
    assert.match(show('9007199254740992.99', '1', '9007199254740993'), /CAD 9007199254740992[.]99[.] Quantity times unit price gives CAD 9007199254740993[.]/u, 'lost a cent on a large amount');
    assert.match(show('25', '5', '4', 'BX', '<other>'), /gives &lt;other&gt; 20[.]/u, 'the local amount depends on receipt terms');
});
test('SMALL-CURES-1: a record page offers only what its reader has the right to', async () => {
    const id = (name) => `northstar.fixture:operation.kettle_${name}`;
    const binding = (intent, name) => ({
        intent,
        operationId: id(name),
        label: name,
    });
    const operations = [
        binding('create', 'create'),
        binding('update', 'update'),
        binding('archive', 'archive'),
        binding('command', 'void'),
    ];
    const page = { surfaceRole: 'record' };
    const offered = async (may, asked) => (await offeredSurfaceOperations({}, operations, page, {
        previewTaskEligibility: async (_view, [one]) => may.includes(one) ? 'eligible' : 'ineligible',
    }, ['company'], false, asked)).map(({ label }) => label);
    assert.deepEqual(await offered([], { lines: [] }), ['create']);
    assert.deepEqual(await offered([id('void')], { lines: [] }), [
        'create',
        'void',
    ]);
    // Who writes a line of it keeps the form that writes both.
    assert.deepEqual(await offered([id('line')], { lines: [id('other'), id('line')] }), ['create', 'update']);
    // Where the company is not known the press answers, as before.
    assert.equal((await offered([])).length, operations.length);
});
