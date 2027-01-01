/**
 * UPGRADE-REPAIR-1: what Customize says of a newer version of ours that the
 * company does not have yet, and the page on which a person answers what stops
 * it. It names no kind of change, no record type and no field: every word of
 * the company comes with the question.
 *
 * One page and one press. Nothing is kept in between: what does not fit comes
 * back in the form as it was sent. It works without scripts.
 */
import type { TrustedRequestContext } from '../../../packages/runtime/src/request-context.js';
import {
  fitted,
  withOtherPart,
  type FitForm,
} from '../../../packages/customization/src/change-to-fit.js';
import {
  placeKey,
  type UpgradeAnswer,
} from '../../../packages/customization/src/upgrade-answers.js';
import type {
  ProposedAnswer,
  QuestionRead,
} from '../../../packages/customization/src/propose-answers.js';
import type { UpgradeCode } from '../../../packages/customization/src/upgrade-diagnostics.js';
import type { UpgradeStands } from '../../../packages/customization/src/upgrade-stands.js';
import type {
  UpgradePreparation,
  UpgradeQuestion,
  UpgradeQuestions,
} from '../../../packages/postgres-provider/src/customization-service.js';
import { escapeHtml } from './html.js';

type Submission = Readonly<Record<string, string>>;

export interface UpgradeAnswering {
  /** What is asked; absent where answering is not open. */
  upgradeQuestions?(
    actor?: TrustedRequestContext,
    /** A version that stands ready: its questions are asked again. */
    instead?: string,
  ): Promise<UpgradeQuestions | null>;
  answerUpgrade?(
    input: unknown,
    actor: TrustedRequestContext | undefined,
  ): Promise<
    | UpgradePreparation
    /** ROAD-SIGNED-2: in the real sign-in the staff worker prepares it. */
    | { readonly status: 'sent'; readonly requestId: string }
  >;
  /** The assistant's proposals to the questions as they stand on the page. */
  proposeUpgradeAnswers?(
    questions: readonly QuestionRead[],
  ): Promise<
    | { readonly proposals: readonly ProposedAnswer[] }
    | { readonly refused: string }
  >;
  /** The questions, where they could not be worked out before. */
  workOutUpgradeQuestions?(actor?: TrustedRequestContext): Promise<boolean>;
  /** The prepared version once more, to be read before it is approved. */
  prepareUpgrade?(upgradeId?: string): Promise<UpgradePreparation>;
}
/** ROAD-SIGNED-2: answering in the real sign-in, on the road of a review. */
export interface SignedUpgradeAnswers {
  /** How it stands; null: it could not be read just now. */
  state(): Promise<{
    readonly open: boolean;
    readonly asked: { readonly me: boolean; readonly name: string } | null;
    readonly mine: {
      readonly requestId: string;
      readonly status: string;
      readonly sentence: string;
      readonly open: boolean;
      readonly findings: readonly Misfit[];
    } | null;
  } | null>;
  /** What is asked; a sentence where this person may not answer it. */
  questions(): Promise<UpgradeQuestions | { readonly withheld: string } | null>;
  /** False where somebody decided it meanwhile. */
  withdraw(requestId: string): Promise<boolean>;
}
interface Misfit {
  readonly code: UpgradeCode;
  readonly patchId?: string;
  readonly memberIndex?: number;
  readonly editIndex?: number;
}
interface Status {
  readonly upgradeStands?: UpgradeStands;
  readonly upgradeRefusal: {
    readonly code: string;
    readonly message: string;
    readonly staging?: unknown;
  } | null;
  readonly upgrades: readonly {
    readonly upgradeId: string;
    readonly state: string;
    readonly answers?: readonly UpgradeAnswer[];
  }[];
}

const KEEPS =
  'Your current version keeps working, and you can go on changing it.';
const WHY = 'Whoever runs your application can see why.';

