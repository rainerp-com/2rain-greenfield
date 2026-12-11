/**
 * ME-2a COMPANY-ACCESS-WALK (design read amendment 7): the structural half of
 * the walk. Every surface that returns company-owned data, every entity-owned
 * family and every `membershipOnly` policy binding is named here with the test
 * that proves its company boundary and the expected-red control that turns
 * that test red. A new surface, family or binding that is not in the walk fails
 * this file by name; so does a control that no longer exists or no longer
 * kills one of the named cases that state the surface's company boundary. A
 * surface that returns company data with no such control yet is `open:` and
 * names ME-2b, its owner.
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

/**
 * A surface class: the test that proves it, the controls that kill it and the
 * test cases (file::name) that state its company boundary. Every control must
 * kill at least one of those cases, so a control that kills some other test in
 * the same file (a write, a permission) cannot stand in for the boundary
 * (review finding 1).
 */
interface Proof {
  readonly tests: readonly string[];
  readonly controls: readonly string[];
  readonly cases: readonly string[];
}
const at = (file: string, ...names: string[]) =>
  names.map((name) => `${file}::${name}`);
const WALK_UNIT = 'test/unit/company-access-walk-gateway.test.ts';
const SURFACES = {
  recordRead: {
    tests: [WALK_RECORDS],
    controls: [
      'ME-2a:me2a-record-read-company-predicate',
      'ME-2a:me2a-record-join-company-predicate',
    ],
    cases: at(
      WALK_RECORDS,
      'get reads the row in its stored company only',
      'list answers its own company only',
      'list search finds its own company only',
      'search and resolve find their own company only',
      'the assistant tools read their own company only',
      'a company-owned type added by Customize lists its own company only',
      'a joined company-owned value is read in the read scope only',
    ),
  },
  unscopedOperand: {
    tests: [WALK_RECORDS, WALK_UNIT],
    controls: [
      'ME-2a:me2a-unscoped-company-operand',
      'ME-2a:me2a-operand-through-policy',
      'ME-2a:me2a-anchor-get-only',
      'ME-2a:me2a-anchor-company-master-only',
      'ME-2a:me2a-operand-strip-nested',
    ],
    cases: [
      ...at(
        WALK_RECORDS,
        'an unscoped query takes no company operand but its own company',
        'an all-companies principal reads the company master as before',
      ),
      ...at(
        WALK_UNIT,
        'an unscoped query admits a company operand only in the anchor form',
        'a refused operand is removed at any depth before the decision',
      ),
    ],
  },
  reportSource: {
    tests: [WALK_UNIT],
    controls: ['ME-2a:me2a-report-source-company-master'],
    cases: at(WALK_UNIT, 'the company master is never a grouped report source'),
  },
  policyScope: {
    tests: ['test/postgres/current-policy.test.ts'],
    controls: ['auth:foreign-entity-scope-widened'],
    cases: at(
      'test/postgres/current-policy.test.ts',
      'current policy evaluates live grants and scope under the non-admin runtime role',
    ),
  },
  sharedPredicate: {
    tests: [WALK_PREDICATE],
    controls: [
      'ME-2a:me2a-company-may-scope',
      'ME-2a:me2a-company-may-revoked-membership',
      'ME-2a:me2a-company-may-revoked-role',
      'ME-2a:me2a-company-may-revoked-grant',
    ],
    cases: at(
      WALK_PREDICATE,
      'company_may answers the hand-written oracle for every principal',
    ),
  },
  reviewChoices: {
    tests: [WALK_PREDICATE],
    controls: [
      'ME-2a:me2a-review-choices-bound-per-company',
      'ME-2a:me2a-review-choices-membership-first',
      'ME-2a:me2a-choices-reader-unbounded',
    ],
    cases: at(
      WALK_PREDICATE,
      "review choices never drop a company's choice for another company's volume",
    ),
  },
  ownOpenEntries: {
    tests: ['test/postgres/time-clock.test.ts'],
    controls: ['ME-2a:me2a-own-open-entry-company'],
    cases: at(
      'test/postgres/time-clock.test.ts',
      'A1 / C20: a person removed from the company still clocks out of their own entry through the serving runtime, and the reply reads nothing from the record',
    ),
  },
  linkedRead: {
    tests: ['test/postgres/g16-linked-reads.test.ts'],
    controls: [
      'G16-LINKED-READS:g16-crossed-company-read',
      'G16-LINKED-READS:g16-link-existence-oracle',
    ],
    cases: at(
      'test/postgres/g16-linked-reads.test.ts',
      'another company account is never read, whatever its value',
      'a plain link answers another company id as an unknown id',
    ),
  },
  reportAndExport: {
    tests: ['test/postgres/report-company-reader-invoice-report.test.ts'],
    controls: ['REPORTS-1-s1:reports-sql-company'],
    cases: at(
      'test/postgres/report-company-reader-invoice-report.test.ts',
      'Invoice report reads exact company partitions and coverage, filters civil dates, pages complete totals and issues audited bytes',
    ),
  },
  openItemDetail: {
    tests: ['test/postgres/open-item-accounts.test.ts'],
    controls: ['X38-STATEMENTS-S1:x38-company'],
    cases: at(
      'test/postgres/open-item-accounts.test.ts',
      'two companies share customer and item IDs but use their own residual and calendar',
    ),
  },
  lineFill: {
    tests: ['test/postgres/line-fill.test.ts'],
    controls: ['X29-S1-LINE-FILL:x29-line-fill-company'],
    cases: at(
      'test/postgres/line-fill.test.ts',
      'line fill guards its exact preview, source scope and generated lines across releases',
    ),
  },
  attachments: {
    tests: ['test/postgres/document-attachments.test.ts'],
    controls: ['DOCS-1:documents-company-gateway-memberships'],
    cases: at(
      'test/postgres/document-attachments.test.ts',
      'a company membership authorizes both boundaries in its own company only',
    ),
  },
  customerStatements: {
    tests: ['test/postgres/customer-statements.test.ts'],
    controls: ['X38-STATEMENTS-S2:x38-statement-company'],
    cases: at(
      'test/postgres/customer-statements.test.ts',
      'company scope and hidden credit refuse an incomplete customer copy',
    ),
  },
  ledgerReports: {
    tests: ['test/postgres/ledger-report-reads.test.ts'],
    controls: ['LEDGER-REPORTS-1-s1:report-company-grant'],
    cases: at(
      'test/postgres/ledger-report-reads.test.ts',
      'foreign and unknown companies have identical unavailable responses',
    ),
  },
  credit: {
    tests: ['test/postgres/customer-credit.test.ts'],
    controls: [
      'company-scoped-membership:credit-rejects-restricted-company-list',
    ],
    cases: at(
      'test/postgres/customer-credit.test.ts',
      'tenant-wide customer read with a restricted company list withholds credit figures',
    ),
  },
  businessCalendar: {
    tests: ['test/postgres/business-calendar.test.ts'],
    controls: ['COMPANY-CALENDAR-1-s1:calendar-read-company-scope'],
    cases: at(
      'test/postgres/business-calendar.test.ts',
      "a principal scoped to company A is refused company B's calendar",
    ),
  },
  bookingAvailability: {
    tests: ['test/postgres/booking-availability.test.ts'],
    controls: ['BOOKING-2:booking-availability-company-read'],
    cases: at(
      'test/postgres/booking-availability.test.ts',
      'two companies in one tenant: the answer is anonymous and another company cannot read it',
    ),
  },
  timeEntries: {
    tests: ['test/postgres/time-clock.test.ts'],
    controls: ['TIME-CLOCK-1:time-read-company-boundary'],
    cases: at(
      'test/postgres/time-clock.test.ts',
      'C4: a reader in company A never reads company B entries',
    ),
  },
  threads: {
    tests: ['test/postgres/communication-threads.test.ts'],
    controls: ['CONNECT-1-threads:thread-exact-company-read'],
    cases: at(
      'test/postgres/communication-threads.test.ts',
      'authority is required before first setup or participant writes',
    ),
  },
  addresses: {
    tests: ['test/postgres/address-authority.test.ts'],
    controls: ['CONNECT-1:address-membership-company-scope'],
    cases: at(
      'test/postgres/address-authority.test.ts',
      'a company-scoped principal reaches no other company through the address functions',
    ),
  },
} as const satisfies Record<string, Proof>;
type Surface = keyof typeof SURFACES;
/**
 * `none:` not company data, or a write path. `open:` returns company data but
 * no control proves its company boundary yet; each names ME-2b, which owns it.
 * Both are stated, never silently skipped.
 */
