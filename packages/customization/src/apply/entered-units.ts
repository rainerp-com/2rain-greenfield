/**
 * INVENTORY-FOR-CUSTOM-APPS-1: buy in one unit and keep stock in another on
 * any owner-built receipt. The receipt's lines record what the clerk entered
 * (quantity, unit code and, when priced, the price per entered unit); the
 * runtime's existing exact conversion writes the stock quantity, the item's
 * base unit and the cost per stock unit into the fields the stock engine
 * already reads. One shared Unit list and one Unit conversion list serve
 * every receipt that opts in; a conversion may name one item (a case of 24
 * of this product) or none (a dozen is 12 of anything).
 */
import { COMPANY_ACCESS_INDEX } from '@north-star/canonical-model';
import type { QuantityEntry } from '../../../canonical-model/src/quantity-entry-schema.js';
import { fieldDefinition } from './field-definition.js';
import { addLink } from './link.js';
import { addRecordType } from './record-type.js';
import {
  type Json,
  type Outcome,
  list,
  localOf,
  push,
  refusal,
  slug,
  version,
} from './shared.js';

const invalid = (message: string) =>
  refusal('CUSTOMIZE_LINE_STOCK_INVALID', message);
const target = (ref: unknown) =>
  String((ref as Json | undefined)?.targetId ?? '');

export interface EnteredUnitsChoice {
  readonly quantity: string;
  readonly unit: string;
  readonly unitCost?: string | undefined;
}

/** Evidence labels and the shortest text each role needs. */
const EVIDENCE = [
  ['numerator', 'Conversion numerator'],
  ['denominator', 'Conversion denominator'],
  ['direction', 'Conversion direction'],
  ['sourceId', 'Conversion record'],
  ['revision', 'Conversion revision'],
  ['ownerId', 'Conversion item'],
  ['companyId', 'Conversion company'],
  ['enteredPlaces', 'Entered unit places'],
  ['basePlaces', 'Stock unit places'],
] as const;

