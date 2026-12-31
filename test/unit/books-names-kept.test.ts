/**
 * REPORT-TWO-1, beside its order: the posted lines tell the job, the customer
 * and the supplier of a line by name, and ask for the list that names them, not
 * for the field. That is enough only while no role can read a list and be kept
 * from what its records are CALLED. Customize refuses exactly that, field by
 * field, for a type made up here and for the parties every company shares. The
 * day it allows it, this is red, and the columns have to ask for the fields.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  booksChain,
  NS,
  supplierTypes,
} from '../helpers/monthly-books-designs.js';

type Row = Readonly<Record<string, unknown>>;
const VOYAGE = `${NS}:entity.custom_voyage`;
const PARTY = `${NS}:entity.party`;
const chain = [
  supplierTypes(),
  {
    kind: 'addRecordType',
    label: 'Voyage',
    companyOwnership: 'entityOwned',
    fields: [
      { label: 'Name', type: 'text', required: true },
      { label: 'Berth', type: 'text' },
    ],
  },
  {
    kind: 'declareJournalCostObject',
    entityId: VOYAGE,
    scope: 'line',
    relationId: `${NS}:relation.custom_journal_voyage`,
    operationId: `${NS}:operation.bookkeeping_draft_post`,
  },
];
const hide = (entity: string, fieldId: string) =>
  booksChain([
    ...chain,
    {
      kind: 'declareRoleReads',
      roleKey: 'mechanic-driver',
      entity,
      hiddenFields: [fieldId],
    },
  ]);
/** The fields a record of the type is called by, as `recordNameSql` reads it. */
function namedBy(entity: string): string[] {
  const made = booksChain(chain);
  assert.ok(made.status === 'applied', JSON.stringify(made));
  const { queries } = made.authored as unknown as { queries: readonly Row[] };
  return queries
    .filter(
      (q) =>
        q.queryType === 'resolve' &&
        (q.sourceEntity as { targetId: string }).targetId === entity,
    )
    .flatMap((q) => q.resolveMatchKeys as readonly Row[])
    .filter((key) => ['advisory', 'identifier'].includes(String(key.authority)))
    .map((key) => (key.field as { targetId: string }).targetId);
}

void test('no role can read a list and be kept from what its records are called', () => {
  for (const entity of [VOYAGE, PARTY]) {
    const fields = namedBy(entity);
    assert.ok(fields.length > 0, `${entity} is called by nothing`);
    for (const fieldId of fields) {
      const made = hide(entity, fieldId);
      assert.equal(made.status, 'refused', `${fieldId} could be hidden`);
    }
  }
  assert.match(
    JSON.stringify(hide(VOYAGE, `${NS}:field.custom_voyage_name`)),
    /cannot be hidden from .* would still show it/u,
  );
  // Another field of the same type can be: the refusal is about the name.
  assert.equal(
    hide(VOYAGE, `${NS}:field.custom_voyage_berth`).status,
    'applied',
  );
});
