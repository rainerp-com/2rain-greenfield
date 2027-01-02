import { mustBeGiven } from '../../../canonical-model/src/older-may-lack.js';
import { STOCK_PART } from '../../../canonical-model/src/stock-part-ids.js';
import {
  BUYING_ORDER_LIST,
  buyingOrdersOf,
  type BuyingOrdersDeclaration,
} from '../../../canonical-model/src/buying-orders.js';
import {
  countsNeed,
  type EnoughDeclaration,
  type EnoughSizes,
} from '../../../canonical-model/src/enough.js';
import { madePlanDeclared } from '../../../canonical-model/src/made-plan.js';
import {
  itemFlowsOf,
  type ItemFlowRead,
} from '../../../canonical-model/src/item-flow.js';
import type { SingleCustomizationPatch } from '../patch.js';
import { relationLabels } from '../relation-labels.js';
import {
  type Json,
  type Outcome,
  isTenantId,
  list,
  refusal,
} from './shared.js';

/**
 * BUY-FROM-LIST-1: one key on the Buying worklist, `ordersInto`: into which
 * record type its rows are ordered. It names a record type an owner built
 * whose lines count there as on order, so what is ordered counts from then on.
 * It adds no action and no permission: an order is made with the right to
 * create that record type and its lines, as when a person types it.
 */
export interface BuyingOrderChoice {
  readonly value: string;
  readonly label: string;
}
export interface BuyingOrderHost {
  readonly entityId: string;
  readonly label: string;
  /** The Buying worklist orders into it already. */
  readonly ordering: boolean;
  readonly suppliers: readonly BuyingOrderChoice[];
  readonly prices: readonly BuyingOrderChoice[];
  readonly amounts: readonly BuyingOrderChoice[];
  readonly dates: readonly BuyingOrderChoice[];
  /** BUY-ENOUGH-1: numbers that can say what is enough of an item, those of a
   * supplier and an item, and days of the orders that need goods. */
  readonly numbers: readonly BuyingOrderChoice[];
  readonly supplierNumbers: readonly BuyingOrderChoice[];
  readonly needed: readonly BuyingOrderChoice[];
  readonly flow: ItemFlowRead;
  readonly lineEntityId: string;
}

type Row = Readonly<Json>;
const target = (value: unknown) =>
  String((value as { targetId?: unknown } | undefined)?.targetId);
const active = (row: Row) => row.lifecycle !== 'retired';
const rows = (def: Row, key: string) =>
  ((def[key] ?? []) as readonly Row[]).filter(active);
const fieldOf = (entityId: string, local: string) =>
  `${entityId.replace(':entity.', ':field.')}_${local}`;

/** Fields a person writes: the platform fills the others itself. */
export function writable(def: Row, entityId: string) {
  const written = new Set(
    ['derivedDecimals', 'derivedTotals', 'rollups'].flatMap((key) =>
      ((def[key] ?? []) as readonly Row[]).map((d) => String(d.fieldId)),
    ),
  );
  return rows(def, 'fields').filter(
    (f) => target(f.entity) === entityId && !written.has(String(f.fieldId)),
  );
}
const kindOf = (field: Row) => String((field.fieldType as Row).kind);

/** The one link of a record type to another; with two, nobody guesses. */
const linkTo = (def: Row, from: string, to: string) =>
  rows(def, 'relations').filter(
    (r) =>
      target(r.sourceEntity) === from &&
      target(r.targetEntity) === to &&
      r.cardinality === 'manyToOne' &&
      r.ownership === 'reference',
  );
/**
 * BUY-ENOUGH-1: where a number about an item can stand: a field a company added
 * to the item, or one of a record type of its own that links to one item and,
 * for a supplier's number, to one supplier. Lines of a record are none.
 */
