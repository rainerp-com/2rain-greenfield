import type { LineOver } from '../../canonical-model/src/approval-lines.js';
import type { DescribeStepDraft } from './semantic-operation-gateway.js';
import type { StepFigures } from './step-actions.js';
import type { ApprovalLinkedStep } from './approval-linked-step.js';
import type {
  ImmutableJsonValue,
  RequestRuntimeView,
} from './request-runtime-view.js';

/** OWNER-APPROVER-1 (R3): one person who lost the Approve right, from the audit row. */
export interface ApprovalDeparture {
  readonly person: string;
  readonly name: string;
  readonly how: string;
  readonly by: string | null;
  readonly byName: string | null;
  readonly at: string;
}

/**
 * OWNER-APPROVER-1 (B2): why nobody can decide a request under a named
 * approver. `earlier`: these people hold the role from before it could
 * approve. `asker`: only the person who asked holds it. `empty`: no one does.
 */
export interface ApprovalBlocked {
  readonly because: 'earlier' | 'asker' | 'empty' | 'other';
  readonly names?: readonly string[];
}

/** APPROVAL-STEPS-1: one step of an action as the record is now. */
export interface ApprovalStepTold {
  readonly step: number;
  /** Steps of one round are asked at the same time. */
  readonly round: number;
  /** The staff role's name; null: the owner. */
  readonly who: string | null;
  /** The reader may not see what this step goes by: nothing of it is told, and
   * its state only once there is a request. */
  readonly hidden?: true;
  /**
   * `yes`: approved and it counts. `waits`: asked now. `sentBack`: declined.
   * `lapsed`: approved by somebody who no longer counts. `askAgain`: what it
   * covers changed since. `toAsk`: nobody asked yet. `next`: after the others.
   */
  readonly state?:
    | 'askAgain'
    | 'lapsed'
    | 'next'
    | 'notNeeded'
    | 'sentBack'
    | 'toAsk'
    | 'waits'
    | 'yes';
  readonly by?: string;
  readonly at?: string;
  readonly reason?: string;
  /** Who can answer it now, and whether nobody can. */
  readonly deciders?: readonly string[];
  readonly nobody?: true;
  readonly because?: 'always' | 'holds' | 'unknown' | 'not';
  readonly words?: string;
  readonly unknown?: readonly string[];
  readonly values?: readonly {
    readonly key: string;
    readonly label: string;
    readonly shown: string;
  }[];
  readonly only?: true;
}

export interface RequestTakenBack {
  readonly operationId: string;
  readonly at: string;
  /** Somebody had said yes, to it or to another step of it. */
  readonly hadYes: boolean;
  /** CHANGE-ACT: what the action asks for or looks at otherwise since, by the
   * names of its fields and links; one that is kept from this reader has none. */
  readonly changed?: AsksChanged;
}
export interface AsksChanged {
  readonly asks: readonly string[];
  readonly asksNoMore: readonly string[];
  readonly must: readonly string[];
  readonly mustNoMore: readonly string[];
  /** So many things it looked at and does not, and the other way round. */
  readonly ended: number;
  readonly added: number;
  /** One of them is kept from somebody, so it is not named. */
  readonly more?: true;
}
/** In one breath: "It asks for “Slip” now, which has to be filled in." */
export function asksChangedWords(changed: AsksChanged): string {
  const said = (names: readonly string[], word = 'and') => {
    const all = [...new Set(names)].map((name) => `“${name}”`);
    return all.length < 2
      ? all.join('')
      : `${all.slice(0, -1).join(', ')} ${word} ${all.at(-1)!}`;
  };
  const { asks, must } = changed;
  const free = asks.filter((name) => !must.includes(name));
  const older = must.filter((name) => !asks.includes(name));
  const both = asks.filter((name) => must.includes(name));
  return [
    ...(both.length
      ? [
          `It asks for ${said(both)} now, and ${both.length > 1 ? 'they have' : 'it has'} to be filled in.`,
        ]
      : []),
    ...(free.length ? [`It asks for ${said(free)} now.`] : []),
    ...(older.length
      ? [
          `${said(older)} ${older.length > 1 ? 'have' : 'has'} to be filled in now.`,
        ]
      : []),
    ...(changed.asksNoMore.length
      ? [`It asks for ${said(changed.asksNoMore, 'or')} no more.`]
      : []),
    ...(changed.mustNoMore.length
      ? [`${said(changed.mustNoMore)} may stay empty now.`]
      : []),
    ...(changed.more ? ['What it asks for changed in something else.'] : []),
    ...(changed.ended
      ? ['Something that was checked before it is not checked any more.']
      : []),
    ...(changed.added
      ? ['Something is checked before it now that was not checked before.']
      : []),
  ].join(' ');
}
/** What whoever asked reads of it on the record. `action`: how the action is
 * called now; null: it is not there any more. */
