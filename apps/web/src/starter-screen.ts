/**
 * STARTER-INSTALL-1: the Starter app panel on Customize. It lists a
 * starter's steps with where each one is, and offers the next step's form:
 * its names and number prefix only. Saving, sending and approving are the
 * Builder's own; the server makes every other choice from the starter.
 */
import type { StarterNames } from '@north-star/customization';
import { escapeHtml } from './html.js';

export interface StarterScreen {
  readonly id: string;
  readonly label: string;
  readonly description: string;
  readonly steps: readonly {
    readonly id: string;
    readonly about: string;
    readonly state:
      'closed' | 'open' | 'saved' | 'waiting' | 'decision' | 'refused' | 'live';
    readonly names: StarterNames;
    readonly secondLabel?: string;
    readonly reason?: string;
  }[];
}

/** The step a request asks for, with the names the person gave it. */
export type StarterRequest = { readonly step: string } & StarterNames;

const STATES: Readonly<
  Record<StarterScreen['steps'][number]['state'], string>
> = {
  closed: 'Not started',
  open: 'Ready to preview',
  saved: 'Draft saved, not sent for review',
  waiting: 'Waiting',
  decision: 'Ready on Decisions',
  refused: 'Did not go live',
  live: 'Live',
};

type Step = StarterScreen['steps'][number];

/** The next step in order; none once every step is live. */
export function nextStarterStep(starter: StarterScreen): Step | undefined {
  return starter.steps.find((step) => step.state !== 'live');
}

const base = (value: string) =>
  `<input type="hidden" name="previewBase" value="${escapeHtml(value)}">`;

function stepForm(token: string, step: Step, names: StarterNames): string {
  const prefix = names.prefix;
  return (
    `<form method="post" data-starter-form="${escapeHtml(step.id)}">${base(token)}` +
    `<input type="hidden" name="starterStep" value="${escapeHtml(step.id)}">` +
    `<label>Record type name<input name="previewLabel" maxlength="80" required value="${escapeHtml(names.name)}"></label>` +
    (names.second === undefined
      ? ''
      : `<label>${escapeHtml(step.secondLabel ?? 'Second record type name')}<input name="starterSecond" maxlength="80" required value="${escapeHtml(names.second)}"></label>`) +
    (prefix === undefined
      ? ''
      : `<label>Number prefix<input name="starterPrefix" maxlength="8" pattern="[A-Z][A-Z0-9]{0,7}" required value="${escapeHtml(prefix)}"></label>` +
        '<p>Start with a capital letter. Use up to 8 capital letters or digits.</p>') +
    '<button type="submit">Preview step</button></form>'
  );
}

/** The step's whole request, as hidden inputs beside a token. */
export function starterInputs(request: StarterRequest): string {
  return (
    `<input type="hidden" name="starterStep" value="${escapeHtml(request.step)}">` +
    (request.second === undefined
      ? ''
      : `<input type="hidden" name="starterSecond" value="${escapeHtml(request.second)}">`) +
    (request.prefix === undefined
      ? ''
      : `<input type="hidden" name="starterPrefix" value="${escapeHtml(request.prefix)}">`)
  );
}

/** The panel on a plain open: every step, and the next one's form. */
export function starterPanel(token: string, starter: StarterScreen): string {
  const next = nextStarterStep(starter);
  const waits =
    next && ['waiting', 'decision', 'closed'].includes(next.state)
      ? next
      : undefined;
  return (
    `<section class="panel" data-starter="${escapeHtml(starter.id)}"><h2>Starter app: ${escapeHtml(starter.label)}</h2>` +
    `<p>${escapeHtml(starter.description)} Each step is previewed, saved, reviewed and approved like a change you design yourself. The lists already in the menu stay beside the new ones.</p><ol>` +
    starter.steps
      .map(
        (step) =>
          `<li data-starter-step="${escapeHtml(step.id)}" data-starter-state="${step.state}"><strong>${escapeHtml(step.names.name)}</strong>: ${STATES[step.state]}.` +
          (step.reason && step.state !== 'live'
            ? ' ' + escapeHtml(step.reason)
            : '') +
          `<br>${escapeHtml(step.about)}</li>`,
      )
      .join('') +
    '</ol>' +
    (!next
      ? '<p>Every step is live. Set up the books on the company page before you post.</p>'
      : waits
        ? '<p><a href="">Check progress</a></p>'
        : `<h3>Next step: ${escapeHtml(next.names.name)}</h3>${stepForm(token, next, next.names)}`) +
    '</section>'
  );
}

/** One requested step: its names again, and why it was refused if it was. */
export function starterStepPanel(
  token: string,
  starter: StarterScreen,
  request: StarterRequest,
  refusal: string | undefined,
  done: boolean,
): string {
  const step = starter.steps.find((one) => one.id === request.step);
  const editable =
    !done && step && ['open', 'saved', 'refused'].includes(step.state);
  return (
    (refusal === undefined
      ? ''
      : `<p role="alert" data-starter-refusal>${escapeHtml(refusal)}</p>`) +
    `<h2>Starter step: ${escapeHtml(request.name)}</h2>` +
    (step ? `<p>${escapeHtml(step.about)}</p>` : '') +
    (editable
      ? '<p>You can change the names and the number prefix here. The rest is the starter’s own design.</p>' +
        stepForm(token, step, {
          ...step.names,
          name: request.name,
          ...(step.names.second !== undefined && {
            second: request.second ?? '',
          }),
          ...(step.names.prefix !== undefined && {
            prefix: request.prefix ?? '',
          }),
        })
      : '') +
    '<p><a href="">Back to the starter app</a></p>'
  );
}

/** The way from Today to the starter app of an app nothing is entered in. */
export interface StarterInvitation {
  readonly label: string;
  readonly live: number;
  readonly total: number;
  readonly href: string;
  /** No record of the type it is installed from exists yet; `href` adds one. */
  readonly first?: string;
}

export function starterInvitePanel(invite: StarterInvitation): string {
  return (
    '<section class="panel" data-starter-invite><h2>' +
    (invite.live ? 'Continue the starter app' : 'Start with a ready-made app') +
    `</h2><p>${escapeHtml(invite.label)}: ` +
    (invite.live
      ? `${String(invite.live)} of ${String(invite.total)} steps are live.`
      : `${String(invite.total)} steps, each one approved by you or your reviewer.`) +
    '</p>' +
    (invite.first
      ? `<p>First add a ${escapeHtml(invite.first)}. Then open it and choose Customize, or come back here.</p><p><a class="primary-action" href="${escapeHtml(invite.href)}">Add the first ${escapeHtml(invite.first)}</a></p>`
      : `<p><a class="primary-action" href="${escapeHtml(invite.href)}">Open the starter app</a></p>`) +
    '</section>'
  );
}