const SAYS: {
  readonly [State in UpgradeStands['state']]: (
    stands: Extract<UpgradeStands, { state: State }>,
    pressHere: boolean,
  ) => string;
} = {
  preparing: () =>
    `A new version of the application is being prepared. ${KEEPS}`,
  prepared: () =>
    `A new version of the application is ready and will be put up for a decision. ${KEEPS}`,
  waits: () =>
    `A new version of the application is ready. ${KEEPS} Whoever may approve it finds it under Decisions. Whoever made one of your changes cannot approve it, except the owner, when everybody who can approve has made one. If nobody finds it there, name another second approver who made none of them.`,
  approved: ({ storage }) =>
    `A new version of the application is approved and not live yet. ${KEEPS}${storage ? ' A change that adds a field or a record type can be sent for review once the new version is live, or after 23 hours.' : ''}`,
  wentBack: () =>
    `The new version of the application was live here, and your company went back from it. It stands ready with the answers it was given, and is not put up for a decision by itself: whoever runs your application can put it up again. ${KEEPS}`,
  notPutUp: () =>
    `A new version of the application is ready but could not be put up for a decision. ${KEEPS} ${WHY}`,
  unitsOut: () =>
    `A new version of the application is there. It has to wait until every unit that is handed over has come back: press Return on each booking. ${KEEPS}`,
  underWay: () =>
    `A new version of the application is there. It has to wait: somebody is on the clock, or something is booked, that nobody could end in it. ${KEEPS} ${WHY}`,
  asks: ({ answers }) =>
    `A new version of the application needs ${answersIn(answers)} from your company. ${KEEPS} It cannot be answered on this page yet: tell whoever runs your application.`,
  keepButtons: (_stands, pressHere) =>
    `A new version of the application would take away buttons that you have. So that none is lost, they are kept first; the new version can come after that. ${KEEPS} ${pressHere ? 'Press “Keep these buttons” further down on this page.' : 'It cannot be done on this page yet: tell whoever runs your application.'}`,
  ours: () =>
    `A new version of the application could not be prepared. This is a fault of ours, and your company has nothing to answer. ${KEEPS} Tell whoever runs your application, so that we hear of it.`,
  stopped: () =>
    `A new version of the application could not be prepared. ${KEEPS} ${WHY}`,
};
const answersIn = (count: number) =>
  `${String(count)} answer${count === 1 ? '' : 's'}`;
const records = (count: number) =>
  `${String(count)} record${count === 1 ? ' has' : 's have'}`;

/** For a signed-in person: that it is there, and who does the next step. No
 * name stands in it, so everybody who may open Customize may read it.
 * `pressHere`: the page has the press that keeps the buttons. */
export function upgradeNotice(
  stands: UpgradeStands | undefined,
  pressHere = false,
): string {
  if (!stands) return '';
  const says = SAYS[stands.state] as (
    one: UpgradeStands,
    pressHere: boolean,
  ) => string;
  return `<section class="panel" data-customize-upgrade-stands="${stands.state}"><h2>New version</h2><p>${says(stands, pressHere)}</p></section>`;
}

/** What stops a change, for each code of the closed list. */
const STOPS: Readonly<Record<UpgradeCode, (name: string) => string>> = {
  RETIRED_TARGET: (name) => `The new version has no ${name} any more.`,
  MOVED_MEMBER: (name) =>
    `In the new version ${name} stands somewhere else on the page.`,
  INCOMPATIBLE_TYPE: (name) =>
    `In the new version ${name} is another sort of thing than before.`,
  INCOMPATIBLE_SCOPE: (name) =>
    `In the new version ${name} belongs to other companies or people than before.`,
  FIELD_COLLISION: (name) =>
    `The new version brings a field called ${name} of its own.`,
  ID_COLLISION: (name) => `The new version brings ${name} of its own.`,
  MISSING_BODY: (name) => `What ${name} runs is not there any more.`,
  REMOVED_ACTION: (name) => `The new version has no action ${name} any more.`,
  CHANGED_ACTION_SIGNATURE: (name) =>
    `In the new version the action ${name} asks for something else.`,
  REQUIRED_INPUT_CONCEALED: (name) =>
    `The new version asks for ${name}, and your page hides it.`,
  UNSATISFIABLE_RULE: (name) =>
    `Together with a rule of the new version nothing could be saved any more: ${name}.`,
  WORKFLOW_FIXTURE_FAILED: (name) =>
    `The examples of ${name} do not work with the new version.`,
  KIND_NOT_ADMITTED: () => 'This is a fault of ours.',
  CUSTOMIZE_LINEAGE_NOT_REPRODUCIBLE: () => 'This is a fault of ours.',
  WHOLE_PACKAGE_FAILURE: () =>
    'The new version does not take this change as it is.',
};
/** One that is restricted is said to be so; one that has no name is not named:
 * no ID and no code stands on the page. */
