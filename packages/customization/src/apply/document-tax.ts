/**
 * Customize patch application, document-tax (APPLY-SPLIT: moved verbatim from
 * apply.ts; apply.ts dispatches each member here).
 */
import type { CURRENCY_MINOR_UNITS_V0 } from '@north-star/canonical-model';
import type {
  CustomField,
  DocumentTaxLineCode,
  SingleCustomizationPatch,
} from '../patch.js';
import { unsupported } from '../patch.js';
import { writesOffIn } from '../../../canonical-model/src/write-off.js';
import { WRITE_OFF_WITHOUT_TAX } from '../open-item-posting.js';
import { addField } from './field.js';
import { type Json, type Outcome, list, refusal, version } from './shared.js';

/** SALES-TAX-T7A: where a supplier's own tax figures are typed. */
export const PRINTED_TAX_LABEL = 'Tax as printed';

/** The `unsupported` capability a credit-side tax without its tax point names. */
export const DOCUMENT_TAX_CREDIT_TAX_POINT_CAPABILITY =
  'document tax on a credit without its tax point';

/**
 * TAX-2: declare tax on a document type that carries an issuing role with
 * lines (an open item with lines and a document date). Adds a "Tax code" text
 * field on the line type, optional so that a live type with bills and drafts
 * takes it (SALES-TAX-T3A: Issue stops at a line without one, by name), an optional "Tax" total on the document
 * at the item's money scale and currency (the core writes it at issue, so no
 * editor offers it), optionally a "Tax point" date and the line exemption
 * pair, then appends the `documentTaxes` entry naming them. Field IDs are
 * generated from the entity and these fixed labels, as every added field's.
 *
 * SALES-TAX-T3A: on a credit whose lines each name the invoice line they take
 * back only the total is added; what it gives back is read from the invoice.
 * `lineCodes` names the tax code of charges and buttons that draft lines of
 * this type already, each by itself.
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
  ) {
    // SALES-TAX-T7A: how far a printed tax may differ is often known later, so
    // it is added or changed by itself, under the same review.
    if (
      patch.printedTax &&
      patch.rules === undefined &&
      patch.taxPoint === undefined &&
      patch.lineExemptions === undefined
    ) {
      const limited = limitPrintedTax(
        authored,
        label,
        item,
        patch.printedTax.limitCents,
        previous,
      );
      return (
        limited ??
        nameLineCodes(authored, label, entityId, patch.lineCodes ?? [])
      );
    }
    // Tax is on: only the codes of what drafts its lines can still be named,
    // and tax rules be turned on (SALES-TAX-T4A).
    if (
      (patch.lineCodes?.length || patch.rules) &&
      patch.taxPoint === undefined &&
      patch.printedTax === undefined &&
      patch.lineExemptions === undefined
    ) {
      if (patch.rules) {
        const refused = declareTaxRules(
          authored,
          patch.rules,
          { entityId, label, item },
          previous,
        );
        if (refused) return refused;
      }
      return nameLineCodes(authored, label, entityId, patch.lineCodes ?? []);
    }
    return refusal(
      'CUSTOMIZE_DUPLICATE_LABEL',
      `${label} already declares tax.`,
    );
  }
  if (writesOffIn(authored, entityId))
    return refusal(
      'CUSTOMIZE_POSTING_CONFLICT',
      `${label}: ${WRITE_OFF_WITHOUT_TAX}`,
    );
  if (item.documentDateFieldId === undefined)
    return unsupported(
      'document tax without a document date',
      `${label} declares no document date, which the tax point falls back to.`,
    );
  const goodsBack = item.returned !== undefined;
  const fromInvoice = item.credits !== undefined || goodsBack;
  if (patch.printedTax && (item.direction !== 'payable' || fromInvoice))
    return unsupported(
      'a printed tax on a document that is not a supplier bill',
      goodsBack
        ? `${label} takes back goods of a bill, so its tax is the bill's own; it takes no printed figure.`
        : `${label} is not a supplier's document; its tax is worked out and never typed.`,
    );
  if (fromInvoice && (patch.taxPoint === true || patch.lineExemptions === true))
    return unsupported(
      'a tax point or exemption on a credit of invoice lines',
      `${label} takes back ${goodsBack ? 'goods of a bill' : 'lines of an invoice'}, so its tax is the ${goodsBack ? "bill's" : "invoice's"} own; it has no tax point or exemption of its own.`,
    );
  if (item.side === 'credit' && !fromInvoice && patch.taxPoint !== true)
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
    ...(patch.printedTax
      ? [{ label: PRINTED_TAX_LABEL, type: 'text' } as const]
      : []),
  ];
  const lineFields: CustomField[] = [
    ...(fromInvoice ? [] : [{ label: 'Tax code', type: 'text' } as const]),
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
      ...(taxCode !== undefined ? { lineTaxCodeFieldId: taxCode } : {}),
      ...(reason !== undefined && exempt !== undefined
        ? {
            lineExemptionReasonFieldId: reason,
            lineExemptComponentsFieldId: exempt,
          }
        : {}),
      ...(patch.taxPoint === true ? { taxPointFieldId: headerIds[1] } : {}),
      taxTotalFieldId,
      ...(patch.printedTax
        ? {
            printedTaxFieldId: headerIds.at(-1)!,
            printedTaxLimitMinor: patch.printedTax.limitCents,
          }
        : {}),
    },
  ];
  if (patch.rules) {
    const refused = declareTaxRules(
      authored,
      patch.rules,
      { entityId, label, item },
      previous,
    );
    if (refused) return refused;
  }
  return nameLineCodes(authored, label, entityId, patch.lineCodes ?? []);
}

function limitPrintedTax(
  authored: Json,
  label: string,
  item: Json,
  limitCents: number,
  previous: readonly SingleCustomizationPatch[],
): Outcome | null {
  const entityId = String(item.entityId);
  const tax = (authored.documentTaxes as Json[]).find(
    (declared) => declared.entityId === entityId,
  )!;
  if (item.direction !== 'payable' || tax.lineTaxCodeFieldId === undefined)
    return unsupported(
      'a printed tax on a document that is not a supplier bill',
      `${label} takes no tax as printed: it is not a supplier's document with tax codes of its own.`,
    );
  if (tax.printedTaxLimitMinor === limitCents)
    return refusal(
      'CUSTOMIZE_DUPLICATE_LABEL',
      `A printed tax on ${label} may differ by ${String(limitCents)} cents already.`,
    );
  if (tax.printedTaxFieldId === undefined) {
    const outcome = addField(
      authored,
      {
        kind: 'addField',
        entity: entityId,
        field: { label: PRINTED_TAX_LABEL, type: 'text' },
      },
      previous,
    );
    if (outcome) return outcome;
    tax.printedTaxFieldId = list(authored, 'fields').find(
      (field) =>
        (field.entity as Json).targetId === entityId &&
        field.label === PRINTED_TAX_LABEL,
    )!.fieldId;
  }
  tax.printedTaxLimitMinor = limitCents;
  return null;
}

/**
 * SALES-TAX-T4A: from now on the company's rules name the code of each line.
 * Adds the three fields they are asked with and names, for each record type
 * the owner chose, the text field that says its place.
 */