/** The shared catalogue, created once and reused only in its exact shape. */
function unitCatalogue(
  work: Json,
  namespace: string,
):
  | { unit: QuantityEntry['unit']; conversion: QuantityEntry['conversion'] }
  | Outcome {
  const id = (kind: string, local: string) =>
    `${namespace}:${kind}.custom_${local}`;
  const unit = {
    entityId: id('entity', 'unit'),
    queryId: id('query', 'unit_list'),
    codeId: id('field', 'unit_code'),
    labelId: id('field', 'unit_name'),
    placesId: id('field', 'unit_places'),
  };
  const conversion = {
    entityId: id('entity', 'unit_conversion'),
    queryId: id('query', 'unit_conversion_list'),
    fromRelationId: id('relation', 'unit_conversion_from_unit'),
    toRelationId: id('relation', 'unit_conversion_to_unit'),
    numeratorId: id('field', 'unit_conversion_stock_units'),
    denominatorId: id('field', 'unit_conversion_entered_units'),
    ownerRelationId: id('relation', 'unit_conversion_item'),
  };
  const entities = list(work, 'entities');
  const has = (entityId: string) =>
    entities.some((e) => e.entityId === entityId);
  if (has(unit.entityId) !== has(conversion.entityId))
    return invalid('Keep the Unit and Unit conversion lists together.');
  if (!has(unit.entityId)) {
    const made =
      addRecordType(work, {
        kind: 'addRecordType',
        label: 'Unit',
        companyOwnership: 'tenantShared',
        fields: [
          { label: 'Code', type: 'text', required: true, unique: 'everywhere' },
          { label: 'Name', type: 'text', required: true },
          { label: 'Places', type: 'number', required: true },
        ],
      } as never) ??
      addRecordType(work, {
        kind: 'addRecordType',
        label: 'Unit conversion',
        companyOwnership: 'entityOwned',
        // STOCK-DIMENSIONS-1: as every company-owned type Customize makes;
        // without it a released conversion could not be read back.
        companyAccessIndex: COMPANY_ACCESS_INDEX,
        fields: [
          { label: 'Name', type: 'text', required: false },
          { label: 'Stock units', type: 'decimal', scale: 0, required: true },
          { label: 'Entered units', type: 'decimal', scale: 0, required: true },
        ],
      } as never);
    if (made) return made;
    for (const [label, to, required] of [
      ['From unit', unit.entityId, true],
      ['To unit', unit.entityId, true],
      ['Item', `${namespace}:entity.item`, false],
    ] as const) {
      const linked = addLink(work, {
        kind: 'addLink',
        entity: conversion.entityId,
        label,
        target: to,
        required,
      } as never);
      if (linked) return linked;
    }
    const code = list(work, 'fields').find((f) => f.fieldId === unit.codeId);
    if (!code) return invalid('The Unit list could not be created.');
    // A code is case-insensitive in the whole environment and fixed once
    // saved, so a stored conversion always means the unit it named.
    code.businessKey = 'tenantEnvironmentCaseInsensitiveUnique';
    // No longer than the item's own base unit, which names one of these.
    (code.fieldType as Json).maximumLength = 32;
    ((work.createOnlyFields ??= []) as Json[]).push({
      schemaVersion: version,
      entityId: unit.entityId,
      fieldId: unit.codeId,
    });
  }
  const ids = [
    unit.codeId,
    unit.labelId,
    unit.placesId,
    conversion.numeratorId,
    conversion.denominatorId,
  ];
  const relationIds = [
    conversion.fromRelationId,
    conversion.toRelationId,
    conversion.ownerRelationId,
  ];
  const kinds: Record<string, string> = {
    [unit.codeId]: 'textFieldType',
    [unit.labelId]: 'textFieldType',
    [unit.placesId]: 'integerFieldType',
    [conversion.numeratorId]: 'exactDecimalFieldType',
    [conversion.denominatorId]: 'exactDecimalFieldType',
  };
  const codeField = list(work, 'fields').find((f) => f.fieldId === unit.codeId);
  if (
    !ids.every((fieldId) =>
      list(work, 'fields').some(
        (f) =>
          f.fieldId === fieldId &&
          f.lifecycle !== 'retired' &&
          (f.fieldType as Json).kind === kinds[fieldId],
      ),
    ) ||
    codeField?.businessKey !== 'tenantEnvironmentCaseInsensitiveUnique' ||
    !((work.createOnlyFields ?? []) as Json[]).some(
      (f) => f.entityId === unit.entityId && f.fieldId === unit.codeId,
    ) ||
    !relationIds.every((relationId) =>
      list(work, 'relations').some(
        (r) => r.relationId === relationId && r.lifecycle !== 'retired',
      ),
    )
  )
    return invalid('Keep the Unit and Unit conversion lists as created.');
  return { unit, conversion };
}

/**
 * Adds the conversion evidence to the receipt's lines and declares the
 * entry. `unit` and `unitCost` are the receipt's stock unit and stock cost
 * fields: optional, because only the conversion writes them.
 */
