import { mustBeGiven } from './older-may-lack.js';
import { z } from 'zod';

import type { VersionedNormalizedApplicationPackage } from './schemas.js';
import type { DocumentTaxDeclaration } from './document-tax-schema.js';

/**
 * TAX-2: document tax (docs/design-notes/TAX-2.md and its design read). Any
 * document type that carries an issuing role with lines (today: an open item)
 * declares tax with one `documentTaxes` entry: the line field holding each
 * line's catalog code, optional line exemption fields, an optional tax-point
 * date, and the core-written tax total. Everything else (lines, line amounts,
 * document date, currency, subtotal, total, direction and side) is read from
 * the issuing role, so one block serves a rental invoice, a distributor
 * invoice, a clinic charge and a purchase bill (input tax) unchanged.
 *
 * At issue the platform assesses the document from its STORED lines at the
 * rate in force on its tax point (the declared date, else the document date),
 * rounded once per component per document, and freezes the grand total
 * (subtotal + tax). Tenant code never computes tax.
 *
 * The binder refuses by name what the assessment could not keep safe: a type
 * with no issuing role or no lines, no document date to fall back to, a
 * second entry for one type, a money scale above the catalog's 6 places, a
 * line code that is not a text field, half an exemption pair, a
 * tax point that is not a date, a credit-side type with no declared tax point
 * (a credit reverses at the original's rate), and a tax total that a generic
 * write could set or that is not an optional exact decimal at the item's
 * scale. SALES-TAX-T3A: a credit that takes back invoice lines declares none of
 * these but its total, because every rate comes from the invoice's own evidence. Omission emits nothing, so a release without the key keeps the bytes
 * the preceding compiler produced.
 */
// Operation catalog reader 14 reads an issue binding's tax block (TAX-2).
// Assigned by the orchestrator (NUMBER-RESERVATIONS.md; 12 and 13 belong to
// packets not yet merged); it claims every reader below.
export const DOCUMENT_TAX_OPERATION_READER = 14;
/**
 * SALES-TAX-T3A: a taxed credit that takes back invoice lines. A runtime below
 * this rung would ask its lines for a code, so a release declaring one is
 * refused below it.
 */
export const DOCUMENT_TAX_CREDIT_OPERATION_READER = 224;
/**
 * SALES-TAX-T4A: a document type whose lines take their code from the company's
 * rules. A runtime below this rung would not ask them, so a release declaring
 * one is refused below it.
 */
export const DOCUMENT_TAX_RULES_OPERATION_READER = 233;
/**
 * SALES-TAX-T7A: a printed tax, a credit that gives back the tax of a supplier's
 * bill, or a journal that names the tax of its lines. A runtime below this rung
 * would post our own figure, or the line without its tax.
 */
export const SUPPLIER_TAX_OPERATION_READER = 232;
export const DOCUMENT_TAX_BINDING_VERSION = 'documentTax/v1' as const;
/** The largest money scale the tax catalog computes at (0081: scale 0-6). */
export const DOCUMENT_TAX_MAXIMUM_SCALE = 6;
/** The tax catalog's code grammar (0072_tax_catalog.sql's CHECK). A
 * supplier checks a code it writes against it, exactly, never trimmed. */
export const TAX_CODE_PATTERN = /^[A-Z0-9][A-Z0-9_-]{0,31}$/u;
/** Whether a code can stand in the tax catalog at all. */
export const inTaxCatalog = (code: string): boolean =>
  TAX_CODE_PATTERN.test(code);
/** What a drafted line says of its tax; nothing where no code is known. */
export const taxOfLine = (code: string | null | undefined) =>
  code == null ? {} : { taxCode: code };
/** SALES-TAX-T4A: a kind of line as a charge or button writes it (0321). */
export const TAX_KIND_LIMIT = 120;
export const isTaxKind = (kind: string): boolean =>
  kind === kind.trim() && kind !== '' && kind.length <= TAX_KIND_LIMIT;

export {
  documentTaxSchemas,
  PRINTED_TAX_LIMIT_MAXIMUM,
  type DocumentTaxDeclaration,
} from './document-tax-schema.js';

const ID =
  /^[a-z][a-z0-9]*(?:\.[a-z][a-z0-9]*)+:[a-z][a-z0-9]*(?:[._-][a-z0-9]+)*$/u;
const id = z.string().max(180).regex(ID);

