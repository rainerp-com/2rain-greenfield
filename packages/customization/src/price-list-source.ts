/**
 * PRICE-LIST-ANY-1: what a line can start from when it starts from a price:
 * the price lists of the catalog, exactly as the documents priced from them
 * declare them, or the prices suppliers ask, a record type of the company.
 */
import type { SurfaceDocumentEditor } from '@north-star/canonical-model';
import {
  catalogPricingOf,
  catalogPricingProblem,
} from '../../canonical-model/src/catalog-pricing.js';
import { isItemEntity } from '../../canonical-model/src/item-costs.js';
import { slug } from '../../canonical-model/src/record-field.js';
import { itemFlowsOf } from '../../canonical-model/src/item-flow.js';
import {
  pricedValues,
  type DeclaredPrices,
} from '../../canonical-model/src/starting-value-schema.js';
import type { CompiledPricedValue } from '../../canonical-model/src/line-totals.js';

type Row = Readonly<Record<string, unknown>>;
export type PriceSource = DeclaredPrices['source'];
/** The two words a source of a price begins with, in place of a link. */
export const PRICE_LISTS = 'priceLists';
export const SUPPLIER_PRICES = 'supplierPrices';

const rows = (def: unknown, key: string) => {
  const found = (def as Row | null)?.[key];
  return (Array.isArray(found) ? found : []) as readonly Row[];
};
const target = (value: unknown) =>
  String((value as Row | undefined)?.targetId ?? '');
const active = (row: Row) => row.lifecycle !== 'retired';
const own = (id: string) => /:(?:entity|field|relation)\.custom_/u.test(id);

/** Room for a word more within the label of a field. */
export const NAME_ROOM = 66;
/** The field beside a price that keeps every place one may have. */
export function everyPlaceField(entityId: string, label: string) {
  const name = `${label.slice(0, NAME_ROOM).trim()} exact`;
  return {
    name,
    fieldId: `${entityId.replace(':entity.', ':field.')}_${slug(name)}`,
  };
}

/** The price lists of this design, or null where it has none to price with. */
export function priceListSource(
  def: unknown,
): { readonly source: PriceSource; readonly priceFieldId: string } | null {
  const catalog = catalogPricingProblem(def) ? null : catalogPricingOf(def);
  const rule = pricedValues(
    rows(def, 'resolvedValues') as unknown as CompiledPricedValue[],
  ).find((one) => {
    const { entityId } = one as unknown as { readonly entityId: string };
    return !own(entityId) && one.selectionPolicy;
  }) as
    | (Pick<
        CompiledPricedValue,
        'selectionPolicy' | 'sourceByHeader' | 'tableFieldId'
      > & {
        readonly tiers: {
          readonly tables: {
            readonly queryId: string;
            readonly rankFieldId: string;
            readonly match: readonly {
              readonly fieldId: string;
              readonly value?: string;
              readonly headerFieldId?: string;
            }[];
            readonly assignment: {
              readonly relationId: string;
              readonly fieldId: string;
            };
          };
          readonly rows: {
            readonly relationId: string;
            readonly referenceFieldId: string;
            readonly minimumFieldId: string;
            readonly valueFieldId: string;
          };
        };
      })
    | undefined;
  // What names a list to a person stands on the page that shows it.
  const named = rows(def, 'surfaces')
    .flatMap(
      (surface) =>
        (surface.documentEditor as SurfaceDocumentEditor | undefined)
          ?.lineFields ?? [],
    )
    .map(({ fieldId, presentation }) =>
      fieldId === rule?.tableFieldId && presentation && 'tiers' in presentation
        ? presentation.tiers?.tables.labelFieldId
        : undefined,
    )
    .find((id) => id !== undefined);
  const parts = catalog
    ? {
        ...catalog,
        name: catalog.tables.labelFieldId,
        currencyFieldId: catalog.tables.currencyFieldId,
        match: catalog.tables.match,
        own: catalog.currency.options,
        policy: catalog.selectionPolicy,
      }
    : rule && named
      ? {
          ...rule.tiers,
          name: named,
          currencyFieldId: rule.tiers.tables.match.find(
            ({ headerFieldId }) =>
              headerFieldId === rule.sourceByHeader.headerFieldId,
          )?.fieldId,
          match: rule.tiers.tables.match.flatMap(({ fieldId, value }) =>
            value === undefined ? [] : [{ fieldId, value }],
          ),
          own: rule.sourceByHeader.cases,
          policy: rule.selectionPolicy!,
        }
      : null;
  if (!parts?.currencyFieldId) return null;
  const { policy, tables, rows: prices } = parts;
  return {
    priceFieldId: prices.valueFieldId,
    source: {
      kind: 'lists',
      relationId: prices.relationId,
      itemFieldId: prices.referenceFieldId,
      minimumFieldId: prices.minimumFieldId,
      range: policy.rowRange,
      rankFieldId: tables.rankFieldId,
      nameFieldId: parts.name,
      currencyFieldId: parts.currencyFieldId,
      match: [...parts.match],
      assignment: {
        relationId: tables.assignment.relationId,
        partyFieldId: tables.assignment.fieldId,
        range: policy.assignmentRange,
      },
      own: parts.own.map(({ value, sourceFieldId }) => ({
        code: value,
        fieldId: sourceFieldId,
      })),
      onlyLists: {
        entityId: policy.companyEntityId,
        fieldId: policy.restrictFallbackFieldId,
      },
    },
  };
}