export function declareEnteredUnits(
  work: Json,
  namespace: string,
  line: string,
  roles: {
    readonly item: string;
    readonly quantity: string;
    readonly unit: string;
    readonly unitCost?: string | undefined;
  },
  entered: EnteredUnitsChoice,
): Outcome | null {
  const fields = list(work, 'fields');
  const field = (fieldId: string, kind: string, presence: string) =>
    fields.some(
      (f) =>
        f.fieldId === fieldId &&
        target(f.entity) === line &&
        f.lifecycle !== 'retired' &&
        f.presence === presence &&
        (f.fieldType as Json).kind === kind,
    ) &&
    !((work.logicalFields ?? []) as Json[]).some(
      (d) => d.fieldId === fieldId && d.logicalType !== 'decimal',
    );
  const distinct = new Set([
    roles.quantity,
    roles.unit,
    entered.quantity,
    entered.unit,
    ...(roles.unitCost ? [roles.unitCost] : []),
    ...(entered.unitCost ? [entered.unitCost] : []),
  ]);
  if (
    distinct.size !== (roles.unitCost ? 6 : 4) ||
    Boolean(roles.unitCost) !== Boolean(entered.unitCost) ||
    !field(roles.quantity, 'exactDecimalFieldType', 'required') ||
    !field(roles.unit, 'textFieldType', 'optional') ||
    !field(entered.quantity, 'exactDecimalFieldType', 'optional') ||
    !field(entered.unit, 'textFieldType', 'optional') ||
    (roles.unitCost &&
      (!field(roles.unitCost, 'exactDecimalFieldType', 'optional') ||
        !field(entered.unitCost!, 'exactDecimalFieldType', 'optional')))
  )
    return invalid(
      'Enter the quantity, unit and unit cost on optional fields of each line. Only the conversion fills the stock unit and the cost per stock unit.',
    );
  if (
    ((work.quantityEntries ?? []) as Json[]).some(
      (entry) => entry.entityId === line,
    )
  )
    return invalid('These lines already convert entered units.');
  const catalogue = unitCatalogue(work, namespace);
  if ('status' in catalogue) return catalogue;
  const evidence: Record<string, string> = {};
  const lineLocal = localOf(line);
  const siblings = list(work, 'fields').filter(
    (f) => target(f.entity) === line,
  );
  let order = Math.max(0, ...siblings.map((f) => Number(f.orderKey)));
  for (const [role, label] of EVIDENCE) {
    // Written only by the conversion and read back for audit, so it is
    // stored and selected but never offered in the line editor.
    const local = `${lineLocal}_${slug(label)}`;
    const fieldId = `${namespace}:field.${local}`;
    if (siblings.some((f) => f.fieldId === fieldId || f.label === label))
      return refusal(
        'CUSTOMIZE_DUPLICATE_LABEL',
        `These lines already have a field called "${label}".`,
      );
    order += 10;
    push(
      work,
      'fields',
      fieldDefinition(namespace, line, local, {
        label,
        type: 'text',
        required: false,
        orderKey: order,
        searchable: false,
      } as never),
    );
    for (const query of list(work, 'queries')) {
      if (
        query.tier !== 'q0' ||
        target(query.sourceEntity) !== line ||
        String(query.queryId) !==
          `${namespace}:query.${lineLocal}_${String(query.queryType)}` ||
        !['get', 'list'].includes(String(query.queryType))
      )
        continue;
      const selections = query.selections as Json[];
      selections.push({
        field: {
          kind: 'fieldReference',
          schemaVersion: version,
          targetId: fieldId,
        },
        kind: 'querySelection',
        orderKey:
          Math.max(0, ...selections.map((x) => Number(x.orderKey))) + 10,
        schemaVersion: version,
        selectionId: `${namespace}:selection.${local}_${String(query.queryType)}`,
      });
    }
    evidence[role] = fieldId;
  }
  // The record type the lines' Item link points at (the callers admit only
  // a link to the Item record type), and that record type's own list query
  // by the builder's `<record type>_list` naming, as item-flow.ts addresses
  // a record type's list: generic code names no catalog query.
  const itemEntity = target(
    list(work, 'relations').find((r) => r.relationId === roles.item)
      ?.targetEntity,
  );
  if (itemEntity === '')
    return invalid('Choose a link on these lines to an Item.');
  const entry: QuantityEntry = {
    entityId: line,
    fieldId: roles.quantity,
    enteredFieldId: entered.quantity,
    enteredCodeId: entered.unit,
    baseCodeId: roles.unit,
    evidence: evidence as QuantityEntry['evidence'],
    unit: catalogue.unit,
    conversion: catalogue.conversion,
    owner: {
      entityId: itemEntity,
      queryId: `${namespace}:query.${localOf(itemEntity)}_list`,
      relationId: roles.item,
      baseCodeId: `${namespace}:field.item_base_unit`,
    },
    ...(roles.unitCost &&
      entered.unitCost && {
        price: { enteredFieldId: entered.unitCost, fieldId: roles.unitCost },
      }),
  };
  ((work.quantityEntries ??= []) as Json[]).push(entry as unknown as Json);
  return null;
}
