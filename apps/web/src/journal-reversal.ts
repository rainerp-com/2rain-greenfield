import type { RequestRuntimeView } from '../../../packages/runtime/src/request-runtime-view.js';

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

/** What the journal's page says; `press` only once the day has come. */
export function journalReversalWords(reversal: JournalReversalPanel): {
  readonly sentence: string;
  readonly press: string | null;
} {
  const entry = `Journal entry ${String(reversal.entryNumber)}`;
  return reversal.due
    ? {
        sentence: `${entry} was to be reversed on ${reversal.reverseOn}, and the reversal is not in the books yet. The books cannot be closed through that day without it.`,
        press: 'Review the reversal',
      }
    : {
        sentence: `${entry} is to be reversed on ${reversal.reverseOn}. From that day the reversal can be reviewed and confirmed here.`,
        press: null,
      };
}

const CLOSE_REFUSED = /^ledger\.closeReversalDue: \d+$/u;

/** The close was refused, for certain, for a reversal that is not posted. */
export const reversalStopsClose = (failure: unknown): boolean =>
  failure instanceof Error && CLOSE_REFUSED.test(failure.message);

/** Which journals stop the close. Without the read it still says why and what
 * to do. */
export async function closeStoppedWords(
  view: RequestRuntimeView,
  gateway: JournalReversalsGateway | undefined,
  company: string,
  through: unknown,
) {
  const found =
    typeof through === 'string'
      ? await gateway?.due(view, company, through).catch(() => undefined)
      : undefined;
  const journals = (found?.journals ?? []).map((journal) => ({
    entityId: journal.entityId,
    recordId: journal.recordId,
    name: `Journal entry ${String(journal.entryNumber)}`,
    when: `, to be reversed on ${journal.reverseOn}`,
  }));
  const more = journals.length ? found!.total - journals.length : 0;
  return {
    why: `The books were not closed. ${
      journals.length
        ? 'These journals were to be reversed on or before that day, and their reversals are not in the books yet:'
        : 'A journal was to be reversed on or before that day, and its reversal is not in the books yet.'
    }`,
    journals,
    more: more > 0 ? `And ${String(more)} more.` : null,
    wayOut:
      'Open each journal, choose Review the reversal and confirm it. This needs a person who may post journals. Then close the books again.',
  };
}
