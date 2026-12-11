/**
 * LEARN-1 S2: guided tours over the real screens, built from the same guide
 * document S1 renders (design note §6, amendment 5).
 *
 * - The tour's place is one cookie, `northstar-guide-tour=<role>|<task>|<n>`:
 *   it survives leaving the page and coming back (resumable), and "End tour"
 *   clears it (skippable). Nothing is written anywhere else: a tour never
 *   changes data.
 * - Every shell page a person opens while the cookie is set carries a banner
 *   with the current step, and the step's anchor -- the attribute the
 *   renderers put on the real nav link, page, field or button
 *   (`data-nav-id`, `data-surface-id`, `data-field-id`, `data-action-id`).
 *   The anchor comes from the guide JSON; no selector is made up.
 * - One small script, admitted by its sha256 under the page's existing CSP,
 *   outlines and scrolls to that element. It highlights and never clicks,
 *   focuses a control or submits a form.
 */
import { createHash } from 'node:crypto';

import type {
  GuideStep,
  GuideTask,
} from '../../../packages/customization/src/learn-guide.js';
import { escapeHtml } from './html.js';

export const GUIDE_TOUR_COOKIE = 'northstar-guide-tour';
export const GUIDE_TOUR_PARAMETER = 'guideTour';

export interface GuideTourState {
  readonly roleKey: string;
  readonly taskId: string;
  readonly step: number;
}

const ROLE_KEY = /^[a-z][a-z0-9-]{0,63}$/u;
const TASK_ID = /^task:[A-Za-z0-9._:-]{1,200}$/u;

export function parseGuideTourCookie(
  header: string | readonly string[] | undefined,
): GuideTourState | null {
  if (typeof header !== 'string') return null;
  for (const part of header.split(';')) {
    const [name, ...rest] = part.trim().split('=');
    if (name !== GUIDE_TOUR_COOKIE) continue;
    return parseGuideTourValue(decodeURIComponent(rest.join('=')));
  }
  return null;
}

export function parseGuideTourValue(value: string): GuideTourState | null {
  const [roleKey, taskId, step, ...extra] = value.split('|');
  if (extra.length || !roleKey || !taskId || step === undefined) return null;
  if (!ROLE_KEY.test(roleKey) || !TASK_ID.test(taskId)) return null;
  if (!/^(?:0|[1-9][0-9]{0,2})$/u.test(step)) return null;
  return { roleKey, taskId, step: Number(step) };
}

export function guideTourCookie(state: GuideTourState | null): string {
  return state
    ? `${GUIDE_TOUR_COOKIE}=${encodeURIComponent(`${state.roleKey}|${state.taskId}|${state.step}`)}; Path=/; HttpOnly; SameSite=Lax`
    : `${GUIDE_TOUR_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`;
}

/** The link that moves the tour to `step` and comes back to `returnTo`. */
export function guideTourHref(
  state: GuideTourState,
  returnTo?: string,
): string {
  const parameters = new URLSearchParams({
    [GUIDE_TOUR_PARAMETER]: state.taskId,
    role: state.roleKey,
    step: String(state.step),
  });
  if (returnTo) parameters.set('return', returnTo);
  return `/?${parameters.toString()}`;
}

export function guideTourEndHref(roleKey: string): string {
  return `/?${new URLSearchParams({ [GUIDE_TOUR_PARAMETER]: 'end', role: roleKey }).toString()}`;
}

/** A same-origin shell path, or null: the tour never redirects elsewhere. */
export function safeReturnPath(value: string | null): string | null {
  return value && /^\/\?[^\\]*$/u.test(value) && !value.startsWith('//')
    ? value
    : null;
}

/**
 * A task's second `open` step (`step:<operation>/open/<record screen id>`,
 * S1 review item 3) names the record page, which needs a record the person
 * picks; the tour never picks one for them.
 */
function opensRecord(step: GuideStep | undefined): boolean {
  return step?.kind === 'open' && /\/open\/./u.test(step.stepId);
}

/**
 * Where a step is shown: the list screen the first `open` step names; for
 * every other step, where the person is -- so a record they opened stays open
 * while the tour moves on to its button (review item 6).
 */