const stopOf = (code: UpgradeCode, name: string | null | undefined): string =>
  name === ''
    ? 'Something that it stands on is not there any more in the new version, or is another thing.'
    : STOPS[code](name ? `“${name}”` : 'a restricted field');
const stops = (ask: UpgradeQuestion): string[] => [
  ...new Set(
    ask.findings.map(({ code }, index) => stopOf(code, ask.about[index])),
  ),
];

/** The state a question carries through the form, so that an answer is one to
 * what was read. The server works all of it out again. */
interface Carried {
  readonly place: UpgradeQuestion['place'];
  readonly findings: readonly {
    readonly code: string;
    readonly subject: string;
  }[];
  readonly with: readonly UpgradeQuestion['place'][];
  readonly said?: string | undefined;
}
const carried = ({ place, findings, leaveOut }: UpgradeQuestion): Carried => ({
  place,
  findings: findings.map(({ code, subject }) => ({ code, subject })),
  with:
    'cannot' in leaveOut ? [] : leaveOut.with.map(({ place: also }) => also),
  ...(!('cannot' in leaveOut) && leaveOut.said && { said: leaveOut.said }),
});

const WORD: Readonly<Record<string, string>> = {
  message: 'Message',
  text: 'Text',
  words: 'Text',
  title: 'Title',
  description: 'Description',
};

function fitFields(
  form: FitForm,
  key: string,
  filled: Submission | null,
): string {
  const words = form.words.map(({ path, value }) => {
    const name = escapeHtml(`${key}.word.${path}`);
    const now = filled?.[`${key}.word.${path}`] ?? value;
    const label =
      form.words.length > 1
        ? `In place of “${value.length > 60 ? `${value.slice(0, 60)}…` : value}”`
        : (WORD[path.slice(path.lastIndexOf('.') + 1)] ?? 'Name');
    // One line of a browser drops every line break. How long it may be is the
    // change's own to say.
    return `<label>${escapeHtml(label)} ${
      /[\r\n]/u.test(value) || value.length > 120
        ? `<textarea name="${name}" rows="8">\n${escapeHtml(now)}</textarea>`
        : `<input name="${name}" value="${escapeHtml(now)}">`
    }</label>`;
  });
  const parts = form.instead.map(({ id, label, options }) => {
    const chosen = filled?.[`${key}.part.${id}`];
    return `<label>Instead of “${escapeHtml(label)}” use <select name="${escapeHtml(`${key}.part.${id}`)}"><option value="">Choose</option>${options.map(({ value, label: name }) => `<option value="${escapeHtml(value)}"${chosen === value ? ' selected' : ''}>${escapeHtml(name)}</option>`).join('')}</select></label>`;
  });
  return [...parts, ...words].join('');
}

/** With another part in its place the same can be lost as when it is left out:
 * nobody has that chosen for them. */
const protects = ({ fit, leaveOut }: UpgradeQuestion): boolean =>
  !!fit?.instead.length && !('cannot' in leaveOut) && leaveOut.decides;

