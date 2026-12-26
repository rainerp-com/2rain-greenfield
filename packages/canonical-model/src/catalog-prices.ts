/**
 * PRICES-HOME-1: how the item catalog and its price lists price a line. It
 * belongs to the catalog: the built-in sales order takes it from here, and so
 * does an owner's own line where there is no such order.
 *
 * Internal composition over the platform item catalog and price lists.
 * The parent relation identifies the document. Party and item are scalar
 * catalog IDs, not Customize links. The compiler checks ownership and types.
 */
interface CatalogPriceRoles {
  header: {
    party: string;
    currency: string;
    date: string;
    frozenDate: string;
  };
  line: {
    entityId: string;
    parentRelationId: string;
    item: string;
    quantity: string;
    unitPrice: string;
    listPrice: string;
    priceBasis: string;
    priceSourceRowId: string;
    priceSourceRevision: string;
    priceOverrideActor: string;
    priceListId: string;
  };
  overridePermissionId: string;
}

export function bindCatalogPricing(
  namespace: string,
  { header, line, overridePermissionId }: CatalogPriceRoles,
) {
  const id = (kind: string, local: string) => `${namespace}:${kind}.${local}`;
  const priceInCurrency = {
    headerFieldId: header.currency,
    cases: (['cad', 'usd', 'eur'] as const).map((code) => ({
      value: code.toUpperCase(),
      sourceFieldId: id('field', `item_price_${code}`),
    })),
  };
  // Price lists: the customer's active lists in the document's
  // currency, highest priority first; in each, the item's price for the
  // largest quantity break at or below the line's quantity. With none, the
  // item's own price in the document's currency applies.
  const priceLists = (pick?: 'table', constrainStoredCodes = false) => ({
    tables: {
      queryId: id('query', 'price_list_list'),
      assignment: {
        queryId: id('query', 'price_list_assignment_list'),
        relationId: id('relation', 'price_list_assignment_price_list'),
        fieldId: id('field', 'price_list_assignment_party_id'),
        headerFieldId: header.party,
      },
      match: [
        {
          fieldId: id('field', 'price_list_currency'),
          ...(constrainStoredCodes
            ? { allowedValues: priceInCurrency.cases.map((c) => c.value) }
            : {}),
          headerFieldId: header.currency,
        },
        {
          fieldId: id('field', 'price_list_status'),
          value: id('option', 'price_list_status_active'),
        },
      ],
      rankFieldId: id('field', 'price_list_priority'),
      // A picked list is named by its code.
      ...(pick
        ? {
            getQueryId: id('query', 'price_list_get'),
            labelFieldId: id('field', 'price_list_code'),
          }
        : {}),
    },
    rows: {
      queryId: id('query', 'price_list_entry_list'),
      relationId: id('relation', 'price_list_entry_price_list'),
      referenceFieldId: id('field', 'price_list_entry_item_id'),
      minimumFieldId: id('field', 'price_list_entry_minimum_quantity'),
      quantityFieldId: line.quantity,
      valueFieldId: id('field', 'price_list_entry_unit_price'),
    },
    ...(pick ? { pick } : {}),
  });
  const priceDefault = {
    referenceFieldId: line.item,
    sourceByHeader: priceInCurrency,
    tiers: priceLists(),
  };
  return {
    priceDefault,
    listPrice: {
      kind: 'derived' as const,
      referenceFieldId: line.item,
      sourceFieldId: id('field', 'item_price_cad'),
      sourceByHeader: priceInCurrency,
      tiers: priceLists(),
    },
    pickedList: {
      kind: 'derived' as const,
      referenceFieldId: line.item,
      tiers: priceLists('table'),
    },
    // Declare a separate permission for this line. No grants come from here.
    overridePermission: {
      action: 'update',
      kind: 'permissionDefinition',
      label: 'Override price',
      permissionId: overridePermissionId,
      resource: {
        kind: 'entityReference',
        schemaVersion: 'v6',
        targetId: line.entityId,
      },
      schemaVersion: 'v6',
    },
    resolvedValue: (company: {
      entityId: string;
      restrictFallbackFieldId: string;
    }) => ({
      schemaVersion: 'v6' as const,
      entityId: line.entityId,
      fieldId: line.unitPrice,
      parentRelationId: line.parentRelationId,
      referenceFieldId: line.item,
      referenceQueryId: `${namespace}:query.item_get`,
      sourceByHeader: priceInCurrency,
      tiers: priceLists(undefined, true),
      selectionPolicy: {
        headerDateFieldId: header.date,
        sourceRevisionFieldId: line.priceSourceRevision,
        frozenDateFieldId: header.frozenDate,
        rowRange: {
          fromFieldId: `${namespace}:field.price_list_entry_valid_from`,
          toFieldId: `${namespace}:field.price_list_entry_valid_to`,
        },
        assignmentRange: {
          fromFieldId: `${namespace}:field.price_list_assignment_valid_from`,
          toFieldId: `${namespace}:field.price_list_assignment_valid_to`,
        },
        companyEntityId: company.entityId,
        restrictFallbackFieldId: company.restrictFallbackFieldId,
        overridePermissionId,
        maximumReductionPercent: 0,
        refusals: {
          overlap: 'PRICE_ROW_OVERLAP',
          ambiguous: 'PRICE_ROW_AMBIGUOUS',
          belowFloor: 'PRICE_BELOW_FLOOR',
          unresolved: 'PRICE_UNRESOLVED',
        },
      },
      basisFieldId: line.priceBasis,
      sourceRowFieldId: line.priceSourceRowId,
      actorFieldId: line.priceOverrideActor,
      referenceValueFieldId: line.listPrice,
      tableFieldId: line.priceListId,
      basis: { ranked: 'list', fallback: 'item', override: 'override' },
    }),
  };
}

