/**
 * Customize patch application, field-definition (APPLY-SPLIT: moved verbatim from
 * apply.ts; apply.ts dispatches each member here).
 */
import {
  CURRENCY_MINOR_UNITS_V0,
  LOGICAL_DECIMAL_PRECISION,
  LONG_TEXT_MAXIMUM_LENGTH,
  logicalUnitId,
} from '@north-star/canonical-model';
import type { CustomField } from '../patch.js';
import { STORED_MONEY_CURRENCIES, unsupported } from '../patch.js';
import {
  type Json,
  type Outcome,
  list,
  namespaceOf,
  refusal,
  slug,
  version,
} from './shared.js';

export function uniqueFieldProblem(
  fields: readonly CustomField[],
  ownership: unknown,
  line: boolean,
): Outcome | null {
  for (const field of fields) {
    if (!field.unique) continue;
    if (field.type !== 'text' && field.type !== 'number')
      return unsupported(
        'unique field type',
        `"${field.label}" is ${field.type}. Choose single-line text or a whole number for a unique field.`,
      );
    if (field.unique === 'company' && ownership !== 'entityOwned')
      return unsupported(
        'company uniqueness on a shared record type',
        `"${field.label}" can be unique per company only on a company-owned type.`,
      );
    if (field.unique === 'parent' && !line)
      return unsupported(
        'parent uniqueness on a header',
        `"${field.label}" can be unique per parent only on a line table.`,
      );
  }
  return null;
}

export function fieldDefinition(
  namespace: string,
  entityId: string,
  fieldLocal: string,
  field: CustomField & { orderKey: number; searchable: boolean },
): Json {
  const required = field.required === true;
  const common = {
    ...(field.unique ? { businessKey: { scope: field.unique } } : {}),
    classification: 'internal',
    defaultSemantics: required ? 'none' : 'nullable',
    entity: {
      kind: 'entityReference',
      schemaVersion: version,
      targetId: entityId,
    },
    fieldId: `${namespace}:field.${fieldLocal}`,
    kind: 'fieldDefinition',
    label: field.label.trim(),
    orderKey: field.orderKey,
    presence: required ? 'required' : 'optional',
    reportable: true,
    schemaVersion: version,
    searchable: field.searchable,
  };
  switch (field.type) {
    case 'text':
      return {
        ...common,
        collation: 'unicodeCaseInsensitive',
        fieldType: {
          kind: 'textFieldType',
          maximumLength: 240,
          schemaVersion: version,
        },
      };
    case 'number':
      return {
        ...common,
        collation: 'binary',
        fieldType: {
          kind: 'integerFieldType',
          representation: 'canonicalString',
          schemaVersion: version,
        },
      };
    case 'date':
      return {
        ...common,
        collation: 'binary',
        fieldType: {
          calendar: 'iso8601',
          kind: 'dateFieldType',
          schemaVersion: version,
          timezoneSemantics: 'calendarDate',
        },
      };
    case 'yesNo':
      return {
        ...common,
        collation: 'binary',
        fieldType: { kind: 'booleanFieldType', schemaVersion: version },
      };
    case 'choice':
      return {
        ...common,
        collation: 'binary',
        fieldType: {
          kind: 'enumFieldType',
          options: (field.options ?? []).map((option, index) => ({
            kind: 'enumOption',
            label: option.trim(),
            optionId: `${namespace}:option.${fieldLocal}_${slug(option)}`,
            orderKey: (index + 1) * 10,
            schemaVersion: version,
          })),
          schemaVersion: version,
        },
      };
    case 'decimal':
    case 'money':
      return {
        ...common,
        collation: 'binary',
        fieldType: {
          kind: 'exactDecimalFieldType',
          precision: LOGICAL_DECIMAL_PRECISION,
          representation: 'canonicalString',
          scale: moneyScale(field) ?? field.scale!,
          schemaVersion: version,
        },
      };
    case 'quantity':
      return {
        ...common,
        collation: 'binary',
        fieldType: {
          baseUnit: {
            kind: 'unitReference',
            schemaVersion: version,
            targetId: logicalUnitId(namespace, field.unit!),
          },
          kind: 'quantityFieldType',
          precision: LOGICAL_DECIMAL_PRECISION,
          representation: 'canonicalString',
          scale: field.scale!,
          schemaVersion: version,
        },
      };
    case 'longText':
    case 'currency':
      return {
        ...common,
        // A currency code compares exactly (as every first-party currency
        // field does): a report partitions amounts by the stored code.
        collation:
          field.type === 'currency' ? 'binary' : 'unicodeCaseInsensitive',
        fieldType: {
          kind: 'textFieldType',
          maximumLength:
            field.type === 'currency' ? 3 : LONG_TEXT_MAXIMUM_LENGTH,
          schemaVersion: version,
        },
      };
    case 'timeOfDay':
      // SDG-S4: the canonical wall-clock time (time(0) without time zone),
      // never an instant: it has no date and no zone and is never converted.
      return {
        ...common,
        collation: 'binary',
        fieldType: {
          kind: 'timeFieldType',
          precision: 'second',
          schemaVersion: version,
          timezoneSemantics: 'localWallTime',
        },
      };
  }
}

