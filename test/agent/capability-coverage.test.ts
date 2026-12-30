/**
 * AI-RELY-1 slice 1, gate (c): every registered-capability operation of the
 * checked-in release is one the assistant can plan. A capability step reads
 * its child collections through `capabilityChildren`, which throws for an
 * operation it does not list (AI-REVIEW R4), so an operation the table lacks
 * would fail only when a person asks for it. This fails first, naming it.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { firstPartyImmediateEdits } from '../../packages/domain/src/app/immediate-edits.js';
import { capabilityChildren } from '../../packages/domain/src/app/capability-children.js';
import {
  effectKind,
  localName,
  pinnedCatalog,
} from '../../packages/operations-agent/src/catalog.js';

import { operationRisk } from '../../packages/operations-agent/src/risk.js';
import { parsePinnedOperationCatalog } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { compiledAppView } from './compiled-view.js';

test('(c) every capability operation of the release can be planned', () => {
  const catalog = pinnedCatalog(compiledAppView());
  const capabilities = catalog.operations.filter(
    (operation) => effectKind(operation) === 'registeredCapabilityEffect',
  );
  assert.ok(capabilities.length > 0, 'the release declares capabilities');
  const queries = new Set(catalog.queries.map((q) => localName(q.queryId)));
  const unplannable: string[] = [];
  const unreadable: string[] = [];
  for (const operation of capabilities) {
    const name = localName(operation.operationId);
    let reads;
    try {
      reads = capabilityChildren(name);
    } catch {
      unplannable.push(name);
      continue;
    }
    for (const read of reads)
      if (!queries.has(read.query)) unreadable.push(`${name} -> ${read.query}`);
  }
  assert.deepEqual(unplannable, [], 'capabilities the planner cannot plan');
  assert.deepEqual(unreadable, [], 'child reads the release does not offer');
});

/** What the assistant of the application as it ships changes without a yes. */
test('the compiled catalog auto-run snapshot covers every O0 update field', () => {
  const first = firstPartyImmediateEdits();
  const view = compiledAppView();
  const catalog = pinnedCatalog(view);
  const eligible: string[] = [];
  for (const operation of parsePinnedOperationCatalog(
    view.projections.operation.payload,
  )) {
    if (
      operation.tier !== 'o0' ||
      operation.effect.kind !== 'updateRecordEffect'
    )
      continue;
    const contract = operation.inputContract!;
    const fields = new Set([
      ...contract.writableFieldIds,
      ...contract.fields.filter((f) => f.writable).map((f) => f.fieldId),
    ]);
    for (const field of fields) {
      if (
        operationRisk(catalog, operation, [field], first).riskClass ===
        'reversible'
      )
        eligible.push(`${operation.operationId} -> ${field}`);
    }
  }
  assert.deepEqual(eligible.sort(), [
    'northstar.app:operation.item_update -> northstar.app:field.item_description',
    'northstar.app:operation.item_update -> northstar.app:field.item_name',
    'northstar.app:operation.legal_entity_update -> northstar.app:field.legal_entity_name',
    'northstar.app:operation.location_update -> northstar.app:field.location_name',
    'northstar.app:operation.party_update -> northstar.app:field.party_contact_summary',
    'northstar.app:operation.party_update -> northstar.app:field.party_name',
    'northstar.app:operation.party_update -> northstar.app:field.party_payment_terms',
    'northstar.app:operation.stock_count_line_update -> northstar.app:field.stock_count_line_counted_quantity',
    'northstar.app:operation.tax_code_update -> northstar.app:field.tax_code_name',
  ]);
});
