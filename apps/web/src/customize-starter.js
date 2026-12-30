import { escapeHtml } from './html.js';
const STATES = {
    closed: 'Not started',
    open: 'Ready',
    saved: 'Not live: its change stands under Changes on this page',
    waiting: 'Approved, not live yet',
    decision: 'Waits for a decision',
    refused: 'Did not go live',
    passed: 'Left out',
    live: 'Live',
};
const TAKEN = new Set(['open', 'refused']);
const input = (label, name, value, rule = 'maxlength="80"') => value === undefined
    ? ''
    : ` <label>${label} <input name="${escapeHtml(name)}" ${rule} required value="${escapeHtml(value)}"></label>`;
export const starterSections = (starters) => starters === 'unreadable'
    ? '<section class="panel" data-starter-unreadable><h2>Starter app</h2><p>The changes recorded here cannot be read now, so the steps of the starter app cannot be shown. What is live stays live.</p></section>'
    : starters.map(starterSection).join('');
function starterSection(starter) {
    const open = starter.steps.filter((step) => TAKEN.has(step.state));
    // What is reviewed by itself is ticked only when nothing else is left.
    const together = open.some((step) => !step.alone && !step.choice);
    return `<section class="panel" data-starter="page" data-starter-id="${escapeHtml(starter.id)}"><h2>Starter app: ${escapeHtml(starter.label)}</h2><p>${escapeHtml(starter.description)} Leave out what you do not need; a step can be taken later. Steps that do not lean on each other go into one change: you read each of them, and approve them together; rolled back, they go together too.</p><ol>${starter.steps
        .map((step) => `<li data-starter-step="${escapeHtml(step.id)}" data-starter-state="${step.state}"${step.choice ? ' data-starter-choice' : ''}><strong>${escapeHtml(step.names.name)}</strong>: ${STATES[step.state]}.${step.reason ? ` ${escapeHtml(step.reason)}` : ''}<br>${escapeHtml(step.about)}</li>`)
        .join('')}</ol>${
    // Another way of working is offered on; nobody is told to take it.
    starter.steps.every((step) => step.choice || ['live', 'passed'].includes(step.state))
        ? '<p>Every step is live. Set up the books on the company page before you post.</p>'
        : ''}${open.length
        ? `<form method="post" data-customize-form="starter"><input type="hidden" name="action" value="starter"><input type="hidden" name="starter" value="${escapeHtml(starter.id)}"><fieldset><legend>Take these steps now</legend>${open
            .map((step) => `<p><label><input type="checkbox" name="step:${escapeHtml(step.id)}" value="yes"${(step.alone && together) || step.choice ? '' : ' checked'}> ${escapeHtml(step.names.name)}</label>${step.alone && together ? ' (reviewed by itself, after the others)' : step.choice ? ' (another way of working: tick it if it is yours)' : ''}${step.renames
            ? input('Name', `name:${step.id}`, step.names.name) +
                input(escapeHtml(step.secondLabel ?? 'Second record type name'), `second:${step.id}`, step.names.second) +
                input('Number prefix', `prefix:${step.id}`, step.names.prefix, 'maxlength="8" pattern="[A-Z][A-Z0-9]{0,7}"')
            : ''}</p>`)
            .join('')}<button class="primary-action" type="submit">Review these steps</button></fieldset></form>`
        : ''}</section>`;
}
/** The ticked steps with their names. A step without names of its own sends
 * none, and the server puts in the one the starter gives it. */
export function starterSubmission(form) {
    return Object.keys(form).flatMap((key) => {
        if (!key.startsWith('step:') || form[key] !== 'yes')
            return [];
        const step = key.slice('step:'.length);
        const [name, second, prefix] = ['name', 'second', 'prefix'].map((part) => form[`${part}:${step}`]);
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
export const starterWords = (steps) => `<section class="panel" data-starter-words><h2>${steps.length === 1 ? 'This change is one step of the starter app' : `This change carries ${String(steps.length)} steps of the starter app`}</h2><p>One approval is for ${steps.length === 1 ? 'it' : 'all of them'}.</p><ol>${steps
    .map(({ name, about }) => `<li><strong>${escapeHtml(name)}</strong><br>${escapeHtml(about)}</li>`)
    .join('')}</ol></section>`;
