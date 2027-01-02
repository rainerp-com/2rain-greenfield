/**
 * GATE-1: what the check of a set-up (`config-check.ts`) tells a person. It
 * warns, and stops nothing. Everything here is data that can be kept, sent from
 * one thread to another and given to the assistant; the page that shows it is
 * `apps/web/src/setup-findings-page.ts`.
 *
 * It knows no record type, trade or kind of block by name: a fault is told in
 * the words that whoever states the block gave it.
 */
import { configChange, checkConfig, type CheckInput } from './config-check.js';
import { HINT_KINDS, type Finding, type HintKind } from './config-check.js';
import { configBlocks, natureOf } from './config-contract.js';
import { designInUse } from './parts-away.js';
import { active, rows } from './record-fact.js';

/** One fault, for people. */
export interface ToldFault {
  /** Who cannot do what, and how somebody comes to stand before it. */
  readonly says: string;
  /** What to do about it, a whole sentence. */
  readonly cure: string;
  /** The changes of Customize with which it is done, the likeliest first. */
  readonly changes: readonly string[];
  /** Every ID it is about: whoever may not see one is not told the fault. */
  readonly about: readonly string[];
  /** CURE-1: by which a fix for it is asked. A hint has none. */
  readonly key: string;
}
/** True, and it stops nobody. */
export interface ToldHint extends Omit<ToldFault, 'cure' | 'changes' | 'key'> {
  readonly kind: HintKind;
  readonly cure?: string;
}
/** A record type that the check cannot follow to the end. */
export interface ToldType {
  readonly typeId: string;
  readonly label: string;
}

/** The answer for one design, as it is kept by the design's own digest. */
export interface CheckedSetUp {
  readonly findings: readonly Finding[];
  readonly hints: readonly (ToldHint & { readonly subject: string })[];
  /** Types it cannot follow, by their names. */
  readonly unknown: readonly ToldType[];
}

/** One wait for a warning, from the first read to the links to each cure. */
export const SETUP_WAIT_MS = 3_000;

/** What a change brings, or what stands in one design. */
export type ToldSetUp = (
  | {
      readonly state: 'checked';
      /** This change brings it, and it did not stand before. */
      readonly brings: readonly ToldFault[];
      /** It stood already. */
      readonly stood: readonly ToldFault[];
      /** “This check cannot follow …”: since this change, and before it. */
      readonly cannotFollow: readonly ToldType[];
      readonly couldNotFollow: readonly ToldType[];
      /** Hints that this change brings. */
      readonly hints: readonly ToldHint[];
      /** So many of all these are about something this person may not see. */
      readonly leftOut: number;
    }
  /** It took longer than it may hold anybody up. */
  | { readonly state: 'notInTime' }
  /** The check broke, or gave an answer that is not known here. */
  | { readonly state: 'notChecked' }
) & {
  /** STOP-1: what a change brings keeps it from going live; so many of it is about
   * something this person may not see. Absent: it is a warning. */
  readonly stops?: { readonly hidden: number };
};

/** What weighs most comes first: stuck for good, then what nobody can do at
 * all, then what has no place, then what was not said beforehand. */
const WEIGHT: Readonly<Record<Finding['question'], number>> = Object.freeze({
  when: 0,
  order: 1,
  who: 2,
  what: 3,
  refused: 4,
  where: 5,
  whole: 6,
  marked: 7,
  open: 8,
});
/** In that order, and one cause once: where somebody is stuck for good for want
 * of a value, that no box said so beforehand is the same thing again. */
const byWeight = (all: readonly Finding[]): readonly Finding[] => {
  const of = (one: Finding) => `${one.subject} ${one.of ?? ''}`;
  const stuck = new Set(
    all.filter(({ question }) => question === 'when').map(of),
  );
  return all
    .filter((one) => one.question !== 'marked' || !stuck.has(of(one)))
    .sort((a, b) => WEIGHT[a.question] - WEIGHT[b.question]);
};

