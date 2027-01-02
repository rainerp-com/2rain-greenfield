/**
 * SAY-BOOK-CURE: what can refuse an act on a booking or on a clock
 * (`config-guards.ts` reads it from the database). `BOOKED` and `LOOKS` say of
 * each refusal that no statement tells who meets it, or by which name it is “not
 * known”. What stands in TypeScript alone is listed by hand (`BY_HAND`), and a
 * new one there is red as well.
 */
import {
  all,
  SIGNED_CODES,
  SIGNED_GUARDS,
  type List,
  type Look,
} from './config-guards.js';

/** Every function that stands as a trigger on a table these acts write. One that
 * is not here is new: open it, state what it refuses, and then add it. */
const GUARDS = {
  ...SIGNED_GUARDS,
  ...all(
    'refuses a person: each of its codes is stated, not known, or explained below',
    `booking_guard_plan booking_guard_fixed_unit booking_check_eligibility
     booking_guard_handed_over_start time_entry_rules`,
  ),
  ...all(
    'of what is booked by the kind, or whose stock moves: “not known” by the name of the setting',
    'booking_check_places booking_mirror_places booking_stock_paired reservation_stock_keep',
  ),
  ...all(
    'holds an approval, a program, an AI employee or a customer over a link to its own; whoever presses a button on a page is none of them',
    `require_grant_attempt program_never_writes standing_never_a_person
     program_attribution_guard program_change_attribution_guard ai_attribution_guard
     ai_change_attribution_guard standing_attribution_guard standing_change_attribution_guard
     standing_step_guard standing_receipt_guard standing_write_recorded agent_trail_tie
     outside_door_only_ends outside_access_only_ends outside_access_lapsed
     outside_suspend_archived outside_plan_reads outside_plan_says outside_plan_seeks
     outside_plan_takes workflow_proposal_done workflow_proposal_kept
     staff_guard_workflow_retry freeze_legacy_approval_switch seal_line_fill
     record_move_approvals_immutable`,
  ),
  ...all(
    'writes beside it, and refuses nothing',
    `record_hold_booking record_hold_clock time_entry_asked trust_change_document_writer_xid
     seal_record_creations workflow_index_event_source workflow_limit_run
     workflow_run_proposals move_approval_passage_over record_move_approval_audit`,
  ),
} satisfies Readonly<Record<string, string>>;

/** Refusals that nobody meets who presses a button on a page, in any act. */
const NOBODY = {
  ...SIGNED_CODES,
  ...all(
    'what was read is not so any more, or two press at once: the page reads it again',
    `booking.staleRelease booking.stalePolicy booking.staleOwnerRevision booking.tryAgain
     booking.endpointChanged booking.requestKeyConflict booking.approvalSpent
     booking.approvalRequired timeClock.staleRelease timeClock.stalePolicy
     timeClock.requestKeyConflict timeClock.entryChanged timeClock.entryRemoved
     timeClock.alreadyClockedOut`,
  ),
  ...all(
    'how the engine writes and is put together: the compiler proves it, and a page sends nothing that sets it off',
    `booking.requiresReadCommitted booking.unsupportedBinding booking.evidenceMismatch
     booking.unexpectedModuleWrite booking.lockSetLimit booking.ownershipCycle
     booking.invalidResourcePlan booking.invalidCalendar booking.invalidEffectiveTime
     timeClock.requiresReadCommitted timeClock.evidenceMismatch timeClock.notThisRecord`,
  ),
  ...all(
    'PICK-1: the published booking choice says which boxes are filled by the act. The page and the booking contract ask only for the remaining answers; an inconsistent command is refused, not a fault in the design.',
    'booking.notAskedHere',
  ),
  ...all(
    'who may press it stands in the rights of the act; and the page of one that is put away offers no act of it',
    'timeClock.endpointUnavailable timeClock.recordArchived',
  ),
  ...all(
    'said as “not known” of the rules of the whole business (`timeClockRules`): there are none, or a clock moves with a person or runs beside another',
    'timeClock.rulesUndeclared timeClock.rulesUnsupported',
  ),
  ...all(
    '“not known” by the name of the setting: hours that are approved (`operations.timeClock.asks`)',
    'timeClock.hoursApproved timeClock.alreadyApproved',
  ),
  ...all(
    'of a program, an AI employee, an automation, or a customer over a link',
    `import.grantAttemptMismatch program.needsAPerson program.notAPerson
     program.attribution program.notCalling program.otherCompany program.falseHistory
     standing.notAPerson standing.attribution standing.needsAPerson standing.otherCompany
     standing.notListed standing.notOpen standing.otherRequest standing.onlyLists
     standing.otherStep agent.noProof workflow.otherPress workflow.nothingDone
     workflow.changedMeanwhile lineFill.claimMismatch outside.proofRequired
     outside.onlyEnds outside.notTheirCustomer timeClock.humanOnly`,
  ),
  ...all(
    '“not known” by the name of the setting: by the amount or the kind (`operations.booking.kind`), several together (`memberOperations`), a time before the records (`operation=recordExisting`)',
    `booking.invalidCapacity booking.invalidImport booking.sourceConflict
     booking.unsupportedForClass booking.groupOperationRequired
     booking.classPlaceOperationRequired booking.classUnassigned booking.classPartialReturn
     booking.classPlacesAssigned booking.classUnitTaken booking.classPlaceInvalid
     booking.correctionBeforeRecord`,
  ),
  ...all(
    '“not known” by the name of the setting: one that is out for repair (`operation=recordOutage`), that is lost (`records=losses`), whose stock moves (`stock`)',
    `booking.unitOutage booking.lossFirst booking.stockLinkedRole booking.lossStockRequired
     booking.stockLinkRemoved booking.stockTransferRequired`,
  ),
} satisfies Readonly<Record<string, string>>;
export const BOOKED: List = { guards: GUARDS, nobody: NOBODY };