interface NumberPlace {
  readonly fields: readonly BuyingOrderChoice[];
  readonly item: string | null;
  readonly supplier: string | null;
}
function numberPlaces(def: Row, namespace: string): readonly NumberPlace[] {
  const item = STOCK_PART.thing.in(namespace);
  const partner = STOCK_PART.partner.in(namespace);
  const numbers = (entityId: string, of: string, own: boolean) =>
    writable(def, entityId)
      .filter(
        (f) =>
          ['exactDecimalFieldType', 'integerFieldType'].includes(kindOf(f)) &&
          (!own || isTenantId(String(f.fieldId))),
      )
      .map((f) => ({
        value: String(f.fieldId),
        label: `${String(f.label)} of ${of}`,
      }));
  // A record type with lines of its own that count is an order, no price or term.
  const counted = new Set(
    itemFlowsOf(def).map((f) =>
      target(
        rows(def, 'relations').find((r) => r.relationId === f.parentRelationId)
          ?.targetEntity,
      ),
    ),
  );
  return rows(def, 'entities').flatMap((entity): NumberPlace[] => {
    const entityId = String(entity.entityId);
    if (entityId === item)
      return [
        { fields: numbers(item, 'the item', true), item: null, supplier: null },
      ];
    const [link, ...more] = linkTo(def, entityId, item);
    const suppliers = linkTo(def, entityId, partner);
    const isLine = rows(def, 'relations').some(
      (r) =>
        target(r.sourceEntity) === entityId &&
        r.ownership === 'parentScopedChild',
    );
    return isTenantId(entityId) &&
      !isLine &&
      link &&
      !more.length &&
      suppliers.length < 2 &&
      !counted.has(entityId)
      ? [
          {
            fields: numbers(entityId, String(entity.label), false),
            item: String(link.relationId),
            supplier: suppliers[0] ? String(suppliers[0].relationId) : null,
          },
        ]
      : [];
  });
}
/** Dates of the records whose lines are promised, and of those lines. */
export const neededDays = (def: Row, but?: string): BuyingOrderChoice[] =>
  itemFlowsOf(def).flatMap((flow) => {
    const parent = rows(def, 'relations').find(
      (r) => r.relationId === flow.parentRelationId,
    );
    const entity = rows(def, 'entities').find(
      (e) => e.entityId === target(parent?.targetEntity),
    );
    if (flow.direction !== 'demand' || !parent || !entity) return [];
    const entityId = String(entity.entityId);
    return entityId === but
      ? []
      : [
          [entityId, ` of ${String(entity.label)}`],
          [
            target(parent.sourceEntity),
            ` on each line of ${String(entity.label)}`,
          ],
        ].flatMap(([id, more]) =>
          writable(def, id!)
            .filter((f) => kindOf(f) === 'dateFieldType')
            .map((f) => ({
              value: String(f.fieldId),
              label: `${String(f.label)}${more!}`,
            })),
        );
  });

/** Every record type an owner built whose lines count as on order. */
export function buyingOrderHosts(def: Row): BuyingOrderHost[] {
  const relations = rows(def, 'relations');
  const labels = relationLabels(def);
  const ordering = buyingOrdersOf(def)?.flow.figureId;
  let shared: Pick<
    BuyingOrderHost,
    'numbers' | 'supplierNumbers' | 'needed'
  > | null = null;
  const enoughOf = (namespace: string) => {
    if (shared) return shared;
    const places = numberPlaces(def, namespace);
    const of = (supplier: boolean) =>
      places
        .filter((one) => (one.supplier !== null) === supplier)
        .flatMap(({ fields }) => fields);
    return (shared = {
      numbers: of(false),
      supplierNumbers: of(true),
      needed: neededDays(def),
    });
  };
  return itemFlowsOf(def).flatMap((flow) => {
    const parent = relations.find(
      (r) => r.relationId === flow.parentRelationId,
    );
    const entityId = target(parent?.targetEntity);
    const lineEntityId = target(parent?.sourceEntity);
    const entity = rows(def, 'entities').find((e) => e.entityId === entityId);
    if (flow.direction !== 'supply' || !entity || !isTenantId(entityId))
      return [];
    const decimals = writable(def, lineEntityId).filter(
      (f) =>
        kindOf(f) === 'exactDecimalFieldType' &&
        f.fieldId !== flow.quantityFieldId &&
        f.fieldId !== flow.settledFieldId,
    );
    const choice = (f: Row) => ({
      value: String(f.fieldId),
      label: String(f.label),
    });
    return [
      {
        entityId,
        label: String(entity.label),
        ordering: flow.figureId === ordering,
        flow,
        lineEntityId,
        suppliers: relations
          .filter(
            (r) =>
              target(r.sourceEntity) === entityId &&
              r.cardinality === 'manyToOne' &&
              r.ownership === 'reference' &&
              target(r.targetEntity) ===
                `${entityId.split(':')[0]!}:entity.party`,
          )
          .map((r) => ({
            value: String(r.relationId),
            label: labels(String(r.relationId)),
          })),
        prices: decimals.map(choice),
        // Money in cents: the only amount quantity times price is rounded to.
        amounts: decimals
          .filter((f) => (f.fieldType as Row).scale === 2)
          .map(choice),
        dates: [entityId, lineEntityId].flatMap((id) =>
          writable(def, id)
            .filter((f) => kindOf(f) === 'dateFieldType')
            .map((f) => ({
              value: String(f.fieldId),
              label: `${String(f.label)}${id === entityId ? '' : ' (on each line)'}`,
            })),
        ),
        ...enoughOf(entityId.split(':')[0]!),
      },
    ];
  });
}

