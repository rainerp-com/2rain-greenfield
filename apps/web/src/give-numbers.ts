/**
 * NUMBER-OWN-1: "Give numbers", the page's address and words. Which records
 * get one, and whether this person may, is the server's decision
 * (`give-numbers.ts` of the provider). Its markup is in the component registry
 * (`giveNumbersBody`).
 */
export const GIVE_NUMBERS_PARAMETER = 'numbers';

interface NumberingPlace {
  readonly made: string;
  readonly recordId: string;
}
export interface NumberingOfferNow {
  readonly typeLabel: string;
  readonly count: number;
  /** Null for who may not see the number. */
  readonly first: string | null;
  readonly last: string | null;
}
export interface NumberingDone {
  readonly given: number;
  readonly first: string | null;
  readonly last: string | null;
  readonly leftOut: Readonly<Record<string, number | undefined>>;
  readonly next?: NumberingPlace;
  readonly stopped?: true;
}
export interface GiveNumbersPageGateway {
  offer(
    view: never,
    entityId: string,
    company: string | null,
  ): Promise<NumberingOfferNow | 'notAllowed' | null>;
  give(
    view: never,
    ask: {
      readonly entityId: string;
      readonly company: string | null;
      readonly requestKey: string;
      readonly after?: NumberingPlace;
    },
  ): Promise<NumberingDone | 'notAllowed' | 'unavailable'>;
}
export interface GiveNumbersAsk {
  readonly entityId: string;
  readonly company: string | null;
}

const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/u;

/** The page's own address; each value may be given once. */
export function readGiveNumbersAsk(url: URL): GiveNumbersAsk | null {
  if (
    [GIVE_NUMBERS_PARAMETER, 'company'].some(
      (name) => url.searchParams.getAll(name).length > 1,
    )
  )
    return null;
  const entityId = url.searchParams.get(GIVE_NUMBERS_PARAMETER) ?? '';
  const company = url.searchParams.get('company') || null;
  return /^[a-z0-9_.-]{1,120}:entity\.[a-z0-9_.-]{1,120}$/u.test(entityId) &&
    (company === null || UUID.test(company))
    ? { entityId, company }
    : null;
}

export function giveNumbersHref(ask: GiveNumbersAsk): string {
  const query = new URLSearchParams({ [GIVE_NUMBERS_PARAMETER]: ask.entityId });
  if (ask.company) query.set('company', ask.company);
  return '/?' + query.toString();
}

/** Where the form says the last press stopped, or undefined. */
export function numberingPlace(
  submission: Readonly<Record<string, string>>,
): NumberingPlace | undefined {
  const made = submission.numbersMade ?? '';
  const recordId = submission.numbersAfter ?? '';
  return /^[0-9T:.-]{4,32}$/u.test(made) && UUID.test(recordId)
    ? { made, recordId }
    : undefined;
}

/** What the parts of one yes did together: the form carries it from part to
 * part, for the page to say. Nothing is decided by it. */
export interface NumberingSum {
  readonly given: number;
  readonly first: string | null;
  readonly last: string | null;
  readonly leftOut: Readonly<Record<string, number | undefined>>;
}
const REASONS = ['stage', 'approval', 'changed', 'refused'];
const counted = (value: string | undefined) =>
  /^\d{1,9}$/u.test(value ?? '') ? Number(value) : 0;
const NUMBER = /^[A-Z][A-Z0-9]{0,7}-\d{1,20}$/u;

export function numberingSum(
  submission: Readonly<Record<string, string>>,
): NumberingSum {
  const number = (value: string | undefined) =>
    NUMBER.test(value ?? '') ? value! : null;
  return {
    given: counted(submission.numbersGiven),
    first: number(submission.numbersFirst),
    last: number(submission.numbersLast),
    leftOut: Object.fromEntries(
      REASONS.map((reason) => [
        reason,
        counted(submission[`numbersLeft_${reason}`]),
      ]),
    ),
  };
}

/** The sum of the parts before and this one. */
export function addNumbering(
  sum: NumberingSum,
  done: NumberingDone,
): NumberingSum {
  const told = (end: 'first' | 'last') =>
    done.given === 0
      ? sum[end]
      : sum.given === 0
        ? done[end]
        : sum[end] === null || done[end] === null
          ? null
          : end === 'first'
            ? sum.first
            : done.last;
  return {
    given: sum.given + done.given,
    first: told('first'),
    last: told('last'),
    leftOut: Object.fromEntries(
      REASONS.map((reason) => [
        reason,
        (sum.leftOut[reason] ?? 0) + (done.leftOut[reason] ?? 0),
      ]),
    ),
  };
}

/** The fields the form carries the sum in. */
export const sumFields = (sum: NumberingSum): readonly [string, string][] => [
  ['numbersGiven', String(sum.given)],
  ['numbersFirst', sum.first ?? ''],
  ['numbersLast', sum.last ?? ''],
  ...REASONS.map((reason): [string, string] => [
    `numbersLeft_${reason}`,
    String(sum.leftOut[reason] ?? 0),
  ]),
];

/** How many got a number, and which where that may be told. */
export const givenWords = ({ given, first, last }: NumberingSum): string =>
  given === 0
    ? 'No record got a number.'
    : `${records(given)} got ${given === 1 ? 'its' : 'their'} number${
        first === null || last === null
          ? ''
          : given === 1
            ? `: ${first}`
            : `: ${first} to ${last}`
      }.`;

export const records = (count: number): string =>
  count === 1 ? '1 record' : `${String(count)} records`;

/** What happens at the press, before the yes. */
export function offerWords(offer: NumberingOfferNow): string {
  if (offer.first === null || offer.last === null)
    return offer.count === 1
      ? 'It gets the next one.'
      : 'They get the next ones, the oldest record first.';
  return offer.count === 1
    ? `It gets ${offer.first}.`
    : `They get ${offer.first} to ${offer.last}, the oldest record first.`;
}

/** Said with it: the old ones go on after what is given already. */
export const AFTER_NEWER_WORDS =
  'Numbers go on after the highest one there is. If newer records have theirs already, an older record gets a higher number than they have. If somebody adds a record meanwhile, the numbers move up by one.';

const LEFT_OUT: Readonly<Record<string, string>> = {
  stage:
    'because records in their stage cannot be changed. Take them back to a stage where they can, if you want them numbered.',
  approval:
    'because a change to them waits for somebody’s approval, or is not possible now.',
  changed:
    'because somebody changed them at the same moment. Press again for those.',
  refused:
    'because they cannot be saved as they are. Open one and save it: the page says what is missing.',
};

/** One sentence for each reason a record has no number still. */
export function leftOutWords(leftOut: NumberingSum['leftOut']): string[] {
  return Object.entries(leftOut).flatMap(([reason, count]) =>
    count
      ? [
          `${records(count)} ${count === 1 ? 'was' : 'were'} left out ${LEFT_OUT[reason] ?? LEFT_OUT.refused!}`,
        ]
      : [],
  );
}
