/**
 * BUILT-IN-OUT-1: the two censuses a person reviews, of the application as it
 * SHIPS, with every engine part that fits on the company page (BOOKS-PARTS-1). The same questions about the frozen design of before the built-in
 * orders went are in `reversibility-census` and `g2-module-conformance`.
 */
// The same layout as the books fixture. One engine action needs another page.
import '../helpers/use-books-design.js';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { readUnboundPermissionAcknowledgementFor } from '../../apps/web/scripts/unbound-permission-acknowledgement.js';
import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import { parseReversibilityDeclaration } from '../../packages/canonical-model/src/reversibility.js';
import { validateUnboundPermissionAcknowledgement } from '../../packages/compiler/src/conformance.js';
import { ADOPTED_COMPILER_SEMANTIC_PROFILE_VERSION } from '../../packages/compiler/src/index.js';
import {
  deriveReversibility,
  type ReversibilitySource,
} from '../../packages/compiler/src/reversibility.js';
import { compiledAppView, compileHeadAt } from '../agent/compiled-view.js';

const NS = 'northstar.app';
const AUTHORED = 'apps/web/release/app.authored.json';
const local = (id: string) => id.split(/[.:]/u).pop()!;
const shipped = normalizeApplicationPackage(
  JSON.parse(readFileSync(AUTHORED, 'utf8')),
);
const counted = (keys: readonly string[]) => {
  const count: Record<string, number> = {};
  for (const key of keys) count[key] = (count[key] ?? 0) + 1;
  return count;
};

test('census: every right the shipped application gives, and the check that binds it', () => {
  const acknowledgement = readUnboundPermissionAcknowledgementFor(
    AUTHORED,
    `${NS}:package.application`,
  );
  // The release compiles under exactly this list; what it lacks, or has too
  // much, is named.
  compileHeadAt(ADOPTED_COMPILER_SEMANTIC_PROFILE_VERSION);
  assert.deepEqual(acknowledgement.entries, [], 'a right that nothing binds');
  const declared = shipped.permissions;
  const ids = new Set<string>(declared.map((one) => one.permissionId));
  const bindings = (acknowledgement.evaluatorBindings ?? []).filter(
    (one) =>
      one.availability !== 'compatibleExtension' || ids.has(one.permissionId),
  );
  const told = (id: string, action: string, resource: string) =>
    `${id} ${action} ${resource}`;
  assert.deepEqual(
    bindings
      .map((one) => told(one.permissionId, one.action, one.resource))
      .sort(),
    declared
      .map((one) => told(one.permissionId, one.action, one.resource.targetId))
      .sort(),
  );
  // What a role can be given, by record type. Another number is another right
  // for somebody: read which one before it is written here.
  assert.deepEqual(
    counted(declared.map((one) => local(one.resource.targetId))),
    {
      bookkeeping_draft: 8,
      bookkeeping_draft_line: 5,
      inventory_movement: 1,
      inventory_period_lock: 3,
      inventory_transaction: 6,
      inventory_transaction_line: 5,
      item: 5,
      item_alias: 5,
      // BATCH-299: six more, one for each act of currencies.
      legal_entity: 28,
      location: 5,
      party: 5,
      party_address: 5,
      party_role: 5,
      posted_stock_balance: 1,
      price_list: 5,
      price_list_assignment: 5,
      price_list_entry: 5,
      reservation: 7,
      reservation_balance: 1,
      stock_count: 10,
      stock_count_line: 5,
      tax_code: 5,
    },
  );
  // Without one binding of the list the right is refused by its own name.
  const missing = `${NS}:permission.party_create`;
  const refused = validateUnboundPermissionAcknowledgement(shipped, {
    ...acknowledgement,
    evaluatorBindings: acknowledgement.evaluatorBindings!.filter(
      (one) => one.permissionId !== missing,
    ),
  });
  assert.equal(refused.length, 1, JSON.stringify(refused));
  assert.ok(JSON.stringify(refused).includes(missing));
});