export function takenBackWords(
  action: { readonly label: string; readonly asks: boolean } | null,
  when: string,
  hadYes = false,
  changed?: AsksChanged,
): string {
  const why = `was taken back on ${when}, when the application was changed. ${
    hadYes ? 'The yes that was given was not used' : 'Nobody decided on it'
  }, and nothing on this record was changed by it.`;
  if (!action)
    return `A request of yours for a yes ${why} The action is not there any more.`;
  const now = changed ? `${asksChangedWords(changed)} ` : '';
  return `Your request for a yes to “${action.label}” ${why} ${
    action.asks
      ? `${now}Ask again with “${action.label}” on this record if you still want it.`
      : 'It needs no yes any more: you can do it yourself now, if you may.'
  }`;
}

export interface RecordApprovalRequest {
  readonly approvalId: string;
  readonly kind: 'move' | 'change';
  readonly recordId: string;
  readonly recordType: string;
  readonly companyId: string | null;
  readonly companyName?: string | null;
  readonly operationId: string;
  readonly requestedBy: string;
  /** OWNER-APPROVER-1: the asker's staff name, where they have an account. */
  readonly requestedByName?: string;
  readonly input: Readonly<Record<string, ImmutableJsonValue>> | null;
  readonly targetRecordId?: string;
  readonly reviewedLine?: {
    readonly number: string;
    readonly references: readonly {
      readonly label: string;
      readonly value: string;
    }[];
    readonly fieldLabels: Readonly<Record<string, string>>;
  };
  readonly resolvedDateTimes?: Readonly<Record<string, ImmutableJsonValue>>;
  /** ONE-DOOR-1: the step the action also does, as this reader may know it. */
  readonly linkedSteps?: readonly ApprovalLinkedStep[];
  /** STEPS-2: the figures the asker read, for the decision; shown to a reader
   * only through `linkedSteps`, where they may read what is posted. */
  readonly stepFigures?: readonly (StepFigures & {
    readonly stepId: string;
    readonly shown: string;
  })[];
  /**
   * APPROVE-BY-AMOUNT-1: which step of an approval by amount this is, of how
   * many, and the amount it was asked for; null when the reader may not see it.
   */
  readonly amountStep?: {
    readonly step: number;
    readonly of: number;
    /** Absent: this approval goes by no amount. */
    readonly amount?: string | null;
    readonly currency?: string | null;
    /** BILL-CONTROL-1: the lines over their limit, with both figures. */
    readonly over?: readonly LineOver[];
    /** How many they are, to whoever is not shown them. */
    readonly overCount?: number;
    /** APPROVAL-STEPS-1: a step asked by a condition of the design. What
     * follows is absent for whoever may not see what it goes by. */
    readonly inOrder?: true;
    readonly because?: 'always' | 'holds' | 'unknown' | 'not';
    /** The condition, in words. */
    readonly words?: string;
    /** What it read when this was asked. */
    readonly values?: readonly {
      readonly key: string;
      readonly label: string;
      readonly shown: string;
    }[];
    /** What cannot be told. */
    readonly unknown?: readonly string[];
    /** This yes stays when something else changes. */
    readonly only?: true;
  };
  /** APPROVED-AMOUNT-1: the approval stands, and the amount is another one now:
   * this one (null: none). Said only to who is shown the amount. */
  readonly amountNow?: { readonly amount: string | null };
  /** The reader is not shown the amount, so they cannot approve it. */
  readonly amountHidden?: true;
  /**
   * Why, when it is not their right: `missing`: the record has no such amount
   * now; `unavailable`: reading it failed, which concerns this request only;
   * `otherForm`: the approval goes by something else since this was asked.
   */
  readonly amountUnread?: 'missing' | 'otherForm' | 'unavailable';
  /** The reader could decide it, but had a part in another step of it. */
  readonly viewerDecidedBefore?: true;
  /** Then: the step somebody else gives in their place, and who could now. */
  readonly viewerInstead?: {
    readonly step: number;
    readonly names: readonly string[];
  };
  /** One person gave this step and another of the same approval. */
  readonly gaveMoreSteps?: true;
  /** `WITHDRAWN` (APPROVAL-STEPS-1): asked again for another version, asked no
   * more, or the record changed its stage; it waits for nobody. */
  readonly status:
    'PENDING' | 'APPROVED' | 'DECLINED' | 'CONSUMED' | 'WITHDRAWN';
  readonly decidedAt?: string;
  readonly decidedBy: string | null;
  readonly decisionReason: string | null;
  /**
   * LABOUR-COST-1 (owner ruling 5): true when the person reading the list
   * may not read the record itself. The gateway's worklist and history then
   * carry no staged values, no reviewed line and no resolved times; only a
   * decision made through the gateway reads the stored values, server side.
   */
  readonly valuesHidden?: true;
  /**
   * LOOKUP-KEEP-1: the fields of `input` this reader may not see on the record
   * either (what an item costs, an agreed price, what tells them). Their
   * values are absent; what is decided is what is stored, server side.
   */
  readonly withheldFieldIds?: readonly string[];
  /**
   * READ-SCOPE-1: those of them that the company hides from a role of this
   * reader, so that the page can say so.
   */
  readonly hiddenFromRole?: readonly string[];
  /**
   * BATCH-250A fix (review M2-c): why the values are hidden. `policy` (current
   * policy refused the read) is "may not read"; `unavailable` is any other
   * failure to read it, said apart and never as "may not read"; `undeclared`
   * (READ-RIGHT-1): nothing in the release reads a record of this type.
   */
  readonly readRefused?: 'policy' | 'undeclared' | 'unavailable';
  /** OWNER-APPROVER-1: the database would take a decision from this viewer now. */
  readonly viewerMayDecide?: true;
  /**
   * OWNER-APPROVER-1 (R2, R3): decided by the owner because nobody else held
   * the Approve right, with who lost it in the 30 days before.
   */
  readonly soleOwnerDecision?: {
    readonly departures: readonly ApprovalDeparture[];
  };
  /**
   * OWNER-APPROVER-1 (D5, B2): for a waiting or lapsed request whose approver
   * the owner named: the role, the staff who can decide it now and, when
   * nobody at all can, why.
   */
  readonly approver?: {
    readonly label: string | null;
    readonly deciders: readonly string[];
    readonly nobody: ApprovalBlocked | null;
  };
  /** OWNER-APPROVER-1: the decider's staff name, where they have an account. */
  readonly decidedByName?: string;
  /**
   * OWNER-APPROVER-1 (B1): an approved move whose approval no longer counts
   * under the named approver. `release`: the design changed since, so it can
   * only be asked for again. `another`: the owner decided alone and someone
   * else holds the right, or is in the named role, now. `decider`: its decider may no longer approve.
   * `step`: its decider is the only one for another step, and someone else can give this one.
   */
  readonly lapsed?: 'release' | 'another' | 'decider' | 'step';
}