const STAGE = (codes: string) =>
  all('told by the stages in which the act is there', codes);
/** Functions that no booking of one named thing comes into. */
const NEVER = all(
  'of a set, of what is booked by the kind or by the amount, or of a time before the records: the acts of one named thing never come there',
  `booking_apply_kit booking_apply_class booking_import booking_bind_class
   booking_check_class_confirm booking_check_capacity booking_class_before
   booking_class_check`,
);
/** `trust_business_change_documents`, on which every change of a record stands. */
const NO_STOCK = all(
  'holds what is booked by the kind against its stock; none of these acts changes that (`operations.booking.kind`)',
  'reservation_stock_keep',
);
const AFTER = all(
  'only a hand-over and what comes after it is written there (booking.fulfilment/v1)',
  `booking_fulfil booking_effective_instant booking_planned_instant
   booking_may_go_out_late`,
);
const NO_HOURS = all(
  'it is given no hours',
  'booking_resolve_window booking_check_remaining',
);
/** Guards on a booking that say yes at once to one that takes no more than it
 * had: no longer hours, no other thing, not in use anew. */
const NO_MORE = all(
  'it takes nothing that it did not have before, and the guard says yes to that at once',
  'booking_guard_plan booking_guard_fixed_unit booking_check_eligibility',
);
/** `booking_fulfil` is one function for all acts after Confirm. */
const OTHER_ACT = (codes: string) =>
  all('of another act that is written by the same function', codes);
const BY_BOX = (codes: string) =>
  all('the page sends it by itself, or its box takes nothing else', codes);
/** What the one function says of acts that this one is not. */
const SAYS = {
  start: `booking.invalidStart booking.newEndNotNeeded booking.newEndNotPermitted
    booking.newEndOnly booking.newEndTaken`,
  use: 'booking.historicalOverlap',
  over: 'booking.capacityTaken',
  back: 'booking.invalidQuantity',
  swap: `booking.invalidSwap booking.exchangeReasonRequired booking.exchangeOtherKind`,
  collected: 'booking.collectedAlready',
  pause: 'booking.invalidPause',
  moment: 'booking.momentOrder',
  invoiced: 'booking.stopInvoiced',
  late: 'booking.lateEntryNeedsCorrectionRight',
  right: `booking.correctionReasonRequired booking.staleEvidence
    booking.invalidCorrection booking.correctionNotLast`,
} as const;
const except = (...keys: readonly (keyof typeof SAYS)[]) =>
  OTHER_ACT(
    Object.entries(SAYS)
      .filter(([key]) => !(keys as readonly string[]).includes(key))
      .map(([, codes]) => codes)
      .join(' '),
  );
