/**
 * BOOKS-PARTS-1: what belongs together of what engines offer. An engine names a
 * part once, with every thing of it: its acts (`step-catalog.ts`), its lists
 * (`engine-sources.ts`), the pages of ours it has and the statements it reads.
 * A company adds a part to a page and takes it off in one press; each thing is
 * then placed by itself, as an ordinary button, list or page of its own design.
 *
 * A page, statement or act that companies have already is no longer theirs once
 * a part takes it in and their design has not placed it: whoever registers it adds
 * it to `placedThings` (or its button) by the upgrade, for every design that has
 * it. What is stored already goes on as it was compiled (`unplacedIn`).
 *
 * Nothing asks whether a part "is there". A thing is there when it is placed, and
 * what is of a part and not placed is not in the company's release at all
 * (`placed-things.ts`). What no part names is offered as before. No reader knows
 * a part by name.
 *
 * PARTS-1: a box and an answer are the other way round. They are there from the
 * start, so the design says which are AWAY (`parts-away.ts`): one that is forgotten
 * there is a box too many, which everybody sees, and never one that is lost.
 */
import { compareCodeUnits } from './diagnostics.js';
import { actsNotAsked } from './part-doors.js';
import type { PartFill } from './parts-away-schema.js';

const PART_ID =
  /^[a-z][a-z0-9]*(?:\.[a-z][a-z0-9]*)+:part\.[a-z][a-z0-9]*(?:_[a-z0-9]+)*$/u;

export interface EnginePart {
  readonly partId: string;
  readonly label: string;
  /** What it is for, for whoever adds it: a whole sentence. */
  readonly about: string;
  /** Its acts, by their kind in the step catalogue, in the order their buttons
   * stand in. An act is of one part. */
  readonly acts?: readonly string[];
  /** Its lists: a source of `engine-sources.ts` that has a `ready` list, which
   * is saved as the company's own when the part is added. */
  readonly lists?: readonly string[];
  /** Lists of our own record types that stand in the menu, each with the pages
   * and forms of its type: the IDs of their surfaces in this design. */
  readonly pages?: (design: unknown) => readonly string[];
  /** Statements shown on the page of a record: the IDs of their queries. */
  readonly statements?: (design: unknown) => readonly string[];
  /** PARTS-1: boxes of record types of this design, ours and a company's own, that
   * are there only with it: fields and links. Found by what the engine reads
   * ("each field that holds the unit of a stocked thing"), never by a type. What
   * the program writes for a field while the part is away is its `fill`. */
  readonly boxes?: (design: unknown) => readonly PartBox[];
  /** Answers of a list of choices that are there only with it. */
  readonly choices?: (
    design: unknown,
  ) => readonly { readonly fieldId: string; readonly optionId: string }[];
  /** Acts of ANOTHER part it cannot begin without: placed with it where they
   * stand nowhere yet, said before the yes, and left when it is taken off. */
  readonly needs?: readonly string[];
  /** PARTS-2: who has it or has it not: the whole customer (`design`, as when
   * nothing is said), each own company, or one thing in a company. Only a part
   * all of whose acts go through doors that ask may have another width than the
   * first (`part-doors.ts`): what does not ask would go on after the ending. */
  readonly width?: 'design' | 'company' | 'item';
  /** PARTS-2: its acts that END something. One that is not named here starts
   * something, so one that is forgotten is closed and never left open. */
  readonly finishes?: readonly string[];
  /** A current source of what can still be finished in one company. */
  readonly open?: string;
  /** The answer this part supplies for a single item in a company. */
  readonly answers?: {
    readonly question: string;
    readonly is: string;
  };
  /** The constraints checked by the engine when this part is present. */
  readonly stops?: readonly string[];
  /** What stays, and what then waits, once it is taken off; read before the yes. */
  readonly takenOff: readonly string[];
  /** What of this design that is no part of it stops or changes with it, in whole
   * sentences: read before the yes, beside what is found by itself (lists,
   * reports, workflows and what repeats over its pages). */
  readonly restsOnIt?: (design: unknown) => readonly string[];
  /** What it does by the clock, and what of that goes on when it is taken off,
   * as a sentence; `none` where nothing of it runs without a person. */
  readonly clock:
    | 'none'
    | {
        readonly takenOff: string;
        /** The source whose rows are what is due by the clock now: how many
         * there are is said before the yes. */
        readonly due?: string;
      };
}