/** What is wrong, and not what nobody knows, nor what people put right as they
 * work (`later`), nor what is right if the work is over there (`back`). */
export const isFault = ({ answer, later, back }: Finding): boolean =>
  answer === 'doesNotHold' && !later && !back;

/** A fault by what it is about, whatever its story says. */
export const faultKey = ({
  question,
  block,
  subject,
  of,
}: Pick<Finding, 'question' | 'block' | 'subject' | 'of'>): string =>
  [question, block, subject, of ?? ''].join('|');

const only = (all: readonly (string | undefined)[]): readonly string[] => [
  ...new Set(all.filter((one) => one !== undefined)),
];
const aboutOf = (one: Finding): readonly string[] =>
  only([one.entityId, ...(one.entityIds ?? []), one.subject, one.of]);

/** With which changes a fault is cured: where a box is missing or says nothing,
 * with those of the record; where nobody may, with those of a role; else with
 * those of the block that asks. They are what each block says of itself. */
const ASKED_OF: Partial<Record<Finding['question'], string>> = Object.freeze({
  who: 'role',
  where: 'record',
  marked: 'record',
  refused: 'record',
});
function changesOf({ question, block }: Finding): readonly string[] {
  const by = (name: string | undefined) => {
    const stated = configBlocks().find((one) => one.block === name);
    const changed = stated && natureOf(stated).changed;
    return changed && 'by' in changed ? changed.by : [];
  };
  return only([...by(ASKED_OF[question]), ...by(block), ...by('stage')]);
}
const told = (one: Finding): ToldFault => ({
  says: one.story,
  cure: one.cure,
  changes: changesOf(one),
  about: aboutOf(one),
  key: faultKey(one),
});

/**
 * The check of one design and the people who work there (absent: somebody is
 * taken for granted for every role), as it can be kept and told. PEOPLE, the
 * check when somebody leaves or a right changes, gives the same design with
 * other people and compares the two with `toldChange`.
 */
export function checkedSetUp(
  stored: unknown,
  people?: CheckInput['people'],
  companies?: CheckInput['companies'],
): CheckedSetUp {
  // Project both the check and the words it reports from the same live design.
  const design = designInUse(stored);
  const report = checkConfig(design, {
    ...(people && { people }),
    ...(companies && { companies }),
  });
  const labels = new Map(
    rows(design, 'entities')
      .filter(active)
      .map((one) => [String(one.entityId), String(one.label)]),
  );
  return {
    // The steps of a way are for a machine; its words stand in the story.
    findings: report.findings.map((one) => {
      const kept: { -readonly [K in keyof Finding]: Finding[K] } = { ...one };
      delete kept.way;
      return kept;
    }),
    hints: [
      // Somebody is refused and can put it right there: to know, and no fault.
      // A list to tick off is made so on purpose, so no cure is told either.
      ...report.findings
        .filter((one) => one.answer === 'doesNotHold' && !isFault(one))
        .map((one) => ({
          kind: one.back ? ('wayBack' as const) : ('fillInLater' as const),
          subject: one.subject,
          says: one.story,
          about: aboutOf(one),
          ...(one.back && { cure: one.cure }),
        })),
      ...report.hints.map(({ kind, subject, story, cure }) => ({
        kind,
        subject,
        says: story,
        about: [subject],
        ...(cure !== undefined && { cure }),
      })),
    ],
    unknown: [...report.types].flatMap(([typeId, said]) =>
      said === 'notKnown'
        ? [{ typeId, label: labels.get(typeId) ?? typeId }]
        : [],
    ),
  };
}

const faults = ({ findings }: CheckedSetUp) => ({
  findings: findings.filter(isFault),
});
const hintKey = ({ kind, subject, says }: CheckedSetUp['hints'][number]) =>
  JSON.stringify([kind, subject, says]);

