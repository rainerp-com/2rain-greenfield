/**
 * ME-2a COMPANY-ACCESS-WALK (design read amendment 7): the structural half of
 * the walk. Every surface that returns company-owned data, every entity-owned
 * family and every `membershipOnly` policy binding is named here with the test
 * that proves its company boundary and the expected-red control that turns
 * that test red. A new surface, family or binding that is not in the walk fails
 * this file by name; so does a control that no longer exists or no longer
 * kills the named test file.
 *
 * The PostgreSQL halves: test/postgres/company-access-walk.test.ts (the shared
 * predicate) and test/postgres/company-access-walk-records.test.ts (the
 * generic record path over pa, pb, pab, pall and a revoked membership).
 */
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import ts from 'typescript';

import { OPERATIONS_AGENT_TOOL_IDS } from '../../packages/compiler/src/index.js';

const WALK_RECORDS = 'test/postgres/company-access-walk-records.test.ts';
const WALK_PREDICATE = 'test/postgres/company-access-walk.test.ts';

/** A surface class: the test that proves it and the controls that kill it. */
interface Proof {
  readonly tests: readonly string[];
  readonly controls: readonly string[];
}
const RECORDS: Proof = {
  tests: [WALK_RECORDS],
  controls: ['ME-2a:me2a-record-read-company-predicate'],
};
const SURFACES = {
  recordRead: RECORDS,
  unscopedOperand: {
    tests: [WALK_RECORDS],
    controls: ['ME-2a:me2a-unscoped-company-operand'],
  },
  policyScope: {
    tests: ['test/postgres/current-policy.test.ts'],
    controls: ['auth:foreign-entity-scope-widened'],
  },
  sharedPredicate: {
    tests: [WALK_PREDICATE],
    controls: [
      'ME-2a:me2a-company-may-scope',
      'ME-2a:me2a-company-may-revoked-membership',
    ],
  },
  aggregate: {
    tests: ['test/postgres/filtered-aggregates.test.ts'],
    controls: [
      'G13-FILTERED-AGGREGATES:g13-grant-in-record-company',
      'G13-FILTERED-AGGREGATES:g13-rule-read-company-scope',
    ],
  },
  rollup: {
    tests: ['test/postgres/rollups-nested.test.ts'],
    controls: ['ROLLUPS-S1:rollups-inner-list-authorized'],
  },
  linkedRead: {
    tests: ['test/postgres/g16-linked-reads.test.ts'],
    controls: [
      'G16-LINKED-READS:g16-crossed-company-read',
      'G16-LINKED-READS:g16-link-existence-oracle',
    ],
  },
  reportAndExport: {
    tests: ['test/postgres/report-company-reader-invoice-report.test.ts'],
    controls: ['REPORTS-1-s1:reports-sql-company'],
  },
  openItemDetail: {
    tests: ['test/postgres/open-item-accounts.test.ts'],
    controls: ['X38-STATEMENTS-S1:x38-company'],
  },
  lineFill: {
    tests: ['test/postgres/line-fill.test.ts'],
    controls: ['X29-S1-LINE-FILL:x29-line-fill-company'],
  },
  attachments: {
    tests: ['test/postgres/document-attachments.test.ts'],
    controls: ['DOCS-1:documents-company-gateway-memberships'],
  },
  customerStatements: {
    tests: ['test/postgres/customer-statements.test.ts'],
    controls: ['X38-STATEMENTS-S2:x38-statement-company'],
  },
  ledgerReports: {
    tests: ['test/postgres/ledger-report-reads.test.ts'],
    controls: ['LEDGER-REPORTS-1-s1:report-company-grant'],
  },
  credit: {
    tests: ['test/postgres/customer-credit.test.ts'],
    controls: [
      'company-scoped-membership:credit-rejects-restricted-company-list',
    ],
  },
  workflowReads: {
    tests: ['test/postgres/workflow-consumer.test.ts'],
    controls: ['WORKFLOW-1:workflow-approval-company'],
  },
  businessCalendar: {
    tests: ['test/postgres/business-calendar.test.ts'],
    controls: ['COMPANY-CALENDAR-1-s1:calendar-read-company-scope'],
  },
  bookingAvailability: {
    tests: ['test/postgres/booking-availability.test.ts'],
    controls: ['BOOKING-2:booking-availability-company-read'],
  },
  timeEntries: {
    tests: ['test/postgres/time-clock.test.ts'],
    controls: ['TIME-CLOCK-1:time-read-company-boundary'],
  },
  threads: {
    tests: ['test/postgres/communication-threads.test.ts'],
    controls: ['CONNECT-1-threads:thread-exact-company-read'],
  },
  addresses: {
    tests: ['test/postgres/address-authority.test.ts'],
    controls: ['CONNECT-1:address-membership-company-scope'],
  },
} as const satisfies Record<string, Proof>;
type Surface = keyof typeof SURFACES;
/** Not company data, or a write path: stated, never silently skipped. */
type Disposition = Surface | `none: ${string}`;

