/**
 * BUILT-IN-OUT-1: the application ships no sales order, purchase order,
 * shipment, receipt, invoice, bill, payment or credit of its own. A company
 * makes them from blocks, or takes a ready-made set made of the same blocks.
 * This test keeps them out, and proves that every step of a company works on
 * the application as it ships.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import {
  applyCustomizationPatches,
  CustomizationPatchSchema,
  customPermissionBindings,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import { replayCustomizationPatches } from '../../packages/customization/src/upgrade-replay.js';
import { workflowStartWords } from '../../packages/customization/src/workflow-start-words.js';
import {
  givesOldStart,
  workflowTriggerDrafterLines,
} from '../../packages/canonical-model/src/workflow-trigger-events.js';
import { workflowAuthoringRules } from '../../packages/postgres-provider/src/workflow-compile.js';
import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';
import { readUnboundPermissionAcknowledgementFor } from '../../apps/web/scripts/unbound-permission-acknowledgement.js';
import { frozenDesignUsers } from '../helpers/frozen-design-users.js';
import { compileRental } from '../helpers/line-totals-fixture.js';
import { tryStepsOn } from '../helpers/three-in-one-setup.js';

type Row = Record<string, unknown>;
const shipped = JSON.parse(
  readFileSync('apps/web/release/app.authored.json', 'utf8'),
) as Row;

/** What the application ships: shared lists, stock and the books. */
const SHIPPED_RECORDS = [
  'bookkeeping_draft',
  'bookkeeping_draft_line',
  'inventory_movement',
  'inventory_period_lock',
  'inventory_transaction',
  'inventory_transaction_line',
  'item',
  'item_alias',
  'legal_entity',
  'location',
  'party',
  'party_address',
  'party_role',
  'posted_stock_balance',
  'price_list',
  'price_list_assignment',
  'price_list_entry',
  'reservation',
  'reservation_balance',
  'stock_count',
  'stock_count_line',
  'tax_code',
];

test('BUILT-IN-OUT-1: the application ships no order, slip, invoice, bill or payment', () => {
  const records = (shipped.entities as Row[]).map((one) =>
    String(one.entityId).replace('northstar.app:entity.', ''),
  );
  // This list MAY ONLY BECOME SHORTER: a new record type is made of blocks.
  assert.deepEqual(records.sort(), SHIPPED_RECORDS);
  assert.doesNotMatch(
    JSON.stringify(shipped),
    /northstar\.app:(?!metric)[a-z_]+\.(?:sales_order|purchase_order|shipment|goods_receipt|customer_(?:invoice|payment|credit)|vendor_)/u,
  );
});

test('BUILT-IN-OUT-1: every step of a company works on the application as it ships, and it compiles', () => {
  const { authored, failed } = tryStepsOn(shipped);
  assert.deepEqual(failed, []);
  const compiled = compileRental(
    authored as never,
    customPermissionBindings(authored),
  );
  assert.equal(
    compiled.status,
    'compiled',
    compiled.status === 'compiled' ? '' : JSON.stringify(compiled.diagnostics),
  );
});

test('BUILT-IN-OUT-1: lines are priced from the price lists of the catalog', () => {
  const tried = applyCustomizationPatches(
    shipped,
    [
      CustomizationPatchSchema.parse({
        kind: 'addRecordType',
        label: 'Priced sheets',
        companyOwnership: 'entityOwned',
        fields: [{ label: 'Name', type: 'text', required: true }],
        pricedLines: { label: 'Entries', quantityLabel: 'Count' },
      }),
    ],
    undefined,
    true,
  );
  assert.equal(tried.status, 'applied', JSON.stringify(tried));
});

test('BUILT-IN-OUT-1: every right the shipped application declares is bound by its exact action, id and resource', () => {
  type Right = { action: string; permissionId: string };
  const declared = shipped.permissions as (Right & {
    resource: { targetId: string };
  })[];
  const ids = new Set(declared.map(({ permissionId }) => permissionId));
  const { entries, evaluatorBindings } =
    readUnboundPermissionAcknowledgementFor(
      'apps/web/release/app.authored.json',
      'northstar.app:package.application',
    );
  assert.deepEqual(entries, []);
  const told = (one: Right, resource: string) =>
    `${one.permissionId} ${one.action} ${resource}`;
  assert.deepEqual(
    evaluatorBindings!
      .filter(
        (one) =>
          one.availability !== 'compatibleExtension' ||
          ids.has(one.permissionId),
      )
      .map((one) => told(one, one.resource))
      .sort(),
    declared.map((one) => told(one, one.resource.targetId)).sort(),
    'a binding differs from the right the application declares',
  );
});

