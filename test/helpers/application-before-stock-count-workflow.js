"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.STOCK_COUNT_PRECEDING_READER = void 0;
exports.readBeforeCustomerLinks = readBeforeCustomerLinks;
exports.applicationBeforeStockCountWorkflow = applicationBeforeStockCountWorkflow;
exports.applicationBeforeStockCountWorkflowWithCompanyList = applicationBeforeStockCountWorkflowWithCompanyList;
exports.withoutBooks = withoutBooks;
exports.singleTransitionApplication = singleTransitionApplication;
exports.nextPlatformRelease = nextPlatformRelease;
exports.withoutStockCountWorkflow = withoutStockCountWorkflow;
const ledger_report_js_1 = require("../../packages/canonical-model/src/ledger-report.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const without_stated_total_js_1 = require("./without-stated-total.js");
const node_child_process_1 = require("node:child_process");
const acknowledgement_for_js_1 = require("./acknowledgement-for.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const index_js_2 = require("../../packages/compiler/src/index.js");
const index_js_3 = require("../../packages/customization/src/index.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const archived_commit_js_1 = require("./archived-commit.js");
const without_capability_moves_js_1 = require("./without-capability-moves.js");
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
exports.STOCK_COUNT_PRECEDING_READER = '7900ebd0448cc81699dbb61e5060ee16d841d7e8';
let fixture;
let historical;
// A recorded first-party base before the Shipment recipient re-baseline
// (X14). X30 merge: the last X30-APPROVAL-BLOCK commit before it merged main,
// which is both pre-X14 and after the legacy purchase-order approval types
// were retired (ADR-0066); today's compiler refuses those types, so the
// earlier pin (22d825a62, main before X14) no longer compiles.
function readBeforeCustomerLinks(path) {
    (0, archived_commit_js_1.requireCommit)('9853af4f7572fb457c98063e121c554686a9cd99');
    return JSON.parse((0, node_child_process_1.execFileSync)('git', ['show', '9853af4f7572fb457c98063e121c554686a9cd99:' + path], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }));
}
/** Isolate earlier surface features on a base with the original stock-count evidence. */
function applicationBeforeStockCountWorkflow() {
    return (fixture ??= compileFixture());
}
let withCompanyList;
/** The same base with a declared List on Companies, so a report may group
 * by a link to the company master (RB-1 review finding 2). */
function applicationBeforeStockCountWorkflowWithCompanyList() {
    return (withCompanyList ??= compileFixture((authored) => {
        const surfaces = authored.surfaces;
        const companies = surfaces.find((s) => s.surfaceId === 'northstar.app:surface.legal_entity_list');
        strict_1.default.ok(companies && !companies.list);
        companies.list = {
            kind: 'surfaceList',
            schemaVersion: 'v6',
            pageSize: 50,
            columns: [
                {
                    columnId: 'northstar.app:list_column.legal_entity_list_name',
                    label: 'Name',
                    orderKey: 10,
                    field: 'northstar.app:field.legal_entity_name',
                    role: 'title',
                    priority: 0,
                    sortable: true,
                },
            ],
            defaultSort: [
                {
                    columnId: 'northstar.app:list_column.legal_entity_list_name',
                    direction: 'ascending',
                },
            ],
            views: [],
            filters: [],
        };
    }));
}
function compileFixture(patch) {
    // These witnesses exercise pre-X14 protocols. Their readers must see the
    // recorded base before Shipment gained a recipient relation and new forms.
    const authored = withoutStockCountWorkflow((0, without_stated_total_js_1.withoutCommerceReaders)(readBeforeCustomerLinks('apps/web/release/app.authored.json')));
    patch?.(authored);
    // The archived Customize compiler does not acknowledge the two PO deciders
    // introduced with staged amendments. Neither existed on this historical base.
    const laterDeciders = new Set([
        'northstar.app:permission.purchase_order_approve_release_order',
        'northstar.app:permission.purchase_order_approve_line_changes',
    ]);
    authored.permissions = authored.permissions.filter(({ permissionId }) => !laterDeciders.has(permissionId));
    // The compatibility fixtures also predate DOCS-1's optional PO approval
    // dependencies. Keep those reads mandatory for their older query catalogs.
    for (const { readModel } of authored.queries) {
        for (const dependency of Object.values(readModel?.queries ?? {}))
            delete dependency.required;
    }
    // Older-reader witnesses must reach the feature they exercise.
    for (const entity of authored.entities)
        delete entity.reportSource;
    delete authored.staffRoles;
    return singleTransitionApplication((0, without_capability_moves_js_1.withoutCapabilityMoves)(withoutBooks(authored)));
}
/**
 * Remove Books and its dependencies from fixtures for earlier readers. The
 * company page it composes is restored to the archived declaration.
 */
function withoutBooks(authored) {
    const books = ':module.bookkeeping_books';
    const list = (key) => authored[key] ?? [];
    const ofBooks = (entry) => entry.module?.targetId.endsWith(books) ?? false;
    const operations = list('operations');
    const removed = operations.filter(ofBooks);
    // DOCUMENT-POSTING: Books also declares the journal draft and its lines.
    const entities = new Set(list('entities')
        .filter(ofBooks)
        .map((entity) => entity.entityId));
    // A query over Inventory's company must name the company's module. Its
    // read-model capability identifies the Books contribution in that case.
    const bookQueries = list('queries').filter((q) => ofBooks(q) ||
        q.readModel?.capability.targetId === ledger_report_js_1.JOURNAL_INQUIRY_CAPABILITY);
    const queries = new Set(bookQueries.map((query) => query.queryId));
    const inEntity = (entry) => entry.entity !== undefined && entities.has(entry.entity.targetId);
    const permissions = new Set([...removed, ...bookQueries].map((entry) => entry.permission?.targetId));
    const capabilities = new Set([
        ...removed.map((o) => o.effect?.capability?.targetId),
        ...bookQueries.map((q) => q.readModel?.capability.targetId),
    ]);
    const archivedSurfaces = new Map(stockCountPrecedingAuthored().surfaces.map((surface) => [
        surface.surfaceId,
        surface,
    ]));
    return {
        ...authored,
        assertions: list('assertions').filter((assertion) => !queries.has(String(assertion.invocation?.query
            ?.targetId))),
        capabilityRequirements: list('capabilityRequirements').filter((requirement) => !capabilities.has(requirement.capabilityId)),
        entities: list('entities').filter((entity) => !ofBooks(entity)),
        fields: list('fields').filter((field) => !inEntity(field)),
        modules: list('modules').filter((module) => !String(module.moduleId).endsWith(books)),
        operations: operations.filter((operation) => !removed.includes(operation)),
        permissions: list('permissions').filter((permission) => !permissions.has(permission.permissionId) &&
            !entities.has(String(permission.resource?.targetId))),
        queries: list('queries').filter((query) => !queries.has(query.queryId)),
        relations: list('relations').filter((relation) => !entities.has(String(relation.sourceEntity?.targetId)) &&
            !entities.has(String(relation.targetEntity?.targetId))),
        stateMachines: list('stateMachines').filter((machine) => !inEntity(machine)),
        storageMappings: list('storageMappings').filter((mapping) => !inEntity(mapping)),
        surfaces: list('surfaces')
            .filter((surface) => !ofBooks(surface))
            .map((surface) => JSON.stringify(surface).includes(':operation.bookkeeping_')
            ? archivedSurfaces.get(surface.surfaceId)
            : surface),
    };
}
/** Install a test's chosen first-party source directly after the retained bootstrap. */
function singleTransitionApplication(authored) {
    const { bootstrap } = (0, composed_application_runtime_js_1.parseCompiledApplication)((0, compiled_release_files_js_1.readCompiledRelease)('apps/web/release/app.compiled'));
    return {
        authored,
        release: {
            schemaVersion: 'northstar.web:compiled-application-release/v1',
            application: compileAfter(authored, bootstrap),
            bootstrap: (0, index_js_3.serializeRelease)(bootstrap),
        },
    };
}
/** Stage a new first-party base above the exact lineage installed by the test. */
function nextPlatformRelease(previous, authored, extraBindings = []) {
    const { application, applications, bootstrap } = (0, composed_application_runtime_js_1.parseCompiledApplication)(previous);
    return {
        schemaVersion: 'northstar.web:compiled-application-release/v2',
        applications: [
            ...applications.map(index_js_3.serializeRelease),
            compileAfter(authored, application, extraBindings),
        ],
        bootstrap: (0, index_js_3.serializeRelease)(bootstrap),
    };
}
function compileAfter(authored, parent, extraBindings = []) {
    const normalized = (0, index_js_1.normalizeApplicationPackage)(authored);
    const normalizedDefinitionBytes = new TextEncoder().encode((0, index_js_1.canonicalize)(normalized));
    const acknowledgement = (0, acknowledgement_for_js_1.acknowledgementFor)(normalized.permissions.map((p) => p.permissionId), normalized.package.packageId);
    const compiled = (0, index_js_2.compileApplicationRelease)({
        kind: 'compilerInput',
        dependencies: [],
        expectedActiveRelease: (0, index_js_2.expectedActiveReleaseFrom)(parent.compiled),
        limits: { ...index_js_2.DEFAULT_COMPILER_LIMITS },
        normalizedDefinitionBytes,
        profile: {
            ...index_js_2.MODULE_COMPILER_PROFILE,
            // Older-reader witnesses: the archived readers know profile v2, not
            // the adopted v4 (LIST-SEARCH-1), whose agent-discovery floor and
            // search key they would refuse before reaching their feature.
            compilerSemanticProfileVersion: index_js_2.COMPILER_SEMANTIC_PROFILE_V2_VERSION,
            languageVersion: normalized.languageVersion,
            normalizationProfileVersion: normalized.normalizationProfileVersion,
        },
    }, 
    // Narrowed to what this first party declares (it may leave Books out).
    {
        ...acknowledgement,
        evaluatorBindings: [
            ...(acknowledgement.evaluatorBindings ?? []),
            ...extraBindings,
        ],
    });
    strict_1.default.ok(compiled.status === 'compiled', JSON.stringify(compiled.status === 'compiled' ? [] : compiled.diagnostics));
    return (0, index_js_3.serializeRelease)({ compiled, normalizedDefinitionBytes });
}
function stockCountPrecedingAuthored() {
    (0, archived_commit_js_1.requireCommit)(exports.STOCK_COUNT_PRECEDING_READER);
    return (historical ??= JSON.parse((0, node_child_process_1.execFileSync)('git', [
        'show',
        `${exports.STOCK_COUNT_PRECEDING_READER}:apps/web/release/app.authored.json`,
    ], { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 })));
}
/**
 * Restore the archived count definitions, including the legacy queries and
 * surfaces. The fixture shares the current permission acknowledgement file,
 * so it keeps the transition permission declarations without their operations.
 */
function withoutStockCountWorkflow(authored) {
    const historical = stockCountPrecedingAuthored();
    const collections = {
        fields: 'fieldId',
        operations: 'operationId',
        queries: 'queryId',
        relations: 'relationId',
        surfaces: 'surfaceId',
    };
    return {
        ...authored,
        ...Object.fromEntries(Object.entries(collections).map(([collection, key]) => {
            const isCount = (entry) => /:(?:field|operation|query|relation|surface)\.stock_count_/u.test(String(entry[key]));
            const current = authored[collection];
            const prior = historical[collection];
            return [
                collection,
                [
                    ...current.filter((entry) => !isCount(entry)),
                    ...prior.filter(isCount),
                ],
            ];
        })),
    };
}