function question(
  ask: UpgradeQuestion,
  index: number,
  filled: Submission | null,
  note = '',
): string {
  const key = `q${String(index)}`;
  const { leaveOut } = ask;
  const chosen = filled?.[`${key}.do`];
  const radio = (value: string, words: string, off = false) =>
    `<label><input type="radio" name="${key}.do" value="${value}" required${chosen === value ? ' checked' : ''}${off ? ' disabled' : ''}> ${words}</label>`;
  const items = (lines: readonly string[]) =>
    lines.length
      ? `<ul>${lines.map((line) => `<li>${escapeHtml(line)}</li>`).join('')}</ul>`
      : '';
  const leave =
    'cannot' in leaveOut
      ? `<p data-upgrade-cannot>It cannot be left out. ${escapeHtml(leaveOut.cannot)}</p>`
      : [
          radio(
            'leaveOut',
            `<strong>Leave it out</strong>${
              leaveOut.decides
                ? '. I have read what is lost'
                : leaveOut.asksMore.length || ask.stuck.length
                  ? ''
                  : ' (our advice)'
            }`,
            ask.stuck.length > 0,
          ),
          `<div class="hint"${leaveOut.decides ? ' data-upgrade-decides' : ''}>${items(leaveOut.words)}</div>`,
          leaveOut.with.length
            ? `<p>This goes with it, because it rests on it:</p>${items(leaveOut.with.map(({ title }) => title))}`
            : '',
          ask.saved.length
            ? `<p data-upgrade-saved>${ask.saved.map(({ label, records: count }) => `${records(count)} something saved in “${escapeHtml(label)}”.`).join(' ')} It is put away and kept, and the version before shows it again.</p>`
            : '',
          ask.goesOn.length
            ? `<p data-upgrade-goes-on>${ask.goesOn.map(escapeHtml).join(' ')}</p>`
            : '',
          ask.stuck.length
            ? `<p data-upgrade-stuck><strong>Not yet:</strong> ${ask.stuck.map(escapeHtml).join(' ')}</p>`
            : '',
        ].join('');
  const change = ask.fit
    ? `${radio('change', `<strong>Change it to fit</strong>${protects(ask) ? '. I have read what is lost for the part of before' : ''}`)}<div>${fitFields(ask.fit, key, filled)}<p class="hint">What is saved in it stays, and lists and links go on finding it.${
        ask.fit.instead.some(({ moves }) => moves)
          ? ' Only with another record type in its place it begins empty and can be left empty: what is saved until now is put away and kept.'
          : ''
      }</p>${
        protects(ask)
          ? '<p class="hint" data-upgrade-moves>With another part in its place it holds for that one. For the part it was about, the same is lost as when you leave it out.</p>'
          : ''
      }</div>`
    : '';
  return `<fieldset class="panel" data-upgrade-question><legend>${escapeHtml(ask.title)}</legend>${items(stops(ask))}${note}<input type="hidden" name="${key}" value="${escapeHtml(JSON.stringify(carried(ask)))}">${change}${leave}${
    !ask.fit && 'cannot' in leaveOut
      ? '<p>No answer of yours makes this fit. Tell whoever runs your application.</p>'
      : ''
  }</fieldset>`;
}

/** The whole page of questions; what was sent stands in it again. */
export function upgradeQuestionsForm(
  questions: UpgradeQuestions,
  filled: Submission | null = null,
  problem: string | null = null,
  instead = '',
  extra: {
    /** What the assistant says of each question. */
    readonly notes?: readonly (string | undefined)[];
    /** The way to ask it. */
    readonly ask?: string;
    /** Whose answers stand in the form already. */
    readonly told?: string;
  } = {},
): string {
  const count = questions.asks.length;
  return `<section class="panel" data-customize-upgrade-answers><h2>The new version needs ${answersIn(count)} from you</h2><p>${KEEPS}</p><p>Answer all of them and press once. You then read the whole new version as you read any change, somebody approves it, and it goes live. One step back works as always.</p>${
    problem
      ? `<p role="alert" data-upgrade-problem>${escapeHtml(problem)}</p>`
      : ''
  }${extra.told ? `<p role="status" data-upgrade-last-answers>${extra.told}</p>` : ''}${extra.ask ?? ''}<form method="post" data-customize-form="answerUpgrade" autocomplete="off"><input type="hidden" name="action" value="answerUpgrade"><input type="hidden" name="source" value="${escapeHtml(questions.sourceReleaseId)}"><input type="hidden" name="base" value="${escapeHtml(questions.baseReleaseRoot)}">${instead && `<input type="hidden" name="instead" value="${escapeHtml(instead)}">`}${questions.asks.map((ask, index) => question(ask, index, filled, extra.notes?.[index])).join('')}<p><button class="primary-action">Prepare the new version with these answers</button></p></form></section>`;
}

