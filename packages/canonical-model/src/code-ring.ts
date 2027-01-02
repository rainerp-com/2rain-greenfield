/**
 * RING-1: the ring around a company's own code. Nobody can say by reading what
 * any program will do, so nobody tries. The program STATES, beside its code and
 * written in the same step, which boxes it reads and which it has to have, what
 * it may answer for each box, every reason for a no with what helps then, and
 * whether it asks a person for a yes. The platform holds it to that at every run
 * (`code-ring-held.ts`): what it never stated is not taken, the save is refused,
 * and the owner takes the program off or mends it. Nobody “goes on without it”.
 *
 * So the check of a design never asks what stands inside. It asks whether every
 * stated answer can be saved, and whether the record can still be made when the
 * program is off. A help is only a hint: whether it helps is up to the program.
 *
 * A program without a ring is what it was, to the byte; the check says
 * “not known” of it.
 */
import { z } from 'zod';

import type { LogicBlockDefinition } from './logic-block.js';
import { mustBeGiven } from './older-may-lack.js';

/** RING-1: a release whose programs have a ring. An older runtime would run
 * them without holding them to it, so it refuses the release. Provisional. */
export const CODE_RING_OPERATION_READER = 425;

/**
 * SANDBOXED-LOGIC-2: control, line-separator and bidirectional-formatting
 * characters, which could make author text pose as a platform line.
 */
const UNSAFE_TEXT =
  /[\p{Cc}\p{Zl}\p{Zp}\u061C\u200E\u200F\u202A-\u202E\u2066-\u2069]/u;
const says = z
  .string()
  .trim()
  .min(1)
  .max(240)
  .refine(
    (text) => !UNSAFE_TEXT.test(text),
    'It is one line without control or text-direction characters',
  );
const portKey = z.string().regex(/^[a-z][a-zA-Z0-9]{0,39}$/u);
/** The canonical ID shape (schemas.ts reaches this module, so it is restated). */
const designId = z
  .string()
  .min(5)
  .max(180)
  .regex(
    /^[a-z][a-z0-9]*(?:\.[a-z][a-z0-9]*)+:[a-z][a-z0-9]*(?:[._-][a-z0-9]+)*$/u,
  );
/** Sorted, each once, so that one statement has one spelling. */
const boxes = z
  .array(designId)
  .max(192)
  .refine(
    (ids) => ids.every((id, at) => !at || ids[at - 1]! < id),
    'Fields are sorted, each once',
  );

/** What one output may be: a closed list, bounds, yes or no, a day, or a text
 * no longer than this (`empty`: and it may be empty). */
export const StatedAnswerSchema = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('oneOf'),
    values: z.array(z.string().max(240)).min(1).max(256),
  }),
  z.strictObject({
    kind: z.literal('between'),
    least: z.int(),
    most: z.int(),
  }),
  z.strictObject({ kind: z.literal('yesNo') }),
  z.strictObject({ kind: z.literal('day') }),
  z.strictObject({
    kind: z.literal('text'),
    most: z.int().min(1).max(1000),
    empty: z.literal(true).optional(),
  }),
]);
type Stated = z.infer<typeof StatedAnswerSchema>;
export type StatedAnswer =
  | Exclude<Stated, { kind: 'between' }>
  | (Extract<Stated, { kind: 'between' }> & {
      /** So many of its last digits stand behind the point in the box: the use
       * says it, never the ring. */
      readonly places?: number;
    });

export const StatedRefusalSchema = z.strictObject({
  /** The yes-or-no answer whose “no” it is, or what the program calls it. */
  reason: z.string().trim().min(1).max(80),
  /** What the person reads. */
  says,
  /** What helps then: change or fill in one of these boxes, which the program
   * reads; or do this act first, which whoever may do it does. */
  helps: z.discriminatedUnion('kind', [
    z.strictObject({
      kind: z.literal('change'),
      fieldIds: boxes.min(1),
    }),
    z.strictObject({ kind: z.literal('act'), actId: designId }),
  ]),
});
export type StatedRefusal = z.infer<typeof StatedRefusalSchema>;
export type StatedHelp = StatedRefusal['helps'];

