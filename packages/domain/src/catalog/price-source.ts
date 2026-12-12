/**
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
      kind: 'derived',
      referenceFieldId: line.item,
      sourceFieldId: id('field', 'item_price_cad'),
      sourceByHeader: priceInCurrency,
      tiers: priceLists(),
    },
    pickedList: {
      kind: 'derived',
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
