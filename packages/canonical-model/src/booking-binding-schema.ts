import { z } from 'zod';

const id = z
  .string()
  .max(180)
  .regex(
    /^[a-z][a-z0-9]*(?:\.[a-z][a-z0-9]*)+:[a-z][a-z0-9]*(?:[._-][a-z0-9]+)*$/u,
  );

const eligibilityFields = {
  workFields: z
    .array(id)
    .min(1)
    .max(16)
    .refine((ids) => new Set(ids).size === ids.length),
  fieldId: id,
};
export const BookingResourceEligibility = z.discriminatedUnion('source', [
  z.strictObject({
    ...eligibilityFields,
    source: z.literal('candidate'),
    required: z.boolean(),
  }),
  z.strictObject({
    ...eligibilityFields,
    source: z.literal('related'),
    required: z.literal(false),
    relationId: id,
    queryId: id,
  }),
]);
export type ResourceEligibility = z.infer<typeof BookingResourceEligibility>;

export const BookingResourceBlocks = z.strictObject({
  fieldId: id,
  values: z
    .array(id)
    .nonempty()
    .refine((values) => new Set(values).size === values.length),
});

/** Resolved inputs to a single operation in a booking slot. The immutable
 * release supplies the slot, both endpoint types, permissions and pack dials. */
const commitment = z.strictObject({
  bindingVersion: z.literal('booking.commitment/v1'),
  declarationRevision: id,
  slotRevision: id,
  slotId: id,
  resourceEntity: id,
  resourceEligibility: BookingResourceEligibility.optional(),
  resourceBlocks: BookingResourceBlocks.optional(),
  ownerEntity: id,
  ownerReadPermission: id,
  resourceReadPermission: id,
  operation: z.enum([
    'hold',
    'confirm',
    'cancel',
    'changeInterval',
    'setCapacity',
  ]),
  kind: z.enum(['unit', 'pool', 'class']),
  fulfilmentMode: z.enum(['tracked', 'scheduled']),
  maxBackdateDays: z.int().min(0).max(31),
  holdSeconds: z.int().min(1).max(86400),
  unit: z.string().min(1).max(120),
  scale: z.int().min(0).max(18),
});
const fulfilment = commitment.extend({
  bindingVersion: z.literal('booking.fulfilment/v1'),
  operation: z.enum([
    'start',
    'return',
    'swap',
    'pause',
    'resume',
    'noShow',
    'changeQuantity',
    'correctActuals',
    'recordExisting',
  ]),
  stewardPermission: id,
  maxCorrectionAgeDays: z.int().nonnegative(),
});
const kit = commitment.extend({
  bindingVersion: z.literal('booking.kit/v1'),
  operation: z.enum(['hold', 'confirm', 'cancel']),
  memberOperations: z.array(id).min(1).max(20),
});
const exactSet = kit.extend({
  bindingVersion: z.literal('booking.exactSet/v1'),
  kind: z.literal('unit'),
  setId: id,
  setRevision: id,
  usageQueryId: id.optional(),
  availabilityQueries: z.array(id).min(2).max(20).optional(),
  slots: z
    .array(id)
    .min(2)
    .max(20)
    .refine((slots) => new Set(slots).size === slots.length),
  memberOperations: z.array(id).min(2).max(20),
});
export const ExactResourceOffers = z.object({
  resources: z.array(
    z.object({ recordId: z.string(), fits: z.boolean().optional() }),
  ),
});
export const SavedExactBooking = z.object({
  bookingId: z.uuid(),
  revision: z.int().positive(),
  slotId: id,
  groupId: z.uuid(),
  state: z.string(),
  set: z.object({
    id,
    revision: id,
    ownerEntity: id,
    slots: z.array(id).min(1),
  }),
  resourceId: z.uuid(),
  agreed: z.object({ start: z.string(), end: z.string() }),
});
export type SavedBooking = z.infer<typeof SavedExactBooking>;
export const ExactOwnerUsage = z.object({
  ownerScope: z.object({ companyId: z.uuid() }),
  bookings: z.array(z.unknown()),
});
const owner = {
  operationId: id,
  recordId: z.uuid(),
  expectedOwnerRevision: z.int().positive(),
};
const endpoint = z.iso.datetime({ offset: true });
const interval = z.strictObject({
  kind: z.enum(['time', 'date']),
  start: z.string().min(1),
  end: z.string().min(1),
  startOffsetSeconds: z.int().optional(),
  endOffsetSeconds: z.int().optional(),
});
export const ExactSetHoldInput = z.strictObject({
  companyId: z.uuid(),
  calendar: z.strictObject({ id: z.uuid(), version: z.int().positive() }),
  members: z
    .array(
      z.strictObject({
        ...owner,
        resourceId: z.uuid(),
        quantity: z.literal('1'),
        interval,
        reviewed: z.strictObject({ start: endpoint, end: endpoint }),
      }),
    )
    .min(2)
    .max(20),
});
export const ExactSetChangeInput = z.strictObject({
  companyId: z.uuid(),
  groupId: z.uuid(),
  reason: z.string().optional(),
  members: z
    .array(
      z.strictObject({
        ...owner,
        bookingId: z.uuid(),
        bookingRevision: z.int().positive(),
      }),
    )
    .min(2)
    .max(20),
});
export function exactSetArguments(
  operation: 'hold' | 'confirm' | 'cancel',
  args: unknown,
) {
  return (
    operation === 'hold' ? ExactSetHoldInput : ExactSetChangeInput
  ).safeParse(args);
}

/** G19: assign, release or move one place of a class claim; edit stored
 * membership (owner = the class record); or book a member out for an outage,
 * releasing the places on it in the same command. */
const classCommand = commitment.extend({
  bindingVersion: z.literal('booking.class/v1'),
  operation: z.enum([
    'assignUnit',
    'releaseUnit',
    'addMember',
    'removeMember',
    'recordOutage',
  ]),
  kind: z.literal('class'),
  memberEntity: id,
  memberReadPermission: id,
});
export const BookingOperationBinding = z
  .discriminatedUnion('bindingVersion', [
    commitment,
    fulfilment,
    kit,
    exactSet,
    classCommand,
  ])
  .refine((binding) => binding.kind === 'pool' || binding.scale === 0)
  .refine(
    (binding) =>
      binding.operation !== 'setCapacity' ||
      (binding.kind === 'pool' &&
        binding.resourceEntity === binding.ownerEntity),
  );
export type BookingOperationBinding = z.infer<typeof BookingOperationBinding>;
