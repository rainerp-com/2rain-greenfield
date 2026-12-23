/**
 * G16-LINKED-READS-S2: a line's stored value reads a number of its own
 * header, one hop through the line table's parent link, and is re-derived
 * on every live line when the header changes (MFG C05: quantity required =
 * quantity per x the work order quantity).
 *
 *   header planned        = quantity x 2                (stored, the header's own)
 *   line required         = quantity per x header quantity   (one hop)
 *   line planned required = quantity per x header planned    (one hop, reads H2)
 *
 * Built from the LINE-TOTALS rental fixture's two Customize patches, the
 * values declared through `addDerivedValue`; rental is a test case only,
 * every block is general (rule 17).
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import * as customization from '../../packages/customization/src/index.js';
import {
  CONTRACT,
  contractType,
  h,
  l,
  LINES,
  lineTable,
  PARENT,
  patchedAuthored,
  type Authored,
} from './line-totals-fixture.js';
import { withoutCapabilityMoves } from './without-capability-moves.js';
import { withoutDocumentPosting } from './without-document-posting.js';
import { withoutCommerceReaders } from './without-stated-total.js';

export const QUANTITY = h('quantity');
export const PLANNED = h('planned');
export const COST_RATE = h('cost_rate');
export const QUANTITY_PER = l('quantity_per');
export const REQUIRED = l('required');
export const PLANNED_REQUIRED = l('planned_required');
export { CONTRACT, LINES, PARENT };

const f = (fieldId: string) => ({ kind: 'field', fieldId });
const path = (fieldId: string, relationId = PARENT) => ({
  kind: 'path',
  relationIds: [relationId],
  fieldId,
});
const times = (left: unknown, right: unknown) => ({
  kind: 'arithmetic',
  operator: 'multiply',
  left,
  right,
});
export const derived = (
  entity: string,
  fieldId: string,
  expression: unknown,
) => ({
  kind: 'addDerivedValue',
  schemaVersion: 'v6',
  entity,
  value: { kind: 'derived', fieldId, expression },
});
export const headerPath = path;

/** H2 = f(H1) on the header; two line values that read H1 and H2. */
export const MEMBERS = [
  derived(
    CONTRACT,
    PLANNED,
    times(f(QUANTITY), { kind: 'decimalLiteral', value: '2' }),
  ),
  derived(LINES, REQUIRED, times(f(QUANTITY_PER), path(QUANTITY))),
  derived(LINES, PLANNED_REQUIRED, times(f(QUANTITY_PER), path(PLANNED))),
];

/**
 * Fix round (finding 3): the header's other writer, a move that carries a
 * reviewed argument (the quantity). An approved change never writes a header
 * with lines: its edit holds only in the first state, where no change
 * approval may be declared (unit test, fix round 3).
 */
export const HEADER_WRITERS = [
  {
    kind: 'declareLifecycle',
    entity: CONTRACT,
    initial: 'Draft',
    states: [{ label: 'Draft' }, { label: 'Released' }],
    transitions: [{ label: 'Release', from: 'Draft', to: 'Released' }],
  },
  {
    kind: 'requireApproval',
    entity: CONTRACT,
    action: 'Release',
    argumentFields: [QUANTITY],
    requesterMayDecide: true,
  },
];

let cached: Authored | undefined;
/** The two patches with the extra header and line numbers, no values yet. */
export function linkedReadsPatched(): Authored {
  if (!cached) {
    patchedAuthored();
    const base = withoutCapabilityMoves(
      withoutCommerceReaders(
        withoutDocumentPosting(
          JSON.parse(
            readFileSync(resolve('apps/web/release/app.authored.json'), 'utf8'),
          ) as Record<string, unknown>,
        ),
      ),
    );
    const result = customization.applyCustomizationPatches(
      base,
      [
        {
          ...contractType,
          fields: [
            ...contractType.fields,
            { label: 'Quantity', type: 'decimal', scale: 2 },
            { label: 'Planned', type: 'decimal', scale: 2 },
            {
              label: 'Cost rate',
              type: 'money',
              currency: { kind: 'stored', fieldLabel: 'Currency' },
            },
          ],
        },
        {
          ...lineTable,
          fields: [
            ...lineTable.fields,
            { label: 'Quantity per', type: 'decimal', scale: 2 },
            { label: 'Required', type: 'decimal', scale: 2 },
            { label: 'Planned required', type: 'decimal', scale: 2 },
          ],
        },
      ].map((patch) => customization.CustomizationPatchSchema.parse(patch)),
    );
    assert.ok(result.status === 'applied', JSON.stringify(result));
    cached = result.authored as Authored;
  }
  return structuredClone(cached);
}

/** Apply members on the patched base; the outcome, applied or refused. */
export function applyMembers(
  members: readonly unknown[],
  authored: Authored = linkedReadsPatched(),
) {
  return customization.applyCustomizationPatches(
    authored,
    members.map((member) =>
      customization.CustomizationPatchSchema.parse(member),
    ),
  );
}

/** The fixture: the header's planned value and the two header reads. */
export function linkedReadsAuthored(
  members: readonly unknown[] = MEMBERS,
): Authored {
  const result = applyMembers(members);
  assert.ok(result.status === 'applied', JSON.stringify(result));
  return result.authored as Authored;
}

/** Fix round (finding 3): the fixture with the header's move and approvals. */
export function linkedReadsWithWriters(): {
  authored: Authored;
  permissionBindings: readonly unknown[];
} {
  const authored = linkedReadsAuthored([...HEADER_WRITERS, ...MEMBERS]);
  return {
    authored,
    permissionBindings: customization.customPermissionBindings(authored),
  };
}

/**
 * Fix round 2 (item 4): the writers' fixture, plus an approval of the
 * header's edits while Released, decided by its requester, on a header whose
 * edit holds in every state. Customize cannot make it: it puts a header's edit
 * in its first state only, where no change approval may be declared. Since
 * GREEN-TAG-1 the compiler refuses it too, with its sentence (unit test,
 * BATCH-262); it is here to be refused.
 */
export function linkedReadsWithApprovedChanges(): {
  authored: Authored;
  permissionBindings: readonly unknown[];
} {
  const authored = linkedReadsAuthored([
    ...HEADER_WRITERS,
    {
      kind: 'requireApproval',
      entity: CONTRACT,
      changes: true,
      whileIn: ['Released'],
      requesterMayDecide: true,
    },
    ...MEMBERS,
  ]);
  const update = (authored.operations as Record<string, unknown>[]).find(
    (operation) =>
      operation.operationId ===
      `${CONTRACT.replace(':entity.', ':operation.')}_update`,
  );
  assert.ok(update?.precondition, 'the header edit has no state precondition');
  delete update.precondition;
  return {
    authored,
    permissionBindings: customization.customPermissionBindings(authored),
  };
}