type Disposition = Surface | `none: ${string}` | `open: ${string}`;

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
  recordApprovals:
    "open: approval reads; WORKFLOW-1's company control proves the decide (a write) only (ME-2b)",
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
  previewEligibility: 'policyScope',
  invoke: 'recordRead',
  authorizeOpenItemDetail: 'openItemDetail',
  invokeOpenItemDetail: 'openItemDetail',
  previewReport: 'reportAndExport',
  invokeGrouped: 'reportAndExport',
  invokeAggregate:
    "open: G13's company controls prove a rule's total read during a write, not invokeAggregate (ME-2b)",
};

/** Every query type the released catalog declares. */
const QUERY_TYPES: Record<string, Disposition> = {
  get: 'recordRead',
  list: 'recordRead',
  search: 'recordRead',
  resolve: 'recordRead',
  aggregate:
    'open: inventory_movement_on_hand has no company walk case of its own (ME-2b)',
};

/** Every tool the assistant has; each reads through the query gateway. */
const AGENT_TOOLS: Record<string, Disposition> = {
  erp_discover: 'recordRead',
  erp_query: 'recordRead',
  erp_plan: 'open: the walk calls no erp_plan (ME-2b)',
  erp_execute:
    'none: runs operations through the operation gateway after a person confirms',
  erp_verify: 'open: the walk calls no erp_verify (ME-2b)',
};