/**
 * OWNER-APPROVER-1 (D5, D6): what a request's place in the record's history
 * says about who decides or decided it, or null when there is nothing to add.
 */
export function approvalDeciderSentence(
  request: Pick<
    RecordApprovalRequest,
    | 'approver'
    | 'companyName'
    | 'decidedBy'
    | 'decidedByName'
    | 'gaveMoreSteps'
    | 'lapsed'
    | 'requestedBy'
    | 'soleOwnerDecision'
    | 'status'
    | 'viewerMayDecide'
  >,
): string | null {
  const given =
    [
      soleOwnerSentence(request),
      request.gaveMoreSteps
        ? `One person gave more than one step of this approval: ${request.decidedByName ?? 'the same person'}. Nobody else could give them then.`
        : null,
    ]
      .filter((said) => said !== null)
      .join(' ') || null;
  if (request.lapsed) {
    const why = {
      release:
        'the application changed after it was given, so it must be asked for again.',
      // An empty role holds nobody: someone holds the right another way.
      another:
        request.approver?.nobody && request.approver.nobody.because !== 'empty'
          ? 'someone else is in the role that approves now, so the owner alone is not enough.'
          : 'someone else holds the right to approve now, so the owner alone is not enough.',
      decider: `${request.decidedByName ?? 'the person who approved it'} may no longer approve it.`,
      step: `one person gives one step, and only ${request.decidedByName ?? 'the person who gave it'} can give another step of this.`,
    }[request.lapsed];
    const next = whoDecides(request, 'replace it');
    return `${given ? `${given} ` : ''}This approval no longer counts: ${why}${next ? ` ${next}` : ''}`;
  }
  if (given) return given;
  return request.status === 'PENDING' ? whoDecides(request, 'decide') : null;
}