export const CodeRingSchema = z.strictObject({
  /** The boxes it reads, all of them. */
  reads: boxes,
  /** And of them those it cannot do without. Each is marked on every form. */
  needs: boxes,
  /** For each output, all it may be. */
  answers: z.record(portKey, StatedAnswerSchema),
  refuses: z.array(StatedRefusalSchema).max(32),
  /** The text output that names the reason of a no; '' is no refusal. Without
   * one each guard of the use is a reason of its own. */
  reasonPort: portKey.optional(),
  /** Whether it asks a person for a yes: a rule of an action does, for each
   * step it wants; a calculation never does. */
  asksYes: z.boolean(),
});
export type CodeRing = z.infer<typeof CodeRingSchema>;

/** What the platform caught a program at, instead of taking its answer. */
export const RING_CATCHES = Object.freeze({
  tookTooLong: 'took longer than allowed and was stopped',
  failed: 'stopped with an error',
  twoAnswers: 'gave two answers for the same values',
  otherShape: 'gave something other than the answers it declares',
  outsideItsList: 'gave an answer that it does not state',
  emptiesAMust: 'left a value empty that has to be filled in',
  reasonNotStated: 'refused for a reason it does not state',
  noWithoutReason: 'said no and gave no reason for it',
  readsUnstated: 'reads something that it does not state',
  valueUnreadable: 'cannot read a value of this record',
});
export type RingCatch = keyof typeof RING_CATCHES;

type RingedBlock = Pick<
  LogicBlockDefinition,
  'label' | 'inputs' | 'outputs' | 'uses'
> &
  Partial<Pick<LogicBlockDefinition, 'draws' | 'looksUp'>>;

const sorted = (ids: Iterable<string>) => [...new Set(ids)].sort();

/** A refusal is never a value to store, even when the reason is empty. */
export function reasonIsAnswer(
  { answers, reasonPort }: CodeRing,
  uses: readonly Pick<NonNullable<RingedBlock['uses']>[number], 'sets'>[],
): boolean {
  return (
    reasonPort !== undefined &&
    (Object.hasOwn(answers, reasonPort) ||
      uses.some(({ sets }) => sets.some(({ port }) => port === reasonPort)))
  );
}

/** What a program reads, and what of it it cannot do without, as its own inputs
 * say: an input that is not optional has no answer for an empty box. */
export function readByCode(block: Pick<RingedBlock, 'inputs' | 'uses'>): {
  readonly reads: string[];
  readonly needs: string[];
} {
  const inputs = (block.uses ?? []).flatMap((use) => use.inputs);
  const spared = new Set(
    block.inputs.flatMap((port) =>
      port.type !== 'rows' && port.optional ? [port.key] : [],
    ),
  );
  return {
    reads: sorted(inputs.map(({ fieldId }) => fieldId)),
    needs: sorted(
      inputs
        .filter(({ port, link }) => !link && !spared.has(port))
        .map(({ fieldId }) => fieldId),
    ),
  };
}

/** Why an output cannot be what is stated of it. */
const fits = (type: string, answer: StatedAnswer): boolean => {
  switch (answer.kind) {
    case 'yesNo':
      return type === 'boolean';
    case 'day':
      return type === 'date';
    case 'between':
      return type === 'integer' && answer.least <= answer.most;
    case 'oneOf':
      return (
        type === 'text' && new Set(answer.values).size === answer.values.length
      );
    case 'text':
      return type === 'text';
  }
};

/**
 * Why a ring is no ring around this program, or null: it states exactly what it
 * reads, every output has its answers, every no its help, and what is said to
 * help can change what the program sees. A program gives the same answer to the
 * same values, so a change of a field it does not read never helps.
 */
