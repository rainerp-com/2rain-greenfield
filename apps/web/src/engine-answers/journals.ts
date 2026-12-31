import { randomUUID } from 'node:crypto';

import {
  ACCOUNTS_TO_CHOOSE_SOURCE,
  JOURNAL_SAID_COLUMNS,
  OWN_REVERSAL_COLUMNS,
  OWN_REVERSAL_SOURCE,
  REVERSALS_COLUMNS,
  REVERSALS_SOURCE,
  REVIEW_REVERSAL_WAY,
} from '../../../../packages/canonical-model/src/pressed-facts-source.js';
import type { RecordPartAnswer } from '../../../../packages/canonical-model/src/record-parts.js';
import {
  type EngineRecordAt,
  registerEngineSourceReader,
} from '../../../../packages/postgres-provider/src/engine-source-reads.js';
import {
  journalReversalWords,
  reversalsWaitingWords,
} from '../journal-reversal.js';
import { composed } from './composed.js';
import { named, notTold, row, toldOr } from './rows.js';

/** The reversal this journal named, and from its day the way to its review. */
async function ownReversal(
  at: EngineRecordAt,
): Promise<RecordPartAnswer | null> {
  const { view, record, companies, working } = at;
  // With several companies chosen there is none to answer for.
  const company =
    at.company ?? (companies.length > 1 ? null : (companies[0] ?? working));
  const reversal =
    company && !record.archived
      ? await composed(at)
          .journalReversals?.ofJournal(view, company, record)
          .catch((error: unknown) => {
            // Only for who may post journals here.
            if (
              error instanceof Error &&
              error.message === 'ledger.unavailable'
            )
              return 'withheld' as const;
            throw error;
          })
      : null;
  if (!reversal) return null;
  if (reversal === 'withheld') return notTold(OWN_REVERSAL_SOURCE, reversal);
  const { sentences, press } = journalReversalWords(reversal);
  const [first = '', ...more] = sentences;
  return {
    source: OWN_REVERSAL_SOURCE,
    columns: named(OWN_REVERSAL_COLUMNS),
    rows: [
      row(OWN_REVERSAL_COLUMNS, 'reversal', [
        first,
        String(reversal.entryNumber),
        { text: reversal.reverseOn, value: reversal.reverseOn },
      ]),
    ],
    say: more,
    ...(press &&
      reversal.state === 'open' && {
        ways: [
          {
            wayId: REVIEW_REVERSAL_WAY,
            label: press,
            opens: 'thisPage' as const,
            sends: {
              operationId: reversal.operationId,
              idempotencyKey: randomUUID(),
              recordId: record.recordId,
            },
          },
        ],
      }),
  };
}

/** BILL-ACCOUNT-1: said on the draft, before Issue. */
async function accountsToChoose(
  at: EngineRecordAt,
): Promise<RecordPartAnswer | null> {
  const asked =
    at.company &&
    (await composed(at).operationGateway?.lineAccountsToChoose(
      at.view,
      at.record,
      at.company,
    ));
  return asked
    ? {
        source: ACCOUNTS_TO_CHOOSE_SOURCE,
        columns: named(JOURNAL_SAID_COLUMNS),
        rows: [row(JOURNAL_SAID_COLUMNS, 'asked', [asked])],
        say: [],
      }
    : null;
}

/** SIGNIN-CARE-1: the reversals of a company that wait for a person, until each
 * is in the books. */
async function waitingOf(at: EngineRecordAt): Promise<RecordPartAnswer | null> {
  if (!at.record.entityId.endsWith(':entity.legal_entity')) return null;
  const waiting = await composed(at).journalReversals?.waiting(
    at.view,
    at.record.recordId,
  );
  const words = waiting && reversalsWaitingWords(waiting);
  return words
    ? {
        source: REVERSALS_SOURCE,
        title: words.title,
        columns: named(REVERSALS_COLUMNS),
        caption: words.total,
        rows: words.journals.map(({ entityId, recordId, name, when }) =>
          row(REVERSALS_COLUMNS, recordId, [
            { text: name, record: { entityId, recordId } },
            when.replace(/^, /u, ''),
          ]),
        ),
        say: [...(words.more ? [words.more] : []), words.wayOut],
      }
    : null;
}

registerEngineSourceReader({
  provider: 'northstar.journals',
  recordSources: [
    REVERSALS_SOURCE,
    OWN_REVERSAL_SOURCE,
    ACCOUNTS_TO_CHOOSE_SOURCE,
  ],
  record: async (at, wants) =>
    (
      await Promise.all([
        wants(REVERSALS_SOURCE)
          ? toldOr(REVERSALS_SOURCE, () => waitingOf(at))
          : null,
        wants(OWN_REVERSAL_SOURCE)
          ? toldOr(OWN_REVERSAL_SOURCE, () => ownReversal(at))
          : null,
        wants(ACCOUNTS_TO_CHOOSE_SOURCE)
          ? toldOr(ACCOUNTS_TO_CHOOSE_SOURCE, () => accountsToChoose(at))
          : null,
      ])
    ).flatMap((one) => one ?? []),
});