/** Every member of the composed runtime a host reaches. */
const RUNTIME_MEMBERS: Record<string, Disposition> = {
  customizationUpgrade: 'none: release upgrade plumbing, no record values',
  activeReleaseId: 'none: an id',
  entry: 'none: authenticates the request; every read below runs inside it',
  companyCivilDays: 'businessCalendar',
  recordTemplates:
    'none: company checked by document_granted (0069); write-side library',
  addresses: 'addresses',
  recordImports:
    'none: rows scoped by record_import_in_scope (0107) to the importing principal',
  recordApprovals: 'workflowReads',
  timeClock: 'timeEntries',
  viewer: "none: the viewer's own display name",
  documents: 'attachments',
  freshTenantInstallEvidence: 'none: install evidence',
  identity: 'none: the runtime identity',
  identityMode: 'none: a mode',
  localDemoActors: 'none: demo actor labels',
  metrics: 'none: counters',
  operationGateway: 'lineFill',
  operationMediation: 'none: confirmation grants over operations',
  queryGateway: 'recordRead',
  releaseRoot: 'none: a hash',
  triggerEnabledDuringActivation: 'none: a flag',
  readSnapshot: 'none: a transaction wrapper',
  close: 'none: shutdown',
};

/** Every public read method of the query gateway. */
const QUERY_GATEWAY_METHODS: Record<string, Disposition> = {
  previewEligibility: 'recordRead',
  invoke: 'recordRead',
  authorizeOpenItemDetail: 'openItemDetail',
  invokeOpenItemDetail: 'openItemDetail',
  previewReport: 'reportAndExport',
  invokeGrouped: 'reportAndExport',
  invokeAggregate: 'aggregate',
};

/** Every query type the released catalog declares. */
const QUERY_TYPES: Record<string, Disposition> = {
  get: 'recordRead',
  list: 'recordRead',
  search: 'recordRead',
  resolve: 'recordRead',
  aggregate: 'aggregate',
};

/** Every tool the assistant has; each reads through the query gateway. */
const AGENT_TOOLS: Record<string, Disposition> = {
  erp_discover: 'recordRead',
  erp_query: 'recordRead',
  erp_plan: 'recordRead',
  erp_execute:
    'none: runs operations through the operation gateway after a person confirms',
  erp_verify: 'recordRead',
};

/** Every provider read model. */
const READ_MODELS: Record<string, Disposition> = {
  'account-link-read-model.ts':
    'none: states the link of rows the gateway already returned (tenant-shared target)',
  'commercial-read-model.ts': 'recordRead',
  'credit-read-model.ts': 'credit',
  'fulfillment-read-model.ts': 'recordRead',
  'inventory-count-read-model.ts': 'recordRead',
  'inventory-valuation-read-model.ts': 'recordRead',
  'ledger-report-read-model.ts': 'ledgerReports',
  'receiving-read-model.ts': 'recordRead',
};

/**
 * Every binding that admits on any membership, whatever its company
 * (current-policy.ts `membershipOnly`), and where the row's company is then
 * checked. Keyed by the source file that declares or honours it.
 */
const MEMBERSHIP_ONLY: Record<string, string> = {
  'packages/postgres-provider/src/current-policy.ts':
    'the query and operation gateway boundaries; the executor then decides the query or operation permission with the company operand and issues the read scope per company (recordRead)',
  'packages/postgres-provider/src/tax-catalog.ts':
    'the tax catalog read and write: tax codes are tenant-shared (ADR-0015); registrations use resource scope',
  'packages/postgres-provider/src/workflow-gateway.ts':
    "honours the boundary bindings; every other company operand must equal the run's company (workflowReads)",
};

const read = (path: string) => readFileSync(path, 'utf8');

function sourceFiles(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory()
      ? sourceFiles(join(directory, entry.name))
      : entry.name.endsWith('.ts')
        ? [join(directory, entry.name)]
        : [],
  );
}

function parse(path: string): ts.SourceFile {
  return ts.createSourceFile(path, read(path), ts.ScriptTarget.Latest, true);
}

function sameKeys(actual: Iterable<string>, declared: object, what: string) {
  assert.deepEqual(
    [...new Set(actual)].sort(),
    Object.keys(declared).sort(),
    `company walk: ${what} differ from the walk; add the new one with its proof`,
  );
}

function checkDisposition(value: Disposition, where: string) {
  if (value.startsWith('none: ')) return;
  assert.ok(
    Object.hasOwn(SURFACES, value),
    `company walk: ${where} names no surface (${value})`,
  );
}