/** The compiled tax block an issue binding carries: field IDs, no columns. */
export const DocumentTaxBinding = z.strictObject({
  bindingVersion: z.literal(DOCUMENT_TAX_BINDING_VERSION),
  /** receivable = output tax, payable = input tax. */
  direction: z.enum(['output', 'input']),
  /** debit side = a charge, credit side = a credit. Amounts stay positive. */
  effect: z.enum(['charge', 'credit']),
  documentDateFieldId: id,
  taxPointFieldId: id.optional(),
  taxTotalFieldId: id,
  lineTaxCodeFieldId: id.optional(),
  /** The tax is that of the invoice lines this credit takes back. */
  fromInvoice: z.literal(true).optional(),
  lineExemptionReasonFieldId: id.optional(),
  lineExemptComponentsFieldId: id.optional(),
  /** SALES-TAX-T4A: the fields the company's rules are asked with. */
  rules: z
    .strictObject({
      lineKindFieldId: id,
      lineReasonFieldId: id,
      placeFieldId: id,
      lineNumberFieldId: id.optional(),
      sources: z
        .array(z.strictObject({ entityId: id, fieldId: id }))
        .optional(),
    })
    .optional(),
  /** SALES-TAX-T7A: the tax as the supplier printed it, and how far it may differ. */
  printedTaxFieldId: id.optional(),
  printedTaxLimitMinor: z.int().min(0).optional(),
});
export type DocumentTaxBinding = z.infer<typeof DocumentTaxBinding>;

/** Every line field that says how a line is taxed: never words, never copied. */
export const taxLineFieldIds = (
  tax:
    | Partial<
        Pick<
          DocumentTaxBinding,
          | 'lineTaxCodeFieldId'
          | 'lineExemptionReasonFieldId'
          | 'lineExemptComponentsFieldId'
          | 'rules'
        >
      >
    | undefined,
): readonly string[] =>
  [
    tax?.lineTaxCodeFieldId,
    tax?.lineExemptionReasonFieldId,
    tax?.lineExemptComponentsFieldId,
    tax?.rules?.lineKindFieldId,
    tax?.rules?.lineReasonFieldId,
  ].filter((fieldId): fieldId is string => fieldId !== undefined);

/** What the binder reads of an issuing role: the open item's declaration. */
export interface DocumentTaxIssuer {
  readonly entityId: string;
  readonly direction: 'receivable' | 'payable';
  readonly side: 'debit' | 'credit';
  readonly documentDateFieldId?: string | undefined;
  /** The issuing role's own written figures (a tax total is not one). */
  readonly roleFieldIds: readonly string[];
  readonly lineEntityId?: string | undefined;
  readonly scale: number;
  /** The line's own number, where its type has one. */
  readonly lineNumberFieldId?: string | undefined;
  /** A credit whose lines each name the invoice line they take back. */
  readonly takesInvoiceLines?: boolean | undefined;
  /** It posts to the books at Issue; a printed tax is reviewed as an entry. */
  readonly posts?: boolean | undefined;
}

export type DocumentTaxesBinding =
  | {
      readonly status: 'bound';
      /** The tax block by document entity ID. */
      readonly taxes: ReadonlyMap<string, DocumentTaxBinding>;
    }
  | {
      readonly status: 'refused';
      readonly path: string;
      readonly subjectId: string;
      readonly message: string;
    };

type PackageV6 = Extract<
  VersionedNormalizedApplicationPackage,
  { languageVersion: 'v6' }
>;
type Field = PackageV6['fields'][number];

export function documentTaxDeclarationsOf(
  revision: VersionedNormalizedApplicationPackage,
): readonly DocumentTaxDeclaration[] {
  if (revision.languageVersion !== 'v6') return [];
  return (
    (
      revision as PackageV6 & {
        documentTaxes?: readonly DocumentTaxDeclaration[];
      }
    ).documentTaxes ?? []
  );
}

/** True when the revision declares document tax (the reader floor). */
export function declaresDocumentTaxes(
  revision: VersionedNormalizedApplicationPackage,
): boolean {
  return documentTaxDeclarationsOf(revision).length > 0;
}

/** True when a taxed credit takes its tax from the invoice it names. */
export function declaresTaxedLineCredit(definition: unknown): boolean {
  return (
    hasDocumentTaxes(definition) &&
    (definition as { documentTaxes: readonly object[] }).documentTaxes.some(
      (tax) => !('lineTaxCodeFieldId' in tax) || !tax.lineTaxCodeFieldId,
    )
  );
}