/**
 * What a document that is priced from the catalog lets a person choose: a
 * customer (a party with an active role of that kind), an item, a currency.
 */
export function catalogPickers(namespace: string) {
  const id = (kind: string, local: string) => `${namespace}:${kind}.${local}`;
  return {
    // Only parties with an active role of this kind. A party holding both
    // roles is offered to both documents.
    party: (role: 'customer' | 'supplier') => ({
      queryId: id('query', 'party_list'),
      getQueryId: id('query', 'party_get'),
      labelFieldIds: [id('field', 'party_name')],
      detailFieldIds: [id('field', 'party_number')],
      eligibility: {
        queryId: id('query', 'party_role_list'),
        relationId: id('relation', 'party_role_party'),
        filters: [
          {
            fieldId: id('field', 'party_role_kind'),
            value: id('option', role),
          },
          {
            fieldId: id('field', 'party_role_status'),
            value: id('option', 'active'),
          },
        ],
      },
    }),
    item: {
      queryId: id('query', 'item_list'),
      getQueryId: id('query', 'item_get'),
      labelFieldIds: [id('field', 'item_name')],
      detailFieldIds: [id('field', 'item_sku'), id('field', 'item_base_unit')],
    },
    // The stored field stays text; these are the offered codes, and CAD is
    // the declared default.
    currency: {
      kind: 'choice' as const,
      options: [
        { value: 'CAD', label: 'CAD · Canadian dollar' },
        { value: 'USD', label: 'USD · US dollar' },
        { value: 'EUR', label: 'EUR · Euro' },
      ],
      defaultValue: 'CAD',
    },
    /** The customer's own currency, which a new document starts with. */
    currencyFromFieldId: id('field', 'party_default_currency'),
  };
}

/**
 * The catalog's declaration for a document that does not exist yet: whoever
 * builds one puts its own fields in place of these names, which stand for
 * nothing in any application.
 */
export function catalogPriceSource(namespace: string) {
  const own = (name: string) => `${namespace}:priced_document.${name}`;
  const header = {
    party: own('customer'),
    currency: own('currency'),
    date: own('date'),
    frozenDate: own('frozen_date'),
  };
  const bound = bindCatalogPricing(namespace, {
    header,
    line: {
      entityId: own('line'),
      parentRelationId: own('line_parent'),
      item: own('item'),
      quantity: own('quantity'),
      unitPrice: own('unit_price'),
      listPrice: own('list_price'),
      priceBasis: own('price_basis'),
      priceSourceRowId: own('source_row'),
      priceSourceRevision: own('source_revision'),
      priceOverrideActor: own('override_actor'),
      priceListId: own('price_list'),
    },
    overridePermissionId: own('override'),
  });
  return {
    rule: bound.resolvedValue({
      entityId: `${namespace}:entity.legal_entity`,
      restrictFallbackFieldId: `${namespace}:field.legal_entity_lists_only`,
    }),
    reference: bound.listPrice,
    schedule: bound.pickedList,
    pickers: catalogPickers(namespace),
    /** The stored price an owner's price has the exact type of. */
    amountFieldId: `${namespace}:field.price_list_entry_unit_price`,
    /** Whether an ID stands for a field of the document, not of the catalog. */
    isOwn: (value: string) => value.startsWith(`${namespace}:priced_document.`),
  };
}