const fail = (sentence: string) =>
  refusal('CUSTOMIZE_BUYING_ORDERS_INVALID', sentence);

export function applyBuyingOrders(
  authored: Json,
  patch: Extract<SingleCustomizationPatch, { kind: 'declareBuyingOrders' }>,
): Outcome | null {
  const host = buyingOrderHosts(authored).find(
    (h) => h.entityId === patch.entity,
  );
  if (!host)
    return fail(
      `Choose a record type you built whose lines count as on order on the Buying worklist (${patch.entity}).`,
    );
  const surfaces = list(authored, 'surfaces');
  const write = (into: BuyingOrdersDeclaration | undefined) => {
    authored.surfaces = surfaces.map((surface) => {
      if (!String(surface.surfaceId).endsWith(`:surface.${BUYING_ORDER_LIST}`))
        return surface;
      const next = { ...(surface.list as Json) };
      delete next.ordersInto;
      return {
        ...surface,
        list: { ...next, ...(into && { ordersInto: into }) },
      };
    });
    return null;
  };
  if (patch.ordering === 'no' && madePlanDeclared(authored))
    return fail(
      `The plan for made parts orders into ${host.label}. Take that plan off first.`,
    );
  if (patch.ordering === 'no')
    return host.ordering
      ? write(undefined)
      : fail(
          `The Buying worklist does not order into ${host.label}, so there is nothing to take off.`,
        );
  const other = buyingOrderHosts(authored).find((h) => h.ordering);
  if (other && other.entityId !== host.entityId)
    return fail(
      `The Buying worklist orders into ${other.label} already. Take that off first: with two kinds of order one item could be ordered twice.`,
    );
  const among = (
    choices: readonly BuyingOrderChoice[],
    value: string | undefined,
  ) => value === undefined || choices.some((c) => c.value === value);
  if (patch.supplier === undefined || !among(host.suppliers, patch.supplier))
    return fail(`Choose the link of ${host.label} that names its supplier.`);
  if (!among(host.prices, patch.price))
    return fail(
      `Choose a number on the lines of ${host.label} for the price of one, or none.`,
    );
  if (!among(host.amounts, patch.lineAmount))
    return fail(
      `Choose a number with two decimal places on the lines of ${host.label} for the amount, or none.`,
    );
  if (
    patch.lineAmount !== undefined &&
    (patch.price === undefined || patch.price === patch.lineAmount)
  )
    return fail(
      'The amount is the quantity times the price of one. Choose a price of its own too.',
    );
  if (!among(host.dates, patch.expected))
    return fail(
      `Choose a date of ${host.label} or of its lines for when it is expected, or none.`,
    );

  const enough = enoughOf(authored, host, patch);
  if ('status' in enough) return enough;

  const { entityId, lineEntityId, flow } = host;
  const header = writable(authored, entityId);
  const line = writable(authored, lineEntityId);
  const own = (fields: readonly Row[], id: string, kind: string) =>
    fields.some((f) => f.fieldId === id && kindOf(f) === kind) ? id : undefined;
  const text = 'textFieldType';
  const name = own(header, fieldOf(entityId, 'name'), text);
  const lineNumber = own(
    line,
    fieldOf(lineEntityId, 'line_number'),
    'integerFieldType',
  );
  if (!name || !lineNumber)
    return fail(
      `${host.label} needs a name, and its lines a number, to be made from a list.`,
    );
  const currency = own(header, fieldOf(entityId, 'currency'), text);
  const description = own(line, fieldOf(lineEntityId, 'description'), text);
  const unit = own(line, fieldOf(lineEntityId, 'unit'), text);
  const links = rows(authored, 'relations').filter((r) =>
    [entityId, lineEntityId].includes(target(r.sourceEntity)),
  );
  const places = links.filter(
    (r) =>
      target(r.targetEntity) === STOCK_PART.place.in(entityId.split(':')[0]!) &&
      r.ownership === 'reference' &&
      r.cardinality === 'manyToOne',
  );
  const place = places.length === 1 ? String(places[0]!.relationId) : undefined;
  const filling: Omit<BuyingOrdersDeclaration, 'enough'> = {
    figure: flow.figureId,
    supplier: patch.supplier,
    ...(place && { place }),
    name,
    ...(currency && { currency }),
    ...(patch.expected && { expected: patch.expected }),
    lineNumber,
    ...(description && { description }),
    ...(unit && { unit }),
    ...(patch.price && { price: patch.price }),
    ...(patch.lineAmount && { amount: patch.lineAmount }),
  };
  const into: BuyingOrdersDeclaration = {
    ...filling,
    ...(Object.keys(enough).length && { enough }),
  };
  // What must be filled and nobody would fill: said now, not at each press.
  const filled = new Set<string>([
    ...Object.values(filling).filter((id) => id !== undefined),
    flow.quantityFieldId,
    flow.itemRelationId,
    flow.parentRelationId,
  ]);
  const empty = [
    ...[...header, ...line]
      .filter((f) => mustBeGiven(f) && !filled.has(String(f.fieldId)))
      // A stage is set by the record's own lifecycle.
      .filter((f) => f.fieldId !== flow.stateFieldId)
      .map((f) => String(f.label)),
    ...links
      .filter((r) => mustBeGiven(r) && !filled.has(String(r.relationId)))
      .map((r) => relationLabels(authored)(String(r.relationId))),
  ];
  if (empty.length)
    return fail(
      `${host.label} cannot be made from the list: ${empty.map((label) => `“${label}”`).join(', ')} must be filled in and nothing on the list gives it. Choose it here, or make it optional first.`,
    );
  if (JSON.stringify(buyingOrdersDeclaredIn(surfaces)) === JSON.stringify(into))
    return fail(
      `The Buying worklist orders into ${host.label} in this way already.`,
    );
  return write(into);
}
/** BUY-ENOUGH-1: what a company said is enough, or why it cannot be read. */
function enoughOf(
  authored: Json,
  host: BuyingOrderHost,
  patch: Extract<SingleCustomizationPatch, { kind: 'declareBuyingOrders' }>,
): EnoughDeclaration | Extract<Outcome, { status: unknown }> {
  const places = numberPlaces(authored, host.entityId.split(':')[0]!);
  const at = (value: string | undefined, supplier: boolean) =>
    value === undefined
      ? undefined
      : (places.find(
          (one) =>
            (one.supplier !== null) === supplier &&
            one.fields.some((f) => f.value === value),
        ) ?? null);
  const asked = [
    ['smallest', patch.supplierSmallest, true, 'the smallest order'],
    ['pack', patch.supplierPack, true, 'the pack size'],
    ['smallest', patch.smallest, false, 'the smallest order'],
    ['pack', patch.pack, false, 'the pack size'],
  ] as const;
  const sizes: { -readonly [K in keyof EnoughSizes]: EnoughSizes[K] }[] = [];
  for (const [key, value, supplier, words] of asked) {
    const place = at(value, supplier);
    if (place === undefined) continue;
    if (place === null)
      return fail(
        supplier
          ? `Choose a listed number for ${words} of a supplier: one on a record type you built that links to one supplier and one item.`
          : `Choose a listed number for ${words}: one you added to the item, or on a record type you built that links to one item.`,
      );
    const known = sizes.find(
      (one) =>
        (one.item ?? null) === place.item &&
        (one.supplier ?? null) === place.supplier,
    );
    if (known) known[key] = value;
    else
      sizes.push({
        [key]: value,
        ...(place.item && { item: place.item }),
        ...(place.supplier && { supplier: place.supplier }),
      });
  }
  const spare = at(patch.spare, false);
  if (spare === null)
    return fail(
      'Choose a listed number for the spare amount: one you added to the item, or on a record type you built that links to one item.',
    );
  if (
    patch.neededOn !== undefined &&
    !host.needed.some(({ value }) => value === patch.neededOn)
  )
    return fail(
      'Choose a date of the orders whose lines are promised for when they are needed, or none.',
    );
  const twice = (...all: readonly (string | undefined)[]) =>
    all.some((id, at) => id !== undefined && all.indexOf(id) !== at);
  const same =
    twice(patch.smallest, patch.pack, patch.spare) ||
    twice(patch.supplierSmallest, patch.supplierPack);
  if (same)
    return fail(
      'The smallest order, the pack size and the spare amount each stand in a field of their own.',
    );
  const enough: EnoughDeclaration = {
    ...(sizes.length && { sizes }),
    ...(spare && {
      spare: { field: patch.spare!, ...(spare.item && { item: spare.item }) },
    }),
    ...(patch.usedDays && { usedDays: Number(patch.usedDays) }),
    ...(patch.neededOn && { neededOn: patch.neededOn }),
  };
  return patch.neededOn !== undefined && !countsNeed(enough)
    ? fail(
        'The day goods are needed counts only beside a spare amount or the days over which use is counted. Name one of them too.',
      )
    : enough;
}
const buyingOrdersDeclaredIn = (surfaces: readonly Json[]) =>
  (
    surfaces.find((s) =>
      String(s.surfaceId).endsWith(`:surface.${BUYING_ORDER_LIST}`),
    )?.list as Json | undefined
  )?.ordersInto;

