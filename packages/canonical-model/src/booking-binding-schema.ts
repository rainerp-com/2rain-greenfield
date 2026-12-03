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