/** A money field's scale is its currency's minor unit; every stored currency has two. */
function moneyScale(field: CustomField): number | undefined {
  if (field.type !== 'money' || !field.currency) return undefined;
  return field.currency.kind === 'fixed'
    ? CURRENCY_MINOR_UNITS_V0[field.currency.code]
    : 2;
}

export const LOGICAL_TYPES = {
  decimal: 'decimal',
  money: 'money',
  quantity: 'quantity',
  longText: 'longText',
  currency: 'currencyCode',
  timeOfDay: 'timeOfDay',
} as const;

/**
 * CUSTOMIZE-6: declare each new field's logical kind beside its existing
 * canonical scalar. Money appends its currency to the record type's REPORTS-1
 * amount binding (never rebuilding it), and a quantity's unit is declared
 * once per namespace, so two record types weighing in kg share one unit.
 */
export function declareLogicalFields(
  authored: Json,
  entityId: string,
  added: readonly { readonly fieldId: string; readonly field: CustomField }[],
): Outcome | null {
  const namespace = namespaceOf(authored);
  const entity = list(authored, 'entities').find(
    (candidate) => candidate.entityId === entityId,
  )!;
  const declarations = (authored.logicalFields ?? []) as Json[];
  for (const { fieldId, field } of added) {
    if (!(field.type in LOGICAL_TYPES)) continue;
    const logicalType = LOGICAL_TYPES[field.type as keyof typeof LOGICAL_TYPES];
    let currencyFieldId: string | undefined;
    let currencyVia: string[] | undefined;
    if (field.type === 'money' && field.currency?.kind === 'stored') {
      currencyFieldId = storedCurrencyField(
        authored,
        entityId,
        [...declarations, ...pendingCurrency(entityId, added)],
        added,
        field.currency,
      );
      // CUSTOMIZE-6 slice 2: a line's money may read its header's currency,
      // through the line's own parent link.
      const parent = list(authored, 'relations').find(
        (r) =>
          r.ownership === 'parentScopedChild' &&
          (r.sourceEntity as Json).targetId === entityId,
      );
      const onHeader = parent
        ? storedCurrencyField(
            authored,
            String((parent.targetEntity as Json).targetId),
            declarations,
            [],
            field.currency,
          )
        : undefined;
      if (currencyFieldId && onHeader)
        return refusal(
          'CUSTOMIZE_DUPLICATE_LABEL',
          `Both the line and its record have a currency field "${String(field.currency.fieldLabel)}" for "${field.label.trim()}"; name the one to read by its field ID.`,
        );
      if (!currencyFieldId && onHeader) {
        currencyFieldId = onHeader;
        currencyVia = [String(parent!.relationId)];
      }
      if (!currencyFieldId)
        return refusal(
          'CUSTOMIZE_TARGET_NOT_FOUND',
          `${String(entity.label)} has no currency field ${field.currency.fieldId ?? `"${String(field.currency.fieldLabel)}"`} for "${field.label.trim()}"; add a currency field first.`,
        );
    }
    if (field.type === 'money') {
      const source = (entity.reportSource ??= {
        version: 'report-source/v1',
      }) as Json;
      const amounts = (source.amounts ??= []) as Json[];
      amounts.push({
        fieldId,
        currency:
          field.currency!.kind === 'fixed'
            ? { kind: 'fixed', currencyCode: field.currency!.code }
            : {
                kind: 'stored',
                fieldId: currencyFieldId!,
                ...(currencyVia ? { via: currencyVia } : {}),
                codes: [...STORED_MONEY_CURRENCIES],
              },
      });
    }
    if (field.type === 'quantity') {
      const unitId = logicalUnitId(namespace, field.unit!);
      const label = declarations.find(
        (d) =>
          d.logicalType === 'quantity' &&
          logicalUnitId(namespace, String(d.unitLabel)) === unitId,
      )?.unitLabel;
      if (label !== undefined && label !== field.unit!.trim())
        return refusal(
          'CUSTOMIZE_DUPLICATE_LABEL',
          `The unit is already written "${String(label)}"; use that spelling for "${field.label.trim()}".`,
        );
      const requirements = list(authored, 'capabilityRequirements');
      if (!requirements.some((r) => r.capabilityId === unitId))
        requirements.push({
          capabilityId: unitId,
          capabilityVersion: 1,
          declaredEffects: ['read'],
          kind: 'capabilityRequirement',
          requiredProjections: ['query'],
          schemaVersion: version,
          supportStatus: 'supported',
        });
    }
    declarations.push({
      schemaVersion: version,
      fieldId,
      entityId,
      logicalType,
      ...(field.type === 'quantity' ? { unitLabel: field.unit!.trim() } : {}),
      // A currency field allows exactly the stored codes, declared on itself.
      ...(field.type === 'currency'
        ? { allowedValues: [...STORED_MONEY_CURRENCIES] }
        : {}),
    });
  }
  if (declarations.length) authored.logicalFields = declarations;
  return null;
}