/** The record type that holds what suppliers ask, as this change makes it. */
export const SUPPLIER_PRICE_TYPE = {
  label: 'Supplier prices',
  item: 'Item',
  supplier: 'Supplier',
  fields: [
    { label: 'Name', type: 'text', required: true },
    { label: 'Currency', type: 'currency', required: true },
    { label: 'Price', type: 'decimal', scale: 6, required: true },
    { label: 'From quantity', type: 'decimal', scale: 4, required: true },
    { label: 'Valid from', type: 'date' },
    { label: 'Valid to', type: 'date' },
    { label: 'Supplier item number', type: 'text' },
    { label: 'Days to deliver', type: 'number' },
  ],
} as const;

/** Its fields and links by the names this change gives them; whether they are
 * all there is asked of the design by whoever reads it. */
export function supplierPriceSource(
  entityId: string,
  lastPaid: boolean,
): { readonly source: PriceSource; readonly priceFieldId: string } {
  const field = (local: string) =>
    `${entityId.replace(':entity.', ':field.')}_${local}`;
  const link = (local: string) =>
    `${entityId.replace(':entity.', ':relation.')}_${local}`;
  return {
    priceFieldId: field('price'),
    source: {
      kind: 'offers',
      itemRelationId: link('item'),
      partyRelationId: link('supplier'),
      minimumFieldId: field('from_quantity'),
      range: {
        fromFieldId: field('valid_from'),
        toFieldId: field('valid_to'),
      },
      currencyFieldId: field('currency'),
      numberFieldId: field('supplier_item_number'),
      daysFieldId: field('days_to_deliver'),
      ...(lastPaid ? { lastPaid: true as const } : {}),
    },
  };
}

export interface PriceChoice {
  readonly value: string;
  readonly label: string;
}
/** What a price of one record type can be asked with. */
export interface PriceQuestions {
  /** Links to an item. */
  readonly items: readonly PriceChoice[];
  readonly quantities: readonly PriceChoice[];
  /** Whose price: links to a customer or supplier, of the record or of the
   * one its lines belong to. */
  readonly parties: readonly PriceChoice[];
  readonly days: readonly PriceChoice[];
  readonly lists: boolean;
  /** Its lines count as on order, so a last price paid is known. */
  readonly lastPaid: boolean;
}

/** The record type a line table belongs to, with the link that says so. */
export function parentOf(def: unknown, entityId: string) {
  const link = rows(def, 'relations').find(
    (one) =>
      active(one) &&
      one.ownership === 'parentScopedChild' &&
      one.required === true &&
      target(one.sourceEntity) === entityId,
  );
  return link
    ? {
        relationId: String(link.relationId),
        entityId: target(link.targetEntity),
      }
    : null;
}

/** The questions of a price on this record type; null: no item, or nobody to
 * have a price for. */
export function priceQuestions(
  def: unknown,
  entityId: string,
  nameOfLink: (relationId: string) => string,
): PriceQuestions | null {
  const parent = parentOf(def, entityId);
  const typeName = (id: string) =>
    String(rows(def, 'entities').find((e) => e.entityId === id)?.label ?? id);
  const links = (from: string) =>
    rows(def, 'relations').filter(
      (one) =>
        active(one) &&
        one.ownership === 'reference' &&
        one.cardinality === 'manyToOne' &&
        target(one.sourceEntity) === from,
    );
  const choice = (id: string, from: string) => ({
    value: id,
    label: `${nameOfLink(id)}${from === entityId ? '' : ` of ${typeName(from)}`}`,
  });
  const at = [entityId, ...(parent ? [parent.entityId] : [])];
  const items = links(entityId)
    .filter((one) => isItemEntity(target(one.targetEntity)))
    .map((one) => choice(String(one.relationId), entityId));
  const parties = at.flatMap((from) =>
    links(from)
      .filter((one) => target(one.targetEntity).endsWith(':entity.party'))
      .map((one) => choice(String(one.relationId), from)),
  );
  if (!items.length || !parties.length) return null;
  const money = new Set(
    rows(def, 'logicalFields')
      .filter((one) => one.logicalType === 'money')
      .map((one) => String(one.fieldId)),
  );
  const fieldsOf = (from: string, kinds: readonly string[]) =>
    rows(def, 'fields').filter(
      (one) =>
        active(one) &&
        target(one.entity) === from &&
        kinds.includes(String((one.fieldType as Row).kind)),
    );
  return {
    items,
    parties,
    quantities: fieldsOf(entityId, [
      'exactDecimalFieldType',
      'integerFieldType',
    ])
      .filter(
        (one) =>
          !money.has(String(one.fieldId)) &&
          !String(one.fieldId).endsWith('_line_number'),
      )
      .map((one) => ({
        value: String(one.fieldId),
        label: String(one.label),
      })),
    days: at.flatMap((from) =>
      fieldsOf(from, ['dateFieldType']).map((one) => ({
        value: String(one.fieldId),
        label: `${String(one.label)}${from === entityId ? '' : ` of ${typeName(from)}`}`,
      })),
    ),
    lists: priceListSource(def) !== null,
    lastPaid:
      !!parent &&
      itemFlowsOf(def).some(
        (flow) =>
          flow.direction === 'supply' &&
          flow.parentRelationId === parent.relationId,
      ),
  };
}