/** What Customize shows of a newer version on its first page. */
export async function upgradePanel(
  service: UpgradeAnswering,
  status: Status,
  button: (
    action: string,
    label: string,
    fields: Readonly<Record<string, string>>,
  ) => string,
  /** The one change a version can wait for that is made with its own button. */
  keeps: string,
  actor?: TrustedRequestContext,
): Promise<string> {
  const panel = (state: string, heading: string, body: string) =>
    `<section class="panel" data-customize-upgrade-refusal data-customize-upgrade-stands="${state}"><h2>${heading}</h2>${body}</section>`;
  const { upgradeStands: stands, upgradeRefusal: refusal } = status;
  const questions =
    stands?.state === 'asks'
      ? await service.upgradeQuestions?.(actor)
      : undefined;
  if (questions) return openedForm(questions, askAssistant(service, button));
  if (stands?.state === 'asks' && refusal && service.workOutUpgradeQuestions)
    return panel(
      'asks',
      'New version',
      `<p>The new version does not fit everything that your company has changed. The questions to you are not ready yet. ${KEEPS}</p>${button('workOutUpgradeQuestions', 'Work the questions out now', {})}<p class="hint">It can take a minute or two.</p>`,
    );
  const approved = status.upgrades.findLast(
    ({ state }) => state === 'approved',
  );
  // Answered again, the one before is offered no more; and none is where the
  // version was refused since: what stands there was made of another design.
  const newest =
    refusal && !refusal.staging
      ? undefined
      : status.upgrades.findLast(({ state }) => state === 'drafted');
  const again =
    newest?.answers?.length && service.answerUpgrade
      ? `<p>Somebody answered what it asked. Not what your company wants?</p>${button('answerUpgradeAgain', 'Answer again', { patchId: newest.upgradeId })}`
      : '';
  const ready = approved
    ? `<p>The new version is approved and not live yet.</p>${button('activate', 'Activate', { patchId: approved.upgradeId })}`
    : newest
      ? `<p>The new version is ready. Read what changes, then approve it.</p>${button('reviewUpgrade', 'Read the new version', { patchId: newest.upgradeId })}${again}`
      : '';
  const told = refusal
    ? `<p>${escapeHtml(refusal.message)}</p><p class="hint">For whoever runs your application: ${escapeHtml(refusal.code)}</p>`
    : '';
  if (ready)
    return panel('waits', 'New version', `<p>${KEEPS}</p>${ready}${told}`);
  if (!refusal) return '';
  return panel(
    stands?.state ?? 'stopped',
    'The new version could not be prepared',
    `<p>${
      keeps
        ? 'It waits for one thing of you.'
        : stands?.state === 'ours'
          ? 'This is a fault of ours, and no answer of yours changes it. Tell whoever runs your application.'
          : WHY
    } ${KEEPS}</p>${told}${keeps}`,
  );
}

/** ROAD-SIGNED-2: the same for a signed-in person: what is asked, who answered,
 * and how their own answers ended. While answering is shut, only the notice. */
export async function signedUpgradePanel(
  answers: SignedUpgradeAnswers | undefined,
  stands: UpgradeStands | undefined,
  pressHere: boolean,
  button: (
    action: string,
    label: string,
    fields: Readonly<Record<string, string>>,
  ) => string,
): Promise<string> {
  const notice = upgradeNotice(stands, pressHere);
  const state = await answers?.state();
  if (!answers || !state?.open) return notice;
  const { asked, mine } = state;
  const panel = (body: string) =>
    `<section class="panel" data-customize-upgrade-stands="${stands?.state ?? 'none'}"><h2>New version</h2>${body}</section>`;
  const own = mine
    ? `<p data-upgrade-mine="${escapeHtml(mine.status)}"><strong>Your answers</strong>: ${escapeHtml(mine.sentence)}</p>${mine.open ? button('withdrawUpgradeAnswers', 'Withdraw them', { requestId: mine.requestId }) : ''}`
    : '';
  if (asked)
    return panel(
      `<p>${KEEPS}</p>${
        asked.me
          ? own
          : `<p data-upgrade-answered>${escapeHtml(asked.name)} answered what the new version asked. It is being prepared with those answers, or is on Decisions.</p>`
      }`,
    );
  if (stands?.state !== 'asks') return notice + (own && panel(own));
  const questions = await answers.questions();
  if (!questions)
    return panel(
      `<p data-upgrade-not-ready>The new version does not fit everything that your company has changed. The questions to you are being worked out; that can take a few minutes. ${KEEPS} Open this page again then.</p>${own}`,
    );
  if ('withheld' in questions)
    return panel(
      `<p data-upgrade-withheld>${escapeHtml(questions.withheld)} ${KEEPS}</p>${own}`,
    );
  const problem =
    mine?.status === 'REFUSED'
      ? mine.findings.length
        ? problemOf(
            { message: mine.sentence, report: { findings: mine.findings } },
            questions.asks,
          )
        : mine.sentence
      : null;
  return (
    (problem === null && own ? panel(own) : '') +
    openedForm(questions, undefined, '', problem)
  );
}

