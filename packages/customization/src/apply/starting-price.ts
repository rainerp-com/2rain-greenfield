/**
 * PRICE-LIST-ANY-1: the part of "What a field starts as" that starts it from a
 * price. It says which link names the item, whose price it is, which quantity
 * and which day; the binder in the canonical model stays the authority.
 */
import { currencyBindingOf } from '../../../canonical-model/src/line-totals.js';
import type {
  DeclaredPrices,
  StartingValueDeclaration,
} from '../../../canonical-model/src/starting-value-schema.js';
import type { SingleCustomizationPatch } from '../patch.js';
import {
  parentOf,
  PRICE_LISTS,
  priceListSource,
  priceQuestions,
  SUPPLIER_PRICE_TYPE,
  SUPPLIER_PRICES,
  supplierPriceSource,
} from '../price-list-source.js';
import {
  type Json,
  type Outcome,
  isTenantId,
  list,
  namespaceOf,
  recordTypeEntityId,
} from './shared.js';

type Patch = Extract<SingleCustomizationPatch, { kind: 'declareStartingValue' }>;
export const TODAY = 'today';

export const startsFromPrice = (from: string | undefined) =>
  from !== undefined &&
  [PRICE_LISTS, SUPPLIER_PRICES].includes(from.split(' ')[0]!);

const targetOf = (value: unknown) => String((value as Json).targetId);

type Price = Required<Pick<StartingValueDeclaration, 'prices'>> &
  Pick<StartingValueDeclaration, 'relationId' | 'sourceFieldId' | 'names'>;

