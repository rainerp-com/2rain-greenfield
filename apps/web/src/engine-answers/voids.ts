import { isHeldMoney } from '../../../../packages/canonical-model/src/open-item.js';
import {
  BILLED_AGAIN_SOURCE,
  HELD_ABOVE_SOURCE,
  NOT_BILLED_COLUMNS,
  NOT_BILLED_SOURCE,
  VOID_SAID_COLUMNS,
} from '../../../../packages/canonical-model/src/pressed-facts-source.js';
import type { RecordPartAnswer } from '../../../../packages/canonical-model/src/record-parts.js';
import { registerEngineSourceReader } from '../../../../packages/postgres-provider/src/engine-source-reads.js';
import { voidOf } from '../../../../packages/runtime/src/bill-again-operations.js';
import { parsePinnedOperationCatalog } from '../../../../packages/runtime/src/semantic-operation-gateway.js';
import {
  BILL_AGAIN_LABEL,
  type CreditFreed,
  type LetGo,
} from '../../../../packages/canonical-model/src/open-item-void.js';
import {
  amountText as voidAmountText,
  byWhom,
  voidSaidWords,
} from '../void-asks.js';
import { composed } from './composed.js';
import { named, row, toldOr } from './rows.js';

const said = (source: string, words: string): RecordPartAnswer => ({
  source,
  columns: named(VOID_SAID_COLUMNS),
  rows: [row(VOID_SAID_COLUMNS, 'said', [words])],
  say: [],
});

/** CREDIT-FREES-1: on the page of a credit whose lines are billed again. */
export const billedAgainAnswer = (
  freed: CreditFreed | null,
): RecordPartAnswer | null =>
  freed &&
  said(
    BILLED_AGAIN_SOURCE,
    `What this credit takes back whole, ${freed.lineIds.length === 1 ? 'one line' : `${String(freed.lineIds.length)} lines`}, became due to be billed again on ${freed.on}, said by ${byWhom(freed.by)}.${freed.takenBack ? ' That was taken back when a credit of it was voided: it counts as billed.' : ''}`,
  );

/** On the page of the record whose work it was. Null: there is some that this
 * person may not read. */
export function notBilledAnswer(
  found: readonly LetGo[] | null,
): RecordPartAnswer | null {
  const base = {
    source: NOT_BILLED_SOURCE,
    columns: named(NOT_BILLED_COLUMNS),
  };
  if (!found)
    return {
      ...base,
      rows: [],
      say: [
        'Some work of this record is on a voided invoice you may not read, so whether it is billed again cannot be shown to you.',
      ],
    };
  return found.length
    ? {
        ...base,
        rows: found.map((one) =>
          row(NOT_BILLED_COLUMNS, one.recordId, [
            { text: voidAmountText(one.amount), value: one.amount },
            {
              text: `on ${one.number || 'the voided invoice'}.`,
              record: { entityId: one.entityId, recordId: one.recordId },
            },
            voidSaidWords(one.said),
            one.currency,
          ]),
        ),
        say: [
          `No button bills it. To bill it after all, open that invoice and choose “${BILL_AGAIN_LABEL}”.`,
        ],
      }
    : null;
}

registerEngineSourceReader({
  provider: 'northstar.voids',
  recordSources: [HELD_ABOVE_SOURCE, BILLED_AGAIN_SOURCE, NOT_BILLED_SOURCE],
  record: async (at, wants) => {
    const { view, record, companies } = at;
    const read = composed(at).itemVoids;
    const [company, ...others] = companies;
    if (!read || !company || others.length) return [];
    const own = voidOf(
      parsePinnedOperationCatalog(view.projections.operation.payload),
      record.entityId,
    );
    const answers = await Promise.all([
      own && isHeldMoney(own.item) && wants(HELD_ABOVE_SOURCE)
        ? toldOr(HELD_ABOVE_SOURCE, async () => {
            const words = await read.heldAbove(view, company, record);
            return words
              ? said(HELD_ABOVE_SOURCE, `When this was held: ${words}`)
              : null;
          })
        : null,
      own?.item.credits && wants(BILLED_AGAIN_SOURCE)
        ? toldOr(BILLED_AGAIN_SOURCE, async () =>
            billedAgainAnswer(await read.freed(view, company, record.recordId)),
          )
        : null,
      wants(NOT_BILLED_SOURCE)
        ? toldOr(NOT_BILLED_SOURCE, async () =>
            notBilledAnswer(await read.letGo(view, company, record)),
          )
        : null,
    ]);
    return answers.flatMap((one) => one ?? []);
  },
});
