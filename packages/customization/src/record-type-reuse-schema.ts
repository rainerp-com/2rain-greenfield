import { z } from 'zod';
import {
  canonicalId,
  label,
} from '../../canonical-model/src/record-members.js';

/**
 * SHARED-RECORD-TYPE-1: the owner's choice for one incoming record type
 * whose meaning an existing record type already has (two business setups
 * that each bring an Invoice). It rides an incoming change set (`reuse`) and
 * is resolved before drafting into ordinary members (record-type-reuse.ts);
 * the recorded change never carries it. The recorded change carries the
 * resolution's report instead (`reuseReport`), so every approver sees it.
 *
 * A part is named the way the owner sees it: a field or link by its label, a
 * line table by its label, a rule by the name the comparison lists.
 */
export const ReusePartChoiceSchema = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('map'),
    to: canonicalId.describe(
      'The existing field ID (or link relation ID) the incoming part becomes.',
    ),
  }),
  z.strictObject({
    kind: z.literal('add'),
    label: label
      .optional()
      .describe(
        'A field, link or line table: add it to the existing record type as new (a label already taken there must be changed). A rule: apply it to the existing record type (it changes that type for everyone using it).',
      ),
  }),
  z.strictObject({ kind: z.literal('leaveOut') }),
]);

export const ReusePartSchema = z.strictObject({
  part: z.enum(['field', 'link', 'lineTable', 'rule']),
  name: z.string().trim().min(1).max(120),
  choice: ReusePartChoiceSchema,
});

export const RecordTypeReuseSchema = z.strictObject({
  incoming: label.describe(
    'The label of a record type this change set adds (addRecordType).',
  ),
  use: z.discriminatedUnion('kind', [
    z.strictObject({
      kind: z.literal('existing'),
      entity: canonicalId.describe(
        'The existing record type (built in Customize) the incoming one becomes.',
      ),
      parts: z.array(ReusePartSchema).max(64).optional(),
    }),
    z.strictObject({ kind: z.literal('keepBoth'), label }),
  ]),
});

export const RecordTypeReuseListSchema = z
  .array(RecordTypeReuseSchema)
  .min(1)
  .max(8);

const text = z.string().min(1).max(600);

/**
 * The resolution's report, as recorded with the change (never sent by a
 * caller: the draft refuses an incoming `reuseReport`). Each part says what
 * it became: the existing part's identity and label.
 */
export const ReuseReportSchema = z.strictObject({
  incoming: label,
  use: z.enum(['existing', 'keepBoth']),
  entity: canonicalId,
  /** The existing record type's label, or the label the kept type gets. */
  label,
  parts: z
    .array(
      z.strictObject({
        part: z.enum(['field', 'link', 'lineTable', 'rule']),
        name: text,
        outcome: z.enum(['same', 'mapped', 'added', 'leftOut']),
        to: canonicalId.optional(),
        toLabel: text.optional(),
        reasons: z.array(text).max(8).optional(),
      }),
    )
    .max(128),
});

export const ReuseReportListSchema = z.array(ReuseReportSchema).min(1).max(8);

export type ReusePartChoice = z.infer<typeof ReusePartChoiceSchema>;
export type ReusePart = z.infer<typeof ReusePartSchema>;
export type RecordTypeReuse = z.infer<typeof RecordTypeReuseSchema>;
export type ReuseReport = z.infer<typeof ReuseReportSchema>;
export type ReportedPart = ReuseReport['parts'][number];
