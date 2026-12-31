/**
 * CARD-1 slice 3: "Ask for a paper" as a company puts it together in Customize: a rule for
 * the rows of "Lines and their papers" that makes one of its own records, a button with that
 * rule fixed, and the list of what was made. The types are the test's own.
 */
import type { PopupRevision } from '../../packages/canonical-model/src/popup-actions.js';
import { ROW_MAKES_SOURCE } from '../../packages/canonical-model/src/row-make-source.js';
import { BANK_PAPERS_SOURCE } from '../../packages/canonical-model/src/standing-open-sources.js';
import { engineForm } from './engine-press.js';
import {
  LINES,
  PAPERS,
  PARTY,
  SLIP,
  type CardWorld,
} from './card-lines-world.js';
import { posting } from './card-posting-types.js';
import { booksAuthored, NS, type Json } from './monthly-books-world.js';
import { BY_HAND, engineButton, MADE } from './row-rule-designs.js';
import { readyList } from './source-lists.js';

export const RECEIPT = 'custom_shop_receipts';
export const ASKED_OF = `${NS}:relation.${SLIP}_asked_of`;
const rule = (
  label: string,
  type: string,
  fields: readonly string[],
): Json => ({
  kind: 'declareRowRule',
  label,
  source: BANK_PAPERS_SOURCE,
  make: `${NS}:entity.${type}`,
  fields: fields.join('\n'),
});
export const ASK_SLIP = rule('Ask for the slip', SLIP, [
  'Name = Words',
  'Bought on = Day',
  'Total = Amount',
  'Asked of = Who holds it',
]);
/** Of a type that goes into the books itself. */
export const ASK_RECEIPT = rule('Ask for the receipt', RECEIPT, [
  'Name = Words',
  'Currency = Currency',
  'Bought on = Day',
  'Amount = Amount',
]);
export const ASKING: readonly Json[] = [
  {
    kind: 'addLink',
    entity: `${NS}:entity.${SLIP}`,
    label: 'Asked of',
    target: PARTY,
    required: false,
  },
  ...posting('Shop receipts', RECEIPT, 'other_current_liability'),
  ASK_SLIP,
  ASK_RECEIPT,
  BY_HAND,
];
export interface AskButtons {
  slip: PopupRevision;
  receipt: PopupRevision;
  book: PopupRevision;
  undo: PopupRevision;
}
/** The list of what was made, and the buttons, filled in when the design is made. */
export const askingParts = () => {
  const buttons = {} as AskButtons;
  const last = (chain: readonly Json[]): readonly Json[] => {
    const made = readyList(ROW_MAKES_SOURCE)(booksAuthored(chain) as never);
    const all = [...chain, made];
    const ask = (label: string) =>
      engineButton(all, PAPERS, 'makeFromRow', { rule: label }, label);
    Object.assign(buttons, {
      slip: ask('Ask for the slip'),
      receipt: ask('Ask for the receipt'),
      book: engineButton(all, LINES, 'makeFromRow'),
      undo: engineButton(all, MADE, 'undoMake'),
    });
    return [made, ...(Object.values(buttons) as unknown as Json[])];
  };
  return { buttons, last };
};

/** Presses them, as a person on the pages. */
export async function asking(w: CardWorld, buttons: AskButtons) {
  const papers = await w.pathOf(PAPERS);
  const made = await w.pathOf(MADE);
  const lines = await w.pathOf(LINES);
  const press =
    (path: string, actionId: string) =>
    async (row: string, typed: Readonly<Record<string, string>> = {}) => {
      const { html } = await w.http.review(path, actionId, typed, row);
      const form = engineForm(html, 'review');
      return {
        text: w.mainOf(html),
        /** Whether there is something to say yes to. */
        offered: form.stepDigest !== undefined,
        yes: async () => w.mainOf((await w.http.post(path, form)).html),
      };
    };
  /** What was made of a line and stands. */
  const makes = (line: string) =>
    w.asOwner<{ make: string; record: string; type: string }>(
      `SELECT make_id AS make, record_id AS record, record_type_id AS type FROM platform.row_makes
        WHERE row_key = $1 AND live ORDER BY made_at`,
      [line],
    );
  return {
    slip: press(papers, buttons.slip.actionId),
    receipt: press(papers, buttons.receipt.actionId),
    book: press(lines, buttons.book.actionId),
    undo: press(made, buttons.undo.actionId),
    makes,
  };
}
