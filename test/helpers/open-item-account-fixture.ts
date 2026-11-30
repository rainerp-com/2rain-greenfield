import {
  openItemAuthored,
  ACCOUNT,
  query,
  NS,
  NOTE,
  RECEIPT,
  note,
  receipt,
  type Authored,
} from './open-item-fixture.js';
export const balanceSurface = NS + ':surface.custom_account_list';
export function accountFixture() {
  const fixture = openItemAuthored({
    extraPatches: [
      {
        kind: 'addField',
        entity: NOTE,
        field: { label: 'Due date', type: 'date' },
      },
    ],
  });
  const def = fixture.authored;
  const charge = def.openItems.find((i: Authored) => i.entityId === NOTE);
  charge.documentDateFieldId = note('document_date');
  charge.dueDateFieldId = def.fields.find(
    (f: Authored) => f.entity.targetId === NOTE && f.label === 'Due date',
  ).fieldId;
  def.openItems.find(
    (i: Authored) => i.entityId === RECEIPT,
  ).documentDateFieldId = receipt('document_date');
  const surface = def.surfaces.find(
    (s: Authored) => s.surfaceId === balanceSurface,
  );
  surface.label = 'All balances';
  surface.openItemAccount = {
    version: 'open-item-account/v1',
    direction: 'receivable',
    counterpartyEntityId: ACCOUNT,
    titleFieldId: NS + ':field.custom_account_name',
    partyQueryId: query('account_list'),
    sourceQueryIds: ['fee_note_list', 'receipt_list', 'credit_note_list'].map(
      query,
    ),
  };
  return fixture;
}
