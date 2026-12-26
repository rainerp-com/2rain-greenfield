/**
 * LINES-FOLLOW-1: the question on the page of a record whose line was lowered
 * below what was taken for it: how many go back, of which slip and number, and
 * where. Every control belongs to the draft's own form, so one yes sends both.
 */
import type {
  LinePutBackAsk,
  LinePutBackChoice,
} from '../../../packages/runtime/src/line-put-back.js';
import { escapeHtml as h } from './html.js';

const QUANTITY = 'putBack:';
const PLACE = 'putBackPlace:';
const FORM = 'form="draft-editor-form"';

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
    quantity: (submission[`${QUANTITY}${row.slipLineId}`] ?? '').trim() || '0',
    place: submission[`${PLACE}${row.slipLineId}`]?.trim() || null,
  })),
});

export function linePutBackForm(
  ask: LinePutBackAsk,
  places: readonly SetAsidePlace[],
  /** What was typed before, and why it was not enough. */
  before?: { readonly choice: LinePutBackChoice; readonly why: string | null },
): string {
  const unit = ask.unit ? ` ${ask.unit}` : '';
  const only = ask.rows.length === 1 ? ask.rows[0]! : null;
  const rows = ask.rows.map((row) => {
    const typed = before?.choice.rows.find(
      (one) => one.slipLineId === row.slipLineId,
    );
    const id = `put-back-${row.slipLineId}`;
    const from = `${row.place}${row.number ? ` · number ${row.number}` : ''}`;
    return `<div class="form-fields" data-put-back-row><div class="form-field"><label class="form-field__label" for="${h(id)}">Back from slip ${h(row.slip)}${row.number ? ` · number ${h(row.number)}` : ''} (${h(row.out)}${h(unit)} out)</label><input ${FORM} id="${h(id)}" name="${h(`${QUANTITY}${row.slipLineId}`)}" inputmode="decimal" value="${h(typed ? (typed.quantity === '0' ? '' : typed.quantity) : row.suggested === '0' ? '' : row.suggested)}"></div>${
      places.length
        ? `<div class="form-field"><label class="form-field__label" for="${h(id)}-place">Put it on</label><select ${FORM} id="${h(id)}-place" name="${h(`${PLACE}${row.slipLineId}`)}"><option value="">${h(from)}, where it came from</option>${places
            .map(
              (place) =>
                `<option value="${h(place.id)}"${typed?.place === place.id ? ' selected' : ''}>${h(place.name)} (not offered again)</option>`,
            )
            .join('')}</select></div>`
        : `<p>It goes back to ${h(from)}, where it came from.</p>`
    }</div>`;
  });
  return `<div role="alert" class="draft-note" data-put-back>${
    before?.why ? `<p data-put-back-why>${h(before.why)}</p>` : ''
  }<p><strong>${h(
    only
      ? `Put ${ask.back}${unit} back on ${only.place}?`
      : `Put ${ask.back}${unit} back? Say from which slip.`,
  )}</strong></p><p>${h(
    `Not saved yet. Line ${ask.lineNumber} · ${ask.item}: ${ask.out}${unit} were taken from stock, and the line then ${ask.removed ? 'is removed' : `asks for ${ask.asks}${unit}`}. What goes back is in stock again at the cost it left at.`,
  )}</p>${rows.join('')}<p>One yes puts it back and saves the line. If one of the two cannot be done, neither is.</p></div>`;
}
