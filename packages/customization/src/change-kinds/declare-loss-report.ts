import { z } from 'zod';

import {
  lossReportsOf,
  lossRoles,
  lossPriceFields,
} from '../../../canonical-model/src/loss-report.js';
import { applyLossReport } from '../apply/declare-loss-report.js';
import { isTenantId } from '../apply/shared.js';
import { relationLabels } from '../relation-labels.js';
import { defineChangeKind } from './descriptor.js';
import { draftId } from './draft-ids.js';

interface Choice {
  readonly id: string;
  readonly label: string;
}
/** A record type that books a single unit, handed over and returned. */
export interface LossReportOffer {
  readonly entityId: string;
  readonly label: string;
  readonly slotId: string;
  readonly unit: string;
  readonly customers: readonly Choice[];
  readonly prices: readonly Choice[];
  readonly roles: readonly Choice[];
  /** It has one already: choosing again changes it. */
  readonly declared: boolean;
}

/** Everybody who has every right the press needs, or nobody: taken off. */
export const LOSS_REPORT_ANYBODY = '*';
export const LOSS_REPORT_NOBODY = '-';

/** The persisted member, and the drafter input (the model emits it as is). */
export const LossReportPatch = z.strictObject({
  kind: z.literal('declareLossReport'),
  entity: draftId,
  /** The booked role: the field for the unit. */
  slot: draftId,
  customer: draftId,
  /** The money field of the unit. */
  price: draftId,
  /** A listed staff role, `*` or `-`. */
  who: z.string().min(1).max(64),
});

type Row = Record<string, unknown>;
export function lossReportOffers(
  definition: Readonly<Record<string, unknown>>,
): LossReportOffer[] {
  const list = (key: string) => (definition[key] ?? []) as readonly Row[];
  const nameOf = (id: string) =>
    String(list('entities').find((e) => e.entityId === id)?.label ?? id);
  const labels = relationLabels(definition);
  const roles = [
    { id: LOSS_REPORT_ANYBODY, label: 'Anybody who has every right it needs' },
    ...list('staffRoles').map((role) => ({
      id: String(role.roleKey),
      label: `Only people in the role ${String(role.label)}`,
    })),
  ];
  return list('entities')
    .filter(
      (entity) =>
        entity.lifecycle !== 'retired' && isTenantId(String(entity.entityId)),
    )
    .flatMap((entity) => {
      const entityId = String(entity.entityId);
      return lossRoles(definition, entityId).map(({ slotId, unitEntityId }) => {
        const declared = lossReportsOf(definition).some(
          (r) => r.entityId === entityId && r.slotId === slotId,
        );
        return {
          entityId,
          label: String(entity.label),
          slotId,
          unit: nameOf(unitEntityId),
          customers: list('relations')
            .filter(
              (r) =>
                r.lifecycle !== 'retired' &&
                r.ownership === 'reference' &&
                r.cardinality === 'manyToOne' &&
                (r.sourceEntity as Row).targetId === entityId &&
                String((r.targetEntity as Row).targetId).endsWith(
                  ':entity.party',
                ),
            )
            .map((r) => ({
              id: String(r.relationId),
              label: labels(String(r.relationId)),
            })),
          prices: lossPriceFields(definition, unitEntityId).map((f) => ({
            id: String(f.fieldId),
            label: String(f.label ?? f.fieldId),
          })),
          roles: declared
            ? [
                ...roles,
                { id: LOSS_REPORT_NOBODY, label: 'Nobody: take it off again' },
              ]
            : roles,
          declared,
        };
      });
    })
    .sort((left, right) => left.label.localeCompare(right.label));
}

const choices =
  (of: 'customers' | 'prices' | 'roles') => (offer: unknown) =>
    (offer as LossReportOffer)[of].map(({ id, label }) => ({
      value: id,
      label,
    }));

/** CHANGE-KIND-SCAFFOLD-1 descriptor: one schema for the form and the drafter. */
export const lossReportKind = defineChangeKind({
  kind: 'declareLossReport',
  upgrade: true,
  refusal: {
    code: 'CUSTOMIZE_LOSS_REPORT_INVALID',
    repairable: false,
    rules: [
      'declareLossReport names a listed record type, its booked role, its link to the customer, a money field with two decimals on the booked unit, and who may press it: a listed staff role, * for anybody who has every right it needs, or - to take it off. When the record type lacks something the operation needs, it is refused and each missing part is named.',
    ],
  },
  replayEntity: (patch) => patch.entity,
  targets: { key: 'lossReportOffers', offers: lossReportOffers },
  apply: (authored, patch) => applyLossReport(authored, patch),
  drafter: {
    input: LossReportPatch,
    guidance:
      'Use declareLossReport when an owner wants to record that a booked unit that is out will not come back. It adds "Report lost" to the page of a listed record type. What the press does is fixed and cannot be configured: the booking and its rent end on the loss date, the unit leaves stock at its cost, one invoice with the rent and the replacement price is issued, later bookings are marked as needing another unit, and Undo takes all of it back. The five members are the only choices. It adds no permission, account or tax rule; the person needs every right each part already has. If something is missing the refusal names it: draft that first.',
    examples: [
      {
        kind: 'declareLossReport',
        entity: 'northstar.app:entity.custom_example',
        slot: 'northstar.app:slot.custom_example_unit',
        customer: 'northstar.app:relation.custom_example_customer',
        price: 'northstar.app:field.custom_example_unit_price',
        who: '*',
      },
    ],
  },
  builder: {
    reviewLabel: (label) => `A unit of “${label}” can be reported lost`,
    fields: [
      {
        name: 'customer',
        label: 'Who is billed',
        control: 'select',
        required: true,
        options: choices('customers'),
      },
      {
        name: 'price',
        label: 'The replacement price on the unit',
        control: 'select',
        required: true,
        options: choices('prices'),
      },
      {
        name: 'who',
        label: 'Who may press it',
        control: 'select',
        required: true,
        options: choices('roles'),
      },
    ],
    offerInput: (offer) => ({
      entity: (offer as LossReportOffer).entityId,
      slot: (offer as LossReportOffer).slotId,
    }),
    offerLabel: (offer) =>
      `${(offer as LossReportOffer).label}: ${(offer as LossReportOffer).unit}`,
    listed: true,
  },
});
