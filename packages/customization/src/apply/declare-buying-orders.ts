import {
  BUYING_ORDER_LIST,
  buyingOrdersOf,
  type BuyingOrdersDeclaration,
} from '../../../canonical-model/src/buying-orders.js';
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

/** Every record type an owner built whose lines count as on order. */
export function buyingOrderHosts(def: Row): BuyingOrderHost[] {
  const relations = rows(def, 'relations');
  const labels = relationLabels(def);
  const ordering = buyingOrdersOf(def)?.flow.figureId;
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
      target(r.targetEntity) === `${entityId.split(':')[0]!}:entity.location` &&
      r.ownership === 'reference' &&
      r.cardinality === 'manyToOne',
  );
  const place = places.length === 1 ? String(places[0]!.relationId) : undefined;
  const into: BuyingOrdersDeclaration = {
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
  // What must be filled and nobody would fill: said now, not at each press.
  const filled = new Set<string>([
    ...Object.values(into),
    flow.quantityFieldId,
    flow.itemRelationId,
    flow.parentRelationId,
  ]);
  const empty = [
    ...[...header, ...line]
      .filter(
        (f) => f.presence === 'required' && !filled.has(String(f.fieldId)),
      )
      // A stage is set by the record's own lifecycle.
      .filter((f) => f.fieldId !== flow.stateFieldId)
      .map((f) => String(f.label)),
    ...links
      .filter((r) => r.required === true && !filled.has(String(r.relationId)))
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
    `Customize then offers the list “What to order” with the button “Order”, under “New list: What must be ordered”: a person ticks items, says how many and from whom, reads one draft “${label}” for each supplier and confirms. All of them are made or none. They stay drafts: nothing is sent, received or posted.`,
    `It offers what brings an item up to its level, or to its minimum without one, or covers open orders; what is on order and what stands on drafts of “${label}” counts already.`,
    `“${relationLabels(to)(after.supplier)}” is the item’s preferred supplier or the last one.${
      after.price
        ? ` “${String(field(after.price))}” starts with the price of the last “${label}” placed with that supplier.`
        : ' It fills in no price.'
    }${after.expected ? ` “${String(field(after.expected))}” starts with today plus the item’s lead time.` : ''}`,
    `It needs the right to create “${label}” and its lines, which some roles have already. No permission is added.`,
  ];
}
