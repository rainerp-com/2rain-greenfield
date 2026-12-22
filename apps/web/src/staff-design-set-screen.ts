import type { ChangeSetPreview } from '../../../packages/customization/src/change-set-preview.js';
import { escapeHtml } from './html.js';

/** One of the author's saved designs, as Customize lists it. */
export interface StaffSavedDesign {
  readonly patchId: string;
  readonly title: string;
  /** The saved designs it is built on, in order. */
  readonly on: readonly string[];
}

/** What the design-set provider answers. */
export type StaffDesignSetResult =
  | { readonly status: 'refused'; readonly message: string }
  | { readonly status: 'submitted'; readonly titles: readonly string[] }
  | {
      readonly status: 'preview';
      readonly titles: readonly string[];
      /** The reviewer's text, word for word. */
      readonly text: string;
      readonly effects?: ChangeSetPreview;
      readonly token?: string;
      readonly withheld?: string;
    };

/**
 * STAFF-PUBLISH-SET-1: several of a person's own saved designs as one review.
 * The list on Customize, the page that shows the whole set as its reviewer
 * reads it, and the page after it was sent. No script is needed.
 */
export const DESIGN_SET_ACTION = '/?customize=design-set';
const ID = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/u;
const TOKEN = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}\.[a-f0-9]{64}$/u;
const PREFIX = 'design.';

export interface DesignSetForm {
  readonly designs: readonly string[];
  readonly token?: string;
  readonly back: string;
}

/** The posted form, or null when it holds anything else. */
export function designSetForm(
  form: Readonly<Record<string, string>>,
): DesignSetForm | null {
  const designs: string[] = [];
  for (const [name, value] of Object.entries(form)) {
    if (name === 'designSetToken' || name === 'designSetBack') continue;
    const id = name.startsWith(PREFIX) ? name.slice(PREFIX.length) : '';
    if (!ID.test(id) || value !== 'yes') return null;
    designs.push(id);
  }
  const { designSetToken: token, designSetBack: back } = form;
  if (
    back === undefined ||
    !/^\/\?[^\s"'<>\\]{1,2000}$/u.test(back) ||
    (token !== undefined && !TOKEN.test(token))
  )
    return null;
  return { designs, back, ...(token !== undefined && { token }) };
}

const hidden = (name: string, value: string) =>
  `<input type="hidden" name="${escapeHtml(name)}" value="${escapeHtml(value)}">`;

/** The author's saved designs on Customize, to tick or to build on. */
export function savedDesignsPanel(
  designs: readonly StaffSavedDesign[],
  here: string,
): string {
  if (!designs.length) return '';
  const several = designs.length > 1;
  return (
    '<section class="panel" data-saved-designs><h2>Your saved designs</h2>' +
    `<p>${several ? 'Tick the designs that belong together to send them as one review: they are approved together and go live together, or not at all.' : 'Build another design on this one, then send both as one review.'}</p>` +
    `<form method="post" action="${DESIGN_SET_ACTION}">${hidden('designSetBack', here)}<ul>` +
    designs
      .map(
        ({ patchId, title, on }) =>
          `<li data-saved-design="${escapeHtml(patchId)}"><label><input type="checkbox" name="${PREFIX}${escapeHtml(patchId)}" value="yes"> ${escapeHtml(title)}</label>${on.length ? ` <span>Built on, and sent with: ${escapeHtml(on.join('; '))}</span>` : ''} <a href="${escapeHtml(here + '&on=' + patchId)}">Build on ${escapeHtml(title.split(':')[0]!)}</a></li>`,
      )
      .join('') +
    '</ul><button type="submit">Review together</button></form></section>'
  );
}

/** What this page's new design will be saved and sent with. */
export function builtOnNote(
  titles: readonly string[] | undefined,
  here: string,
): string {
  return titles?.length
    ? `<section class="panel" role="note" data-built-on><h2>Building on your saved designs</h2><ol>${titles.map((title) => `<li>${escapeHtml(title)}</li>`).join('')}</ol><p>What you design here can use them. It is saved and sent together with them.</p><p><a href="${escapeHtml(here)}">Build on the live application instead</a></p></section>`
    : '';
}

const list = (titles: readonly string[]) =>
  `<ol data-design-set-designs>${titles.map((title) => `<li>${escapeHtml(title)}</li>`).join('')}</ol>`;

/** The page's title, content and status for one answer of the provider. */
export function designSetPage(
  result: StaffDesignSetResult,
  form: DesignSetForm,
  /** The detected effects, already rendered (`changeSetEffects`). */
  effects = '',
): { readonly title: string; readonly body: string; readonly status: number } {
  const back = `<p><a class="secondary-action" href="${escapeHtml(form.back)}">Back to Customize</a></p>`;
  if (result.status === 'refused')
    return {
      title: 'Not sent',
      status: 422,
      body: `<h1>These designs cannot be sent together</h1><section class="panel" role="alert" data-design-set-refused><p>${escapeHtml(result.message)}</p><p>Nothing was sent; your saved designs are kept.</p></section>${back}`,
    };
  const count = String(result.titles.length);
  if (result.status === 'submitted')
    return {
      title: 'Sent for review',
      status: 200,
      body: `<h1>Sent for review</h1><section class="panel" role="status" data-design-set-sent><p>These ${count} designs were sent as one review. They go live together or not at all.</p>${list(result.titles)}</section>${back}`,
    };
  return {
    title: 'Review together',
    status: 200,
    body:
      `<h1>Review ${count} designs together</h1><section class="panel"><p>This review holds ${count} designs. They go live together or not at all, in this order:</p>${list(result.titles)}</section>` +
      effects +
      `<section class="panel" data-design-set-text><h2>What the reviewer reads</h2><pre>${escapeHtml(result.text)}</pre></section>` +
      (result.token
        ? `<form method="post" action="${DESIGN_SET_ACTION}" class="panel">${form.designs.map((id) => hidden(PREFIX + id, 'yes')).join('')}${hidden('designSetBack', form.back)}${hidden('designSetToken', result.token)}<p>One decision covers all ${count} designs: they are approved together, or none is.</p><button type="submit">Send these ${count} designs as one review</button></form>`
        : `<p class="panel" role="note" data-review-withheld>${escapeHtml(result.withheld ?? '')}</p>`) +
      back,
  };
}
