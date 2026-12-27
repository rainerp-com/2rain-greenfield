import { JOURNAL_INQUIRY_CAPABILITY } from '../../packages/canonical-model/src/ledger-report.js';
import assert from 'node:assert/strict';
import { withoutCommerceReaders } from './without-stated-total.js';
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';

import {
  narrowAcknowledgementToDeclared,
  readUnboundPermissionAcknowledgementFor,
} from '../../apps/web/scripts/unbound-permission-acknowledgement.js';
import {
  canonicalize,
  normalizeApplicationPackage,
} from '../../packages/canonical-model/src/index.js';
import {
  compileApplicationRelease,
  DEFAULT_COMPILER_LIMITS,
  expectedActiveReleaseFrom,
  COMPILER_SEMANTIC_PROFILE_V2_VERSION,
  MODULE_COMPILER_PROFILE,
} from '../../packages/compiler/src/index.js';
import type { CustomPermissionBinding } from '../../packages/customization/src/apply.js';
import { serializeRelease } from '../../packages/customization/src/index.js';
import { parseCompiledApplication } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { requireCommit } from './archived-commit.js';
import { withoutCapabilityMoves } from './without-capability-moves.js';
import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';

export const STOCK_COUNT_PRECEDING_READER =
  '7900ebd0448cc81699dbb61e5060ee16d841d7e8';
let fixture: ReturnType<typeof compileFixture> | undefined;
let historical: Record<string, unknown> | undefined;

// A recorded first-party base before the Shipment recipient re-baseline
// (X14). X30 merge: the last X30-APPROVAL-BLOCK commit before it merged main,
// which is both pre-X14 and after the legacy purchase-order approval types
// were retired (ADR-0066); today's compiler refuses those types, so the
// earlier pin (22d825a62, main before X14) no longer compiles.
export function readBeforeCustomerLinks(path: string) {
  requireCommit('9853af4f7572fb457c98063e121c554686a9cd99');
  return JSON.parse(
    execFileSync(
      'git',
      ['show', '9853af4f7572fb457c98063e121c554686a9cd99:' + path],
      { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 },
    ),
  );
}

/** Isolate earlier surface features on a base with the original stock-count evidence. */
export function applicationBeforeStockCountWorkflow() {
  return (fixture ??= compileFixture());
}

let withCompanyList: ReturnType<typeof compileFixture> | undefined;
/** The same base with a declared List on Companies, so a report may group
 * by a link to the company master (RB-1 review finding 2). */