/** SALES-TAX-T4A: true when a document type works with tax rules. */
export function declaresTaxRules(definition: unknown): boolean {
  return (
    hasDocumentTaxes(definition) &&
    (definition as { documentTaxes: readonly object[] }).documentTaxes.some(
      (tax) => 'rules' in tax && tax.rules !== undefined,
    )
  );
}

const records = (value: unknown): readonly Record<string, unknown>[] =>
  Array.isArray(value) ? (value as Record<string, unknown>[]) : [];

/** SALES-TAX-T7A: what SUPPLIER_TAX_OPERATION_READER reads. */
export function declaresSupplierTax(definition: unknown): boolean {
  if (typeof definition !== 'object' || definition === null) return false;
  const model = definition as Record<string, unknown>;
  const taxes = records(model.documentTaxes);
  return (
    taxes.some((tax) => tax.printedTaxFieldId !== undefined) ||
    records(model.openItems).some(
      (item) =>
        item.returned !== undefined &&
        taxes.some((tax) => tax.entityId === item.entityId),
    ) ||
    records(model.operations).some(
      ({ documentPosting }) =>
        typeof documentPosting === 'object' &&
        documentPosting !== null &&
        'handTax' in documentPosting,
    )
  );
}

/** True when an untyped normalized definition carries the key. */
export function hasDocumentTaxes(definition: unknown): boolean {
  return (
    typeof definition === 'object' &&
    definition !== null &&
    Array.isArray((definition as { documentTaxes?: unknown }).documentTaxes) &&
    (definition as { documentTaxes: unknown[] }).documentTaxes.length > 0
  );
}

/**
 * Binds every `documentTaxes` entry against the issuing roles already bound.
 * A revision without the key binds to an empty map.
 */
