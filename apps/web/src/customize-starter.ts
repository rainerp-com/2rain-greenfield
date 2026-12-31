/**
 * STARTER-2: the starter app on the Customize page. It lists every step with
 * where it is; the ones that are open stand in one form, each with a tick and
 * the names it gives its records. What is ticked is drafted as one change by
 * the functions behind the page's own forms, and then reviewed, approved and
 * activated like any other change here.
 */
import {
  buttonNamed,
  whereButton,
} from '../../../packages/canonical-model/src/button-words.js';
import type {
  StarterNames,
  StarterStepProgress,
} from '../../../packages/customization/src/starter.js';
import { escapeHtml } from './html.js';

export interface CustomizeStarter {
  readonly id: string;
  readonly label: string;
  readonly description: string;
  readonly steps: readonly StarterStepProgress[];
}
/** Every starter of this system, or that its changes cannot be read now. */
export type CustomizeStarters = readonly CustomizeStarter[] | 'unreadable';
/** What several steps came to: their change, each step in words. */
export interface StarterDraftWords {
  readonly name: string;
  readonly about: string;
}
export type StarterRequests = readonly ({
  readonly step: string;
} & StarterNames)[];

const STATES: Readonly<Record<StarterStepProgress['state'], string>> = {
  closed: 'Not started',
  open: 'Ready',
  saved: 'Not live: its change stands under Changes on this page',
  waiting: 'Approved, not live yet',
  decision: 'Waits for a decision',
  refused: 'Did not go live',
  passed: 'Left out',
  live: 'Live',
};
const TAKEN = new Set<StarterStepProgress['state']>(['open', 'refused']);

const input = (
  label: string,
  name: string,
  value: string | undefined,
  rule = 'maxlength="80"',
) =>
  value === undefined
    ? ''
    : ` <label>${label} <input name="${escapeHtml(name)}" ${rule} required value="${escapeHtml(value)}"></label>`;

export const starterSections = (starters: CustomizeStarters): string =>
  starters === 'unreadable'
    ? '<section class="panel" data-starter-unreadable><h2>Starter app</h2><p>The changes recorded here cannot be read now, so the steps of the starter app cannot be shown. What is live stays live.</p></section>'
    : starters.map(starterSection).join('');

function starterSection(starter: CustomizeStarter): string {
  const open = starter.steps.filter((step) => TAKEN.has(step.state));
  // What is reviewed by itself is ticked only when nothing else is left.
  const together = open.some((step) => !step.alone && !step.choice);
  return `<section class="panel" data-starter="page" data-starter-id="${escapeHtml(starter.id)}"><h2>Starter app: ${escapeHtml(starter.label)}</h2><p>${escapeHtml(starter.description)} Leave out what you do not need; a step can be taken later. Steps that do not lean on each other go into one change: you read each of them, and approve them together; rolled back, they go together too.</p><ol>${starter.steps
    .map(
      (step) =>
        `<li data-starter-step="${escapeHtml(step.id)}" data-starter-state="${step.state}"${step.choice ? ' data-starter-choice' : ''}><strong>${escapeHtml(step.names.name)}</strong>: ${STATES[step.state]}.${step.reason ? ` ${escapeHtml(step.reason)}` : ''}<br>${escapeHtml(step.about)}</li>`,
    )
    .join('')}</ol>${
    // Another way of working is offered on; nobody is told to take it.
    starter.steps.every(
      (step) => step.choice || ['live', 'passed'].includes(step.state),
    )
      ? `<p>Every step is live. Set up the books before you post, first with ${buttonNamed('setUpChart')}. ${whereButton('setUpChart')}</p>`
      : ''
  }${
    open.length
      ? `<form method="post" data-customize-form="starter"><input type="hidden" name="action" value="starter"><input type="hidden" name="starter" value="${escapeHtml(starter.id)}"><fieldset><legend>Take these steps now</legend>${open
          .map(
            (step) =>
              `<p><label><input type="checkbox" name="step:${escapeHtml(step.id)}" value="yes"${(step.alone && together) || step.choice ? '' : ' checked'}> ${escapeHtml(step.names.name)}</label>${step.alone && together ? ' (reviewed by itself, after the others)' : step.choice ? ' (another way of working: tick it if it is yours)' : ''}${
                step.renames
                  ? input('Name', `name:${step.id}`, step.names.name) +
                    input(
                      escapeHtml(step.secondLabel ?? 'Second record type name'),
                      `second:${step.id}`,
                      step.names.second,
                    ) +
                    input(
                      'Number prefix',
                      `prefix:${step.id}`,
                      step.names.prefix,
                      'maxlength="8" pattern="[A-Z][A-Z0-9]{0,7}"',
                    )
                  : ''
              }</p>`,
          )
          .join(
            '',
          )}<button class="primary-action" type="submit">Review these steps</button></fieldset></form>`
      : ''
  }</section>`;
}

/** The ticked steps with their names. A step without names of its own sends
 * none, and the server puts in the one the starter gives it. */
export function starterSubmission(
  form: Readonly<Record<string, string>>,
): readonly ({ readonly step: string } & Partial<StarterNames>)[] {
  return Object.keys(form).flatMap((key) => {
    if (!key.startsWith('step:') || form[key] !== 'yes') return [];
    const step = key.slice('step:'.length);
    const [name, second, prefix] = (['name', 'second', 'prefix'] as const).map(
      (part) => form[`${part}:${step}`],
    );
    return [
      {
        step,
        ...(name !== undefined && { name }),
        ...(second !== undefined && { second }),
        ...(prefix !== undefined && { prefix }),
      },
    ];
  });
}

/** Read above Approve: what each step of the change does. */
export const starterWords = (steps: readonly StarterDraftWords[]): string =>
  `<section class="panel" data-starter-words><h2>${steps.length === 1 ? 'This change is one step of the starter app' : `This change carries ${String(steps.length)} steps of the starter app`}</h2><p>One approval is for ${steps.length === 1 ? 'it' : 'all of them'}.</p><ol>${steps
    .map(
      ({ name, about }) =>
        `<li><strong>${escapeHtml(name)}</strong><br>${escapeHtml(about)}</li>`,
    )
    .join('')}</ol></section>`;