/** How the owner decided alone, and who lost the right before that. */
function soleOwnerSentence(
  request: Pick<
    RecordApprovalRequest,
    'decidedBy' | 'requestedBy' | 'soleOwnerDecision' | 'status'
  >,
): string | null {
  if (!request.soleOwnerDecision) return null;
  const gone = request.soleOwnerDecision.departures;
  const left = gone.length
    ? ` Lost the right to approve in the last 30 days: ${gone
        .map(
          (one) =>
            `${one.name} (${one.how}${one.byName ? ` by ${one.byName}` : ''}, ${one.at.slice(0, 10)})`,
        )
        .join('; ')}.`
    : '';
  const verb = request.status === 'DECLINED' ? 'Declined' : 'Approved';
  return `${
    request.decidedBy === request.requestedBy
      ? `${verb} by the person who asked; nobody else checked it.`
      : `${verb} by the owner; nobody else could decide it.`
  }${left}`;
}

/** Who can decide a request now, or what to change when nobody can. */
function whoDecides(
  request: Pick<
    RecordApprovalRequest,
    'approver' | 'companyName' | 'viewerMayDecide'
  >,
  what: string,
): string | null {
  if (!request.approver) return null;
  const { label, deciders, nobody } = request.approver;
  const role = label ? `“${label}”` : 'the named role';
  const company = request.companyName ?? 'this company';
  if (nobody) {
    const names = nobody.names ?? [];
    const cause = {
      earlier: `: ${names.join(' and ')} ${names.length > 1 ? 'hold' : 'holds'} ${role} from before it could approve this. Give it to them again. Or name another role as the approver in Customize.`,
      asker: `: the only person in ${company} who holds ${role} is the one who asked. Give ${role} to someone else.`,
      empty: `: no one in ${company} holds ${role}. Give it to someone other than the person who asked.`,
      other: '. Name another role as the approver in Customize.',
    }[nobody.because];
    return `Nobody can approve this now${cause}`;
  }
  if (request.viewerMayDecide || deciders.length === 0) return null;
  return `Waiting for ${deciders.join(' or ')} to ${what}.`;
}

/**
 * What decides whether an action still waits for a yes: the newest request that
 * is open, of one action's requests for a record, oldest first. A yes to one
 * step is not the yes to the action once that step, asked again, or any later one
 * was declined.
 */
export function openApproval<
  R extends Pick<RecordApprovalRequest, 'amountStep' | 'status'>,
>(own: readonly R[]): R | undefined {
  return own.findLast(
    ({ status, amountStep }, at) =>
      status === 'PENDING' ||
      (status === 'APPROVED' &&
        // A step asked again and declined since: this yes was for an earlier
        // version, or for one step of several.
        !(
          amountStep &&
          own
            .slice(at + 1)
            .some(
              (later) =>
                later.status === 'DECLINED' &&
                (later.amountStep?.step ?? 0) >= amountStep.step,
            )
        )),
  );
}

/**
 * OWNER-APPROVER-1 (B1): whether the record page offers this viewer the
 * decision form: a waiting request, or an approval that no longer counts and
 * can be replaced. Never an approval that stands.
 */
export function approvalFormOffered(
  request: Pick<
    RecordApprovalRequest,
    'lapsed' | 'status' | 'viewerDecidedBefore' | 'viewerMayDecide'
  >,
): boolean {
  // Whoever had a part in another step may still say no to this one.
  if (request.viewerDecidedBefore) return request.status === 'PENDING';
  return (
    request.viewerMayDecide === true &&
    (request.status === 'PENDING' ||
      request.lapsed === 'another' ||
      request.lapsed === 'decider' ||
      request.lapsed === 'step')
  );
}

/** SOURCES-MORE-1: whether a request of their worklist waits for this reader: to
 * answer it, to give a yes again that no longer counts, or, for the owner, to
 * be told that nobody can answer it now. */