/** What one change brings, and what stood already. */
export function toldChange(
  before: CheckedSetUp,
  after: CheckedSetUp,
): Extract<ToldSetUp, { state: 'checked' }> {
  const now = faults(after);
  const { brings } = configChange(faults(before), now);
  const brought = new Set(brings);
  const unknown = new Set(before.unknown.map(({ typeId }) => typeId));
  const hints = new Set(before.hints.map(hintKey));
  return {
    state: 'checked',
    brings: byWeight(brings).map(told),
    stood: byWeight(now.findings.filter((one) => !brought.has(one))).map(told),
    cannotFollow: after.unknown.filter(({ typeId }) => !unknown.has(typeId)),
    couldNotFollow: after.unknown.filter(({ typeId }) => unknown.has(typeId)),
    hints: after.hints
      .filter((one) => !hints.has(hintKey(one)))
      .map(({ kind, says, cure, about }) => ({
        ...{ kind, says, about },
        ...(cure !== undefined && { cure }),
      })),
    leftOut: 0,
  };
}
/** The same of one design: everything stands already. */
export const toldDesign = (
  design: CheckedSetUp,
): Extract<ToldSetUp, { state: 'checked' }> => ({
  ...toldChange(design, design),
  hints: [],
});

/** Without what somebody may not see: how many that were is said, and nothing
 * else of them. `hidden` answers for one thing that would be told. */
export function toldTo(
  said: ToldSetUp,
  hidden: (what: unknown) => boolean,
): ToldSetUp {
  if (said.state !== 'checked') return said;
  let leftOut = said.leftOut;
  const keep = <T>(all: readonly T[]) => {
    const kept = all.filter((one) => !hidden(one));
    leftOut += all.length - kept.length;
    return kept;
  };
  const seen = {
    ...{ brings: keep(said.brings), stood: keep(said.stood) },
    cannotFollow: keep(said.cannotFollow),
    couldNotFollow: keep(said.couldNotFollow),
    hints: keep(said.hints),
  };
  return {
    state: 'checked',
    ...seen,
    leftOut,
    // That something is in the way is said, and nothing else of it.
    ...(said.stops && {
      stops: {
        hidden: said.stops.hidden + said.brings.length - seen.brings.length,
      },
    }),
  };
}

/** Whether what came back from a thread is an answer this code knows. */
export function isCheckedSetUp(value: unknown): value is CheckedSetUp {
  const all = (of: unknown, fits: (one: Record<string, unknown>) => boolean) =>
    Array.isArray(of) &&
    of.every(
      (one: unknown) =>
        typeof one === 'object' &&
        one !== null &&
        fits(one as Record<string, unknown>),
    );
  const text = (one: unknown) => typeof one === 'string' && one !== '';
  const { findings, hints, unknown } = (value ?? {}) as Partial<
    Record<keyof CheckedSetUp, unknown>
  >;
  return (
    all(
      findings,
      (one) =>
        (one.answer === 'notKnown' || one.answer === 'doesNotHold') &&
        Object.hasOwn(WEIGHT, String(one.question)) &&
        [one.block, one.subject, one.story, one.cure].every(text),
    ) &&
    all(
      hints,
      (one) => Object.hasOwn(HINT_KINDS, String(one.kind)) && text(one.says),
    ) &&
    all(unknown, (one) => text(one.typeId) && text(one.label))
  );
}

/** The words that are the same wherever it is told. */
export const SETUP_WORDS = Object.freeze({
  nothing: 'Nothing found.',
  notInTime:
    'The set-up was not checked in time. That stops nothing. Open this again in a moment to read what was found.',
  notChecked: 'The set-up was not checked. That stops nothing.',
  /** Each type once, by its name; past `shown` they are counted. */
  cannotFollow: (types: readonly ToldType[], shown: number) =>
    types.length
      ? `This check cannot follow ${types
          .slice(0, shown)
          .map(({ label }) => `“${label}”`)
          .join(
            ', ',
          )}${types.length > shown ? ` and ${String(types.length - shown)} more` : ''}, so it is not known whether something there does not fit.`
      : '',
  leftOut: (count: number) =>
    count === 1
      ? 'One more is about something you may not see.'
      : `${String(count)} more are about something you may not see.`,
});

