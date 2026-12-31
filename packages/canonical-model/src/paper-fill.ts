/**
 * BILL-IN-1: what a workflow may read from a paper, for one record type. Whoever
 * approves the workflow reads and ticks it: the fields and links a paper may
 * fill, how many papers a day and which share of the monthly limit it may cost,
 * and where the design keeps what the paper is held against. This file names no
 * type and no field; a company says all of it.
 */
import { z } from 'zod';

const id = z
  .string()
  .regex(
    /^[a-z][a-z0-9]*(?:\.[a-z][a-z0-9]*)+:[a-z][a-z0-9]*(?:[._-][a-z0-9]+)*$/u,
  );
const unique = (ids: readonly string[]) => new Set(ids).size === ids.length;
/** A field of the record a link of this type points to. */
const ofLinked = z.strictObject({ relationId: id, fieldId: id });

export const PaperFillSchema = z.strictObject({
  recordTypeId: id,
  /** Fields and links of the type and of its lines that a paper may fill. */
  fills: z.array(id).min(1).max(200).refine(unique, 'Each only once'),
  /** Where the paper itself is kept on the record. */
  file: z.strictObject({ fieldId: id, categoryId: id }).optional(),
  /** Papers that come by themselves cost money: so many are read in a day, and
   * all of them together never more than this part of the monthly limit. */
  mostADay: z.number().int().min(1).max(1000),
  sharePercent: z.number().int().min(1).max(100),
  /** What this company is also called on papers, beside its own name. */
  names: z.array(z.string().trim().min(2).max(120)).max(10).optional(),
  /** The address the linked record writes from. */
  sender: ofLinked.optional(),
  /** The account of the linked record; the run learns only whether it is the
   * same one as on the paper. */
  account: ofLinked.optional(),
});
export type PaperFill = z.infer<typeof PaperFillSchema>;

/** The most papers one approval lets a workflow read for different types. */
export const PAPER_FILL_TYPES = 8;

/** What a run gives its body of a paper: no word of the paper. */
export const PAPER_OUTCOMES = ['made', 'there', 'refused'] as const;
export type PaperOutcome = (typeof PAPER_OUTCOMES)[number];
export interface PaperTold {
  readonly outcome: PaperOutcome;
  readonly recordId: string | null;
  readonly reason: string;
  /** How many places of the draft a person has to look at. */
  readonly doubts: number;
}
export const paperToldProblem = (value: unknown): string | null => {
  const told = value as Partial<PaperTold> | null;
  return typeof told === 'object' &&
    told !== null &&
    Object.keys(told).sort().join() === 'doubts,outcome,reason,recordId' &&
    (PAPER_OUTCOMES as readonly unknown[]).includes(told.outcome) &&
    typeof told.reason === 'string' &&
    Number.isInteger(told.doubts) &&
    told.doubts! >= 0 &&
    (told.doubts === 0 || told.outcome === 'made') &&
    (told.outcome === 'made'
      ? typeof told.recordId === 'string'
      : told.recordId === null ||
        (told.outcome === 'there' && typeof told.recordId === 'string'))
    ? null
    : 'readPaper gives {outcome: "made" | "there" | "refused", recordId, reason, doubts}; only "made", and "there" where it may be opened, names a record, and only "made" has doubts, a whole number';
};

interface Ref {
  readonly targetId: string;
}
interface Design {
  readonly entities: readonly {
    readonly entityId: string;
    readonly label: string;
    readonly lifecycle?: string;
  }[];
  readonly fields: readonly {
    readonly fieldId: string;
    readonly lifecycle?: string;
    readonly entity: Ref;
    readonly fieldType: { readonly kind: string };
  }[];
  readonly relations: readonly {
    readonly relationId: string;
    readonly lifecycle?: string;
    readonly ownership: string;
    readonly sourceEntity: Ref;
    readonly targetEntity: Ref;
  }[];
}
const live = (one: { readonly lifecycle?: string }) =>
  one.lifecycle === undefined || one.lifecycle === 'active';

/** The kinds of lines that belong to a record of this type. */
export const paperLineTypes = (
  { relations }: Pick<Design, 'relations'>,
  recordTypeId: string,
): readonly string[] => [
  ...new Set(
    relations.flatMap((one) =>
      live(one) &&
      one.ownership === 'parentScopedChild' &&
      one.targetEntity.targetId === recordTypeId
        ? [one.sourceEntity.targetId]
        : [],
    ),
  ),
];

/** Why papers cannot be read into this type as it stands now, or null. */
export function paperFillProblem(
  definition: unknown,
  fill: PaperFill,
): string | null {
  const design = definition as Design;
  const type = design.entities.find(
    (one) => live(one) && one.entityId === fill.recordTypeId,
  );
  if (!type)
    return 'It reads papers into a record type that is not there any more.';
  const types = new Set([
    type.entityId,
    ...paperLineTypes(design, type.entityId),
  ]);
  const own = new Set([
    ...design.fields.flatMap((one) =>
      live(one) && types.has(one.entity.targetId) ? [one.fieldId] : [],
    ),
    ...design.relations.flatMap((one) =>
      live(one) &&
      types.has(one.sourceEntity.targetId) &&
      !types.has(one.targetEntity.targetId)
        ? [one.relationId]
        : [],
    ),
  ]);
  const gone = fill.fills.find((one) => !own.has(one));
  if (gone)
    return `It fills ${gone} of “${type.label}” from papers, and that is no field or link of it or of its lines.`;
  for (const [what, at] of [
    ['the address a paper came from', fill.sender],
    ['the account number', fill.account],
  ] as const) {
    if (!at) continue;
    const link = design.relations.find(
      (one) =>
        live(one) &&
        one.relationId === at.relationId &&
        one.sourceEntity.targetId === type.entityId,
    );
    const field = design.fields.find(
      (one) =>
        live(one) &&
        one.fieldId === at.fieldId &&
        one.entity.targetId === link?.targetEntity.targetId,
    );
    if (!link || field?.fieldType.kind !== 'textFieldType')
      return `It compares ${what} of “${type.label}” with a text of a linked record, and that is not there any more.`;
    if (!fill.fills.includes(at.relationId))
      return `It compares ${what} through a link that papers do not fill.`;
  }
  return null;
}