/** The answers of the form, as the service takes them. */
export function submittedAnswers(
  submission: Submission,
  questions: Pick<UpgradeQuestions, 'asks'>,
) {
  const given: unknown[] = [];
  const read: string[] = [];
  for (
    let index = 0;
    submission[`q${String(index)}`] !== undefined;
    index += 1
  ) {
    const key = `q${String(index)}`;
    let state: Carried;
    try {
      state = JSON.parse(submission[key]!) as Carried;
    } catch {
      continue;
    }
    const ask = questions.asks.find(
      ({ place }) => JSON.stringify(place) === JSON.stringify(state.place),
    );
    const what = submission[`${key}.do`];
    if (what !== 'leaveOut' && !(what === 'change' && ask?.fit)) continue;
    const values = (sort: string) =>
      new Map(
        Object.entries(submission).flatMap(([name, value]) =>
          name.startsWith(`${key}.${sort}.`)
            ? [[name.slice(key.length + sort.length + 2), value] as const]
            : [],
        ),
      );
    const to =
      what === 'change'
        ? fitted(ask!.change, ask!.fit!, {
            words: values('word'),
            instead: values('part'),
          })
        : null;
    given.push({
      ...state.place,
      findings: state.findings,
      from: submission.base,
      answer: to ? { do: 'change', to } : { do: 'leaveOut', with: state.with },
    });
    if (state.said && (!to || withOtherPart(ask!.fit, to)))
      read.push(state.said);
  }
  return {
    sourceReleaseId: submission.source,
    baseReleaseRoot: submission.base,
    ...(submission.instead && { instead: submission.instead }),
    answers: given,
    read,
  };
}

/** The new version to be read, as a page body; or the form again, as sent. */
export async function answerUpgradePage(
  service: UpgradeAnswering,
  submission: Submission,
  prepared: (upgradeId: string, renderedDiff: string) => string,
  actor?: TrustedRequestContext,
): Promise<{
  readonly body: string;
  readonly done: boolean;
  readonly sent?: true;
} | null> {
  if (!service.upgradeQuestions || !service.answerUpgrade) return null;
  const { instead } = submission;
  const questions = await service.upgradeQuestions(actor, instead);
  // Where nothing is asked any more the service says why: somebody else
  // answered, or the application changed.
  const outcome = await service.answerUpgrade(
    questions
      ? submittedAnswers(submission, questions)
      : { ...submittedAnswers(submission, { asks: [] }), answers: [] },
    actor,
  );
  if (outcome.status === 'sent')
    return {
      done: true,
      sent: true,
      body: '<p role="status" data-upgrade-sent>Your answers were sent. The staff worker prepares the new version with them; that can take a few minutes. Then it is read and approved on Decisions, as every change is. If something does not fit, this page says what.</p>',
    };
  if (outcome.status === 'drafted')
    return {
      done: true,
      body:
        (outcome.others
          ? '<p role="status" data-upgrade-others>Your answers come to the very same version as answers that were given before. The ones below stand there, and yours are not kept. Read them and approve them, or leave it.</p>'
          : '') + prepared(outcome.upgradeId, outcome.renderedDiff),
    };
  const problem =
    'message' in outcome
      ? problemOf(outcome, questions?.asks ?? [])
      : 'Nothing is asked any more: the application changed since this page was opened. Open Customize again.';
  const now = await service.upgradeQuestions(actor, instead);
  return {
    done: false,
    body: now
      ? upgradeQuestionsForm(
          now,
          carriedOver(submission, now),
          problem,
          instead,
        )
      : `<p role="alert" data-upgrade-problem>${escapeHtml(problem)}</p>`,
  };
}

/** A name that was chosen in the place of a taken one can be taken as well. */
const TAKEN: Partial<Readonly<Record<UpgradeCode, string>>> = {
  FIELD_COLLISION:
    'This name is taken in the new version too. Choose another one.',
  ID_COLLISION:
    'This name is taken in the new version too. Choose another one.',
};

/** Why the answers were not taken: where a change does not fit with them, which
 * one and what stops it, and never the sentence of a report. */
