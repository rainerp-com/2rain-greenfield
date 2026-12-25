import { LEDGER_GENERAL_LEDGER_CAPABILITY } from '../../../canonical-model/src/ledger-document-posting.js';
import { fieldDefinition } from '../../../canonical-model/src/record-field.js';
import type { SingleCustomizationPatch } from '../patch.js';
// Not from editor.js or field-definition.js: they read patch.ts, which reads
// this kind's schema while it is made.
import {
  type Json,
  type Outcome,
  TENANT_LOCAL_PREFIX,
  list,
  localOf,
  namespaceOf,
  nextOrder,
  refusal,
  version,
} from './shared.js';

const idOf = (reference: unknown) =>
  String((reference as Json | undefined)?.targetId);

/** The journals posted by hand whose lines name no tax yet. */
export function journalsWithoutTax(
  definition: Readonly<Record<string, unknown>>,
): readonly { readonly entityId: string; readonly label: string }[] {
  const rows = (key: string) => (definition[key] ?? []) as readonly Json[];
  return rows('operations').flatMap((operation) => {
    const binding = operation.documentPosting as Json | undefined;
    if (
      operation.lifecycle === 'retired' ||
      binding?.engine !== LEDGER_GENERAL_LEDGER_CAPABILITY ||
      binding.handTax !== undefined
    )
      return [];
    const entityId = String((binding.header as Json).entity);
    const entity = rows('entities').find((e) => e.entityId === entityId);
    return entity && entity.lifecycle !== 'retired'
      ? [{ entityId, label: String(entity.label) }]
      : [];
  });
}

/**
 * SALES-TAX-T7A: two optional fields on the lines of the journal a person
 * posts by hand, and the binding that lets the books read them: which tax the
 * line is about, and whether it was claimed back or is a payment. The books
 * ask for both on an account that is chosen for a tax, and nowhere else.
 */
export function applyJournalTax(
  authored: Json,
  { entity }: Extract<SingleCustomizationPatch, { kind: 'declareJournalTax' }>,
): Outcome | null {
  if (!journalsWithoutTax(authored).some((one) => one.entityId === entity))
    return refusal(
      'CUSTOMIZE_JOURNAL_TAX_INVALID',
      `Choose a journal that is posted by hand and does not name the tax of its lines yet (${entity}).`,
    );
  const binding = list(authored, 'operations').find(
    (o) =>
      o.lifecycle !== 'retired' &&
      ((o.documentPosting as Json | undefined)?.header as Json | undefined)
        ?.entity === entity,
  )!.documentPosting as Json;
  const relationId = String((binding.lines as Json).relation);
  const line = idOf(
    list(authored, 'relations').find((r) => r.relationId === relationId)!
      .sourceEntity,
  );
  const namespace = namespaceOf(authored);
  const local = localOf(line);
  const fields = list(authored, 'fields');
  const own = fields.filter((f) => idOf(f.entity) === line);
  const add = (name: string, field: Parameters<typeof fieldDefinition>[3]) => {
    const made = fieldDefinition(
      namespace,
      line,
      `${TENANT_LOCAL_PREFIX}${local}_${name}`,
      field,
    ) as Json;
    fields.push(made);
    return made;
  };
  const order = nextOrder(own);
  const optional = { required: false, searchable: false } as const;
  const tax = add('tax', {
    ...optional,
    label: 'Tax',
    type: 'text',
    orderKey: order,
  });
  const use = add('tax_use', {
    ...optional,
    label: 'Tax is',
    type: 'choice',
    options: ['Claimed back', 'Payment'],
    orderKey: order + 10,
  });
  const [claimedBack, payment] = (use.fieldType as Json).options as Json[];
  binding.handTax = {
    taxFieldId: tax.fieldId,
    useFieldId: use.fieldId,
    claimedBackOptionId: claimedBack!.optionId,
    paymentOptionId: payment!.optionId,
  };
  for (const query of list(authored, 'queries')) {
    if (query.tier !== 'q0' || idOf(query.sourceEntity) !== line) continue;
    const selections = query.selections as Json[];
    for (const field of [tax, use])
      selections.push({
        field: {
          kind: 'fieldReference',
          schemaVersion: version,
          targetId: field.fieldId,
        },
        kind: 'querySelection',
        orderKey: nextOrder(selections),
        schemaVersion: version,
        selectionId: `${namespace}:selection.${localOf(String(field.fieldId))}_${localOf(String(query.queryId))}`,
      });
  }
  for (const surface of list(authored, 'surfaces')) {
    const editor = surface.documentEditor as Json | undefined;
    if (editor?.parentRelationId === relationId)
      (editor.lineFields as Json[]).push(
        { fieldId: tax.fieldId, label: tax.label },
        {
          fieldId: use.fieldId,
          label: use.label,
          presentation: {
            kind: 'choice',
            options: [claimedBack!, payment!].map(({ label, optionId }) => ({
              label,
              value: optionId,
            })),
          },
        },
      );
  }
  return null;
}