export const waitsForReader = (
  request: Parameters<typeof approvalFormOffered>[0] &
    Pick<RecordApprovalRequest, 'approver' | 'requestedBy'>,
  reader: string,
): boolean =>
  approvalFormOffered(request) ||
  request.viewerMayDecide === true ||
  (request.requestedBy !== reader && Boolean(request.approver?.nobody));

/** What a list shown to a person carries for a record they may not read. */
export function withoutHiddenValues(
  asked: RecordApprovalRequest,
): RecordApprovalRequest {
  // STEPS-2: a reader is told figures only step by step, where they may read
  // what is posted (`approvalLinkedSteps`); never the asker's copy of them.
  const { stepFigures, ...request } = asked;
  void stepFigures;
  if (!request.valuesHidden) return request;
  const { reviewedLine, resolvedDateTimes, linkedSteps, ...rest } = request;
  void reviewedLine;
  void linkedSteps;
  void resolvedDateTimes;
  return { ...rest, input: null };
}

/** Said where Approve would stand, and to whoever asks for it all the same. */
export const APPROVAL_VALUE_HIDDEN_SENTENCE =
  'This request changes a value that is not shown to you, so you cannot approve it. Somebody who may see that value approves it.';

/** The proposed values of a request, by field. */
export const proposedValues = ({
  kind,
  input,
}: Pick<RecordApprovalRequest, 'input' | 'kind'>): Readonly<
  Record<string, ImmutableJsonValue>
> => {
  const values = kind === 'change' ? input?.patch : input;
  return values && typeof values === 'object' && !Array.isArray(values)
    ? (values as Readonly<Record<string, ImmutableJsonValue>>)
    : {};
};

/** LOOKUP-KEEP-1: the request without `hidden`, and which of them it names. */
export function withoutWithheldValues(
  request: RecordApprovalRequest,
  hidden: ReadonlySet<string>,
): RecordApprovalRequest {
  const values = proposedValues(request);
  const withheld = Object.keys(values).filter((id) => hidden.has(id));
  if (!withheld.length) return request;
  const without = (all: Readonly<Record<string, ImmutableJsonValue>>) =>
    Object.fromEntries(Object.entries(all).filter(([id]) => !hidden.has(id)));
  const { resolvedDateTimes } = request;
  return {
    ...request,
    input:
      request.kind === 'change'
        ? { ...request.input, patch: without(values) }
        : without(values),
    ...(resolvedDateTimes
      ? { resolvedDateTimes: without(resolvedDateTimes) }
      : {}),
    withheldFieldIds: withheld,
  };
}

export interface RecordApprovalGateway {
  submit(
    view: RequestRuntimeView,
    operationId: string,
    input: Readonly<Record<string, ImmutableJsonValue>>,
    companyId?: string | null,
    /** STEPS-2: how the asker's own page reads what a list drafts, for the
     * approver of an invoice the list issues; never anything that was sent. */
    describe?: DescribeStepDraft,
  ): Promise<string>;
  /** `except`: these are told elsewhere, and nothing more of them is read. It
   * may still be on its way: what waits is looked for meanwhile.
   * `only`: the one request asked for; nothing of the others is read. */
  worklist(
    view: RequestRuntimeView,
    except?: ReadonlySet<string> | Promise<ReadonlySet<string>>,
    only?: string,
  ): Promise<readonly RecordApprovalRequest[]>;
  /** UPGRADE-REPAIR-1: which requests of this reader on a record were taken
   * back by a change of the application, and not asked again since. */
  takenBack?(
    view: RequestRuntimeView,
    record: {
      readonly entityId: string;
      readonly recordId: string;
      readonly companyId?: string | null;
    },
  ): Promise<readonly RequestTakenBack[]>;
  history(
    view: RequestRuntimeView,
    record: {
      readonly entityId: string;
      readonly recordId: string;
      readonly companyId?: string | null;
    },
  ): Promise<readonly RecordApprovalRequest[]>;
  /**
   * READ-SCOPE-1: a waiting step of a workflow as this person may read it, by
   * the same questions as a request on a record: without the values they may
   * not see, which it names; null when its record is somebody else's.
   */
  readStep?(
    view: RequestRuntimeView,
    step: {
      readonly operationId: string;
      readonly companyId: string | null;
      readonly input: unknown;
    },
  ): Promise<{
    readonly input: unknown;
    readonly withheldFieldIds?: readonly string[];
  } | null>;
  decide(
    view: RequestRuntimeView,
    approvalId: string,
    decision: 'APPROVED' | 'DECLINED',
    reason: string,
  ): Promise<
    | 'decided'
    | 'notDecidable'
    | 'selfRefused'
    | 'alreadyDecided'
    | 'stale'
    | 'readRequired'
    | 'readUnavailable'
    | 'readUndeclared'
    | 'linkedReadRequired'
    | 'nextStep'
    | 'earlierStep'
    | 'sameDecider'
    | 'amountReadRequired'
    | 'amountMissing'
    | 'amountUnavailable'
    /** LOOKUP-KEEP-1: it changes a value this person may not see. */
    | 'valueHidden'
  >;
  /**
   * APPROVE-BY-AMOUNT-1: how many approvals the action asks for as the record is
   * now; null when its amount cannot be worked out; undefined for an approval
   * without amounts, or to whoever may not do the action.
   */
  stepsNeeded?(
    view: RequestRuntimeView,
    operationId: string,
    recordId: string,
    companyId?: string | null,
  ): Promise<number | null | undefined>;
  /** APPROVAL-STEPS-1: the steps of an action by conditions, in order, for who
   * may press it or is told its requests; undefined to anybody else, and where
   * the record is in another stage. */
  stepsOf?(
    view: RequestRuntimeView,
    operationId: string,
    recordId: string,
    companyId?: string | null,
  ): Promise<readonly ApprovalStepTold[] | undefined>;
  /**
   * BILL-CONTROL-1: the lines of the record that are over a limit now, for
   * whoever may press the action; without `rows` for a person who may not read
   * what they are compared with. Undefined where nothing is compared.
   */
  linesOver?(
    view: RequestRuntimeView,
    operationId: string,
    recordId: string,
    companyId?: string | null,
  ): Promise<
    { readonly count: number; readonly rows?: readonly LineOver[] } | undefined
  >;
}