export function codeRingProblem(
  block: RingedBlock,
  ring: CodeRing,
): string | null {
  const name = `“${block.label}”`;
  if (block.draws || block.looksUp)
    return `${name} changes nothing and refuses nothing: what it reads and gives is stated already.`;
  const uses = block.uses ?? [];
  const asks = uses.some((use) => use.proposes !== undefined);
  if (ring.asksYes !== asks)
    return asks
      ? `${name} asks a person for a yes, and does not state it.`
      : `${name} states that it asks for a yes, and a calculation asks nobody.`;
  const own = readByCode(block);
  const portOf = (fieldId: string) =>
    uses
      .flatMap((use) => use.inputs)
      .flatMap((one) =>
        one.fieldId === fieldId
          ? block.inputs.filter(({ key }) => key === one.port)
          : [],
      )[0]?.label ?? fieldId;
  for (const [key, verb] of [
    ['reads', 'reads'],
    ['needs', 'cannot do without'],
  ] as const) {
    const silent = own[key].find((id) => !ring[key].includes(id));
    if (silent)
      return `${name} ${verb} “${portOf(silent)}”, and does not state it.`;
    const idle = ring[key].find((id) => !own[key].includes(id));
    if (idle)
      return key === 'reads'
        ? `${name} states that it reads ${idle}, and does not.`
        : `${name} states that it cannot do without “${portOf(idle)}”, and its input may be empty.`;
  }
  if (reasonIsAnswer(ring, uses))
    return `${name} uses “${ring.reasonPort!}” for its reason. It cannot also give an answer or fill a box by it.`;
  for (const { key, type } of block.outputs) {
    if (key === ring.reasonPort) {
      if (type !== 'text')
        return `${name} names its reason by “${key}”, which is no text.`;
      continue;
    }
    // No box takes a list, so nothing of it is ever taken.
    if (type === 'rows' || type === 'picture') continue;
    const answer = ring.answers[key];
    if (!answer) return `${name} does not state what “${key}” may be.`;
    if (!fits(type, answer))
      return `${name} states an answer for “${key}” that it cannot be.`;
  }
  const outputs = new Set(block.outputs.map(({ key }) => key));
  const gone = [...Object.keys(ring.answers), ring.reasonPort].find(
    (key) => key !== undefined && !outputs.has(key),
  );
  if (gone) return `${name} states an answer for “${gone}”, which it has not.`;
  const reasons = ring.refuses.map(({ reason }) => reason);
  if (new Set(reasons).size !== reasons.length)
    return `${name} states a reason twice.`;
  const guards = uses.flatMap((use) => use.guards);
  if (!ring.reasonPort) {
    const guard = guards.find(({ port }) => !reasons.includes(port));
    if (guard)
      return `${name} can refuse by “${guard.port}” and does not state it.`;
    const idle = reasons.find(
      (reason) => !guards.some(({ port }) => port === reason),
    );
    if (idle)
      return `${name} states the reason “${idle}”, and has no way to say it.`;
  }
  for (const { reason, helps } of ring.refuses)
    if (
      helps.kind === 'change' &&
      !helps.fieldIds.every((fieldId) => own.reads.includes(fieldId))
    )
      return `${name} says that a change helps against “${reason}”, and it does not read that field: its answer would stay the same.`;
  return null;
}

/** Whether an answer is one that was stated. */
export function isStated(answer: StatedAnswer, value: unknown): boolean {
  switch (answer.kind) {
    case 'yesNo':
      return typeof value === 'boolean';
    case 'day':
      return typeof value === 'string' && value !== '';
    case 'between':
      return (
        typeof value === 'number' &&
        value >= answer.least &&
        value <= answer.most
      );
    case 'oneOf':
      return typeof value === 'string' && answer.values.includes(value);
    case 'text':
      return (
        typeof value === 'string' &&
        [...value].length <= answer.most &&
        (answer.empty === true || value.trim() !== '')
      );
  }
}

type Programs = {
  readonly logicBlocks?: readonly LogicBlockDefinition[] | undefined;
};
const programsOf = (design: unknown) =>
  (design as Programs | null | undefined)?.logicBlocks ?? [];