/** Every provider read model. */
const READ_MODELS: Record<string, Disposition> = {
  'account-link-read-model.ts':
    'open: states the link of rows the gateway already returned (tenant-shared target); staff_record_link_state checks no permission (ME-2b)',
  'commercial-read-model.ts': 'open: the walk calls no commercial read (ME-2b)',
  'credit-read-model.ts': 'credit',
  'fulfillment-read-model.ts':
    'open: the walk calls no fulfillment read (ME-2b)',
  'inventory-count-read-model.ts':
    'open: the walk calls no inventory count read (ME-2b)',
  'inventory-valuation-read-model.ts':
    'open: the walk calls no inventory valuation read (ME-2b)',
  'ledger-report-read-model.ts': 'ledgerReports',
  'receiving-read-model.ts': 'open: the walk calls no receiving read (ME-2b)',
};

/** The walk's hits (review finding 5): every one fixed or owned by ME-2b. */
const WALK_HITS: Record<string, Disposition> = {
  'platform.staff_review_choices': 'reviewChoices',
  'platform.time_my_open_entries': 'ownOpenEntries',
  'platform.staff_record_link_state':
    'open: checks no permission; a permission defect, not a company one (ME-2b)',
  'platform.time_entries_for_record':
    "open: trusts the caller's permission id; a permission defect, the company is checked (ME-2b)",
  'platform.work_log_for_record':
    "open: trusts the caller's permission id; a permission defect, the company is checked (ME-2b)",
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
  if (value.startsWith('open: ')) {
    assert.ok(
      value.includes('(ME-2b)'),
      `company walk: ${where} is open but names no owner (${value})`,
    );
    return;
  }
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
  const migrations = readdirSync('db/migrations')
    .map((name) => read(join('db/migrations', name)))
    .join('\n');
  for (const definer of Object.keys(WALK_HITS))
    assert.ok(
      migrations.includes(`FUNCTION ${definer}(`),
      `company walk: the walk hit ${definer} is not a definer`,
    );
  for (const [where, map] of Object.entries({
    RUNTIME_MEMBERS,
    QUERY_GATEWAY_METHODS,
    QUERY_TYPES,
    AGENT_TOOLS,
    READ_MODELS,
    WALK_HITS,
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
        new Set(entry.kills.map((kill) => `${kill.file}::${kill.name}`)),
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
        proof.cases.some((name) => kills.has(name)),
        `company walk: ${control} kills none of ${surface}'s company cases`,
      );
    }
    for (const name of proof.cases)
      assert.ok(
        proof.tests.some((file) => name.startsWith(`${file}::`)),
        `company walk: ${surface} names a case outside its tests (${name})`,
      );
    for (const file of proof.tests) read(file);
  }
});