test('every runtime member and gateway method is in the walk', () => {
  const runtime = parse(
    'packages/postgres-provider/src/composed-application-runtime.ts',
  );
  const members: string[] = [];
  runtime.forEachChild((node) => {
    if (
      ts.isInterfaceDeclaration(node) &&
      node.name.text === 'ComposedApplicationRuntime'
    )
      for (const member of node.members)
        if (member.name && ts.isIdentifier(member.name))
          members.push(member.name.text);
  });
  assert.ok(members.length > 10, 'ComposedApplicationRuntime was not found');
  sameKeys(members, RUNTIME_MEMBERS, 'composed runtime members');

  const gateway = parse('packages/runtime/src/semantic-query-gateway.ts');
  const methods: string[] = [];
  gateway.forEachChild((node) => {
    if (
      ts.isClassDeclaration(node) &&
      node.name?.text === 'SemanticQueryGateway'
    )
      for (const member of node.members)
        if (
          ts.isMethodDeclaration(member) &&
          ts.isIdentifier(member.name) &&
          !member.modifiers?.some(
            (m) => m.kind === ts.SyntaxKind.PrivateKeyword,
          )
        )
          methods.push(member.name.text);
  });
  sameKeys(methods, QUERY_GATEWAY_METHODS, 'query gateway public methods');

  sameKeys(OPERATIONS_AGENT_TOOL_IDS, AGENT_TOOLS, 'assistant tools');
  sameKeys(
    readdirSync('packages/postgres-provider/src').filter((name) =>
      name.endsWith('-read-model.ts'),
    ),
    READ_MODELS,
    'provider read models',
  );
  for (const [where, map] of Object.entries({
    RUNTIME_MEMBERS,
    QUERY_GATEWAY_METHODS,
    QUERY_TYPES,
    AGENT_TOOLS,
    READ_MODELS,
  }))
    for (const [key, value] of Object.entries(map))
      checkDisposition(value as Disposition, `${where}.${key}`);
});

test('every entity-owned family is read only under a declared company scope', () => {
  // The family rules are the compiler's (conformance.ts); read them from the
  // source so a new family cannot be added without this test seeing it.
  const conformance = parse('packages/compiler/src/conformance.ts');
  const owned: string[] = [];
  const visit = (node: ts.Node) => {
    if (
      ts.isVariableDeclaration(node) &&
      ts.isIdentifier(node.name) &&
      node.name.text === 'LEGAL_ENTITY_FAMILY_RULES'
    ) {
      node.forEachChild(function find(child) {
        if (ts.isObjectLiteralExpression(child)) {
          const field = (name: string) => {
            const property = child.properties.find(
              (p): p is ts.PropertyAssignment =>
                ts.isPropertyAssignment(p) &&
                ts.isIdentifier(p.name) &&
                p.name.text === name,
            );
            return property && ts.isStringLiteral(property.initializer)
              ? property.initializer.text
              : undefined;
          };
          if (field('classification') === 'entityOwned')
            owned.push(field('familyId')!);
        } else child.forEachChild(find);
      });
    }
    node.forEachChild(visit);
  };
  visit(conformance);
  assert.ok(owned.length >= 25, `entity-owned families: ${owned.length}`);

  const app = JSON.parse(read('apps/web/release/app.authored.json')) as {
    queries: readonly {
      queryId: string;
      queryType: string;
      legalEntityScope?: unknown;
      sourceEntity: { targetId: string };
    }[];
  };
  const ownedEntities = new Set(owned.map((f) => `northstar.app:entity.${f}`));
  const unscoped = app.queries
    .filter(
      (q) => ownedEntities.has(q.sourceEntity.targetId) && !q.legalEntityScope,
    )
    .map((q) => q.queryId);
  assert.deepEqual(
    unscoped,
    [],
    'company walk: a query over an entity-owned family declares no company scope',
  );
  sameKeys(
    app.queries.map((q) => q.queryType),
    QUERY_TYPES,
    'released query types',
  );
  // The walk's family is sales_order; the generic path dispatches on the
  // compiler's company marker, never on the family's name.
  assert.ok(owned.includes('sales_order'));
});

test('every membershipOnly binding is named with its row-company check', () => {
  const users = ['packages', 'apps']
    .flatMap((root) => sourceFiles(root))
    .filter((path) => !path.includes('/test/'))
    .filter((path) => read(path).includes("'membershipOnly'"));
  sameKeys(users, MEMBERSHIP_ONLY, "files using 'membershipOnly'");
});

test('every surface names an existing control that kills its test', () => {
  const controls = new Map<string, Set<string>>();
  for (const name of readdirSync('test/evidence').filter((n) =>
    n.endsWith('.expected-red.json'),
  )) {
    const manifest = JSON.parse(read(join('test/evidence', name))) as {
      entries?: readonly {
        name: string;
        kills: readonly { file: string; name: string }[];
      }[];
    };
    for (const entry of manifest.entries ?? [])
      controls.set(
        `${name.replace('.expected-red.json', '')}:${entry.name}`,
        new Set(entry.kills.map((kill) => kill.file)),
      );
  }
  for (const [surface, proof] of Object.entries(SURFACES) as [
    Surface,
    Proof,
  ][]) {
    assert.ok(proof.controls.length > 0, `${surface} has no control`);
    for (const control of proof.controls) {
      const kills = controls.get(control);
      assert.ok(
        kills,
        `company walk: ${surface} names a missing control ${control}`,
      );
      assert.ok(
        proof.tests.some((file) => kills.has(file)),
        `company walk: ${control} kills none of ${surface}'s tests`,
      );
    }
    for (const file of proof.tests) read(file);
  }
});