/** APPROVE-BY-AMOUNT-1: said to an approver who may not see the amount. */
export const APPROVAL_AMOUNT_HIDDEN_SENTENCE =
  'You may not see the amount of this record, and this approval goes by the amount, so you cannot approve it. You can decline it, or somebody who may see the amount approves it. To change this, the owner adds the permission to read the record and its lines to your staff role in Customize, and then gives you that role again.';
/** APPROVAL-STEPS-1: the same of any other value a step goes by. */
export const APPROVAL_STEP_HIDDEN_SENTENCE =
  'This step goes by something you may not see, so you cannot approve it. Somebody who may see it approves it. To change this, the owner adds the permission to read it to your staff role in Customize, and then gives you that role again.';
/** The amount was emptied after the request, or can no longer be worked out. */
export const APPROVAL_AMOUNT_MISSING_SENTENCE =
  'The amount of this record is missing or cannot be worked out now, so nobody can approve it. Fill in the missing price or amount and ask for the approval again.';
/** Any failure to read it but a policy denial; other requests are not touched. */
export const APPROVAL_AMOUNT_UNAVAILABLE_SENTENCE =
  'The amount of this record could not be read just now, so this request cannot be approved. Try again in a moment. A record with more than a thousand lines cannot be read at once: split it into smaller ones and ask again.';

/** The company changed what the approval goes by; nobody is told what it was. */
export const APPROVAL_OTHER_FORM_SENTENCE =
  'The approval went by something else when this was asked. What that was is not shown, and nobody can approve it any more. Ask for the approval again.';

/** Why this person is offered no Approve for the amount, or null. */
export function approvalAmountSentence(
  request: Pick<
    RecordApprovalRequest,
    'amountHidden' | 'amountStep' | 'amountUnread' | 'status'
  >,
): string | null {
  if (!request.amountHidden) return null;
  if (request.amountUnread === 'otherForm')
    return `${APPROVAL_OTHER_FORM_SENTENCE}${request.status === 'PENDING' ? ' You can send it back.' : ''}`;
  if (request.amountStep?.inOrder)
    return `${
      request.amountUnread
        ? 'What this step goes by could not be read just now, so you cannot approve it. Try again in a moment.'
        : APPROVAL_STEP_HIDDEN_SENTENCE
    }${request.status === 'PENDING' ? ' You can send it back.' : ''}`;
  if (!request.amountUnread) return APPROVAL_AMOUNT_HIDDEN_SENTENCE;
  const why =
    request.amountUnread === 'missing'
      ? APPROVAL_AMOUNT_MISSING_SENTENCE
      : APPROVAL_AMOUNT_UNAVAILABLE_SENTENCE;
  return request.status === 'PENDING' ? `${why} You can decline it.` : why;
}
/** One person gives one step (0300): said after a press that was refused. */
export const APPROVAL_DECIDED_BEFORE_SENTENCE =
  'One person gives one step, and you asked for or approved another step of this. Somebody else gives this one, or gives the other step in your place; the request says who can.';