test('census: what the shipped application lets act at once, by the derivation alone', () => {
  const view = compiledAppView();
  const agent = view.projections.agent.payload as {
    confirmationRequiredFor?: string[];
    reversibility?: unknown;
  };
  const declaration = deriveReversibility(
    (
      view.projections.operation.payload as unknown as {
        operations: Parameters<typeof deriveReversibility>[0];
      }
    ).operations,
    shipped as unknown as ReversibilitySource,
    new Set(agent.confirmationRequiredFor ?? []),
  );
  assert.deepEqual(parseReversibilityDeclaration(declaration), declaration);
  // RULE-ACCOUNT-1: the company page in books-design has no room for
  // Which account. Its action is still a capability with financial effects,
  // but nothing on this design offers it to the assistant.
  const accountName = `${NS}:operation.bookkeeping_account_name`;
  assert.deepEqual(
    declaration.operations.filter((one) => one.operationId === accountName),
    [
      {
        operationId: accountName,
        basis: 'derived',
        because: [
          'capabilityUndeclared',
          'movesStockOrMoney',
          'confirmationRequired',
        ],
        inverse: 'none',
        reach: 'outward',
        undo: 'none',
      },
    ],
  );
  assert.deepEqual(
    agent.reversibility,
    {
      ...declaration,
      operations: declaration.operations.filter(
        (one) => one.operationId !== accountName,
      ),
    },
    'the release does not carry what is derived from it',
  );
  assert.deepEqual(
    counted(
      declaration.operations.map(({ undo, reach }) => `${undo}/${reach}`),
    ),
    {
      'exact/internal': 21,
      'exact/record': 37,
      // BATCH-299: six currency actions. RULE-ACCOUNT-1 adds the account name.
      'none/outward': 39,
      'residue/record': 18,
    },
  );
  // A capability declares nothing yet, so it is the worst case.
  for (const operation of declaration.operations)
    if (operation.because.includes('capabilityUndeclared'))
      assert.equal(`${operation.undo}/${operation.reach}`, 'none/outward');
  const act = Object.fromEntries(
    declaration.operations
      .filter(({ undo, reach }) => undo === 'exact' && reach === 'record')
      .map(({ operationId, fields }) => [
        local(operationId),
        (fields ?? [])
          .filter(({ undo, reach }) => undo === 'exact' && reach === 'record')
          .map(({ fieldId }) => local(fieldId))
          .sort(),
      ])
      .filter(([, fields]) => fields!.length > 0),
  );
  // Every field by its name: what the derivation ALONE would allow. On these
  // types the assistant changes nine of them without a yes, and those are held
  // by name in `test/agent/capability-coverage.test.ts`; for the others, such
  // as a credit limit or a standard cost, it asks.
  assert.deepEqual(act, {
    bookkeeping_draft_line_update: [
      'bookkeeping_draft_line_account_code',
      'bookkeeping_draft_line_amount',
      'bookkeeping_draft_line_number',
      'bookkeeping_draft_line_side',
    ],
    bookkeeping_draft_update: [
      'bookkeeping_draft_currency',
      'bookkeeping_draft_date',
      'bookkeeping_draft_kind',
      'bookkeeping_draft_memo',
      'bookkeeping_draft_reverse_on',
    ],
    inventory_transaction_line_update: [
      'inventory_transaction_line_from_location_id',
      'inventory_transaction_line_item_id',
      'inventory_transaction_line_line_number',
      'inventory_transaction_line_quantity',
      'inventory_transaction_line_to_location_id',
      'inventory_transaction_line_tracking_number',
      'inventory_transaction_line_unit_id',
    ],
    inventory_transaction_update: [
      'inventory_transaction_actor_id',
      'inventory_transaction_effective_at',
      'inventory_transaction_reason_code',
      'inventory_transaction_reason_narrative',
      'inventory_transaction_recorded_at',
      'inventory_transaction_source_id',
      'inventory_transaction_source_type',
      'inventory_transaction_type',
    ],
    item_alias_update: ['item_alias_kind', 'item_alias_value'],
    item_update: [
      'item_description',
      'item_inventory_policy',
      'item_lead_time_days',
      'item_name',
      'item_preferred_location_id',
      'item_preferred_supplier_id',
      'item_reorder_point',
      'item_reorder_rule',
      'item_reorder_up_to',
      'item_standard_cost_cad',
      'item_standard_cost_eur',
      'item_standard_cost_usd',
      'item_tracking',
    ],
    legal_entity_update: [
      'legal_entity_code',
      'legal_entity_name',
      'legal_entity_status',
    ],
    location_update: [
      'location_code',
      'location_name',
      'location_status',
      'location_status_changed_at',
      'location_status_reason',
      'location_type',
    ],
    party_address_update: [
      'party_address_city',
      'party_address_country',
      'party_address_label',
      'party_address_postal_code',
      'party_address_recipient',
      'party_address_region',
      'party_address_street',
    ],
    party_update: [
      'party_contact_summary',
      'party_credit_limit',
      'party_default_salesperson_party_id',
      'party_default_ship_to_address_id',
      'party_default_tax_code_id',
      'party_name',
      'party_payment_terms',
    ],
    price_list_update: ['price_list_name'],
    reservation_update: [
      'reservation_held_for_line',
      'reservation_held_for_record',
      'reservation_item_id',
      'reservation_location_id',
      'reservation_number',
      'reservation_quantity',
      'reservation_reason',
      'reservation_tracking_number',
      'reservation_unit_id',
    ],
    stock_count_line_update: [
      'stock_count_line_counted_quantity',
      'stock_count_line_expected_quantity',
      'stock_count_line_item_id',
      'stock_count_line_line_number',
      'stock_count_line_physical_quantity',
      'stock_count_line_reversal_of_movement_id',
      'stock_count_line_tracking_number',
      'stock_count_line_unit_id',
      'stock_count_line_variance_quantity',
    ],
    stock_count_update: [
      'stock_count_actor_id',
      'stock_count_count_type',
      'stock_count_counted_at',
      'stock_count_counting_mode',
      'stock_count_location_id',
      'stock_count_reason_code',
      'stock_count_reason_narrative',
      'stock_count_recorded_at',
    ],
    tax_code_update: ['tax_code_code', 'tax_code_name'],
  });
});
