/**
 * ROLE-SHARED-2: "This name is there already", asked once when the form of a
 * record is saved, by the rule Merge and the "+ new" of an order go by. Always
 * for a press by a tick; for everybody else where the company put the question
 * on its form. It stops nothing: the same Save again, with what was read, goes
 * on. Opening a form asks nothing.
 */
import { createHash } from 'node:crypto';

import type {
  RecordMergeGateway,
  SameNameAnswer,
} from '../../../packages/postgres-provider/src/record-merge.js';
import type { RecordMergePageGateway } from './record-merge.js';
import type { RequestRuntimeView } from '../../../packages/runtime/src/request-runtime-view.js';
import { escapeHtml as h } from './html.js';

/** What the person has read, sent with the second Save. */
export const SAME_NAME_SEEN = 'sameNameSeen';
export type SameNames = Pick<RecordMergePageGateway, 'sameName'>;

export interface SameNameAsked {
  readonly answer: Exclude<SameNameAnswer, { status: 'none' }>;
  readonly seen: string;
  readonly message: string;
}

/** Null: nothing is called the same, or the person read just that before. */
export async function askSameName(
  view: RequestRuntimeView,
  gateway: SameNames | undefined,
  asked: Parameters<RecordMergeGateway['sameName']>[1],
  seenBefore: string | undefined,
): Promise<SameNameAsked | null> {
  const answer: SameNameAnswer = gateway?.sameName
    ? await gateway.sameName(view as never, asked)
    : { status: 'notMade' };
  if (answer.status === 'none') return null;
  // Another name, or another record that has come since, is read again.
  const seen = createHash('sha256')
    .update(
      JSON.stringify([
        Object.entries(asked.values).sort(([a], [b]) => (a < b ? -1 : 1)),
        answer.status === 'found'
          ? answer.records.map(({ recordId }) => recordId)
          : null,
      ]),
    )
    .digest('hex');
  if (seen === seenBefore) return null;
  return {
    answer,
    seen,
    message:
      answer.status === 'found'
        ? 'Nothing was saved yet. A record that is called the same is there already: look at it first. If this is another one, save again.'
        : 'Nothing was saved yet. Whether a record of this name is there already could not be checked. Look for it on the list, or save again without the check.',
  };
}

/** What the form shows of it, above its fields. */
export function sameNamePart(
  { answer, seen }: SameNameAsked,
  hrefOf: (recordId: string) => string | null,
): string {
  const found =
    answer.status === 'found'
      ? `<ul>${answer.records
          .map(({ recordId, label }) => {
            const href = hrefOf(recordId);
            return `<li>${href ? `<a href="${h(href)}" target="_blank" rel="noopener">${h(label)}</a>` : h(label)}</li>`;
          })
          .join(
            '',
          )}</ul>${answer.more ? '<p class="muted">There are more of them.</p>' : ''}`
      : '';
  return `<div class="form-field form-field--wide" data-same-name="${answer.status}">${found}<input type="hidden" name="${SAME_NAME_SEEN}" value="${h(seen)}"></div>`;
}