/** Presence is decided from the declaration, never from a floor. */
export const declaresCodeRing = (design: unknown): boolean =>
  programsOf(design).some(({ ring }) => ring !== undefined);

/** Whether a program runs at every save of its record, whatever is filled in:
 * one that only proposes a value for an empty box does not. */
export const runsAlways = (
  use: NonNullable<LogicBlockDefinition['uses']>[number],
): boolean =>
  !use.proposes &&
  (use.guards.length > 0 || use.sets.some(({ when }) => when === 'always'));

const mayLeaveBlank = (answer: StatedAnswer): boolean =>
  answer.kind === 'oneOf'
    ? answer.values.some((value) => !value.trim())
    : answer.kind === 'text' && answer.empty === true;

/**
 * The boxes that a program in a ring has to have at every save, each with the
 * program's name: they are marked as needed wherever a person, a file, a
 * program or the assistant fills in the record. Not one that a program which
 * runs before it fills in (they run in the order of their IDs); and none of a
 * program without a ring: there nothing changes.
 */
export function neededByCode(
  design: unknown,
  on: 'create' | 'edit' = 'edit',
): ReadonlyMap<string, string> {
  const needed = new Map<string, string>();
  if (!declaresCodeRing(design)) return needed;
  const given = new Set<string>();
  for (const { label, ring, uses = [] } of inOrder(programsOf(design))) {
    for (const use of ring ? uses.filter(runsAlways) : [])
      for (const { fieldId } of use.inputs)
        if (
          ring!.needs.includes(fieldId) &&
          !given.has(fieldId) &&
          !needed.has(fieldId)
        )
          needed.set(fieldId, label);
    for (const use of uses)
      for (const { fieldId, port, when } of use.sets) {
        // A default leaves old records alone. Even an earlier calculation
        // supplies the box only when its statement guarantees a value.
        if (when === 'whenEmpty' && on !== 'create') continue;
        const answer = ring?.answers[port];
        if (answer && !mayLeaveBlank(answer)) given.add(fieldId);
        else given.delete(fieldId);
      }
  }
  return needed;
}
const inOrder = (blocks: readonly LogicBlockDefinition[]) =>
  [...blocks].sort((a, b) =>
    a.logicBlockId < b.logicBlockId
      ? -1
      : a.logicBlockId > b.logicBlockId
        ? 1
        : 0,
  );

/**
 * Two programs that want different things of one box, of those in a ring: both
 * put a value into it at every save, so that only the later one is ever kept;
 * or one may leave it empty that the other cannot do without.
 */
export function codeQuarrels(design: unknown): readonly {
  readonly fieldId: string;
  readonly entityId: string;
  readonly first: string;
  readonly second: string;
  readonly kind: 'both' | 'empties';
}[] {
  const all = inOrder(programsOf(design)).flatMap((block) =>
    block.ring
      ? (block.uses ?? [])
          .filter((use) => !use.proposes)
          .map((use) => ({ block, use, ring: block.ring! }))
      : [],
  );
  const same = (
    one: StatedAnswer,
    places: number,
    other: StatedAnswer,
    otherPlaces: number,
  ) => {
    if (one.kind === 'oneOf' && other.kind === 'oneOf')
      return (
        one.values.length === 1 &&
        other.values.length === 1 &&
        one.values[0] === other.values[0]
      );
    // Compare the stored amounts exactly, without rounding the last place.
    return (
      one.kind === 'between' &&
      one.least === one.most &&
      other.kind === 'between' &&
      other.least === other.most &&
      BigInt(one.least) * 10n ** BigInt(otherPlaces) ===
        BigInt(other.least) * 10n ** BigInt(places)
    );
  };
  return all.flatMap((one, at) =>
    one.use.sets.flatMap((set) => {
      const mine = one.ring.answers[set.port];
      if (!mine) return [];
      const may = mayLeaveBlank(mine);
      return all.flatMap((other, where) => {
        if (where === at || other.use.entityId !== one.use.entityId) return [];
        const found = (kind: 'both' | 'empties') => ({
          ...{ fieldId: set.fieldId, entityId: one.use.entityId, kind },
          ...{ first: one.block.label, second: other.block.label },
        });
        const theirs = other.use.sets.find(
          ({ fieldId }) => fieldId === set.fieldId,
        );
        const answer = theirs && other.ring.answers[theirs.port];
        return [
          ...(where > at &&
          set.when === 'always' &&
          theirs?.when === 'always' &&
          answer &&
          !same(mine, set.decimals ?? 0, answer, theirs.decimals ?? 0)
            ? [found('both')]
            : []),
          ...(may && other.ring.needs.includes(set.fieldId)
            ? [found('empties')]
            : []),
        ];
      });
    }),
  );
}