export function guideTourDestination(
  task: GuideTask,
  step: number,
  returnTo: string | null,
): string {
  const shown = task.steps[step];
  const surfaceId = shown?.anchor.surfaceId;
  return surfaceId && !opensRecord(shown)
    ? `/?${new URLSearchParams({ surface: surfaceId }).toString()}`
    : (returnTo ?? '/');
}

function anchorOf(step: GuideStep): { kind: string; value: string } | null {
  const { anchor } = step;
  // On the record page the whole page is the target; on the list it is not
  // there yet, and the banner says to open one.
  if (opensRecord(step) && anchor.surfaceId)
    return { kind: 'surface', value: anchor.surfaceId };
  if (step.kind === 'open' && anchor.surfaceId)
    return { kind: 'nav', value: anchor.surfaceId };
  if (anchor.fieldId) return { kind: 'field', value: anchor.fieldId };
  if (anchor.operationId) return { kind: 'action', value: anchor.operationId };
  if (anchor.surfaceId) return { kind: 'surface', value: anchor.surfaceId };
  return null;
}

/** The banner a shell page carries while a tour is on. */
export function renderGuideTourBanner(
  task: GuideTask,
  state: GuideTourState,
  here: string,
): string {
  const step = task.steps[state.step]!;
  const anchor = anchorOf(step);
  const back =
    state.step > 0
      ? `<a class="secondary-action" href="${escapeHtml(guideTourHref({ ...state, step: state.step - 1 }, here))}">Back</a>`
      : '';
  const next =
    state.step + 1 < task.steps.length
      ? `<a class="primary-action" href="${escapeHtml(guideTourHref({ ...state, step: state.step + 1 }, here))}">Next step</a>`
      : `<a class="primary-action" href="${escapeHtml(guideTourEndHref(state.roleKey))}">Finish</a>`;
  return `<aside class="guide-tour" aria-label="Guided tour" data-guide-tour data-guide-tour-step="${escapeHtml(step.stepId)}"${anchor ? ` data-guide-tour-anchor="${anchor.kind}" data-guide-tour-target="${escapeHtml(anchor.value)}"` : ''}><p><strong>${escapeHtml(task.title)}</strong> · step ${state.step + 1} of ${task.steps.length}</p><p data-guide-tour-text>${escapeHtml(step.text)}</p><p data-guide-tour-missing hidden>${opensRecord(step) ? 'Open one from the list, and the tour follows you.' : 'This is not on this screen. Open the screen the step names, and the tour follows you.'}</p><p>The tour only points; it never presses anything for you.</p><nav>${back}${next}<a class="secondary-action" href="${escapeHtml(guideTourEndHref(state.roleKey))}" data-guide-tour-end>End tour</a></nav></aside>`;
}

/**
 * Outline and scroll to the step's element. Reads only the banner's data
 * attributes; never clicks, focuses a control or submits.
 */
export const GUIDE_TOUR_SCRIPT = `(()=>{const b=document.querySelector('[data-guide-tour]');if(!b)return;const k=b.getAttribute('data-guide-tour-anchor');const v=b.getAttribute('data-guide-tour-target');const a={nav:'data-nav-id',field:'data-field-id',action:'data-action-id',surface:'data-surface-id'}[k||''];const m=b.querySelector('[data-guide-tour-missing]');if(!a||!v){return;}const t=Array.from(document.querySelectorAll('['+a+']')).find((e)=>e.getAttribute(a)===v);if(!t){if(m)m.hidden=false;return;}t.setAttribute('data-guide-tour-highlight','');t.style.outline='3px solid Highlight';t.style.outlineOffset='3px';t.scrollIntoView({block:'center'});})();`;

export const GUIDE_TOUR_CSP_HASH = `sha256-${createHash('sha256').update(GUIDE_TOUR_SCRIPT).digest('base64')}`;

/** The page with the banner first in its body and the highlight script last. */
export function withGuideTourBanner<T extends { readonly html: string }>(
  page: T,
  banner: string,
): T {
  const open = /<body[^>]*>/u.exec(page.html);
  if (!open || !page.html.includes('</body>')) return page;
  const at = open.index + open[0].length;
  const end = page.html.lastIndexOf('</body>');
  if (end < at) return page;
  const html =
    page.html.slice(0, at) +
    banner +
    page.html.slice(at, end) +
    `<script>${GUIDE_TOUR_SCRIPT}</script>` +
    page.html.slice(end);
  return { ...page, html };
}
