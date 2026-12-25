import { z } from 'zod';
import {
  billsOfOrdered,
  orderedCostsOf,
} from '../../../canonical-model/src/ordered-cost.js';
import { applyOrderedCost } from '../apply/declare-ordered-cost.js';
import { isTenantId } from '../apply/shared.js';
import { relationLabels } from '../relation-labels.js';
import { defineChangeKind } from './descriptor.js';
import { draftId } from './draft-ids.js';

interface Choice {
  readonly value: string;
  readonly label: string;
}
/** A record type that collects costs, and one link by which orders name it. */
export interface OrderedCostOffer {
  readonly entityId: string;
  readonly label: string;
  readonly link: string;
  readonly linkLabel: string;
  readonly orderLabel: string;
  readonly amounts: readonly Choice[];
  readonly stages: readonly Choice[];
  /** It counts already; saying it again changes it. */
  readonly counts: boolean;
}

/** The persisted member, and the drafter input. */
export const OrderedCostPatch = z.strictObject({
  kind: z.literal('declareOrderedCost'),
  /** The record type whose cost is told. */
  entity: draftId,
  /** From an order's line to that record, or to a line of it. */
  link: draftId,
  /** Not `amount`: in an approval that is an object (declareBuyingOrders). */
  lineAmount: draftId.optional(),
  stages: z.array(draftId).max(12).optional(),
  remove: z.literal('yes').optional(),
});

type Row = Readonly<Record<string, unknown>>;
const ref = (value: unknown) => String((value as Row | undefined)?.targetId);

export function orderedCostOffers(definition: Row): OrderedCostOffer[] {
  const rows = (key: string) =>
    ((definition[key] ?? []) as readonly Row[]).filter(
      (row) => row.lifecycle !== 'retired',
    );
  const relations = rows('relations');
  const labels = relationLabels(definition);
  const label = (id: string) =>
    String(rows('entities').find((e) => e.entityId === id)?.label ?? id);
  const parentOf = (id: string) => {
    const parent = relations.find(
      (r) => r.ownership === 'parentScopedChild' && ref(r.sourceEntity) === id,
    );
    return parent && ref(parent.targetEntity);
  };
  const said = new Set(
    orderedCostsOf(definition).map(({ relationId }) => relationId),
  );
  return rows('costObjects')
    .map((type) => String(type.entityId))
    .filter(isTenantId)
    .flatMap((entityId) =>
      relations.flatMap((link): OrderedCostOffer[] => {
        const target = ref(link.targetEntity);
        const line = ref(link.sourceEntity);
        const order = parentOf(line);
        const machine = rows('stateMachines').find(
          (m) => ref(m.entity) === order,
        );
        if (
          link.cardinality !== 'manyToOne' ||
          link.ownership !== 'reference' ||
          (target !== entityId && parentOf(target) !== entityId) ||
          !order ||
          !machine ||
          !billsOfOrdered(definition, entityId, line).length
        )
          return [];
        return [
          {
            entityId,
            label: label(entityId),
            link: String(link.relationId),
            linkLabel: labels(String(link.relationId)),
            orderLabel: label(order),
            amounts: rows('fields')
              .filter((field) => {
                const type = field.fieldType as Row;
                return (
                  ref(field.entity) === line &&
                  type.kind === 'exactDecimalFieldType' &&
                  type.scale === 2
                );
              })
              .map((field) => ({
                value: String(field.fieldId),
                label: String(field.label),
              })),
            stages: (machine.states as readonly Row[]).map((state) => ({
              value: String(state.stateId),
              label: String(state.label),
            })),
            counts: said.has(String(link.relationId)),
          },
        ];
      }),
    )
    .filter(({ amounts }) => amounts.length)
    .sort((a, b) =>
      `${a.label} ${a.orderLabel}`.localeCompare(`${b.label} ${b.orderLabel}`),
    );
}

/** SMALL-GAPS-271 descriptor: one schema for the form and the drafter. */
export const orderedCostKind = defineChangeKind({
  kind: 'declareOrderedCost',
  upgrade: true,
  refusal: {
    code: 'CUSTOMIZE_ORDERED_COST_INVALID',
    repairable: false,
    rules: [
      'What is ordered counts for a record type you built that collects costs, by a link from the lines of an order to it or to a line of it. Choose an amount with two decimal places on that line and at least one stage of the order; the order has a currency. A supplier’s bill must be able to take its place: its lines need a link to the ordered line and the record as their cost.',
    ],
  },
  replayEntity: (patch) => patch.entity,
  targets: { key: 'orderedCostOffers', offers: orderedCostOffers },
  apply: applyOrderedCost,
  drafter: {
    input: OrderedCostPatch,
    guidance:
      'Use declareOrderedCost when work or services ordered from somebody else should count for a job, project or other record from the order on, before the bill comes ("the grinding is ordered at 120, show it in the cost of the job"). `entity` is the record that collects costs, `link` the listed link from the order line to it, `lineAmount` the listed amount of that line and `stages` the listed stages of the order at which it counts: ask which ones when the request does not say. The page then shows posted cost, ordered and not billed, and both together, each under its name. An issued bill whose line names the ordered line takes its place; void, it counts again. Nothing is posted. Naming the same `link` again changes it; `remove: "yes"` takes it off. When no offer is listed, the bill lines lack a link to the order line or the record as their cost: say so.',
    examples: [
      {
        kind: 'declareOrderedCost',
        entity: 'northstar.app:entity.custom_example',
        link: 'northstar.app:relation.custom_example_orders_lines_example',
        lineAmount: 'northstar.app:field.custom_example_orders_lines_amount',
        stages: ['northstar.app:state.custom_example_orders_open'],
      },
    ],
  },
  builder: {
    listed: true,
    reviewLabel: () => 'Ordered cost',
    fields: [
      {
        name: 'lineAmount',
        label: 'What an ordered line comes to',
        control: 'select',
        options: (offer) => (offer as OrderedCostOffer).amounts,
      },
      {
        name: 'stages',
        label: 'It counts while the order is',
        control: 'checkboxes',
        options: (offer) => (offer as OrderedCostOffer).stages,
      },
      {
        name: 'remove',
        label: 'Take it off instead',
        control: 'select',
        options: () => [{ value: 'yes', label: 'Yes, take it off' }],
      },
    ],
    offerInput: (offer) => ({
      entity: (offer as OrderedCostOffer).entityId,
      link: (offer as OrderedCostOffer).link,
    }),
    offerLabel: (offer) => {
      const { label, orderLabel, linkLabel, counts } =
        offer as OrderedCostOffer;
      return `${label}: what is ordered on ${orderLabel} (${linkLabel})${counts ? ', counts already' : ''}`;
    },
  },
});