export function applicationBeforeStockCountWorkflowWithCompanyList() {
  return (withCompanyList ??= compileFixture((authored) => {
    const surfaces = authored.surfaces as Record<string, unknown>[];
    const companies = surfaces.find(
      (s) => s.surfaceId === 'northstar.app:surface.legal_entity_list',
    );
    assert.ok(companies && !companies.list);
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

function compileFixture(patch?: (authored: Record<string, unknown>) => void) {
  // These witnesses exercise pre-X14 protocols. Their readers must see the
  // recorded base before Shipment gained a recipient relation and new forms.
  const authored = withoutStockCountWorkflow(
    withoutCommerceReaders(
      readBeforeCustomerLinks('apps/web/release/app.authored.json'),
    ),
  );
  patch?.(authored);
  // The archived Customize compiler does not acknowledge the two PO deciders
  // introduced with staged amendments. Neither existed on this historical base.
  const laterDeciders = new Set([
    'northstar.app:permission.purchase_order_approve_release_order',
    'northstar.app:permission.purchase_order_approve_line_changes',
  ]);
  authored.permissions = (
    authored.permissions as { permissionId: string }[]
  ).filter(({ permissionId }) => !laterDeciders.has(permissionId));
  // The compatibility fixtures also predate DOCS-1's optional PO approval
  // dependencies. Keep those reads mandatory for their older query catalogs.
  for (const { readModel } of authored.queries as {
    readModel?: { queries: Record<string, { required?: boolean }> };
  }[]) {
    for (const dependency of Object.values(readModel?.queries ?? {}))
      delete dependency.required;
  }
  // Older-reader witnesses must reach the feature they exercise.
  for (const entity of authored.entities as { reportSource?: unknown }[])
    delete entity.reportSource;
  delete authored.staffRoles;
  return singleTransitionApplication(
    withoutCapabilityMoves(withoutBooks(authored)),
  );
}

/**
 * Remove Books and its dependencies from fixtures for earlier readers. The
 * company page it composes is restored to the archived declaration.
 */
export function withoutBooks<T extends Record<string, unknown>>(
  authored: T,
): T {
  const books = ':module.bookkeeping_books';
  type Entry = Record<string, unknown> & {
    module?: { targetId: string };
    permission?: { targetId: string };
    readModel?: { capability: { targetId: string } };
    effect?: { capability?: { targetId: string } };
    entity?: { targetId: string };
  };
  const list = (key: string) => (authored[key] as Entry[] | undefined) ?? [];
  const ofBooks = (entry: Entry) =>
    entry.module?.targetId.endsWith(books) ?? false;
  const operations = list('operations');
  const removed = operations.filter(ofBooks);
  // DOCUMENT-POSTING: Books also declares the journal draft and its lines.
  const entities = new Set(
    list('entities')
      .filter(ofBooks)
      .map((entity) => entity.entityId as string),
  );
  // A query over Inventory's company must name the company's module. Its
  // read-model capability identifies the Books contribution in that case.
  const bookQueries = list('queries').filter(
    (q) =>
      ofBooks(q) ||
      q.readModel?.capability.targetId === JOURNAL_INQUIRY_CAPABILITY,
  );
  const queries = new Set(bookQueries.map((query) => query.queryId as string));
  const inEntity = (entry: Entry) =>
    entry.entity !== undefined && entities.has(entry.entity.targetId);
  const permissions = new Set(
    [...removed, ...bookQueries].map((entry) => entry.permission?.targetId),
  );
  const capabilities = new Set([
    ...removed.map((o) => o.effect?.capability?.targetId),
    ...bookQueries.map((q) => q.readModel?.capability.targetId),
  ]);
  const archivedSurfaces = new Map(
    (stockCountPrecedingAuthored().surfaces as Entry[]).map((surface) => [
      surface.surfaceId,
      surface,
    ]),
  );
  return {
    ...authored,
    assertions: list('assertions').filter(
      (assertion) =>
        !queries.has(
          String(
            (assertion.invocation as { query?: { targetId?: string } })?.query
              ?.targetId,
          ),
        ),
    ),
    capabilityRequirements: list('capabilityRequirements').filter(
      (requirement) => !capabilities.has(requirement.capabilityId as string),
    ),
    entities: list('entities').filter((entity) => !ofBooks(entity)),
    fields: list('fields').filter((field) => !inEntity(field)),
    modules: list('modules').filter(
      (module) => !String(module.moduleId).endsWith(books),
    ),
    operations: operations.filter((operation) => !removed.includes(operation)),
    permissions: list('permissions').filter(
      (permission) =>
        !permissions.has(permission.permissionId as string) &&
        !entities.has(
          String((permission.resource as { targetId?: string })?.targetId),
        ),
    ),
    queries: list('queries').filter(
      (query) => !queries.has(query.queryId as string),
    ),
    relations: list('relations').filter(
      (relation) =>
        !entities.has(
          String((relation.sourceEntity as { targetId?: string })?.targetId),
        ) &&
        !entities.has(
          String((relation.targetEntity as { targetId?: string })?.targetId),
        ),
    ),
    stateMachines: list('stateMachines').filter(
      (machine) => !inEntity(machine),
    ),
    storageMappings: list('storageMappings').filter(
      (mapping) => !inEntity(mapping),
    ),
    surfaces: list('surfaces')
      .filter((surface) => !ofBooks(surface))
      .map((surface) =>
        JSON.stringify(surface).includes(':operation.bookkeeping_')
          ? archivedSurfaces.get(surface.surfaceId)!
          : surface,
      ),
  } as T;
}

/** Install a test's chosen first-party source directly after the retained bootstrap. */
export function singleTransitionApplication(authored: Record<string, unknown>) {
  const { bootstrap } = parseCompiledApplication(
    readCompiledRelease('apps/web/release/app.compiled'),
  );
  return {
    authored,
    release: {
      schemaVersion: 'northstar.web:compiled-application-release/v1',
      application: compileAfter(authored, bootstrap),
      bootstrap: serializeRelease(bootstrap),
    },
  };
}

/** Stage a new first-party base above the exact lineage installed by the test. */
export function nextPlatformRelease(
  previous: unknown,
  authored: Record<string, unknown>,
  extraBindings: readonly CustomPermissionBinding[] = [],
) {
  const { application, applications, bootstrap } =
    parseCompiledApplication(previous);
  return {
    schemaVersion: 'northstar.web:compiled-application-release/v2',
    applications: [
      ...applications.map(serializeRelease),
      compileAfter(authored, application, extraBindings),
    ],
    bootstrap: serializeRelease(bootstrap),
  };
}

function compileAfter(
  authored: Record<string, unknown>,
  parent: ReturnType<typeof parseCompiledApplication>['bootstrap'],
  extraBindings: readonly CustomPermissionBinding[] = [],
) {
  const normalized = normalizeApplicationPackage(authored);
  const normalizedDefinitionBytes = new TextEncoder().encode(
    canonicalize(normalized),
  );
  // A base recorded while the built-in orders stood declares their permissions,
  // which only the design frozen with them acknowledges.
  const shipped = readUnboundPermissionAcknowledgementFor(
    resolve('apps/web/release/app.authored.json'),
    normalized.package.packageId,
  );
  const known = new Set(shipped.entries.map((entry) => entry.permissionId));
  const acknowledgement = narrowAcknowledgementToDeclared(
    normalized.permissions.every((p) => known.has(p.permissionId))
      ? shipped
      : readUnboundPermissionAcknowledgementFor(
          resolve('test/fixtures/orders-design/app.authored.json'),
          normalized.package.packageId,
        ),
    new Set(normalized.permissions.map((p) => p.permissionId)),
  );
  const compiled = compileApplicationRelease(
    {
      kind: 'compilerInput',
      dependencies: [],
      expectedActiveRelease: expectedActiveReleaseFrom(parent.compiled),
      limits: { ...DEFAULT_COMPILER_LIMITS },
      normalizedDefinitionBytes,
      profile: {
        ...MODULE_COMPILER_PROFILE,
        // Older-reader witnesses: the archived readers know profile v2, not
        // the adopted v4 (LIST-SEARCH-1), whose agent-discovery floor and
        // search key they would refuse before reaching their feature.
        compilerSemanticProfileVersion: COMPILER_SEMANTIC_PROFILE_V2_VERSION,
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
    },
  );
  assert.ok(
    compiled.status === 'compiled',
    JSON.stringify(compiled.status === 'compiled' ? [] : compiled.diagnostics),
  );
  return serializeRelease({ compiled, normalizedDefinitionBytes });
}

function stockCountPrecedingAuthored() {
  requireCommit(STOCK_COUNT_PRECEDING_READER);
  return (historical ??= JSON.parse(
    execFileSync(
      'git',
      [
        'show',
        `${STOCK_COUNT_PRECEDING_READER}:apps/web/release/app.authored.json`,
      ],
      { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 },
    ),
  ) as Record<string, unknown>);
}

/**
 * Restore the archived count definitions, including the legacy queries and
 * surfaces. The fixture shares the current permission acknowledgement file,
 * so it keeps the transition permission declarations without their operations.
 */
export function withoutStockCountWorkflow(authored: Record<string, unknown>) {
  const historical = stockCountPrecedingAuthored();
  const collections = {
    fields: 'fieldId',
    operations: 'operationId',
    queries: 'queryId',
    relations: 'relationId',
    surfaces: 'surfaceId',
  } as const;
  return {
    ...authored,
    ...Object.fromEntries(
      Object.entries(collections).map(([collection, key]) => {
        const isCount = (entry: Record<string, unknown>) =>
          /:(?:field|operation|query|relation|surface)\.stock_count_/u.test(
            String(entry[key]),
          );
        const current = authored[collection] as Record<string, unknown>[];
        const prior = historical[collection] as Record<string, unknown>[];
        return [
          collection,
          [
            ...current.filter((entry) => !isCount(entry)),
            ...prior.filter(isCount),
          ],
        ];
      }),
    ),
  };
}