/** Where `booking_fulfil` is never come to, only these are left of them. */
const beforeOut = (...keys: readonly (keyof typeof SAYS)[]) =>
  Object.fromEntries(
    Object.entries(except(...keys)).filter(([code]) =>
      [
        ...SAYS.start.split(/\s+/u).slice(1),
        ...[SAYS.over, SAYS.late, SAYS.back, 'booking.correctionNotLast'],
      ].includes(code),
    ),
  );
const NOT_HELD = all('it is about one that is there', 'booking.slotOccupied');
const NOT_LONGER = all(
  'no hours are written that another booking could have',
  'booking.noLongerAvailable',
);
const START_KEPT = all('it writes no start', 'booking.startHandedOver');
const A_MUST = all(
  'only where the answer that stops it may be empty: Customize takes the stage or a box that is a must, and of any other it is stated (`unblocked`)',
  'booking.invalidResourceBlock',
);
const COMMON = { ...STAGE('booking.closed booking.invalidState') };
const RUNS = ['booking_apply'] as const;

/** Every act on a booking that is stated, as `config-booking.ts` names it. */
export const LOOKS: Readonly<Record<string, Look>> = {
  hold: {
    runs: RUNS,
    never: { ...NEVER, ...NO_STOCK, ...AFTER },
    not: {
      ...A_MUST,
      ...{ ...COMMON, ...STAGE('booking.ownerStateNotAllowed') },
      ...{ ...START_KEPT, ...beforeOut('back', 'over') },
      ...all('it is about none that is there already', 'booking.staleRevision'),
    },
  },
  confirm: {
    runs: RUNS,
    never: { ...NEVER, ...NO_STOCK, ...AFTER, ...NO_HOURS },
    not: {
      ...A_MUST,
      ...{ ...STAGE('booking.invalidState booking.ownerStateNotAllowed') },
      ...{ ...beforeOut(), ...NOT_HELD, ...START_KEPT },
    },
  },
  cancel: {
    runs: RUNS,
    never: { ...NEVER, ...NO_STOCK, ...AFTER, ...NO_HOURS, ...NO_MORE },
    not: {
      ...{ ...COMMON, ...STAGE('booking.ownerStateNotAllowed') },
      ...{ ...beforeOut(), ...NOT_HELD, ...NOT_LONGER, ...START_KEPT },
    },
  },
  change_interval: {
    runs: RUNS,
    never: { ...NEVER, ...NO_STOCK, ...AFTER },
    not: {
      ...A_MUST,
      ...STAGE('booking.invalidState booking.ownerStateNotAllowed'),
      ...{ ...beforeOut('over'), ...NOT_HELD },
    },
  },
  start: {
    runs: RUNS,
    never: { ...NEVER, ...NO_STOCK },
    not: {
      ...A_MUST,
      ...STAGE('booking.invalidState booking.ownerStateNotAllowed'),
      ...{ ...except('start', 'use', 'over'), ...NOT_HELD, ...START_KEPT },
      ...all(
        'handed back by another name at a hand-over (booking.newEndTaken)',
        'booking.noLongerAvailable',
      ),
      ...all(
        'its hours and days off are asked while it is planned, and no more once it goes out (booking_plan_refusal)',
        'booking.outsideWorkingCalendar booking.resourceTimeOff booking.invalidResourceTimeOff',
      ),
      ...all('nothing is recorded of it yet', 'booking.inconsistentTimeline'),
      ...BY_BOX('booking.invalidInterval booking.newEndNotNeeded'),
    },
  },
  return: {
    runs: RUNS,
    never: { ...NEVER, ...NO_STOCK, ...NO_HOURS, ...NO_MORE },
    not: {
      ...{ ...COMMON, ...STAGE('booking.ownerStateNotAllowed') },
      ...{ ...except(), ...NOT_HELD, ...NOT_LONGER, ...START_KEPT },
    },
  },
  exchange: {
    runs: RUNS,
    never: {
      ...NEVER,
      ...NO_STOCK,
      booking_resolve_window: 'it is given no hours',
    },
    not: {
      ...A_MUST,
      ...{ ...COMMON, ...STAGE('booking.ownerStateNotAllowed') },
      ...{ ...except('swap', 'use', 'over', 'collected') },
      ...{ ...NOT_HELD, ...START_KEPT },
    },
  },
  ...Object.fromEntries(
    (
      [
        ['down', ['pause', 'late']],
        ['works_again', ['pause', 'late']],
        ['charge_stop', ['pause', 'late']],
        ['charge_go_on', ['pause', 'late', 'invoiced']],
        ['collected', ['pause', 'late', 'moment']],
      ] as const
    ).map(([does, says]): [string, Look] => [
      does,
      {
        runs: RUNS,
        never: { ...NEVER, ...NO_STOCK, ...NO_HOURS, ...NO_MORE },
        not: {
          ...{ ...COMMON, ...STAGE('booking.ownerStateNotAllowed') },
          ...{ ...except(...says), ...NOT_HELD, ...NOT_LONGER, ...START_KEPT },
          ...(does === 'charge_stop' || does === 'charge_go_on'
            ? STAGE('booking.collectedAlready')
            : {}),
        },
      },
    ]),
  ),
  ...Object.fromEntries(
    (
      [
        ['down_undo', []],
        ['correct_moment', ['moment']],
        ['correct', ['use', 'over']],
      ] as const
    ).map(([does, says]): [string, Look] => [
      does,
      {
        runs: RUNS,
        never: {
          ...{ ...NEVER, ...NO_STOCK, ...NO_HOURS },
          ...(does === 'correct' ? {} : NO_MORE),
        },
        not: {
          ...{ ...COMMON, ...STAGE('booking.ownerStateNotAllowed') },
          ...{ ...except('right', ...says), ...NOT_HELD, ...START_KEPT },
          ...(does === 'correct' ? {} : NOT_LONGER),
          ...all(
            'it always has to be said why',
            'booking.backdateReasonRequired',
          ),
          ...(does === 'down_undo'
            ? {
                ...OTHER_ACT('booking.correctionNotLast'),
                ...all(
                  'what is taken off lies beside nothing any more',
                  'booking.inconsistentTimeline',
                ),
              }
            : {}),
          ...(does === 'correct'
            ? {
                ...A_MUST,
                ...all(
                  'one that is out again since its return was taken back is asked neither where it stands (booking_guard_fixed_unit) nor for hours and days off (booking_plan_refusal)',
                  `booking.resourceBlocked booking.outsideWorkingCalendar
                   booking.resourceTimeOff booking.invalidResourceTimeOff`,
                ),
              }
            : {}),
        },
      },
    ]),
  ),
};