const thingsThatDoNotFit = (count: number): string =>
  count === 1
    ? 'one thing that does not fit'
    : `${String(count)} things that do not fit`;
/** STOP-1: the words where a fault stops a change. Without that switch nobody
 * reads one of them. */
export const setupStopWords = Object.freeze({
  /** Above what was found, in the place of “it stops nothing”. */
  note: 'What this change brings that does not fit has to be put right before it can be approved. What stood already stops nothing, and neither does what is good to know or what this check cannot follow. It is checked as if somebody works in every role.',
  noteLive:
    'This stood already, so it keeps no change from going live. It is checked as if somebody works in every role.',
  /** Some of it is about what this person may not read. */
  hidden: (count: number) =>
    `${count === 1 ? 'One of the things that are' : `${String(count)} of the things that are`} in the way is about something you may not see. Ask somebody who may see all of the application to open this change.`,
  notInTime:
    'The set-up was not checked in time. It is checked again before this can be approved. Open this again in a moment to read what was found.',
  notChecked:
    'The set-up was not checked. It is checked again before this can be approved.',
  talk: 'It has to be put right before this can be approved.',
  /** The refusal, for whoever may read all of the design (the command line). */
  refused: (faults: readonly ToldFault[]) =>
    `This change cannot go live, because it brings ${thingsThatDoNotFit(faults.length)}. ${faults[0]?.says ?? ''} ${faults[0]?.cure ?? ''} Nothing was changed. Open the change in Customize: under “Does it fit together?” stands all that is in the way, each with the page where it is put right and a look for a fix.`,
  /** The same where it is not known who reads it: no name, and where each stands. */
  stopped:
    'This change did not go live, because it brings something that does not fit. Nothing was switched on. Open it in Customize: under “Does it fit together?” stands what it is, the page where it is put right, and a look for a fix.',
  /** Of a new version of ours, as it is kept; it stands behind “because”. */
  refusedVersion: (count: number) =>
    `with what you have now it would bring ${thingsThatDoNotFit(count)}. In Customize, under “The new version: does it fit together?”, stands what it is. Put that right with a change of your own first`,
  /** The page that says it, and the line that leads there. */
  version: 'The new version: does it fit together?',
  busy: 'Whether all of this fits together could not be checked just now. Nothing was approved and nothing went live. Try it again in a moment.',
  /** The same where whoever reads it may not see all of it. */
  notSent:
    'This change was not sent, because it brings something that does not fit. Open it again: under “Does it fit together?” stands what it is and where it is put right.',
  /** In the place of “Send for review”, where the findings stand beside it. */
  withheld:
    'It cannot be sent for review yet, because it brings something that does not fit. Under “Does it fit together?” stands what it is and where it is put right.',
});

/** The same for a talk, in a few sentences: what the change brings. */
export function setupSentences(said: ToldSetUp): readonly string[] {
  if (said.state !== 'checked')
    return [(said.stops ? setupStopWords : SETUP_WORDS)[said.state]];
  const { brings, cannotFollow, leftOut } = said;
  const first = brings.slice(0, 3);
  return [
    brings.length
      ? `A check of the set-up found ${brings.length === 1 ? 'one thing that does' : `${String(brings.length)} things that do`} not fit. ${said.stops ? setupStopWords.talk : 'It is a warning and stops nothing.'}`
      : `A check of what this change brings: ${SETUP_WORDS.nothing}`,
    ...first.flatMap(({ says, cure }) => [says, cure]),
    ...(brings.length > first.length
      ? ['The others stand on the Customize screen.']
      : []),
    ...(cannotFollow.length ? [SETUP_WORDS.cannotFollow(cannotFollow, 3)] : []),
    ...(leftOut ? [SETUP_WORDS.leftOut(leftOut)] : []),
    ...(said.stops?.hidden ? [setupStopWords.hidden(said.stops.hidden)] : []),
  ];
}