/** Whoever could give it holds the owner back until the owner changes that. */
const OTHER_PERSON_CANNOT =
  'If they cannot, because they may not see the amount or cannot sign in now, the owner gives them the right or takes the role away from them.';

/** The same on the request itself, with who can give which step. */
export function approvalOtherStepSentence(
  request: Pick<
    RecordApprovalRequest,
    'amountStep' | 'viewerDecidedBefore' | 'viewerInstead'
  >,
): string | null {
  if (!request.viewerDecidedBefore) return null;
  const { step, names } = request.viewerInstead ?? { step: 0, names: [] };
  const who = names.join(' or ');
  if (who && step !== request.amountStep?.step)
    return `One person gives one step, and you already approved step ${String(step)} of this. ${who} can give step ${String(step)} in your place, under Record approvals; then you can approve this one. ${OTHER_PERSON_CANNOT}`;
  return `One person gives one step, and you asked for or approved another step of this. ${
    who
      ? `${who} can approve this one. ${OTHER_PERSON_CANNOT}`
      : 'Nobody else can approve this one now: the owner gives somebody else the role it needs.'
  }`;
}

/**
 * BATCH-250A (LABOUR-COST-1 review M2, ruling): whoever may not read a record
 * cannot approve a change to it, staged change or move alike, and since
 * SOURCES-MORE-1 does not decline it either: a list says how many such
 * requests wait. The owner, who may read every record, can approve it only when
 * the request lets its requester decide too or the owner did not ask for it;
 * the page names the owner only where that is true for this request (review
 * fix M2-a). This sentence is that case for a waiting request.
 */
export const APPROVAL_READ_REQUIRED_SENTENCE =
  'You may not read this record, so you cannot answer this request. Someone who may read the record does, and the owner always can.';

/** BATCH-250A fix (review M2-c): any read failure but a policy denial. */
export const APPROVAL_READ_UNAVAILABLE_SENTENCE =
  'This record could not be read just now, so this request cannot be approved. Try again in a moment.';

/** READ-RIGHT-1: nothing reads a record of this type, so nobody is guessed to. */
export const APPROVAL_READ_UNDECLARED_SENTENCE =
  'This application has nothing that reads a record of this type for a person, so nobody can approve this request. Trying again does not help: the owner can ask the assistant in Customize to take the approval off.';

/**
 * READ-RIGHT-1: who can change it that a person may not read what waits for
 * their approval, and that nothing is lost meanwhile. Shown beside the
 * refusal, on a request that waits.
 */
export const APPROVAL_READ_CHANGE_SENTENCE =
  'To change this, the owner adds the permission to read the record to your staff role in Customize, and then gives you that role again. The request waits until somebody decides it.';

/**
 * BATCH-250A fix (review M2-a, M2-c): the one sentence a person who cannot
 * approve a request for want of its read is shown, true for this request.
 * - `requesterMayDecide`: the request's own approval lets its requester
 *   decide (then the owner, who may read every record, always can).
 */
export function approvalReadSentence(
  request: Pick<RecordApprovalRequest, 'readRefused' | 'status'>,
  requesterMayDecide: boolean,
): string {
  const waiting = request.status === 'PENDING';
  if (request.readRefused === 'undeclared')
    return APPROVAL_READ_UNDECLARED_SENTENCE;
  if (request.readRefused !== 'policy')
    return waiting
      ? APPROVAL_READ_UNAVAILABLE_SENTENCE
      : 'This record could not be read just now, so this approval cannot be replaced. Try again in a moment.';
  if (waiting)
    return requesterMayDecide
      ? APPROVAL_READ_REQUIRED_SENTENCE
      : 'You may not read this record, so you cannot answer this request. Another person who may read the record, and did not ask for it, must answer it.';
  return requesterMayDecide
    ? 'You may not read this record, so you cannot replace this approval. Someone who may read the record can, and the owner always can.'
    : 'You may not read this record, so you cannot replace this approval. Another person who may read the record, and did not ask for it, can.';
}