function declareTaxRules(
  authored: Json,
  rules: NonNullable<
    Extract<SingleCustomizationPatch, { kind: 'declareDocumentTax' }>['rules']
  >,
  {
    entityId,
    label,
    item,
  }: {
    readonly entityId: string;
    readonly label: string;
    readonly item: Json;
  },
  previous: readonly SingleCustomizationPatch[],
): Outcome | null {
  const declared = ((authored.documentTaxes ?? []) as Json[]).find(
    (tax) => tax.entityId === entityId,
  )!;
  if (declared.rules !== undefined)
    return refusal(
      'CUSTOMIZE_DUPLICATE_LABEL',
      `${label} already works with tax rules.`,
    );
  if (item.direction !== 'receivable' || item.side !== 'debit')
    return unsupported(
      'tax rules on a document that is not an invoice to a customer',
      `${label} is not an invoice to a customer. Tax rules name the code of what you bill.`,
    );
  const typeOf = (id: string) =>
    list(authored, 'entities').find((one) => one.entityId === id);
  const seen = new Set<string>();
  for (const { entity, field } of rules.places) {
    const type = typeOf(entity);
    const found = list(authored, 'fields').find((f) => f.fieldId === field);
    if (
      !type ||
      seen.has(entity) ||
      !found ||
      found.lifecycle === 'retired' ||
      (found.entity as Json).targetId !== entity ||
      (found.fieldType as Json).kind !== 'textFieldType'
    )
      return refusal(
        'CUSTOMIZE_TARGET_NOT_FOUND',
        type
          ? `Choose one text field of ${String(type.label)} that says its place.`
          : 'Choose a record type that is billed for its place.',
      );
    seen.add(entity);
  }
  const lineEntityId = String(
    (
      list(authored, 'relations').find(
        (one) => one.relationId === (item.lines as Json).relationId,
      )!.sourceEntity as Json
    ).targetId,
  );
  const added: string[] = [];
  for (const [entity, fieldLabel] of [
    [lineEntityId, 'Kind of line'],
    [lineEntityId, 'Reason for another tax code'],
    [entityId, 'Place'],
  ] as const) {
    const outcome = addField(
      authored,
      { kind: 'addField', entity, field: { label: fieldLabel, type: 'text' } },
      previous,
    );
    if (outcome) return outcome;
    added.push(
      String(
        list(authored, 'fields').find(
          (one) =>
            (one.entity as Json).targetId === entity &&
            one.label === fieldLabel,
        )!.fieldId,
      ),
    );
  }
  declared.rules = {
    lineKindFieldId: added[0]!,
    lineReasonFieldId: added[1]!,
    placeFieldId: added[2]!,
    ...(rules.places.length && {
      sources: rules.places.map(({ entity, field }) => ({
        entityId: entity,
        fieldId: field,
      })),
    }),
  };
  return null;
}