/** What is known of a field where a ring is proposed. */
export interface ProposedField {
  readonly fieldId: string;
  readonly presence?: string;
  readonly fieldType: {
    readonly kind: string;
    readonly maximumLength?: number;
    readonly precision?: number;
    readonly options?: readonly { readonly optionId: string }[];
  };
}

/**
 * A ring for a program that has none, as a PROPOSAL: what can be read out of
 * its type, its use and the boxes it fills, and what its runs gave. A person
 * reads it, makes it narrower where they know more, and saves it with the
 * program. The type alone says what may come; a run only shows what came, so it
 * widens and never narrows: whether a text may be empty stands in no type.
 */
export function proposedRing(
  block: RingedBlock,
  fields: readonly ProposedField[],
  runs: readonly Readonly<Record<string, unknown>>[],
): CodeRing {
  const own = readByCode(block);
  const uses = block.uses ?? [];
  const sets = uses.flatMap((use) => use.sets);
  const answers: Record<string, StatedAnswer> = {};
  for (const { key, type } of block.outputs) {
    if (type === 'rows' || type === 'picture') continue;
    if (type === 'boolean') answers[key] = { kind: 'yesNo' };
    else if (type === 'date') answers[key] = { kind: 'day' };
    else {
      const given = runs.map((run) => run[key]);
      const mine = sets.filter(({ port }) => port === key);
      const types = mine.flatMap(
        (set) =>
          fields.find(({ fieldId }) => fieldId === set.fieldId)?.fieldType ??
          [],
      );
      if (type === 'integer') {
        // What every box it fills can hold, and no further than its bounds.
        const digits = Math.min(
          15,
          ...types.flatMap(({ precision }) => precision ?? []),
        );
        const size = 10 ** digits - 1;
        const least = Math.max(
          -size,
          ...mine.flatMap(({ minimum }) => minimum ?? []),
        );
        const most = Math.min(
          size,
          ...mine.flatMap(({ maximum }) => maximum ?? []),
        );
        answers[key] = { kind: 'between', least, most };
      } else {
        const choices = types.find(({ options }) => options)?.options;
        const must = mine.some((set) =>
          mustBeGiven(fields.find(({ fieldId }) => fieldId === set.fieldId)),
        );
        answers[key] = choices
          ? { kind: 'oneOf', values: choices.map(({ optionId }) => optionId) }
          : {
              kind: 'text',
              most: Math.min(
                1000,
                ...types.flatMap(({ maximumLength }) => maximumLength ?? []),
              ),
              ...(!must &&
              given.some((one) => typeof one === 'string' && !one.trim())
                ? { empty: true as const }
                : {}),
            };
      }
    }
  }
  const refuses = uses.flatMap((use) => {
    const fieldIds = sorted(
      use.inputs.filter(({ link }) => !link).map(({ fieldId }) => fieldId),
    );
    return fieldIds.length
      ? use.guards.map(({ port, message }) => ({
          reason: port,
          says: message,
          helps: { kind: 'change' as const, fieldIds },
        }))
      : [];
  });
  return {
    ...own,
    answers: answers as CodeRing['answers'],
    refuses: refuses.filter(
      ({ reason }, at) =>
        refuses.findIndex((other) => other.reason === reason) === at,
    ),
    asksYes: uses.some((use) => use.proposes !== undefined),
  };
}
