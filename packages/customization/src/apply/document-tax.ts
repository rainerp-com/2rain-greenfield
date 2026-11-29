/**
 * Customize patch application, document-tax (APPLY-SPLIT: moved verbatim from
 * apply.ts; apply.ts dispatches each member here).
 */
import type { CURRENCY_MINOR_UNITS_V0 } from '@north-star/canonical-model';
import type { CustomField, SingleCustomizationPatch } from '../patch.js';
import { unsupported } from '../patch.js';
import { addField } from './field.js';
import { type Json, type Outcome, list, refusal, version } from './shared.js';

/** The `unsupported` capability a credit-side tax without its tax point names. */
export const DOCUMENT_TAX_CREDIT_TAX_POINT_CAPABILITY =
  'document tax on a credit without its tax point';

/**
 * TAX-2: declare tax on a document type that carries an issuing role with
 * lines (an open item with lines and a document date). Adds a required "Tax
 * code" text field on the line type, an optional "Tax" total on the document
 * at the item's money scale and currency (the core writes it at issue, so no
 * editor offers it), optionally a "Tax point" date and the line exemption
 * pair, then appends the `documentTaxes` entry naming them. Field IDs are
 * generated from the entity and these fixed labels, as every added field's.
 */
export function declareDocumentTax(
  authored: Json,
  patch: Extract<SingleCustomizationPatch, { kind: 'declareDocumentTax' }>,
  previous: readonly SingleCustomizationPatch[],
): Outcome | null {
  const entityId = patch.entity;
  const entity = list(authored, 'entities').find(
    (candidate) => candidate.entityId === entityId,
  );
  const item = ((authored.openItems ?? []) as Json[]).find(
    (candidate) => candidate.entityId === entityId,
  );
  const lines = item?.lines as Json | undefined;
  const relation =
    lines &&
    list(authored, 'relations').find(
      (candidate) => candidate.relationId === lines.relationId,
    );
  if (!entity || !item || !lines || !relation)
    return unsupported(
      'document tax on a document type without an issuing role with lines',
      `${String(entity?.label ?? entityId)} is not an issued document with lines; tax is declared on one.`,
    );
  const label = String(entity.label);
  if (
    ((authored.documentTaxes ?? []) as Json[]).some(
      (declared) => declared.entityId === entityId,
    )
  )
    return refusal(
      'CUSTOMIZE_DUPLICATE_LABEL',
      `${label} already declares tax.`,
    );
  if (item.documentDateFieldId === undefined)
    return unsupported(
      'document tax without a document date',
      `${label} declares no document date, which the tax point falls back to.`,
    );
  if (item.side === 'credit' && patch.taxPoint !== true)
    return unsupported(
      DOCUMENT_TAX_CREDIT_TAX_POINT_CAPABILITY,
      `${label} is a credit: set taxPoint so it carries the original document's date and reverses at the rate the original bore.`,
    );
  const lineEntityId = String((relation.sourceEntity as Json).targetId);
  const total = list(authored, 'fields').find(
    (field) => field.fieldId === item.totalFieldId,
  );
  const totalType = total?.fieldType as Json | undefined;
  if (!total || totalType?.kind !== 'exactDecimalFieldType')
    return unsupported(
      'document tax on a document without an exact total',
      `${label}'s total is not an exact amount, so its tax total has no scale to follow.`,
    );
  // The tax total follows the item's total: its currency when it is money,
  // else its scale.
  const amount = (
    ((entity.reportSource as Json | undefined)?.amounts ?? []) as Json[]
  ).find((candidate) => candidate.fieldId === item.totalFieldId);
  const currency = amount?.currency as Json | undefined;
  const taxTotal: CustomField =
    currency?.kind === 'fixed'
      ? {
          label: 'Tax',
          type: 'money',
          currency: {
            kind: 'fixed',
            code: currency.currencyCode as keyof typeof CURRENCY_MINOR_UNITS_V0,
          },
        }
      : currency?.kind === 'stored' && currency.via === undefined
        ? {
            label: 'Tax',
            type: 'money',
            currency: { kind: 'stored', fieldId: String(currency.fieldId) },
          }
        : { label: 'Tax', type: 'decimal', scale: Number(totalType.scale) };
  const header: CustomField[] = [
    taxTotal,
    ...(patch.taxPoint === true
      ? [{ label: 'Tax point', type: 'date' } as const]
      : []),
  ];
  const lineFields: CustomField[] = [
    { label: 'Tax code', type: 'text', required: true },
    ...(patch.lineExemptions === true
      ? [
          { label: 'Exemption reason', type: 'text' } as const,
          { label: 'Exempt components', type: 'text' } as const,
        ]
      : []),
  ];
  const added = (target: string, field: CustomField) => {
    const outcome = addField(
      authored,
      { kind: 'addField', entity: target, field },
      previous,
    );
    if (outcome) return outcome;
    return list(authored, 'fields').find(
      (candidate) =>
        (candidate.entity as Json).targetId === target &&
        candidate.label === field.label,
    )!;
  };
  const headerIds: string[] = [];
  for (const field of header) {
    const result = added(entityId, field);
    if (!('fieldId' in result)) return result as Outcome;
    headerIds.push(String(result.fieldId));
  }
  const taxTotalFieldId = headerIds[0]!;
  const taxTotalField = list(authored, 'fields').find(
    (field) => field.fieldId === taxTotalFieldId,
  )!;
  if ((taxTotalField.fieldType as Json).scale !== totalType.scale)
    return unsupported(
      'document tax on a document whose total scale differs from its currency',
      `${label}'s total is not at its currency's scale, so its tax total cannot follow it.`,
    );
  const lineDefinitions: Json[] = [];
  for (const field of lineFields) {
    const result = added(lineEntityId, field);
    if (!('fieldId' in result)) return result as Outcome;
    lineDefinitions.push(result);
  }
  for (const surface of list(authored, 'surfaces')) {
    // The core writes the tax total at issue: it is nobody's input.
    const editor = surface.documentEditor as Json | undefined;
    if (editor && editor.parentRelationId === relation.relationId) {
      for (const key of ['headerFields', 'createValues'])
        if (Array.isArray(editor[key]))
          editor[key] = (editor[key] as Json[]).filter(
            (entry) => entry.fieldId !== taxTotalFieldId,
          );
    }
    // LINE-ROWS-1: addField puts each line field in the header's editor and
    // the record page's line table itself.
  }
  const [taxCode, reason, exempt] = lineDefinitions.map((field) =>
    String(field.fieldId),
  );
  authored.documentTaxes = [
    ...((authored.documentTaxes ?? []) as Json[]),
    {
      schemaVersion: version,
      entityId,
      lineTaxCodeFieldId: taxCode!,
      ...(reason !== undefined && exempt !== undefined
        ? {
            lineExemptionReasonFieldId: reason,
            lineExemptComponentsFieldId: exempt,
          }
        : {}),
      ...(headerIds[1] !== undefined ? { taxPointFieldId: headerIds[1] } : {}),
      taxTotalFieldId,
    },
  ];
  return null;
}