/**
 * The tax code of each charge or button that already drafts lines of this
 * type. One that names a code of its own is left as it is: this change never
 * replaces an answer somebody gave.
 */
function nameLineCodes(
  authored: Json,
  label: string,
  entityId: string,
  codes: readonly DocumentTaxLineCode[],
): Outcome | null {
  const makers = documentTaxLineMakers(authored, entityId);
  const ruled =
    ((authored.documentTaxes ?? []) as Json[]).find(
      (tax) => tax.entityId === entityId,
    )?.rules !== undefined;
  const seen = new Set<string>();
  for (const { maker, code, kind } of codes) {
    const found = makers.find((one) => one.maker === maker);
    if (!found || seen.has(maker))
      return refusal(
        'CUSTOMIZE_TARGET_NOT_FOUND',
        found
          ? `${found.label} is named twice; name its tax code once.`
          : `${label} has no such charge or button to give a tax code.`,
      );
    if ((code === undefined) === (kind === undefined))
      return refusal(
        'CUSTOMIZE_TARGET_NOT_FOUND',
        `Give ${found.label} either a tax code or a kind of line.`,
      );
    if (kind !== undefined) {
      if (!ruled || !found.kinds)
        return refusal(
          'CUSTOMIZE_TARGET_NOT_FOUND',
          ruled
            ? `${found.label} cannot name a kind of line yet; a person types it on the draft.`
            : `${label} does not work with tax rules; name a tax code for ${found.label}.`,
        );
      // The rules take the place of a fixed code: the owner says so here.
      seen.add(maker);
      found.name({ kind });
      continue;
    }
    if (found.code !== undefined)
      return refusal(
        'CUSTOMIZE_DUPLICATE_LABEL',
        `${found.label} already names a tax code.`,
      );
    seen.add(maker);
    found.name({ code: code! });
  }
  return null;
}