export function bindDocumentTaxes(
  revision: VersionedNormalizedApplicationPackage,
  issuers: ReadonlyMap<string, DocumentTaxIssuer>,
): DocumentTaxesBinding {
  const declarations = documentTaxDeclarationsOf(revision);
  const taxes = new Map<string, DocumentTaxBinding>();
  if (declarations.length === 0) return { status: 'bound', taxes };
  const v6 = revision as PackageV6 & {
    rollups?: readonly { readonly fieldId: string }[];
    derivedDecimals?: readonly { readonly fieldId: string }[];
  };
  const path = '$.documentTaxes';
  const refuse = (
    subjectId: string,
    message: string,
  ): DocumentTaxesBinding => ({
    status: 'refused',
    path,
    subjectId,
    message,
  });
  const fields = new Map<string, Field>(v6.fields.map((f) => [f.fieldId, f]));
  const computed = new Set([
    ...(v6.rollups ?? []).map((r) => r.fieldId),
    ...(v6.derivedDecimals ?? []).map((d) => d.fieldId),
  ]);
  const fieldOf = (
    entityId: string | undefined,
    fieldId: string | undefined,
  ) => {
    const field = fieldId === undefined ? undefined : fields.get(fieldId);
    return field &&
      entityId !== undefined &&
      field.entity.targetId === entityId &&
      field.lifecycle === 'active'
      ? field
      : undefined;
  };
  for (const declaration of declarations) {
    const subject = declaration.entityId;
    const issuer = issuers.get(declaration.entityId);
    if (!issuer || issuer.lineEntityId === undefined)
      return refuse(
        subject,
        'Tax is declared on a document type that carries an issuing role with lines.',
      );
    if (taxes.has(declaration.entityId))
      return refuse(subject, 'Declare tax on a document type once.');
    if (issuer.documentDateFieldId === undefined)
      return refuse(
        subject,
        'A taxed document declares its document date: the tax point falls back to it.',
      );
    if (issuer.scale > DOCUMENT_TAX_MAXIMUM_SCALE)
      return refuse(
        subject,
        `A taxed document's money scale is at most ${String(DOCUMENT_TAX_MAXIMUM_SCALE)} places.`,
      );
    const fromInvoice = issuer.takesInvoiceLines === true;
    if (
      fromInvoice &&
      (declaration.lineTaxCodeFieldId !== undefined ||
        declaration.taxPointFieldId !== undefined ||
        declaration.lineExemptionReasonFieldId !== undefined ||
        declaration.lineExemptComponentsFieldId !== undefined)
    )
      return refuse(
        subject,
        'A credit that takes back invoice lines gives back the tax those lines were issued with; it declares no tax code, tax point or exemption of its own.',
      );
    if (
      !fromInvoice &&
      fieldOf(issuer.lineEntityId, declaration.lineTaxCodeFieldId)?.fieldType
        .kind !== 'textFieldType'
    )
      return refuse(
        declaration.lineTaxCodeFieldId ?? subject,
        'The line tax code is a text field of the line type, holding a catalog code.',
      );
    const reason = declaration.lineExemptionReasonFieldId;
    const exempt = declaration.lineExemptComponentsFieldId;
    if ((reason === undefined) !== (exempt === undefined))
      return refuse(
        reason ?? exempt ?? subject,
        'A line exemption declares its reason and the components it exempts together.',
      );
    for (const fieldId of [reason, exempt])
      if (
        fieldId !== undefined &&
        (fieldOf(issuer.lineEntityId, fieldId)?.fieldType.kind !==
          'textFieldType' ||
          fieldId === declaration.lineTaxCodeFieldId ||
          reason === exempt)
      )
        return refuse(
          fieldId,
          'A line exemption field is its own text field of the line type.',
        );
    if (
      declaration.taxPointFieldId !== undefined &&
      fieldOf(declaration.entityId, declaration.taxPointFieldId)?.fieldType
        .kind !== 'dateFieldType'
    )
      return refuse(
        declaration.taxPointFieldId,
        'The tax point is a date field of the document.',
      );
    if (
      issuer.side === 'credit' &&
      !fromInvoice &&
      declaration.taxPointFieldId === undefined
    )
      return refuse(
        subject,
        "A credit-side taxed document declares its tax point: the original document's, so a credit reverses at the rate the original bore.",
      );
    const total = fieldOf(declaration.entityId, declaration.taxTotalFieldId);
    if (
      !total ||
      total.fieldType.kind !== 'exactDecimalFieldType' ||
      total.fieldType.scale !== issuer.scale
    )
      return refuse(
        declaration.taxTotalFieldId,
        'The tax total is an exact decimal field of the document at its money scale.',
      );
    if (
      issuer.roleFieldIds.includes(declaration.taxTotalFieldId) ||
      declaration.taxTotalFieldId === declaration.taxPointFieldId
    )
      return refuse(
        declaration.taxTotalFieldId,
        'The tax total is its own field, apart from every issuing role.',
      );
    // SALES-TAX-T7A: the tax as the supplier's paper prints it.
    const printed = declaration.printedTaxFieldId;
    if (
      (printed === undefined) !==
      (declaration.printedTaxLimitMinor === undefined)
    )
      return refuse(
        printed ?? subject,
        'The tax as printed declares its field and how far it may differ together.',
      );
    if (printed !== undefined) {
      const field = fieldOf(declaration.entityId, printed);
      if (issuer.direction !== 'payable' || fromInvoice || !issuer.posts)
        return refuse(
          printed,
          "Only a supplier's document that posts to the books takes the tax as printed; a credit for goods sent back gives back the tax of its bill.",
        );
      if (
        field?.fieldType.kind !== 'textFieldType' ||
        mustBeGiven(field) ||
        issuer.roleFieldIds.includes(printed)
      )
        return refuse(
          printed,
          'The tax as printed is its own optional text field of the document.',
        );
    }
    if (computed.has(declaration.taxTotalFieldId))
      return refuse(
        declaration.taxTotalFieldId,
        'The core writes the tax total at issue; it is not a total or derived value.',
      );
    if (mustBeGiven(total))
      return refuse(
        declaration.taxTotalFieldId,
        'The tax total is absent on a draft, so the field is optional.',
      );
    const { rules } = declaration;
    if (rules) {
      if (
        fromInvoice ||
        issuer.direction !== 'receivable' ||
        issuer.side !== 'debit'
      )
        return refuse(
          subject,
          'Tax rules name the code of what is billed to a customer; a credit or a supplier bill has none.',
        );
      const asked = [
        [issuer.lineEntityId, rules.lineKindFieldId, 'The kind of line'],
        [
          issuer.lineEntityId,
          rules.lineReasonFieldId,
          'The reason for another tax code',
        ],
        [declaration.entityId, rules.placeFieldId, 'The place'],
        ...(rules.sources ?? []).map(
          (source) =>
            [
              source.entityId,
              source.fieldId,
              'The place of a billed record',
            ] as const,
        ),
      ] as const;
      for (const [entityId, fieldId, what] of asked) {
        const field = fieldOf(entityId, fieldId);
        if (field?.fieldType.kind !== 'textFieldType')
          return refuse(fieldId, `${what} is a text field of its record type.`);
        // A value nobody gave would answer for a person.
        if ('defaultValue' in field && field.defaultValue !== undefined)
          return refuse(fieldId, `${what} has no default.`);
      }
      if (
        new Set([
          declaration.lineTaxCodeFieldId,
          reason,
          exempt,
          rules.lineKindFieldId,
          rules.lineReasonFieldId,
        ]).size !== (reason === undefined ? 4 : 5) ||
        issuer.roleFieldIds.includes(rules.placeFieldId)
      )
        return refuse(
          subject,
          'The kind of line, the reason and the place are each a field of their own.',
        );
      const named = (rules.sources ?? []).map((source) => source.entityId);
      if (
        new Set(named).size !== named.length ||
        named.includes(declaration.entityId) ||
        named.includes(issuer.lineEntityId)
      )
        return refuse(
          subject,
          'The place of a billed record is named once for each record type, and never for the document itself.',
        );
    }
    taxes.set(declaration.entityId, {
      bindingVersion: DOCUMENT_TAX_BINDING_VERSION,
      direction: issuer.direction === 'receivable' ? 'output' : 'input',
      effect: issuer.side === 'debit' ? 'charge' : 'credit',
      documentDateFieldId: issuer.documentDateFieldId,
      ...(declaration.taxPointFieldId !== undefined
        ? { taxPointFieldId: declaration.taxPointFieldId }
        : {}),
      taxTotalFieldId: declaration.taxTotalFieldId,
      ...(fromInvoice
        ? { fromInvoice: true as const }
        : { lineTaxCodeFieldId: declaration.lineTaxCodeFieldId! }),
      ...(reason !== undefined && exempt !== undefined
        ? {
            lineExemptionReasonFieldId: reason,
            lineExemptComponentsFieldId: exempt,
          }
        : {}),
      ...(rules && {
        rules: {
          lineKindFieldId: rules.lineKindFieldId,
          lineReasonFieldId: rules.lineReasonFieldId,
          placeFieldId: rules.placeFieldId,
          ...(issuer.lineNumberFieldId !== undefined && {
            lineNumberFieldId: issuer.lineNumberFieldId,
          }),
          ...(rules.sources && {
            sources: rules.sources.map(({ entityId, fieldId }) => ({
              entityId,
              fieldId,
            })),
          }),
        },
      }),
      ...(printed !== undefined
        ? {
            printedTaxFieldId: printed,
            printedTaxLimitMinor: declaration.printedTaxLimitMinor!,
          }
        : {}),
    });
  }
  return { status: 'bound', taxes };
}