function problemOf(
  outcome: { readonly message: string; readonly report?: unknown },
  asks: readonly UpgradeQuestion[],
): string {
  const { findings } = (outcome.report ?? {}) as {
    readonly findings?: readonly Misfit[];
  };
  if (!findings) return outcome.message;
  const lines = new Set(
    findings.flatMap(({ code, patchId, memberIndex = 0, editIndex }) => {
      const ask = asks.find(
        ({ place }) =>
          place.patchId === patchId &&
          place.member === memberIndex &&
          (place.edit === undefined || place.edit === editIndex),
      );
      return ask ? [`${ask.title}: ${TAKEN[code] ?? stopOf(code, '')}`] : [];
    }),
  );
  return `With these answers the new version does not fit yet. ${
    lines.size
      ? [...lines].join(' ')
      : 'Choose otherwise, or tell whoever runs your application.'
  }`;
}

/** What was sent, under the question it was sent for. By then the questions can
 * be others: a tick or a word never moves to another one. */
function carriedOver(sent: Submission, { asks }: UpgradeQuestions): Submission {
  const about = ({ place, said, with: also }: Carried) =>
    JSON.stringify([placeKey(place), said ?? null, also.map(placeKey)]);
  const before = new Map<string, string>();
  for (let index = 0; sent[`q${String(index)}`] !== undefined; index += 1)
    try {
      before.set(
        about(JSON.parse(sent[`q${String(index)}`]!) as Carried),
        `q${String(index)}.`,
      );
    } catch {
      // Not of this page: nothing of it is taken over.
    }
  return Object.fromEntries(
    asks.flatMap((ask, index) => {
      const key = before.get(about(carried(ask)));
      return key === undefined
        ? []
        : Object.entries(sent).flatMap(([name, value]) =>
            name.startsWith(key)
              ? [[`q${String(index)}.${name.slice(key.length)}`, value]]
              : [],
          );
    }),
  );
}

/** The questions with the last answers to exactly these, where there are any.
 * They count for nothing until somebody presses; and what lets somebody do
 * more, or asks more of people, that person ticks. */
function openedForm(
  questions: UpgradeQuestions,
  ask?: string,
  instead = '',
  problem: string | null = null,
): string {
  const filled: Record<string, string> = {};
  const notes: string[] = [];
  for (const [index, question] of questions.asks.entries()) {
    const last = questions.last.find(
      (one) => placeKey(one) === placeKey(question.place),
    );
    if (!last) continue;
    const key = `q${String(index)}`;
    const { leaveOut, fit } = question;
    if (last.answer.do === 'leaveOut') {
      if ('cannot' in leaveOut || leaveOut.decides || leaveOut.asksMore.length)
        notes[index] =
          '<p class="hint" data-upgrade-last>The last answer was to leave it out. It is not ticked, because of what comes of it: read it and choose yourself.</p>';
      else filled[`${key}.do`] = 'leaveOut';
      continue;
    }
    if (!fit) continue;
    const { to } = last.answer;
    if (protects(question))
      notes[index] =
        '<p class="hint" data-upgrade-last>The last answer was to change it to fit, as it is filled in here. It is not ticked, because of what is lost for the part of before: read it and choose yourself.</p>';
    else filled[`${key}.do`] = 'change';
    for (const { path } of fit.words) {
      const value = path
        .split('.')
        .reduce<unknown>(
          (one, step) =>
            (one as Readonly<Record<string, unknown>> | undefined)?.[step],
          to,
        );
      if (typeof value === 'string') filled[`${key}.word.${path}`] = value;
    }
    const names = JSON.stringify(to);
    const named = JSON.stringify(question.change);
    for (const { id, options } of fit.instead) {
      const chosen = options.find(
        ({ value }) =>
          names.includes(JSON.stringify(value)) &&
          !named.includes(JSON.stringify(value)),
      );
      if (chosen) filled[`${key}.part.${id}`] = chosen.value;
    }
  }
  return upgradeQuestionsForm(questions, filled, problem, instead, {
    notes,
    ...(ask && { ask }),
    ...(questions.last.length && {
      told: 'What is filled in here are the last answers that somebody gave. They count for nothing until you press.',
    }),
  });
}

/** The same questions once more, with what was chosen the last time. */
export async function answerAgainPage(
  service: UpgradeAnswering,
  upgradeId: string,
  actor?: TrustedRequestContext,
): Promise<string | null> {
  const questions = await service.upgradeQuestions?.(actor, upgradeId);
  return questions ? openedForm(questions, undefined, upgradeId) : null;
}