export interface DocumentTaxLineMaker {
  /** What a change calls it: the charge or the button, never its label. */
  readonly maker: string;
  readonly label: string;
  /** The tax code its lines take, or the field it is read from; none yet. */
  readonly code: string | undefined;
  /** SALES-TAX-T4A: the kind of line its lines name, when they do. */
  readonly kind?: string;
  /** The record types its lines are drafted from: the record, and its lines. */
  readonly billed: readonly string[];
  /** Its lines can name a kind that the tax rules answer. */
  readonly kinds: boolean;
  readonly name: (
    taxCode: { readonly code: string } | { readonly kind: string },
  ) => void;
}

const said = (taxCode: unknown): string | undefined => {
  const { code, fieldId, kind } = (taxCode ?? {}) as Json;
  return code !== undefined || kind !== undefined
    ? String(code ?? `the rules for ${String(kind)}`)
    : fieldId !== undefined
      ? `in ${String(fieldId)}`
      : undefined;
};

const kindOf = (taxCode: unknown): { readonly kind?: string } => {
  const { kind } = (taxCode ?? {}) as Json;
  return kind === undefined ? {} : { kind: String(kind) };
};
/** The record type a price rule bills: what its evidence is read from. */
const billedBy = (authored: Json, plan: Json): readonly string[] => {
  const bindings = plan.bindings as Json;
  const query = list(authored, 'queries').find(
    (one) =>
      one.queryId === (bindings.evidenceQueryId ?? bindings.quoteQueryId),
  );
  const source = query?.sourceEntity as Json | undefined;
  return source ? [String(source.targetId)] : [];
};

/** Every charge of a price rule and every button that drafts lines of a type. */
export function documentTaxLineMakers(
  authored: Json,
  entityId: string,
): readonly DocumentTaxLineMaker[] {
  const makers: DocumentTaxLineMaker[] = [];
  for (const plan of (authored.billingPlans ?? []) as Json[]) {
    const drafts = (plan.bindings as Json | undefined)?.drafts as
      Json | undefined;
    if (drafts?.documentEntityId !== entityId) continue;
    for (const component of plan.components as Json[]) {
      const entry = ((drafts.lines ?? []) as Json[]).find(
        (line) => line.componentId === component.id,
      );
      makers.push({
        maker: JSON.stringify([plan.id, plan.version, component.id]),
        label: `The charge “${String(component.id)}” of ${String(plan.id)}`,
        code: said(entry?.taxCode),
        ...kindOf(entry?.taxCode),
        billed: billedBy(authored, plan),
        kinds: true,
        name: (taxCode) => {
          if (entry) entry.taxCode = taxCode;
          else
            drafts.lines = [
              ...((drafts.lines ?? []) as Json[]),
              { componentId: component.id, taxCode },
            ];
        },
      });
    }
  }
  for (const generation of (authored.documentGenerations ?? []) as Json[]) {
    const target = generation.target as Json;
    const sources =
      target.kind === 'collect' && generation.sourceEntityId === entityId
        ? (target.sources as Json[]).map((source) => ({
            of: String(source.entityId),
            holder: source,
          }))
        : target.kind === 'bill' && target.documentEntityId === entityId
          ? [{ of: '', holder: target.lines as Json }]
          : [];
    for (const { of, holder } of sources) {
      const type = list(authored, 'entities').find((e) => e.entityId === of);
      makers.push({
        maker: JSON.stringify([generation.operationId, ...(of ? [of] : [])]),
        label: `The button “${String(generation.label)}”${type ? ` for ${String(type.label)}` : ''}`,
        code: said(holder.taxCode),
        ...kindOf(holder.taxCode),
        billed: of
          ? [of]
          : [
              String(generation.sourceEntityId),
              ...list(authored, 'relations')
                .filter((one) => one.relationId === holder.relationId)
                .map((one) => String((one.sourceEntity as Json).targetId)),
            ],
        // Clocked time and collected bills follow in T4b.
        kinds: target.kind === 'bill' && holder.kind !== 'time',
        name: (taxCode) => {
          holder.taxCode = taxCode;
        },
      });
    }
  }
  return makers;
}
