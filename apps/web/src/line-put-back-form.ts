/**
 * LINES-FOLLOW-1: the question on the page of a record whose line was lowered
 * below what was taken for it: how many go back, of which slip and number, and
 * where. Its markup is in the component registry (`linePutBackForm`).
 */
import type {
  LinePutBackAsk,
  LinePutBackChoice,
} from '../../../packages/runtime/src/line-put-back.js';

export const PUT_BACK_QUANTITY = 'putBack:';
export const PUT_BACK_PLACE = 'putBackPlace:';

export interface SetAsidePlace {
  readonly id: string;
  readonly name: string;
}

/** What was typed, or what the page filled in. */
export const linePutBackChoice = (
  ask: LinePutBackAsk,
  submission: Readonly<Record<string, string | undefined>>,
): LinePutBackChoice => ({
  told: ask.told,
  rows: ask.rows.map((row) => ({
    slipLineId: row.slipLineId,
    quantity:
      (submission[`${PUT_BACK_QUANTITY}${row.slipLineId}`] ?? '').trim() || '0',
    place: submission[`${PUT_BACK_PLACE}${row.slipLineId}`]?.trim() || null,
  })),
});