/** The questions, worked out because somebody asked for them. */
export async function questionsPage(
  service: UpgradeAnswering,
  actor?: TrustedRequestContext,
): Promise<string | null> {
  if (!service.workOutUpgradeQuestions || !service.upgradeQuestions)
    return null;
  const ready = await service.workOutUpgradeQuestions(actor);
  const questions = ready ? await service.upgradeQuestions(actor) : null;
  return questions
    ? openedForm(questions)
    : `<p role="alert" data-upgrade-problem>The questions could not be worked out. ${KEEPS} Tell whoever runs your application.</p>`;
}

/** The question with nothing in it but what a person reads on the page. */
const asRead = (ask: UpgradeQuestion): QuestionRead => ({
  title: ask.title,
  stops: stops(ask),
  leaveOut:
    'cannot' in ask.leaveOut
      ? ask.leaveOut
      : {
          words: ask.leaveOut.words,
          goesWithIt: ask.leaveOut.with.map(({ title }) => title),
          decides: ask.leaveOut.decides,
          asksMore: ask.leaveOut.asksMore.length > 0,
          saved: ask.saved.map(
            ({ label, records: count }) =>
              `${records(count)} something saved in “${label}”`,
          ),
          notYet: ask.stuck,
        },
  changeToFit: ask.fit && {
    words: ask.fit.words.map(({ value }) => value),
    instead: ask.fit.instead.map(({ label, options }) => ({
      part: label,
      options: options.map((one) => one.label),
    })),
  },
});

const askAssistant = (
  service: UpgradeAnswering,
  button: (
    action: string,
    label: string,
    fields: Readonly<Record<string, string>>,
  ) => string,
  instead = '',
): string =>
  service.proposeUpgradeAnswers
    ? `<div data-upgrade-ask-assistant>${button('proposeUpgradeAnswers', 'Ask the assistant for proposals', { instead })}<p class="hint">It reads this page and fills it in. The names and words on this page, and how many records there are, are sent to the AI provider this company uses. No record is sent. It presses nothing: you read, change what you like, and press.</p></div>`
    : '';

/** The page filled in by the assistant. What lets somebody do more is told and
 * never chosen: the person chooses there. */
export async function proposedAnswersPage(
  service: UpgradeAnswering,
  instead: string,
  button: Parameters<typeof askAssistant>[1],
  actor?: TrustedRequestContext,
): Promise<string | null> {
  const questions = await service.upgradeQuestions?.(
    actor,
    instead || undefined,
  );
  if (!questions || !service.proposeUpgradeAnswers) return null;
  const outcome = await service.proposeUpgradeAnswers(
    questions.asks.map(asRead),
  );
  if ('refused' in outcome)
    return upgradeQuestionsForm(questions, null, outcome.refused, instead, {
      ask: askAssistant(service, button, instead),
    });
  const filled: Record<string, string> = {};
  const notes: string[] = [];
  for (const one of outcome.proposals) {
    const index = one.question - 1;
    const ask = questions.asks[index]!;
    const key = `q${String(index)}`;
    const yours =
      one.do === 'change'
        ? protects(ask)
        : one.do === 'leaveOut' &&
          !('cannot' in ask.leaveOut) &&
          (ask.leaveOut.decides || ask.leaveOut.asksMore.length > 0);
    if (one.do !== 'unsure' && !yours) filled[`${key}.do`] = one.do;
    // Only a change has words and parts.
    for (const [at, value] of one.do === 'change' ? one.words : [])
      filled[`${key}.word.${ask.fit!.words[at]!.path}`] = value;
    for (const [at, option] of one.do === 'change' ? one.instead : []) {
      const part = ask.fit!.instead[at]!;
      filled[`${key}.part.${part.id}`] = part.options[option]!.value;
    }
    const proposes = {
      leaveOut: 'leave it out',
      change: 'change it to fit',
      unsure: 'it cannot tell',
    }[one.do];
    notes[index] =
      `<p data-upgrade-proposal="${one.do}"><strong>The assistant proposes: ${proposes}.</strong> ${escapeHtml(one.because)}${yours ? ' <strong>This one it does not choose for you</strong>, because of what is lost: read it below and choose yourself.' : ''}</p>`;
  }
  return upgradeQuestionsForm(questions, filled, null, instead, { notes });
}