test('BUILT-IN-OUT-1: a workflow cannot start on a goods receipt the application does not have', () => {
  const starting = (trigger: unknown, workflowId = 'after-receipt') =>
    CustomizationPatchSchema.parse({
      kind: 'saveWorkflow',
      workflow: {
        schemaVersion: 'v6',
        workflowId,
        trigger,
        bodyDigest: 'a'.repeat(64),
        grants: { queries: [], operations: [] },
      },
    });
  const apply = (changes: CustomizationPatch[], recorded = false) =>
    applyCustomizationPatches(
      shipped,
      changes,
      undefined,
      true,
      undefined,
      undefined,
      undefined,
      recorded,
    );
  const old = starting('goodsReceiptPosted');
  const own = starting(
    {
      kind: 'recordCreated',
      triggerVersion: 'v1',
      recordTypeId: 'northstar.app:entity.item',
    },
    'after-item',
  );
  const refused = apply([old]);
  assert.equal(refused.status, 'refused', 'it is accepted and never starts');
  assert.match(
    JSON.stringify(refused),
    /Start it on one of your own record types/u,
  );
  assert.equal(apply([own]).status, 'applied');
  // A company that has one keeps it, idle: its history is read again, its next
  // change is saved, and it moves to the new version.
  assert.equal(apply([old], true).status, 'applied');
  assert.equal(apply([old, own]).status, 'applied');
  assert.equal(replayCustomizationPatches(shipped, [old]).status, 'applied');
  assert.match(
    workflowStartWords('goodsReceiptPosted', shipped),
    /^Nothing here starts it/u,
  );
  // The assistant is not told of it either, in the events or in the rules.
  assert.equal(givesOldStart(shipped), false);
  const told = [
    ...workflowTriggerDrafterLines([]),
    ...workflowAuthoringRules(),
  ];
  assert.doesNotMatch(told.join('\n'), /goodsReceiptPosted|ReceiptEvent/u);
});

test('BUILT-IN-OUT-1: the prices of the catalog do not take Undo from a rename', () => {
  // A price follows from a customer's currency, never from their name.
  const { application } = readCompiledRelease(
    'apps/web/release/app.compiled',
  ) as unknown as {
    application: { artifacts: { canonicalBytesBase64: string }[] };
  };
  const undo = application.artifacts
    .map(
      ({ canonicalBytesBase64 }) =>
        JSON.parse(Buffer.from(canonicalBytesBase64, 'base64').toString()) as {
          reversibility?: {
            operations: { fields?: { fieldId: string; because: string[] }[] }[];
          };
        },
    )
    .flatMap(({ reversibility }) => reversibility?.operations ?? [])
    .flatMap(({ fields }) => fields ?? []);
  const because = (field: string) =>
    undo.find(({ fieldId }) => fieldId === 'northstar.app:field.' + field)
      ?.because;
  for (const name of ['party_name', 'party_contact_summary', 'item_name'])
    assert.deepEqual(because(name), [], name + ' asks before it is changed');
  assert.deepEqual(because('party_default_currency'), ['readByConsumer']);
});

/** Tests, by themselves or through a helper or a server they start, of posting
 * code that still recognises the old records. */
const STILL_ON_THE_OLD_DESIGN = 'test/architecture/frozen-design-users.json';
/** The first full run found these six, which reached it only through a helper.
 * They MAY ONLY LOSE LINES too, and join the file with the next batch. */
const FOUND_BY_THE_FULL_RUN = [
  'test/postgres/customization-world.test.ts',
  'test/postgres/inventory-reconciliation.test.ts',
  'test/postgres/pause-rent-readings.test.ts',
  'test/postgres/pool-of-one.test.ts',
  'test/postgres/rent-stops-readings.test.ts',
  'test/postgres/stock-tracking-upgrade.test.ts',
];

test('BUILT-IN-OUT-1: fewer and fewer tests need the frozen design', () => {
  const listed = JSON.parse(readFileSync(STILL_ON_THE_OLD_DESIGN, 'utf8')) as {
    readonly tests: readonly string[];
  };
  const told = { tests: [...listed.tests, ...FOUND_BY_THE_FULL_RUN] };
  const found = frozenDesignUsers();
  // MAY ONLY LOSE LINES: a new test runs on the application as it ships.
  assert.deepEqual(
    found.filter((file) => !told.tests.includes(file)),
    [],
    `${STILL_ON_THE_OLD_DESIGN} may only lose lines: make this test run on a company's own records`,
  );
  assert.deepEqual(
    told.tests.filter((file) => !found.includes(file)),
    [],
    `take these lines out of ${STILL_ON_THE_OLD_DESIGN}: they no longer need the frozen design`,
  );
  assert.deepEqual(listed.tests, [...new Set(listed.tests)].sort());
  assert.equal(new Set(told.tests).size, told.tests.length);
});

test('BUILT-IN-OUT-1: a test is found through its helpers and the servers it starts', () => {
  // Not written out, or this very test would be found.
  const design = ['use', 'orders', 'design.js'].join('-');
  const files: Record<string, string> = {
    'test/helpers/a-suite.ts': `import './${design}';`,
    'test/helpers/a-server.ts': "import * as suite from './a-suite.js';",
    'test/helpers/a-later.ts': "await import('./a-suite.js');",
    'test/unit/by-itself.test.ts': `import { x } from '../helpers/${design}';`,
    'test/unit/by-helper.test.ts': "export * from '../helpers/a-suite.js';",
    'test/unit/by-later.test.ts': "import '../helpers/a-later.js';",
    'apps/web/test/browser/by-server.spec.ts':
      "spawn('node', [\n  'test/helpers/a-server.ts',\n]);",
    'test/unit/by-type.test.ts':
      "import type { x } from '../helpers/a-suite.js';",
    'test/unit/by-word.test.ts': '// see use-orders-design\nconst x = 1;',
  };
  assert.deepEqual(
    frozenDesignUsers(
      (file) => files[file] ?? null,
      Object.keys(files).filter((file) => /\.(?:test|spec)\.ts$/u.test(file)),
    ),
    [
      'apps/web/test/browser/by-server.spec.ts',
      'test/unit/by-helper.test.ts',
      'test/unit/by-itself.test.ts',
      'test/unit/by-later.test.ts',
    ],
  );
});