/**
 * The currency field a stored money field reads: one declared currency field
 * of the same record type, named by its ID or by its label.
 */
function storedCurrencyField(
  authored: Readonly<Json>,
  entityId: string,
  declared: readonly Json[],
  added: readonly { readonly fieldId: string; readonly field: CustomField }[],
  currency: {
    readonly fieldId?: string | undefined;
    readonly fieldLabel?: string | undefined;
  },
): string | undefined {
  const currencyIds = new Set(
    declared
      .filter(
        (d) => d.entityId === entityId && d.logicalType === 'currencyCode',
      )
      .map((d) => String(d.fieldId)),
  );
  if (currency.fieldId !== undefined)
    return currencyIds.has(currency.fieldId) ? currency.fieldId : undefined;
  const wanted = String(currency.fieldLabel).trim().toLowerCase();
  const labelOf = (fieldId: string) =>
    added.find((entry) => entry.fieldId === fieldId)?.field.label ??
    list(authored, 'fields').find((f) => f.fieldId === fieldId)?.label;
  const matches = [...currencyIds].filter(
    (fieldId) => String(labelOf(fieldId)).trim().toLowerCase() === wanted,
  );
  return matches.length === 1 ? matches[0] : undefined;
}

function pendingCurrency(
  entityId: string,
  added: readonly { readonly fieldId: string; readonly field: CustomField }[],
): Json[] {
  return added
    .filter((entry) => entry.field.type === 'currency')
    .map((entry) => ({
      fieldId: entry.fieldId,
      entityId,
      logicalType: 'currencyCode',
    }));
}
