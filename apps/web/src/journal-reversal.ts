import { randomUUID } from 'node:crypto';
import type { RequestRuntimeView } from '../../../packages/runtime/src/request-runtime-view.js';
import { escapeHtml } from './html.js';

/**
 * SIGNIN-CARE-1: a journal that is to be reversed on a day. Nobody has to be
 * watching: from that day a person who may post the journal opens it, reads
 * the exact opposite entry and confirms it, once. Until it is in the books the
 * month of that day cannot be closed, and the refusal says for which journals.
 */
export interface JournalReversalPanel {
  readonly operationId: string;
  readonly entryNumber: number;
  readonly reverseOn: string;
  readonly due: boolean;
}

export interface JournalReversalsGateway {
  /** The reversal still to post of one journal, for a person who may post it. */
  ofJournal(
    view: RequestRuntimeView,
    company: string,
    record: { readonly entityId: string; readonly recordId: string },
  ): Promise<JournalReversalPanel | null>;
  /** What a close through `through` is refused for, for who may read it. */
  due(
    view: RequestRuntimeView,
    company: string,
    through: string,
  ): Promise<{
    readonly total: number;
    readonly journals: readonly {
      readonly entryNumber: number;
      readonly reverseOn: string;
      readonly entityId: string;
      readonly recordId: string;
    }[];
  }>;
}

export function renderJournalReversal(
  reversal: JournalReversalPanel | undefined,
  at: { readonly action: string; readonly recordId: string },
): string {
  if (!reversal) return '';
  const entry = `Journal entry ${String(reversal.entryNumber)}`;
  const body = reversal.due
    ? `<p>${entry} was to be reversed on ${escapeHtml(reversal.reverseOn)}, and the reversal is not in the books yet. The books cannot be closed through that day without it.</p><form method="post" action="${escapeHtml(at.action)}"><input type="hidden" name="operationId" value="${escapeHtml(reversal.operationId)}"><input type="hidden" name="idempotencyKey" value="${randomUUID()}"><input type="hidden" name="recordId" value="${escapeHtml(at.recordId)}"><button class="secondary-action" type="submit">Review the reversal</button></form>`
    : `<p>${entry} is to be reversed on ${escapeHtml(reversal.reverseOn)}. From that day the reversal can be reviewed and confirmed here.</p>`;
  return `<section class="panel" data-journal-reversal="${reversal.due ? 'due' : 'later'}"><h2>Reversal of this journal</h2>${body}</section>`;
}

const CLOSE_REFUSED = /^ledger\.closeReversalDue: \d+$/u;

/** The close was refused, for certain, for a reversal that is not posted. */
export const reversalStopsClose = (failure: unknown): boolean =>
  failure instanceof Error && CLOSE_REFUSED.test(failure.message);

/** Which journals stop the close, each with a link where the release has a
 * page for it. Without the read it still says why and what to do. */
export async function closeStoppedByReversals(
  view: RequestRuntimeView,
  gateway: JournalReversalsGateway | undefined,
  company: string,
  through: unknown,
  hrefOf: (journal: {
    readonly entityId: string;
    readonly recordId: string;
  }) => string | null,
): Promise<string> {
  const found =
    typeof through === 'string'
      ? await gateway?.due(view, company, through).catch(() => undefined)
      : undefined;
  const items = (found?.journals ?? []).map((journal) => {
    const name = `Journal entry ${String(journal.entryNumber)}`;
    const href = hrefOf(journal);
    return `<li>${href ? `<a href="${escapeHtml(href)}">${name}</a>` : name}, to be reversed on ${escapeHtml(journal.reverseOn)}</li>`;
  });
  const more = (found?.total ?? 0) - items.length;
  return `<div role="alert" data-close-stopped="reversals"><p>The books were not closed. ${
    items.length
      ? 'These journals were to be reversed on or before that day, and their reversals are not in the books yet:'
      : 'A journal was to be reversed on or before that day, and its reversal is not in the books yet.'
  }</p>${items.length ? `<ul>${items.join('')}</ul>` : ''}${more > 0 && items.length ? `<p>And ${String(more)} more.</p>` : ''}<p>Open each journal, choose Review the reversal and confirm it. This needs a person who may post journals. Then close the books again.</p></div>`;
}
