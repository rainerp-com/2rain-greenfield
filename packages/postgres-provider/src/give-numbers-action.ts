import type { RequestRuntimeView } from '../../runtime/src/request-runtime-view.js';
import {
  recordNumbering,
  type LeftOutReason,
  type NumberingOfferNow,
  type NumberingPlace,
} from './give-numbers.js';
import type { StepEngine, StepThing } from './step-engines.js';
import { WHOLE_ID } from '../../canonical-model/src/record-id.js';

const REASONS = ['stage', 'approval', 'changed', 'refused'] as const;
/** What the parts of one yes did together, for the last page to say. */
interface NumberingSum {
  readonly given: number;
  readonly first: string | null;
  readonly last: string | null;
  readonly leftOut: Readonly<Partial<Record<LeftOutReason, number>>>;
}
const NOTHING_YET: NumberingSum = {
  given: 0,
  first: null,
  last: null,
  leftOut: {},
};
const NUMBER = /^[A-Z][A-Z0-9]{0,7}-\d{1,20}$/u;
const counted = (value: string | undefined) =>
  /^\d{1,9}$/u.test(value ?? '') ? Number(value) : 0;

/** What a part hands to the next one; nothing is decided by the sum. */
const toCarry = (
  sum: NumberingSum,
  next: NumberingPlace,
): Readonly<Record<string, string>> => ({
  made: next.made,
  after: next.recordId,
  given: String(sum.given),
  first: sum.first ?? '',
  last: sum.last ?? '',
  ...Object.fromEntries(
    REASONS.map((reason) => [
      `left_${reason}`,
      String(sum.leftOut[reason] ?? 0),
    ]),
  ),
});
const fromCarry = (
  carry: Readonly<Record<string, string>> | null,
): { readonly sum: NumberingSum; readonly after?: NumberingPlace } | null => {
  if (!carry) return { sum: NOTHING_YET };
  const { made = '', after = '' } = carry;
  if (!/^[0-9T:.-]{4,32}$/u.test(made) || !WHOLE_ID.test(after)) return null;
  const number = (value: string | undefined) =>
    NUMBER.test(value ?? '') ? value! : null;
  return {
    after: { made, recordId: after },
    sum: {
      given: counted(carry.given),
      first: number(carry.first),
      last: number(carry.last),
      leftOut: Object.fromEntries(
        REASONS.map((reason) => [reason, counted(carry[`left_${reason}`])]),
      ),
    },
  };
};

/** The sum of the parts before and this one. */
function addNumbering(sum: NumberingSum, done: NumberingSum): NumberingSum {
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

const records = (count: number): string =>
  count === 1 ? '1 record' : `${String(count)} records`;

/** How many got a number, and which where that may be told. */
const givenWords = ({ given, first, last }: NumberingSum): string =>
  given === 0
    ? 'No record got a number.'
    : `${records(given)} got ${given === 1 ? 'its' : 'their'} number${
        first === null || last === null
          ? ''
          : given === 1
            ? `: ${first}`
            : `: ${first} to ${last}`
      }.`;

const LEFT_OUT: Readonly<Record<LeftOutReason, string>> = {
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
const leftOutWords = (leftOut: NumberingSum['leftOut']): string[] =>
  REASONS.flatMap((reason) => {
    const count = leftOut[reason];
    return count
      ? [
          `${records(count)} ${count === 1 ? 'was' : 'were'} left out ${LEFT_OUT[reason]}`,
        ]
      : [];
  });

/**
 * NUMBER-OWN-1 behind the catalogue (BUTTON-ACTS-1): how many wait and which
 * numbers they get, one yes, and the parts it goes on in.
 */
export function giveNumbersEngine(
  options: Parameters<typeof recordNumbering>[0],
): StepEngine {
  const numbers = recordNumbering(options);
  return Object.freeze({
    kind: 'giveNumbers',
    // Every record there is: who sees only their own of them may not.
    may: (view: RequestRuntimeView, thing: StepThing) =>
      numbers.may(view, thing.entityId!, thing.company),
    soFar: (carry: Readonly<Record<string, string>>) => {
      const sum = fromCarry(carry)?.sum;
      return sum?.given ? [givenWords(sum)] : [];
    },
    async there(view: RequestRuntimeView, thing: StepThing) {
      const offer = await numbers.offer(view, thing.entityId!, thing.company);
      return offer && offer !== 'notAllowed' ? { count: offer.count } : null;
    },
    async read(
      view: RequestRuntimeView,
      { entityId: of, company }: StepThing,
    ): ReturnType<StepEngine['read']> {
      const entityId = of!;
      const offer = await numbers.offer(view, entityId, company);
      if (offer === 'notAllowed')
        return { kind: 'refused', reason: 'notAllowed' };
      if (!offer) return { kind: 'nothing', says: EVERY_ONE };
      const { typeLabel, count, first, last } = offer;
      return {
        kind: 'review',
        parts: [
          {
            kind: 'facts',
            rows: [
              {
                label: 'Records',
                value: `${records(count)} of “${typeLabel}”`,
              },
            ],
          },
          {
            kind: 'changes',
            rows: [
              {
                label: 'Number',
                now: 'none',
                becomes:
                  first === null || last === null
                    ? count === 1
                      ? 'the next one'
                      : 'the next ones, the oldest record first'
                    : count === 1
                      ? first
                      : `${first} to ${last}, the oldest record first`,
              },
            ],
          },
          {
            kind: 'follows',
            sentences: [
              'Nothing else on them changes, and the history of each says who gave it.',
              // The old ones go on after what is given already.
              'Numbers go on after the highest one there is. If newer records have theirs already, an older record gets a higher number than they have. If somebody adds a record meanwhile, the numbers move up by one.',
              ...(count > 100
                ? [
                    'This takes a while. After your press the page goes on by itself, a part at a time; leave it to stop.',
                  ]
                : []),
            ],
          },
        ],
        // Neither how many nor the first number: other people's new records and
        // the parts of this very yes move both, and the page says so.
        agreed: { entityId, company },
        // Each part takes the rows it gets and then the series, by itself.
        locks: null,
        run: async ({ requestKey, carry }) => {
          const before = fromCarry(carry);
          if (!before) return { kind: 'refused', reason: 'changed' };
          const done = await numbers.give(view, {
            entityId,
            company,
            requestKey,
            ...(before.after && { after: before.after }),
          });
          if (done === 'notAllowed' || done === 'unavailable')
            return { kind: 'refused', reason: done };
          const sum = addNumbering(before.sum, done);
          const told = {
            kind: 'done' as const,
            says: [givenWords(sum)],
            left: leftOutWords(sum.leftOut),
          };
          if (done.stopped)
            return {
              ...told,
              stopped:
                'It stopped there because of a fault. What was given stays.',
              more: 'Press again to go on.',
            };
          if (done.next) return { ...told, carry: toCarry(sum, done.next) };
          const left = await numbers.offer(view, entityId, company);
          return left && left !== 'notAllowed'
            ? {
                ...told,
                more: stillWithout(left),
              }
            : { ...told, says: [...told.says, EVERY_ONE] };
        },
      };
    },
  });
}

const EVERY_ONE = 'Every record has its number.';
const stillWithout = ({ typeLabel, count }: NumberingOfferNow): string =>
  `${records(count)} of “${typeLabel}” still ${count === 1 ? 'has' : 'have'} no number.`;