const NO_RULES = all(
  'breaks, answers and approvals: “not known” by the name of the setting (`operations.timeClock.asks`)',
  'time_break time_fill time_rule_act',
);
const NO_JOB = all(
  'what a day does with a job: “not known” by the name of the setting (`startsWithJob`, `jobAtEnd`)',
  'time_end_job time_move_day',
);
const NOT_KNOWN = {
  'operations.timeClock.asks': 'timeClock.toFillIn timeClock.photoMissing',
  'operations.timeClock.startsWithJob':
    'timeClock.dayLeftOpen timeClock.dayStarted',
  'operations.timeClock.jobAtEnd': 'timeClock.jobRunning timeClock.jobToFillIn',
};
const CLOCK_IN =
  'worker.notLinked timeClock.alreadyHere timeClock.alreadyClockedIn';
/** Every act on a clock that is stated. */
export const CLOCKS: Readonly<Record<string, Look>> = {
  clock_in: {
    runs: ['time_apply'],
    never: {
      ...{ ...NO_STOCK, ...NO_RULES, ...NO_JOB },
      time_correct: 'of time that is put right',
    },
    not: {
      ...OTHER_ACT('timeClock.notYourEntry'),
      ...all('the page sends the record alone', 'timeClock.inputRefused'),
    },
    unknown: NOT_KNOWN,
  },
  clock_out: {
    runs: ['time_apply'],
    never: {
      ...{ ...NO_STOCK, ...NO_RULES, ...NO_JOB },
      ...all('it asks for no stage', 'time_stage_allows'),
      time_correct: 'of time that is put right',
    },
    not: OTHER_ACT(
      `${CLOCK_IN} timeClock.calendarUndeclared timeClock.stageNotAllowed`,
    ),
    unknown: NOT_KNOWN,
  },
  correct_time: {
    runs: ['time_apply'],
    never: {
      ...{ ...NO_STOCK, ...NO_RULES, ...NO_JOB },
      ...all('it asks for no stage', 'time_stage_allows'),
    },
    not: OTHER_ACT(
      `${CLOCK_IN} timeClock.notYourEntry timeClock.stageNotAllowed`,
    ),
    unknown: {
      ...NOT_KNOWN,
      'operations.timeClock.startsWithJob':
        'timeClock.dayLeftOpen timeClock.dayStarted timeClock.dayHasJobs',
    },
  },
  set_rate: {
    runs: ['labour_rate_apply'],
    never: NO_STOCK,
    not: BY_BOX('timeClock.ratePersonUnknown'),
    unknown: {
      'operations.timeClock.by':
        'timeClock.rateAboutUnknown timeClock.rateAboutUnread timeClock.rateTied',
    },
  },
};

