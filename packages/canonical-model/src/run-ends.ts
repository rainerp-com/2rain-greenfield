/**
 * START-1: every reason a run of a company's workflow stands still for, in one
 * closed table: whether it counts as failed and is told to whoever looks after
 * it, whether a person may let it go on from the step where it stands, and what
 * is said. A refusal of an act carries the act's own code, which is capitals
 * alone; a reason nobody listed is told, and does not go on.
 *
 * `workflow_may_go_on` (migration `workflow_clock`) holds the same answer for the database;
 * a test compares the two.
 */
export interface RunEnd {
  /** Stopped by a person or by a new version: known, and told to nobody. */
  readonly told: boolean;
  readonly goesOn: boolean;
  readonly words: string;
}
const known = (words: string): RunEnd => ({
  told: false,
  goesOn: false,
  words,
});
const again = (words: string): RunEnd => ({ told: true, goesOn: true, words });
/** The program itself: going on would end the same way. */
const program = (words: string): RunEnd => ({
  told: true,
  goesOn: false,
  words: `${words} Going on would end the same way: a corrected program is a new run.`,
});
/** Kept from going on by what runs here, or by what is written of it. */
const inner = (words: string): RunEnd => ({
  told: true,
  goesOn: false,
  words: `${words} It cannot go on; start it anew.`,
});

export const RUN_ENDS: Readonly<Record<string, RunEnd>> = Object.freeze({
  'stale-release-pin': known('Your design changed while it was open.'),
  'stopped-by-person': known('A person stopped it.'),
  'operator-cancelled': known('A person stopped it.'),
  'put-away': known('It failed, and a person put it away.'),

  'kept-failing': again(
    'A step was tried ten times and did not get through, for a reason that is not the workflow’s own.',
  ),
  // Capitals, so that the database lets it go on; no act gives this code.
  WAITS_FOR_DAY_NO_CALENDAR: again(
    'It waited for a day while this company had no calendar, so nobody could say which day it was there. Whoever runs this system sets the company’s time zone and the start of its day.',
  ),
  'host-watchdog-expired': again('Its program did not answer in time.'),
  'current-policy-refused': again(
    'The role of the workflow does not let it do this, or it has none, or who approved it may not. The list of clocks says which.',
  ),
  'clock-person-no-right': again(
    'Whose clock or start began it does not have a right it needs, may not read the mailbox or open the file it began at, or is no longer in this company.',
  ),
  'company-query-gave-no-rows': again(
    'A query of your own that it reads gave no rows. Open it under “Your calculations and queries” to see why.',
  ),
  'no-reader-of-papers': again(
    'Papers are not read here yet: nobody has set up a reader of files.',
  ),
  'approval-no-longer-stands': again(
    'The yes it had for this step no longer stands.',
  ),

  // MAIL-2: what an email began.
  'mail-gone': inner(
    'The words of the email it began with were taken away, or their time was over.',
  ),
  // BILL-IN-1: what a handed-in file began.
  'file-gone': inner(
    'The file it began with was taken off, or its record is not there any more.',
  ),
  'mailbox-ended': inner('The mailbox it began at was ended.'),

  'permanent-guest-failure': program('Its program failed.'),
  'cpu-limit-exceeded': program('Its program took too long.'),
  'operation-receipt-link-refused': program(
    'It tried to link another record than the one that began it, which a workflow may not do by itself.',
  ),
  'operation-company-scope-refused': program(
    'It tried to write in another company.',
  ),
  'query-company-scope-refused': program('It tried to read another company.'),
  'definition-grant-refused': program(
    'It asked for something it was not approved for.',
  ),
  'confirmation-required': program(
    'It tried to do something that a person has to do.',
  ),
  'approval-action-or-company-refused': program(
    'It asked for a yes to something that cannot be asked for.',
  ),
  'invalid-effect-input': program('What it filled in cannot be read.'),
  'unsupported-read-model': program(
    'It reads a list that a workflow cannot read.',
  ),
  'oversized-effect-result': program('What it read is too much at once.'),
  'durable-call-unavailable': program('It asked for something there is not.'),
});
const PROGRAM_MOVED = program(
  'Its program did something else than when it was run before.',
);
const UNKNOWN = inner(
  'It could not go on. Nothing more was done from then on.',
);
/** What an act said when it refused, by its code. */
const ACT_REFUSED = /^[A-Z][A-Z0-9_]{2,99}$/u;
const REFUSED = again(
  'A step was refused by the record or the list it was for. Look at what it was about to do, and put that right first.',
);

/** Whose a workflow is, when who was named, or approved it, is gone. */
export const NOBODY = 'Nobody looks after this workflow; name somebody';

/** Added where whose rights a run has is no longer in the company. */
export const begunForGone = (name: string) =>
  `It has the rights of ${name || 'somebody'}, who is not in this company any more, so it cannot go on, whoever lets it. Put it away, and somebody else can set the clock, or let it begin. A new start begins at the first step: what this one made already may then be made twice.`;

/** PARTS-1: and behind it the sentence that names what it sent, and its part. */
export const PART_NOT_THERE = 'part-not-there: ';

export const runEnd = (reason: string): RunEnd =>
  Object.hasOwn(RUN_ENDS, reason)
    ? RUN_ENDS[reason]!
    : reason.startsWith(PART_NOT_THERE)
      ? inner(
          `${reason.slice(PART_NOT_THERE.length)} Nothing was saved. Add that part again, or take this out of the workflow.`,
        )
      : ACT_REFUSED.test(reason)
        ? REFUSED
        : /^(?:changed-|unconsumed-)/u.test(reason)
          ? PROGRAM_MOVED
          : UNKNOWN;