export function startingPrice(
  authored: Json,
  patch: Patch,
  field: Json,
  nameOfLink: (relationId: string) => string,
  /** Applies other changes of Customize to the same design. */
  make: (
    authored: Json,
    patches: readonly SingleCustomizationPatch[],
  ) => Outcome | null,
): Price | string | Outcome {
  const label = String(field.label);
  const [kind, itemLink = ''] = patch.from!.split(' ');
  const asked = priceQuestions(authored, patch.entity, nameOfLink);
  if (!asked)
    return `“${label}” can start from a price where its record has a link to an item, and it or the record it belongs to has one to a customer or supplier.`;
  if (
    [patch.markUp, patch.percent, patch.atLeast, patch.otherwise].some(
      (one) => one !== undefined,
    ) ||
    patch.otherwiseAmount !== undefined
  )
    return 'A price from a list is taken as it is: leave the mark-up, the lowest value and the other source empty.';
  const among = (
    choices: readonly { readonly value: string }[],
    value: string | undefined,
  ): value is string => choices.some((one) => one.value === value);
  if (!among(asked.items, itemLink))
    return 'Choose the link that names the item.';
  if (!among(asked.quantities, patch.quantityField))
    return 'Choose the quantity the price is for.';
  if (!among(asked.parties, patch.whose))
    return kind === PRICE_LISTS
      ? 'Choose whose price it is: the customer.'
      : 'Choose whose price it is: the supplier.';
  if (patch.day === undefined)
    return 'Choose which day counts: a date, or today.';
  if (patch.day !== TODAY && !among(asked.days, patch.day))
    return 'Choose one of the listed dates, or today.';
  if (patch.lastPrice !== undefined && kind !== SUPPLIER_PRICES)
    return 'The last price paid belongs to what a supplier asks. Leave it empty for price lists.';
  if (patch.lastPrice !== undefined && !asked.lastPaid)
    return 'The last price paid is known only for lines that count as on order on the Buying worklist.';

  const parent = parentOf(authored, patch.entity);
  /** Whether it stands on the record its lines belong to. */
  const via = (owner: string): string[] =>
    owner === patch.entity || !parent ? [] : [parent.relationId];
  const ownerOf = (section: 'fields' | 'relations', id: string) => {
    const row = list(authored, section).find(
      (one) => one[section === 'fields' ? 'fieldId' : 'relationId'] === id,
    )!;
    return targetOf(section === 'fields' ? row.entity : row.sourceEntity);
  };

  let found: ReturnType<typeof priceListSource>;
  if (kind === PRICE_LISTS) {
    found = priceListSource(authored);
    if (!found) return 'This application has no price lists to start from.';
  } else {
    const entity = recordTypeEntityId(
      namespaceOf(authored),
      SUPPLIER_PRICE_TYPE.label,
    );
    if (!list(authored, 'entities').some((one) => one.entityId === entity)) {
      const made = supplierPriceType(authored, patch, entity, make);
      if (made) return made;
    }
    found = supplierPriceSource(entity, patch.lastPrice === 'yes');
  }

  // Money names its currency; for a plain number it is the one currency its
  // record, or the one it belongs to, has.
  let currency: DeclaredPrices['currency'];
  if (currencyBindingOf(authored as never, field as never) === null) {
    const codes = list(authored, 'logicalFields').filter(
      (one) => one.logicalType === 'currencyCode',
    );
    const named = [patch.entity, ...(parent ? [parent.entityId] : [])].flatMap(
      (owner) =>
        codes
          .filter((one) =>
            list(authored, 'fields').some(
              (row) =>
                row.fieldId === one.fieldId && targetOf(row.entity) === owner,
            ),
          )
          .map((one) => ({ via: via(owner), fieldId: String(one.fieldId) })),
    );
    if (named.length !== 1)
      return `“${label}” is a plain number, and its record names ${named.length ? 'more than one currency' : 'no currency'}, so it is not known in which one a price would be. Use an amount of money.`;
    [currency] = named;
  }
  const unitFieldId = `${patch.entity.replace(':entity.', ':field.')}_unit`;
  const unit = list(authored, 'fields').some(
    (one) =>
      one.fieldId === unitFieldId &&
      (one.fieldType as Json).kind === 'textFieldType' &&
      one.lifecycle !== 'retired',
  );
  // Nothing found is left empty and said, so it must be allowed to be empty.
  if (field.presence === 'required') field.presence = 'optional';
  return {
    relationId: itemLink,
    sourceFieldId: found.priceFieldId,
    names: {
      source: kind === PRICE_LISTS ? 'Price lists' : SUPPLIER_PRICE_TYPE.label,
    },
    prices: {
      source: found.source,
      quantityFieldId: patch.quantityField,
      ...(unit ? { unitFieldId } : {}),
      party: {
        via: via(ownerOf('relations', patch.whose)),
        relationId: patch.whose,
      },
      day:
        patch.day === TODAY
          ? null
          : { via: via(ownerOf('fields', patch.day)), fieldId: patch.day },
      ...(currency ? { currency } : {}),
    },
  };
}

/** "Supplier prices", where the company has none yet: an ordinary record type
 * of its own, with its own rights. */
function supplierPriceType(
  authored: Json,
  patch: Patch,
  entity: string,
  make: Parameters<typeof startingPrice>[4],
): Outcome | null {
  const [namespace] = entity.split(':');
  const owner = list(authored, 'entities').find(
    (one) => one.entityId === patch.entity,
  );
  const link = (label: string, target: string) =>
    ({
      kind: 'addLink',
      entity,
      target: `${namespace!}:entity.${target}`,
      label,
      required: true,
    }) as unknown as SingleCustomizationPatch;
  return make(authored, [
    {
      kind: 'addRecordType',
      label: SUPPLIER_PRICE_TYPE.label,
      companyOwnership:
        isTenantId(patch.entity) && owner?.companyOwnership === 'entityOwned'
          ? 'entityOwned'
          : 'tenantShared',
      fields: SUPPLIER_PRICE_TYPE.fields.map((one) => ({ ...one })),
    } as unknown as SingleCustomizationPatch,
    link(SUPPLIER_PRICE_TYPE.item, 'item'),
    link(SUPPLIER_PRICE_TYPE.supplier, 'party'),
  ]);
}