const COMPONENT = /^[a-z0-9][a-z0-9.-]{0,63}$/u;

/**
 * A line's exemption as the assessment takes it, from the line's STORED
 * reason and component list. Both blank: no exemption. One without the
 * other, or a component ID that is not one, refuses by name: a typo must
 * never fall through to "taxed" or to "exempt".
 */
export function lineExemptions(
  lineId: string,
  reason: string | null,
  components: string | null,
):
  | { readonly ok: true; readonly exemptions: readonly LineExemption[] }
  | { readonly ok: false } {
  const why = (reason ?? '').trim();
  const ids = (components ?? '')
    .split(/[\s,]+/u)
    .filter((part) => part.length > 0);
  if (why === '' && ids.length === 0) return { ok: true, exemptions: [] };
  if (
    why === '' ||
    ids.length === 0 ||
    why.length > 500 ||
    ids.some((part) => !COMPONENT.test(part)) ||
    new Set(ids).size !== ids.length
  )
    return { ok: false };
  return {
    ok: true,
    exemptions: ids.map((componentId) => ({
      componentId,
      scope: 'line' as const,
      lineId,
      reason: why,
    })),
  };
}

export interface LineExemption {
  readonly componentId: string;
  readonly scope: 'line';
  readonly lineId: string;
  readonly reason: string;
}
