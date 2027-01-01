import { z } from 'zod';
import { OLDER_RECORDS } from '../../../canonical-model/src/older-may-lack.js';
import { applyLiveChange } from '../apply/declare-live-change.js';
import { defineChangeKind } from './descriptor.js';

/** CHANGE-1: nothing is offered to a form yet (slice 4). */
export type LiveChangeOffer = never;

const step = z.union([
  z.string().max(400),
  z.strictObject({ one: z.string().max(400) }),
]);
/**
 * CHANGE-1: an earlier change ends from today, or
 * stands in another form from today. One kind for all of them: it names the
 * change by its own ID and place, and holds what it takes out of the live
 * design and what it puts in, as it was worked out when it was drafted.
 */
export const LiveChangePatch = z.strictObject({
  kind: z.literal('declareLiveChange'),
  of: z.uuid(),
  member: z.number().int().min(0).max(255).optional(),
  /** The same kind of change in another form. Absent: it ends. */
  instead: z.record(z.string(), z.unknown()).optional(),
  /** Where the other form asks more: what holds for the records that are there.
   * `every`: each of them has it, and that is counted in the go-live. */
  old: z.enum([...OLDER_RECORDS, 'every']).optional(),
  /** Written by the server when it is drafted, never by its author: what stands
   * in the place of a part that something happened with (`taken-off.ts`). */
  leaves: z
    .array(
      z.strictObject({
        member: z.number().int().min(0).max(255),
        change: z.record(z.string(), z.unknown()),
      }),
    )
    .min(1)
    .max(100)
    .optional(),
  /** Written by the server too: the later parts that stand on what ends, and go
   * with it in this one change, or stay without it in another form. */
  with: z
    .array(
      z.strictObject({
        of: z.uuid(),
        member: z.number().int().min(0).max(255),
        instead: z.record(z.string(), z.unknown()).optional(),
      }),
    )
    .min(1)
    .max(64)
    .optional(),
  /** Written by the server: what it is about and what goes with it, as people
   * read it; each of `with` has its own, in the same order. */
  names: z
    .strictObject({
      of: z.string().max(400),
      /** It ends, is there again, stands in another form, or as before that. */
      does: z.enum(['ends', 'back', 'other', 'before']),
      with: z.array(z.string().max(400)).max(64).optional(),
    })
    .optional(),
  /** Worked out by the server when it is drafted, and only copied ever after.
   * Not called `edits`: the upgrade reads those as the places of a page. */
  difference: z
    .union([
      z
        .array(
          z.strictObject({
            at: z.array(step).min(1).max(24),
            /** The digest of what stood there. */
            was: z
              .string()
              .regex(/^[0-9a-f]{64}$/u)
              .optional(),
            now: z.unknown().optional(),
            place: z.number().int().min(0).optional(),
          }),
        )
        .max(2_000),
      /** A long one, packed (`live-edits.ts`). */
      z.strictObject({
        packed: z
          .string()
          .regex(/^[\w+/]+=*$/u)
          .max(60_000),
      }),
    ])
    .optional(),
});

export const liveChangeKind = defineChangeKind({
  kind: 'declareLiveChange',
  upgrade: true,
  // Money and stock are asked of the change that it ends, before it is made. An
  // ending is left out of a design by naming it, never by an answer.
  takenOff: { holds: ['right', 'check'] },
  refusal: {
    code: 'CUSTOMIZE_LIVE_CHANGE_INVALID',
    repairable: false,
    rules: [
      'A change that ends or changes an earlier one names that change by its ID; what a later change wrote on it is taken off first.',
    ],
  },
  apply: applyLiveChange,
  drafter: {
    input: LiveChangePatch.omit({
      difference: true,
      leaves: true,
      with: true,
      names: true,
    }),
    guidance:
      'End an earlier change of this company from today, or give it another form. Name it by its ID. Publishing adds no permissions.',
    hidden: ['difference', 'leaves', 'with', 'names'],
    examples: [
      {
        kind: 'declareLiveChange',
        of: '00000000-0000-4000-8000-000000000001',
      },
    ],
  },
  builder: {
    reviewLabel: (label) =>
      label || 'Changes, or ends from today, an earlier change',
  },
});
