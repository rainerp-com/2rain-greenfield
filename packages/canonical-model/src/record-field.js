import { CURRENCY_MINOR_UNITS_V0 } from './constants.js';
import { LOGICAL_DECIMAL_PRECISION, LONG_TEXT_MAXIMUM_LENGTH, logicalUnitId, } from './logical-field.js';
const version = 'v6';
/** A label's canonical-id local: lower case words joined by underscores. */
export function slug(label) {
    const words = label
        .normalize('NFKD')
        .toLowerCase()
        .replace(/[^a-z0-9]+/gu, ' ')
        .trim()
        .split(/\s+/u)
        .filter(Boolean);
    const joined = words.join('_').slice(0, 40).replace(/_+$/u, '');
    if (joined === '')
        return 'field';
    return /^[a-z]/u.test(joined) ? joined : `n${joined}`;
}
export function fieldDefinition(namespace, entityId, fieldLocal, field) {
    const required = field.required === true;
    const common = {
        ...('unique' in field && field.unique
            ? { businessKey: { scope: field.unique } }
            : {}),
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
        case 'code':
            return {
                ...common,
                collation: 'binary',
                fieldType: {
                    kind: 'textFieldType',
                    maximumLength: field.maximumLength,
                    schemaVersion: version,
                },
            };
        case 'exactDecimal':
            return {
                ...common,
                collation: 'binary',
                fieldType: {
                    kind: 'exactDecimalFieldType',
                    precision: field.precision,
                    representation: 'canonicalString',
                    scale: field.scale,
                    schemaVersion: version,
                },
            };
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
                    scale: moneyScale(field) ?? field.scale,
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
                        targetId: logicalUnitId(namespace, field.unit),
                    },
                    kind: 'quantityFieldType',
                    precision: LOGICAL_DECIMAL_PRECISION,
                    representation: 'canonicalString',
                    scale: field.scale,
                    schemaVersion: version,
                },
            };
        case 'longText':
        case 'currency':
            return {
                ...common,
                // A currency code compares exactly (as every first-party currency
                // field does): a report partitions amounts by the stored code.
                collation: field.type === 'currency' ? 'binary' : 'unicodeCaseInsensitive',
                fieldType: {
                    kind: 'textFieldType',
                    maximumLength: field.type === 'currency' ? 3 : LONG_TEXT_MAXIMUM_LENGTH,
                    schemaVersion: version,
                },
            };
    }
}
/** A money field's scale is its currency's minor unit; every stored currency has two. */
function moneyScale(field) {
    if (field.type !== 'money' || !field.currency)
        return undefined;
    return field.currency.kind === 'fixed'
        ? CURRENCY_MINOR_UNITS_V0[field.currency.code]
        : 2;
}
