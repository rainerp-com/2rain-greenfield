import { COMPANY_ACCESS_INDEX } from '@north-star/canonical-model';

import { applyCustomizationPatches } from './apply.js';
import { recordTypeEntityId, slug } from './apply/shared.js';
import { slotExchangeMember } from './booking-slot-exchange.js';
import { draftSlotStock, slotStockTargets } from './booking-slot-stock.js';
import {
  bookableResourceTargets,
  bookingOwnerTargets,
  draftBookableResource,
  draftBookingSlot,
} from './booking-slot.js';
import type { CustomizationPatch } from './patch.js';

/**
 * UNIT-STOCK-2: the signed-in Builder's guided design "Bookings that move
 * stock", as one change: a record type whose records are booked by name and
 * are also stock (its item, where it sits and where it is when it is out, each
 * a required link), the record type that books them, the tracked booking, and
 * the stock its Hand over and Return move. Every part is the ordinary member
 * the Customize forms and the assistant draft.
 */
export interface StockedBookingChoice {
  /** The record type that is booked. */
  readonly record: string;
  readonly itemLink: string;
  readonly homeLink: string;
  readonly outLink: string;
  /** BOOKING-TIMES-1: days a hand-over or return may be recorded late, as the
   * booking role itself takes it. Absent: the same day only. */
  readonly lateDays?: number;
  /** UNIT-EXCHANGE-1: the booked one can be exchanged for another. */
  readonly exchange?: true;
}
export const STOCKED_BOOKING_LINKS = Object.freeze({
  itemLink: 'Stock item',
  homeLink: 'Kept at',
  outLink: 'Out at',
});

export type StockLinkNames = Omit<StockedBookingChoice, 'record'>;

/** The booked record type's three required links: its item and two places. */
export function stockLinkMembers(booked: string, names: StockLinkNames) {
  const link = (label: string, target: string) => ({
    kind: 'addLink' as const,
    entity: booked,
    label,
    target: `${booked.split(':')[0]!}:entity.${target}`,
    required: true,
  });
  return [
    link(names.itemLink, 'item'),
    link(names.homeLink, 'location'),
    link(names.outLink, 'location'),
  ];
}

/** What Hand over and Return of `slotId` move, over the design as applied so
 * far; null when a named link is not one the stock form lists. */
export function slotStockMembers(
  applied: unknown,
  slotId: string,
  names: StockLinkNames,
) {
  const targets = slotStockTargets(applied);
  const target = targets.find((t) => t.slotId === slotId);
  const [item, home, out] = [names.itemLink, names.homeLink, names.outLink].map(
    (name) =>
      [...(target?.items ?? []), ...(target?.locations ?? [])].find(
        (l) => l.label === name,
      ),
  );
  if (!item || !home || !out) return null;
  return draftSlotStock(targets, {
    action: 'linkStock',
    slotId,
    item: item.id,
    location: home.id,
    outLocation: out.id,
  });
}

export function draftStockedBooking(
  authored: unknown,
  label: string,
  choice: StockedBookingChoice,
): CustomizationPatch | null {
  const names = [
    label,
    choice.record,
    choice.itemLink,
    choice.homeLink,
    choice.outLink,
  ];
  if (
    !names.every(
      (name) =>
        typeof name === 'string' &&
        name === name.trim() &&
        name.length > 0 &&
        name.length <= 80,
    )
  )
    return null;
  const base = authored as {
    readonly package: { readonly namespace: string };
    readonly entities: readonly { readonly entityId: string }[];
  };
  const ns = base.package.namespace;
  const owner = recordTypeEntityId(ns, label);
  const booked = recordTypeEntityId(ns, choice.record);
  if (
    owner === booked ||
    base.entities.some((e) => e.entityId === owner || e.entityId === booked)
  )
    return null;
  const type = (name: string) => ({
    kind: 'addRecordType' as const,
    label: name,
    companyOwnership: 'entityOwned' as const,
    companyAccessIndex: COMPANY_ACCESS_INDEX,
    fields: [{ label: 'Name', type: 'text' as const, required: true }],
  });
  const patches: CustomizationPatch[] = [
    type(choice.record),
    ...stockLinkMembers(booked, choice),
    type(label),
  ] as CustomizationPatch[];
  const applied = () => {
    const result = applyCustomizationPatches(
      authored as never,
      patches,
      undefined,
      true,
    );
    return result.status === 'applied' ? (result.authored as never) : null;
  };
  try {
    const types = applied();
    if (!types) return null;
    const resources = bookableResourceTargets(types);
    const resource = draftBookableResource(resources, {
      kind: 'declareBookableResource',
      bookableResource: { action: 'declare', entityId: booked },
    });
    const slot = draftBookingSlot(
      resources,
      bookingOwnerTargets(types),
      {
        kind: 'declareBookingSlot',
        bookingSlot: {
          action: 'declare',
          ownerEntityId: owner,
          resourceEntityId: booked,
          role: slug(choice.record).slice(0, 40),
          roleLabel: choice.record,
          fulfilment: 'tracked',
          ...(choice.lateDays && { maxBackdateDays: choice.lateDays }),
        },
      },
      [resource],
    );
    patches.push(resource, slot);
    const roles = applied();
    if (!roles) return null;
    const stock = slotStockMembers(roles, slot.slotId, choice);
    if (!stock) return null;
    patches.push(...stock);
    if (choice.exchange) patches.push(slotExchangeMember(slot.slotId, true));
  } catch {
    // Two links of one name, or a name the forms refuse: not a design.
    return null;
  }
  return { kind: 'changeSet', patches } as CustomizationPatch;
}

/** Whether a member lets a booked record be exchanged. */
export const allowsExchange = (
  member: { readonly kind: string } | undefined,
): member is SlotExchangeMember =>
  member?.kind === 'addBookingSlotTasks' &&
  !!(member as { choices?: { exchange?: unknown } }).choices?.exchange;
type SlotExchangeMember = ReturnType<typeof slotExchangeMember>;

/** The named choices of such a change, to rebuild it from (never its IDs). */
export function stockedBookingTerms(
  patches: readonly { readonly kind: string }[],
): { readonly label: string; readonly choice: StockedBookingChoice } | null {
  const exchange = allowsExchange(patches[8]);
  const [record, item, home, out, owner] = patches as readonly {
    readonly kind: string;
    readonly label?: string;
  }[];
  if (
    patches.length !== (exchange ? 9 : 8) ||
    record?.kind !== 'addRecordType' ||
    owner?.kind !== 'addRecordType' ||
    ![item, home, out].every((l) => l?.kind === 'addLink') ||
    patches[6]!.kind !== 'declareBookingSlot'
  )
    return null;
  const lateDays = Number(
    (patches[6] as { choices?: { maxBackdateDays?: unknown } }).choices
      ?.maxBackdateDays ?? 0,
  );
  return {
    label: String(owner.label),
    choice: {
      record: String(record.label),
      itemLink: String(item!.label),
      homeLink: String(home!.label),
      outLink: String(out!.label),
      ...(lateDays && { lateDays }),
      ...(exchange && { exchange }),
    },
  };
}