/** What the approver reads when it is added, changed or taken off. */
export function buyingOrdersSentences(from: Row, to: Row): string[] {
  const before = buyingOrdersOf(from);
  const after = buyingOrdersOf(to);
  if (JSON.stringify(before) === JSON.stringify(after)) return [];
  const labelOf = (def: Row) =>
    buyingOrderHosts(def).find((h) => h.ordering)?.label ?? 'orders';
  if (!after)
    return [
      `The Buying worklist no longer makes a “${labelOf(from)}”. What was made stays.`,
    ];
  const field = (id: string | undefined) =>
    rows(to, 'fields').find((f) => f.fieldId === id)?.label;
  const label = labelOf(to);
  return [
    `Customize then offers the list “What to order” with the button “Order”, under “New list: What must be ordered”: a person ticks items, says how many and from whom, reads one draft “${label}” for each supplier${after.expected && countsNeed(after.enough ?? null) ? ', and for each day goods can be here where that day stands on the order,' : ''} and confirms. All of them are made or none. They stay drafts: nothing is sent, received or posted.`,
    `It offers what brings an item up to its level, or to its minimum without one, or covers open orders; what is on order and what stands on drafts of “${label}” counts already.`,
    `“${relationLabels(to)(after.supplier)}” is the item’s preferred supplier or the last one.${
      after.price
        ? ` “${String(field(after.price))}” starts with the price of the last “${label}” placed with that supplier.`
        : ' It fills in no price.'
    }${after.expected ? ` “${String(field(after.expected))}” starts with today plus the item’s lead time.` : ''}`,
    ...enoughSentences(to, after.enough),
    `It needs the right to create “${label}” and its lines, which some roles have already. No permission is added.`,
  ];
}
/** BUY-ENOUGH-1: what it counts and rounds by, for whoever approves. */
function enoughSentences(
  def: Row,
  enough: EnoughDeclaration | undefined,
): string[] {
  if (!enough) return [];
  const labelOf = (id: string) => {
    const field = rows(def, 'fields').find((f) => f.fieldId === id);
    const on = rows(def, 'entities').find(
      (e) => e.entityId === target(field?.entity),
    );
    return `“${String(field?.label)}” of ${String(on?.label)}`;
  };
  const named = (key: 'smallest' | 'pack') =>
    (enough.sizes ?? [])
      .flatMap((one) => one[key] ?? [])
      .map(labelOf)
      .join(', else ');
  const [smallest, pack] = [named('smallest'), named('pack')];
  return [
    ...(smallest || pack
      ? [
          `What is proposed to buy or to make is rounded up${smallest ? ` to the smallest order (${smallest})` : ''}${smallest && pack ? ' and then' : ''}${pack ? ` to whole packs (${pack})` : ''}, counted in the item’s own unit, and says so. A person can order less: that is said, never refused. The list “Order lines below what is sold” shows such lines.`,
        ]
      : []),
    ...(countsNeed(enough)
      ? [
          `It also proposes what is needed until goods ordered today can be here${
            enough.usedDays
              ? `: what was taken or shipped, less what was put back, in the ${String(enough.usedDays)} whole days before today, for each delivery day of the item. An item that did not move before those days has too little history, and the list says so. Where more is promised by then, that counts instead, never both`
              : ''
          }${enough.spare ? `${enough.usedDays ? '; ' : ': '}and keeps the spare amount ${labelOf(enough.spare.field)}` : ''}. What is on the way but comes later than that day does not count for it, and each figure of the sum is shown.${
            enough.neededOn
              ? ` An order needs its goods on ${labelOf(enough.neededOn)}; without that day, now.`
              : ' What is promised counts as needed now, unless the plan for made parts names the day.'
          }`,
          ...(madePlanDeclared(def) || enough.usedDays
            ? [
                `“What to order” and the plan for made parts then rest on ${[
                  ...(enough.usedDays ? ['the movements of stock'] : []),
                  ...(madePlanDeclared(def)
                    ? ['the records that make something and the parts lists']
                    : []),
                ].join(
                  ', ',
                )} as well: whoever may not read all of these loses the whole list, also one they had before. It says so and shows no smaller number.`,
              ]
            : []),
        ]
      : []),
  ];
}