export type PartBox = (
  | { readonly fieldId: string; readonly fill?: PartFill }
  | { readonly relationId: string }
) & {
  /** Two parts can share the same box. Each names the other and agrees
   * whether both have to be there, or either is enough. */
  readonly and?: string;
  readonly or?: string;
  /** Read directly by an engine, without going through a list or a form. */
  readonly readByEngine?: true;
};

const parts = new Map<string, EnginePart>();
let widths = 0;
const whole = (text: string) => /^\S.*[.!?]$/su.test(text);

/** Why this part cannot be of one company alone: each act that some door does
 * without asking for the part, with why. */
const named = (name: string) =>
  typeof name === 'string' && /^\S{1,180}$/u.test(name);
function widthProblem({
  width = 'design',
  acts = [],
  clock,
  finishes = [],
  open,
  answers,
  stops = [],
}: EnginePart) {
  if (!['design', 'company', 'item'].includes(width))
    return 'has no such width';
  if (new Set(finishes).size !== finishes.length)
    return 'names a finishing act twice';
  if (open !== undefined && (!named(open) || !finishes.length))
    return 'needs a source of open records and an act that finishes them';
  if (answers !== undefined && width !== 'item')
    return 'answers a question about an item but is not of an item';
  if (new Set(stops).size !== stops.length || !stops.every(named))
    return 'has an unnamed or repeated condition';
  if (width === 'design') return null;
  if (clock !== 'none')
    return `cannot be of one ${width}: what it does by the clock is not asked`;
  const [first] = actsNotAsked(acts);
  if (first)
    return `cannot be of one ${width}: “${first.act}” is not asked for its part everywhere (${first.why})`;
  if (width === 'item') {
    if (
      !answers ||
      !named(answers.question) ||
      !named(answers.is) ||
      answers.is === 'none'
    )
      return 'has no usable answer for an item';
    if (
      [...parts.values()].some(
        ({ answers: other }) =>
          other?.question === answers.question && other.is === answers.is,
      )
    )
      return 'gives the same answer as another part';
  }
  if (
    [...parts.values()].some((part) =>
      part.stops?.some((stop) => stops.includes(stop)),
    )
  )
    return 'names a condition that belongs to another part';
  return null;
}
/** Whether any part is there that one company may have and another not. While
 * there is none, no press asks and no statement is sent. */
export const partsHaveWidth = (): boolean => widths > 0;

/** An engine calls it once, when its module loads. */
export function registerEnginePart(part: EnginePart): EnginePart {
  const prior = parts.get(part.partId);
  if (prior === part) return part;
  const taken = [...parts.values()].flatMap(({ acts = [], lists = [] }) => [
    ...acts,
    ...lists,
  ]);
  const mine = [...(part.acts ?? []), ...(part.lists ?? [])];
  const problem = prior
    ? 'is registered twice'
    : !PART_ID.test(part.partId) || part.partId.length > 180
      ? 'has no ID of a part'
      : new Set(mine).size !== mine.length ||
          mine.some((one) => taken.includes(one))
        ? 'names a thing that is of a part already'
        : part.needs?.some((one) => mine.includes(one))
          ? 'needs what is its own'
          : part.finishes?.some((one) => !part.acts?.includes(one))
            ? 'finishes by what is no act of it'
            : !mine.length &&
                !part.pages &&
                !part.statements &&
                !part.boxes &&
                !part.choices &&
                !part.answers &&
                !part.stops?.length
              ? 'has nothing in it'
              : !part.label.trim() ||
                  !part.takenOff.length ||
                  ![
                    part.about,
                    ...part.takenOff,
                    ...(part.clock === 'none' ? [] : [part.clock.takenOff]),
                  ].every(whole)
                ? 'does not say in whole sentences what it is and what stays'
                : widthProblem(part);
  if (problem) throw new Error(`Engine part ${part.partId} ${problem}`);
  parts.set(part.partId, part);
  if ((part.width ?? 'design') !== 'design') widths += 1;
  return part;
}

export const enginePart = (partId: string): EnginePart | undefined =>
  parts.get(partId);
/** Every part there is, by its ID: no locale orders a canonical contract. */
export const engineParts = (): readonly EnginePart[] =>
  [...parts.values()].sort((a, b) => compareCodeUnits(a.partId, b.partId));
/** The part an act or a list is of. */
export const partOfThing = (thing: string): EnginePart | undefined =>
  [...parts.values()].find(
    ({ acts, lists }) => acts?.includes(thing) || lists?.includes(thing),
  );