const STATED = 'stated';
/** What stands in TypeScript alone, by the file that says it: gone through by
 * hand. A new one there is red until it stands here. */
export const BY_HAND: Readonly<
  Record<string, Readonly<Record<string, string>>>
> = {
  'packages/postgres-provider/src/booking-capability-executor.ts': {
    ...all(
      STATED,
      `booking.correctionNotLast booking.endpointUnavailable booking.exchangeNoStage
       booking.invalidCorrection booking.invalidInterval booking.invalidQuantity
       booking.noCalendar
       booking.invalidSwap booking.startHandedOver booking.unresolvedBoundary
       booking.datesReviewRequired`,
    ),
    // ASKED-SHORT-1 (batch 307): a refusal of the database that also leaves a word
    // for whoever buys more of them. It refuses nothing that was not refused.
    ...all(
      STATED,
      'booking.noLongerAvailable booking.capacityTaken booking.resourceBlocked',
    ),
    ...all(
      '“not known” by its setting (`operations.booking.kind=class`, `.operation=recordOutage`)',
      'booking.classCapacityTaken booking.unitOutage',
    ),
    ...all(
      'the page asks again; or two press at once',
      'booking.approvalRequired booking.tryAgain',
    ),
    ...all(
      'where the dates of the record follow, that is “not known” as a whole (booking.datesReviewRequired)',
      'booking.datesReviewChanged booking.datesShared',
    ),
    ...all(
      '“not known” by its section (`billingPlans`): a role that is billed by its time or by meter readings',
      `booking.possessionAlreadyRecorded booking.possessionOutNow
       booking.correctionMeterReadings`,
    ),
    ...all(
      '“not known” by its setting (`operations.opens`): a return that opens a record',
      'booking.correctionOpened',
    ),
    ...all(
      '“not known” by its setting (`conditions:billsPaid.atOut`): what has to be paid before it goes out',
      'booking.notPaid',
    ),
    ...all(
      '“not known” by its setting (`operations.booking.kind`, `.records=losses`)',
      `booking.kindBesideName booking.kindEnded booking.kindNeedsLines
       booking.lossNeedsAction`,
    ),
    ...all(
      '“not known” by its setting (`operations.booking.stock`)',
      `booking.stockNotPermitted booking.stockReviewChanged booking.stockReviewRequired
       booking.correctionPeriodClosed booking.correctionStockTooLate
       booking.handedOverBefore`,
    ),
  },
  'packages/postgres-provider/src/time-clock.ts': {
    ...all(STATED, 'timeClock.inputRefused timeClock.workOpen'),
    ...all(
      'who may press it, or read the hours, stands in the rights of the act',
      'timeClock.endpointUnavailable timeClock.readRefused timeClock.invalidEntriesBinding',
    ),
  },
  'packages/postgres-provider/src/record-finish.ts': all(
    STATED,
    'MODULE_RECORD_STILL_HAS',
  ),
};
