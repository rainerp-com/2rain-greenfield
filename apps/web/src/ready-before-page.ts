/**
 * CLOSE-LIST-1: what a press waits for, before its yes: each list that is not
 * empty with its first rows, a way to the list, and where the company allows it
 * a box for the reason to go past. The same part stands before a record's own
 * action, an engine's act and a Task; the press asks everything again.
 */
import {
  MAX_PAST_REASON,
  READY_SENTENCES,
  standingWords,
  type GonePast,
} from '../../../packages/canonical-model/src/ready-before.js';
import {
  parseGonePast,
  readyBeforePress,
  type PressUnderWay,
  type ReadyStanding,
} from '../../../packages/runtime/src/ready-before-press.js';
import type { RequestRuntimeView } from '../../../packages/runtime/src/request-runtime-view.js';
import { registeredSemanticQueryFromPinnedView } from '../../../packages/runtime/src/semantic-query-gateway.js';
import { escapeHtml as h } from './html.js';

const PAST = 'readyPast';
const REASON = 'readyReason:';
const SEEN = 'readySeen:';
export const isReadyField = (name: string): boolean =>
  name === PAST || name.startsWith(REASON) || name.startsWith(SEEN);

/** What a form goes past: typed just now, or carried from the page before. A
 * reason that is empty is none; one that is no such thing stops nothing here,
 * for the press then finds the list open. */
export function gonePastOf(
  submission: Readonly<Record<string, string | undefined>>,
): readonly GonePast[] {
  const carried = submission[PAST];
  if (carried !== undefined)
    try {
      return parseGonePast(JSON.parse(carried)) ?? [];
    } catch {
      return [];
    }
  return (
    parseGonePast(
      Object.entries(submission).flatMap(([name, reason]) =>
        name.startsWith(REASON) && reason?.trim()
          ? [
              {
                key: name.slice(REASON.length),
                seen: submission[`${SEEN}${name.slice(REASON.length)}`],
                reason,
              },
            ]
          : [],
      ),
    ) ?? []
  );
}
export const gonePastFields = (past: readonly GonePast[]): string =>
  past.length
    ? `<input type="hidden" name="${PAST}" value="${h(JSON.stringify(past))}">`
    : '';

/** The lists that still hold the press back, after what is gone past. */
export const holdingBack = (
  { checks }: ReadyStanding,
  past: readonly GonePast[],
) =>
  checks.filter(
    ({ key, standing, mayPass }) =>
      standing.state !== 'empty' &&
      !(
        mayPass &&
        standing.state === 'open' &&
        past.some((one) => one.key === key && one.seen === standing.seen)
      ),
  );

/** What waits, in words, with a box for each reason. */
export function readyBeforeHtml(
  ready: ReadyStanding,
  past: readonly GonePast[],
  listHref: (surfaceId: string, viewId: string | undefined) => string,
): string {
  const open = ready.checks.filter(
    ({ standing }) => standing.state !== 'empty',
  );
  if (!open.length) return '';
  const items = open.map(({ key, label, standing, mayPass, ...of }) => {
    if (standing.state === 'empty') return '';
    const typed = past.find((one) => one.key === key);
    const changed =
      typed && standing.state === 'open' && typed.seen !== standing.seen;
    return `<li><p>${h(standingWords(label, standing))} <a href="${h(listHref(of.surfaceId, of.viewId))}" target="_blank" rel="noopener">Open the list</a></p>${changed ? `<p role="alert">${h(READY_SENTENCES.changed(label))}</p>` : ''}${
      mayPass && standing.state === 'open' && standing.seen
        ? `<input type="hidden" name="${h(`${SEEN}${key}`)}" value="${h(standing.seen)}"><label>Go past it, because <textarea name="${h(`${REASON}${key}`)}" rows="2" maxlength="${String(MAX_PAST_REASON)}">${h(typed?.reason ?? '')}</textarea></label>`
        : '<p>This has to be empty first.</p>'
    }</li>`;
  });
  return `<section data-ready-before><h2>Still open before “${h(ready.label)}”</h2><ul>${items.join('')}</ul>${open.some(({ mayPass }) => mayPass) ? '<p>A reason is kept for good, with your name.</p>' : ''}</section>`;
}
/** The address of a list a press waits for, by its tab, in one company. */
export const readyListHref =
  (view: RequestRuntimeView, operationId: string, company: string) =>
  (surfaceId: string, viewId: string | undefined): string => {
    const check = readyBeforePress(view, operationId)?.checks.find(
      (one) => one.surfaceId === surfaceId,
    );
    const scope =
      check &&
      registeredSemanticQueryFromPinnedView(view as never, check.queryId)
        ?.legalEntityScope?.operand.parameterId;
    return `/?${new URLSearchParams({
      surface: surfaceId,
      ...(viewId && { view: viewId }),
      ...(scope && { [scope]: company }),
    }).toString()}`;
  };
/** Beside the yes: what this press goes past, carried along with it. */
export function gonePastHtml(press: PressUnderWay | undefined): string {
  if (!press?.past.length) return '';
  const waits = readyBeforePress(press.view, press.operationId);
  return `<section data-ready-past><p>You go past what is still open. It is kept for good, with your name:</p><ul>${press.past
    .map(
      ({ key, reason }) =>
        `<li>${h(waits?.checks.find((one) => one.key === key)?.label ?? key)}: ${h(reason)}</li>`,
    )
    .join('')}</ul></section>${gonePastFields(press.past)}`;
}
